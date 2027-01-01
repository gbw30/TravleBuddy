import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BuildProgress, PlanState } from "@/features/itinerary/contracts";
import { BUILD_ROOM_MS, deadlineOf } from "@/features/places/contracts";
import type { TripDetail } from "@/features/trips/contracts";

// What a traveller's request waits for outside, under one deadline. The place
// service with its queue and mirrors, the wording and the reading are the real
// ones; `fetch`, the model and the database are stand-ins, on a fake clock.
const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  fetch: vi.fn(),
  model: vi.fn(),
  saved: vi.fn(),
  appendMessages: vi.fn(),
  recordWordings: vi.fn(),
  saveTripFacts: vi.fn(),
  counted: vi.fn(),
}));
const store = vi.hoisted(() => ({
  state: null as unknown,
  build: null as unknown,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $executeRaw: vi.fn(),
    place: { findMany: mocks.saved, updateMany: vi.fn() },
    placeFetch: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      upsert: vi.fn(),
    },
    providerCall: { upsert: mocks.counted },
    cityLookup: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
  },
}));
vi.mock("@/features/fair-use", () => ({
  withinShare: async () => true,
  aiShareLeft: async () => true,
  addAiSpend: vi.fn(),
}));
vi.mock("@/features/trips", () => ({
  getTrip: mocks.getTrip,
  saveTripFacts: mocks.saveTripFacts,
  commitmentsFull: () => false,
  datesBackwards: () => false,
  todayIn: () => "2026-11-19",
}));
vi.mock("@/features/itinerary", async (actual) => ({
  ...(await actual<typeof import("@/features/itinerary")>()),
  readPlanState: vi.fn(async () => ({
    state: store.state,
    canUndo: false,
    build: store.build,
  })),
  readBuild: vi.fn(async () => store.build),
  writePlanVersion: vi.fn(async (_tx, _trip, state) => {
    store.state = state;
  }),
  writeBuild: vi.fn(async (_tx, _trip, progress) => {
    store.build = progress;
  }),
}));
vi.mock("@/features/memory", async (actual) => ({
  ...(await actual<typeof import("@/features/memory")>()),
  readTripTaste: vi.fn(async () => ({})),
  readProfile: vi.fn(async () => ({ entries: [] })),
  readTripDifference: vi.fn(async () => ({ differs: null, because: null })),
}));
vi.mock("@/features/recommendations", async (actual) => ({
  ...(await actual<typeof import("@/features/recommendations")>()),
  recordPresented: vi.fn(async (_db, _trip, _slot, ids) => ids),
  readPresented: vi.fn(async () => []),
  readCardRecord: vi.fn(async () => []),
  readDiscards: vi.fn(async () => []),
  recordBuilt: vi.fn(),
}));
vi.mock("@/features/conversation", async (actual) => ({
  ...(await actual<typeof import("@/features/conversation")>()),
  aiMode: () => "on",
  wordingMode: () => "on",
  modelCall: () => mocks.model,
  readUsage: async () => ({ inputTokens: 0, outputTokens: 0 }),
  addUsage: vi.fn(),
  appendMessages: mocks.appendMessages,
  recordWordings: mocks.recordWordings,
  readWordings: async () => [],
  readSkippedFacts: async () => [],
  lastQuestionTopic: async () => null,
}));
vi.mock("./facts-change", () => ({
  LAYOUT_TIME: {},
  planChange: async () => null,
}));
vi.mock("./trip-action", async (actual) => ({
  ...(await actual<typeof import("./trip-action")>()),
  runTripAction: async ({
    apply,
  }: {
    apply: (tx: object) => Promise<unknown>;
  }) => ({ status: "ok", data: await apply({}), revision: 5 }),
}));

import { resetPoliteFetch } from "@/features/places/osm-http";

import { buildNextDay } from "./build";
import { takeTurn } from "./conversation";
import { loadPlan } from "./plan";

const tokyo = {
  name: "Tokyo",
  region: null,
  country: "Japan",
  latitude: 35.68,
  longitude: 139.76,
  timeZone: "Asia/Tokyo",
};
const trip = (facts: object = {}) =>
  ({
    id: "trip-1",
    archived: false,
    planningMode: "GUIDED",
    revision: 4,
    facts: {
      cities: [{ city: tokyo, nights: 2 }],
      startDate: "2027-05-10",
      endDate: "2027-05-12",
      lengthNights: null,
      timeOfYear: null,
      datesFirmness: "FIXED",
      adults: 2,
      children: 0,
      budgetAmount: null,
      budgetCurrency: null,
      budgetBasis: null,
      budgetFirmness: null,
      purpose: null,
      ...facts,
    },
    commitments: [],
    clashes: [],
  }) as unknown as TripDetail;
const KINDS = ["temple", "museum", "park", "viewpoint", "restaurant", "cafe"];
const rows = Array.from({ length: 24 }, (_, i) => ({
  id: `p${String(i).padStart(2, "0")}`,
  origin: "OSM",
  originRef: `node/${i}`,
  cityKey: "tokyo|japan",
  name: `Place ${i}`,
  kind: KINDS[i % KINDS.length],
  latitude: 35.68,
  longitude: 139.76,
  address: null,
  openingHours: null,
  notable: false,
  serves: [],
  servesNot: [],
  osmTags: null,
  lastEditedAt: null,
  fetchedAt: null,
}));

type Init = { signal?: AbortSignal };
/** Never answers; only the signal it was given ends it, as with a real call. */
const hang = (signal?: AbortSignal) =>
  new Promise<never>((_, reject) =>
    signal?.addEventListener("abort", () => reject(signal.reason)),
  );
const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const says = (reply: unknown) => ({
  stop_reason: "end_turn",
  content: [{ type: "text", text: JSON.stringify(reply) }],
  usage: { input_tokens: 400, output_tokens: 40 },
});
/** Words every sentence as it is, which the check accepts. */
const sameWords = (request: { messages: { content: string }[] }) =>
  says({ versions: JSON.parse(request.messages[0].content).texts });

/** Runs work to its end on the fake clock, and how long it took. */
async function timed<T>(work: () => Promise<T>) {
  const started = Date.now();
  let took = -1;
  const done = work().finally(() => (took = Date.now() - started));
  done.catch(() => undefined);
  for (let i = 0; i < 1_200 && took < 0; i += 1)
    await vi.advanceTimersByTimeAsync(100);
  expect(took, "still waiting after two minutes").toBeGreaterThanOrEqual(0);
  return { result: await done, took };
}

const readSlot = () =>
  timed(() =>
    loadPlan("user-1", "trip-1", undefined, true, true, {
      deadline: deadlineOf(30),
    }),
  );
const fallbacks = () =>
  mocks.recordWordings.mock.calls.flatMap(([, , recorded]) =>
    recorded.map((row: { fallback: string | null }) => row.fallback),
  );
const message = () => mocks.appendMessages.mock.calls.at(-1)?.[2].at(-1);
const OFFER = /^For day 1, morning at \d\d:\d\d, I suggest one of these\.$/;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PLACE_PROVIDER_MODE", "auto");
  vi.stubGlobal("fetch", mocks.fetch);
  vi.useFakeTimers({ now: new Date("2026-11-19T09:00:00Z") });
  // Node's own timeout signal does not follow the fake clock.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException("late", "TimeoutError")), ms);
    return stop.signal;
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  resetPoliteFetch();
  store.build = null;
  store.state = {
    pace: "balanced",
    provisionalStart: null,
    picks: {},
    shelf: [],
    transferTimes: {},
  } satisfies PlanState;
  mocks.getTrip.mockResolvedValue(trip());
  mocks.counted.mockResolvedValue({ count: 1 });
  mocks.saveTripFacts.mockResolvedValue({});
  mocks.saved.mockImplementation(
    async ({ where }: { where: { id?: object; kind?: { in: string[] } } }) =>
      where.kind
        ? rows.filter((row) => where.kind!.in.includes(row.kind))
        : where.id
          ? rows.filter((row) =>
              (where.id as { in: string[] }).in.includes(row.id),
            )
          : [],
  );
  mocks.fetch.mockImplementation((_url, init: Init) => hang(init.signal));
  mocks.model.mockImplementation((_request, options?: Init) =>
    hang(options?.signal),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a slot read under one deadline", () => {
  it("answers inside the limit with the saved places and the template's words when the provider and the model hang", async () => {
    const { result, took } = await readSlot();
    expect(took).toBeLessThanOrEqual(25_000);
    expect(result?.proposal?.status).toBe("unavailable");
    expect(result?.proposal?.cards).toHaveLength(3);
    // Nothing was left for the model, so it was not asked; the next read tries again.
    expect(mocks.model).not.toHaveBeenCalled();
    expect(fallbacks()).toEqual(["timeout", "timeout", "timeout"]);
    expect(message()).toMatchObject({ wording: { fallback: "timeout" } });
    expect(message().body.text).toMatch(OFFER);
  });

  it("says the places could not be reached, and invents none, when none are saved", async () => {
    mocks.saved.mockResolvedValue([]);
    const { result, took } = await readSlot();
    expect(took).toBeLessThanOrEqual(25_000);
    expect(result?.proposal).toMatchObject({
      status: "unavailable",
      cards: [],
    });
  });

  it("leaves less for the wording when the provider takes long", async () => {
    mocks.fetch.mockImplementation(() =>
      after(23_000, Response.json({ elements: [] })),
    );
    const { result, took } = await readSlot();
    expect(result?.proposal?.status).toBe("ready");
    // 2 s were left for the cards' sentences, and none for the message.
    expect(took).toBeGreaterThan(24_500);
    expect(took).toBeLessThanOrEqual(25_000);
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(fallbacks()).toEqual(["timeout", "timeout", "timeout"]);
    expect(message().wording).toEqual({ fallback: "timeout" });
  });

  it("gives each wording its own 2.5 s and no more when there is time", async () => {
    mocks.fetch.mockImplementation(async () => Response.json({ elements: [] }));
    const { took } = await readSlot();
    expect(mocks.model).toHaveBeenCalledTimes(2);
    expect(took).toBeGreaterThanOrEqual(5_000);
    expect(took).toBeLessThan(5_500);
  });

  it("counts the wait in the queue: the second of two reads ends inside its own limit too", async () => {
    const first = readSlotAt();
    await vi.advanceTimersByTimeAsync(4_000);
    const second = await readSlot();
    expect(second.took).toBeLessThanOrEqual(25_000);
    expect(second.result?.proposal?.status).toBe("unavailable");
    expect(second.result?.proposal?.cards).toHaveLength(3);
    await first;
  });

  it("changes nothing for a fast provider: the same answer and calls as with no deadline", async () => {
    mocks.fetch.mockImplementation(async () => Response.json({ elements: [] }));
    mocks.model.mockImplementation(async (request) => sameWords(request));
    const { result } = await readSlot();
    const calls = [mocks.fetch, mocks.model, mocks.counted].map(
      (mock) => mock.mock.calls.length,
    );
    expect(calls).toEqual([1, 2, 1]);
    expect(message().wording).toMatchObject({ model: expect.any(String) });

    vi.clearAllMocks();
    resetPoliteFetch();
    const free = await timed(() => loadPlan("user-1", "trip-1"));
    expect(free.result).toEqual(result);
    expect(
      [mocks.fetch, mocks.model, mocks.counted].map(
        (mock) => mock.mock.calls.length,
      ),
    ).toEqual(calls);
  });

  const readSlotAt = () =>
    loadPlan("user-1", "trip-1", undefined, true, true, {
      deadline: deadlineOf(30),
    });
});

describe("a build step under one deadline", () => {
  const step = () =>
    timed(() =>
      buildNextDay({
        userId: "user-1",
        tripId: "trip-1",
        control: { operationId: "op-1", expectedRevision: 4 },
        start: true,
        deadline: deadlineOf(60, BUILD_ROOM_MS),
      }),
    );

  it("ends inside the limit when the provider hangs, fills the day from saved places and says it was not reached", async () => {
    const { result, took } = await step();
    expect(result.status).toBe("ok");
    expect(took).toBeLessThanOrEqual(50_000);
    expect((store.build as BuildProgress).unreachable).toBe(true);
    const picks = Object.values((store.state as PlanState).picks);
    expect(picks.length).toBeGreaterThan(3);
    expect(
      picks.every(({ placeId }) => rows.some((row) => row.id === placeId)),
    ).toBe(true);
    // Two requests used up the time; the other slots asked and counted nothing.
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.counted).toHaveBeenCalledTimes(2);
  });

  it("leaves the slots open when the time runs out and nothing is saved", async () => {
    mocks.saved.mockResolvedValue([]);
    const { result, took } = await step();
    expect(result).toMatchObject({ status: "ok", data: { filled: 0 } });
    expect(took).toBeLessThanOrEqual(50_000);
    expect((store.build as BuildProgress).unreachable).toBe(true);
    expect((store.build as BuildProgress).empty.length).toBeGreaterThan(3);
    expect((store.state as PlanState).picks).toEqual({});
  });
});

describe("a typed message under one deadline", () => {
  const say = (text: string) =>
    timed(() =>
      takeTurn({
        userId: "user-1",
        tripId: "trip-1",
        control: { operationId: "op-1", expectedRevision: 4 },
        turn: { type: "say", text },
        deadline: deadlineOf(30),
      }),
    );

  it("answers in its limited mode, inside the limit, when the model hangs", async () => {
    const { result, took } = await say("somewhere nice");
    expect(result.status).toBe("ok");
    expect(took).toBeLessThanOrEqual(25_000);
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
  });

  it("gives the lookup of several cities only what the reading left, saves none of them, and says so", async () => {
    mocks.getTrip.mockResolvedValue(trip({ cities: [] }));
    mocks.model.mockImplementationOnce(() =>
      after(
        6_000,
        says({
          intent: {
            type: "facts",
            cities: ["Porto", "Lisbon", "Faro", "Evora"],
          },
        }),
      ),
    );
    mocks.fetch.mockImplementation((_url, init: Init) =>
      Promise.race([
        after(
          7_500,
          Response.json([
            {
              name: "Porto",
              lat: "41.1",
              lon: "-8.6",
              address: { country: "Portugal" },
            },
          ]),
        ),
        hang(init.signal),
      ]),
    );
    const { result, took } = await say("Porto, Lisbon, Faro and Evora");
    expect(result.status).toBe("ok");
    expect(took).toBeLessThanOrEqual(25_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(message().body.text).toMatch(/look/i);
    expect(message().wording.fallback).toMatch(/timeout|fixed/);
  });
});
