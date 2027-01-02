import { beforeEach, describe, expect, it, vi } from "vitest";

import { messageBodySchema } from "@/features/conversation/contracts";
import type { PlaceDto } from "@/features/places/contracts";
import type { TripDetail, TripFacts } from "@/features/trips/contracts";
import { fill } from "@/lib/wording";

// The plan's layout and the displacement rule are real; the stores are stand-ins.
const mocks = vi.hoisted(() => ({
  readPlanState: vi.fn(),
  writePlanVersion: vi.fn(),
  appendMessages: vi.fn(),
  getTrip: vi.fn(),
  findEditable: vi.fn(),
  saveTripFacts: vi.fn(),
  runTripAction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { name: "db" } }));
vi.mock("@/features/itinerary", async (actual) => ({
  ...(await actual<typeof import("@/features/itinerary")>()),
  readPlanState: mocks.readPlanState,
  writePlanVersion: mocks.writePlanVersion,
}));
vi.mock("@/features/conversation", () => ({
  appendMessages: mocks.appendMessages,
}));
vi.mock("@/features/trips", () => ({
  getTrip: mocks.getTrip,
  findEditable: mocks.findEditable,
  saveTripFacts: mocks.saveTripFacts,
}));
vi.mock("./trip-action", () => ({ runTripAction: mocks.runTripAction }));
vi.mock("./plan", () => ({
  tasteOf: async () => ({}),
  startingState: (saved: { state: unknown }) => saved.state,
  contextFor: async (trip: TripDetail) => ({
    facts: trip.facts,
    commitments: [],
    places,
  }),
}));

import {
  changedSentence,
  planChange,
  previewFactsChange,
  saveFacts,
  settleFactsChange,
  tellFactsChange,
  type Planned,
} from "./facts-change";
import { changedWords } from "./facts-undo";

const city = (name: string, latitude: number, longitude: number) => ({
  name,
  region: null,
  country: "Portugal",
  latitude,
  longitude,
  timeZone: "Europe/Lisbon",
});
const lisbon = city("Lisbon", 38.72, -9.14);
const porto = city("Porto", 41.15, -8.61);
const place = (id: string, name: string, cityKey: string): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name,
  kind: "museum",
  cityKey,
  latitude: null,
  longitude: null,
  address: null,
  openingHours: "Mo-Su 00:00-24:00",
  notable: true,
  serves: [],
  servesNot: [],
  originRef: null,
  tags: {},
  lastEditedAt: null,
  fetchedAt: null,
  hoursDoubt: null,
});
const places = {
  l1: place("l1", "Mosteiro dos Jerónimos", "lisbon|portugal"),
  l2: place("l2", "Miradouro de Santa Luzia", "lisbon|portugal"),
};
const facts: TripFacts = {
  cities: [
    { city: lisbon, nights: 4 },
    { city: porto, nights: 2 },
  ],
  startDate: "2027-04-10",
  endDate: "2027-04-16",
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: 2,
  children: null,
  budgetAmount: 150,
  budgetCurrency: "EUR",
  budgetBasis: "DAY",
  budgetFirmness: null,
  purpose: null,
};
const trip = {
  id: "trip-1",
  planningMode: "GUIDED",
  facts,
} as unknown as TripDetail;
const tx = { name: "tx" } as never;
// Day 5 moves on to Porto. Lisbon 3 makes day 4 the day of the move.
const threeAndThree = {
  cities: [
    { city: lisbon, nights: 3 },
    { city: porto, nights: 3 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTrip.mockResolvedValue(trip);
  mocks.readPlanState.mockResolvedValue({
    state: {
      pace: "balanced",
      provisionalStart: null,
      picks: {
        "d4-dinner": { placeId: "l1", minutes: null },
        "d2-morning": { placeId: "l2", minutes: null },
      },
      shelf: [],
      transferTimes: {},
    },
    canUndo: true,
    fresh: false,
    restores: null,
  });
});

describe("a change from the trip facts drawer", () => {
  it("names the picks it would move off their day, before anything is saved", async () => {
    expect(
      await previewFactsChange("user-1", "trip-1", { facts: threeAndThree }),
    ).toEqual([
      {
        slotId: "d4-dinner",
        placeId: "l1",
        name: "Mosteiro dos Jerónimos",
        day: 4,
        date: "2027-04-13",
        reason: "Day 4's dinner is now in Porto.",
        stays: null,
      },
    ]);
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
    mocks.getTrip.mockResolvedValueOnce(null);
    expect(await previewFactsChange("user-1", "trip-9", {})).toBeNull();
  });

  it("names them, by day, when the plan could not be laid out before the change, and moves only those (fix round 2, B)", async () => {
    // Porto's nights unknown: no days before. Lisbon 3, Porto 3 lays them out.
    const unknown = {
      ...trip,
      facts: {
        ...facts,
        cities: [
          { city: lisbon, nights: 4 },
          { city: porto, nights: null },
        ],
      },
    } as TripDetail;
    mocks.getTrip.mockResolvedValueOnce(unknown);
    expect(
      await previewFactsChange("user-1", "trip-1", { facts: threeAndThree }),
    ).toEqual([
      {
        slotId: "d4-dinner",
        placeId: "l1",
        name: "Mosteiro dos Jerónimos",
        day: 4,
        date: null,
        reason: "Day 4's dinner is now in Porto.",
        stays: null,
      },
    ]);
    const planned = (await planChange(tx, "user-1", unknown, {
      facts: threeAndThree,
    }))!;
    const said = await settleFactsChange(tx, unknown, planned);
    const [, , state] = mocks.writePlanVersion.mock.calls[0];
    expect(state.picks).toEqual({
      "d2-morning": { placeId: "l2", minutes: null },
    });
    expect(state.shelf).toEqual([
      { placeId: "l1", reason: "Day 4's dinner is now in Porto." },
    ]);
    expect(said.map(fill)).toEqual([
      "Mosteiro dos Jerónimos went back to Saved for later.",
    ]);
  });

  it("on save, shelves them in one plan version that keeps the facts it replaced, and says what happened to each", async () => {
    const planned = (await planChange(tx, "user-1", trip, {
      facts: threeAndThree,
      pace: "relaxed",
    }))!;
    const said = await settleFactsChange(tx, trip, planned);

    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
    const [, , state, , restores] = mocks.writePlanVersion.mock.calls[0];
    expect(state.pace).toBe("relaxed");
    expect(state.picks).toEqual({
      "d2-morning": { placeId: "l2", minutes: null },
    });
    expect(state.shelf).toEqual([
      { placeId: "l1", reason: "Day 4's dinner is now in Porto." },
    ]);
    // Undo puts these back with the picks (finding 8).
    expect(restores).toEqual({
      before: { cities: facts.cities },
      after: { cities: threeAndThree.cities },
    });
    expect(said.map(fill)).toEqual([
      "Mosteiro dos Jerónimos went back to Saved for later.",
    ]);
    expect(said.every((made) => made.fixed)).toBe(true);
  });

  it("names a pace change as the pace, not the facts, and keeps no facts for Undo (the pace answer)", async () => {
    // A relaxed day has no second afternoon.
    const read = await mocks.readPlanState();
    mocks.readPlanState.mockResolvedValue({
      ...read,
      state: {
        ...read.state,
        picks: { "d2-afternoon-2": { placeId: "l2", minutes: null } },
      },
    });
    const planned = (await planChange(tx, "user-1", trip, {
      pace: "relaxed",
    }))!;
    const said = await settleFactsChange(tx, trip, planned);
    const [, , state, summary, restores] = mocks.writePlanVersion.mock.calls[0];
    expect(state.pace).toBe("relaxed");
    expect(planned.displaced.length).toBeGreaterThan(0);
    expect(summary).toBe(
      "Moved picks the new pace took off their day to Saved for later",
    );
    expect(restores).toBeUndefined();
    expect(said.every((made) => made.fixed)).toBe(true);
  });

  it("says a place chosen on another day too stays there, not that it went back (finding 4)", async () => {
    const planned = (await planChange(tx, "user-1", trip, {
      facts: threeAndThree,
    }))!;
    const kept = {
      ...planned,
      displaced: [{ ...planned.displaced[0], stays: 2 }],
    } as Planned;
    expect((await settleFactsChange(tx, trip, kept)).map(fill)).toEqual([
      "Mosteiro dos Jerónimos came off day 4 and stays chosen for day 2.",
    ]);
  });

  it("writes a version for dates that move no pick, so Undo never skips the save; none while there is no plan", async () => {
    const moved = { startDate: "2027-04-11", endDate: "2027-04-17" };
    const planned = (await planChange(tx, "user-1", trip, { facts: moved }))!;
    expect(planned.displaced).toEqual([]);
    expect(await settleFactsChange(tx, trip, planned)).toEqual([]);
    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
    expect(mocks.writePlanVersion.mock.calls[0][3]).toBe(
      "Changed the trip facts",
    );
    expect(mocks.writePlanVersion.mock.calls[0][4]).toEqual({
      before: { startDate: "2027-04-10", endDate: "2027-04-16" },
      after: moved,
    });

    // A fact sent as undefined (a conversation answer) changes nothing: it
    // is neither kept for Undo nor said.
    mocks.writePlanVersion.mockClear();
    const answer = { ...moved, adults: undefined };
    const read = (await planChange(tx, "user-1", trip, { facts: answer }))!;
    await settleFactsChange(tx, trip, read);
    expect(mocks.writePlanVersion.mock.calls[0][4]).toEqual({
      before: { startDate: "2027-04-10", endDate: "2027-04-16" },
      after: moved,
    });
    expect(changedSentence(trip, { facts: answer }, read).map(fill)).toEqual([
      "You changed the dates. I kept everything else you told me.",
    ]);

    // No plan yet: nothing chosen, nothing laid out, nothing written.
    mocks.readPlanState.mockResolvedValueOnce({
      state: { pace: "balanced", picks: {}, shelf: [] },
      canUndo: false,
      fresh: true,
      restores: null,
    });
    expect(await planChange(tx, "user-1", trip, { facts: moved })).toBeNull();
  });

  it("lays nothing out for a change that cannot move a day", async () => {
    expect(
      await planChange(tx, "user-1", trip, {
        facts: { adults: 3, children: 1, purpose: "Holiday" },
      }),
    ).toBeNull();
    expect(mocks.readPlanState).not.toHaveBeenCalled();
  });
});

describe("what a save says", () => {
  it("in the drawer's line, names only the facts whose value differs", async () => {
    const planned = await planChange(tx, "user-1", trip, {
      facts: { ...threeAndThree, adults: 2 },
      pace: "relaxed",
    });
    expect(
      changedSentence(
        trip,
        { facts: { ...threeAndThree, adults: 2 } },
        planned,
      ).map(fill),
    ).toEqual([
      "You changed the nights in each city and the pace. I kept everything else you told me.",
    ]);
    expect(changedSentence(trip, { facts: { adults: 2 } }, null)).toEqual([]);
  });

  it("is one agent message in guided planning, recorded as fixed words; text for the screen either way", async () => {
    const planned = (await planChange(tx, "user-1", trip, {
      facts: threeAndThree,
    }))!;
    const said = await settleFactsChange(tx, trip, planned);
    const text = await tellFactsChange(tx, trip, said);
    expect(text).toBe("Mosteiro dos Jerónimos went back to Saved for later.");
    const [, tripId, [message]] = mocks.appendMessages.mock.calls[0];
    expect(tripId).toBe("trip-1");
    expect(message).toMatchObject({
      from: "agent",
      body: { kind: "text", text },
      wording: { fallback: "fixed" },
    });
    expect(message.sentences.map(fill).join(" ")).toBe(text);

    const quick = { ...trip, planningMode: "QUICK" } as TripDetail;
    expect(await tellFactsChange(tx, quick, said)).toBe(text);
    expect(await tellFactsChange(tx, trip, [])).toBeNull();
    expect(mocks.appendMessages).toHaveBeenCalledTimes(1);
  });
});

describe("a save that moves many picks (#119)", () => {
  type Moved = { name: string; stays?: number };
  const planned = async (items: Moved[]) => {
    const one = (await planChange(tx, "user-1", trip, {
      facts: threeAndThree,
    }))!;
    return {
      ...one,
      nextContext: {
        ...one.nextContext,
        places: Object.fromEntries(
          items.map(({ name }, i) => [
            `m${i}`,
            place(`m${i}`, name, "lisbon|portugal"),
          ]),
        ),
      },
      displaced: items.map(({ stays }, i) => ({
        ...one.displaced[0],
        slotId: `d${i + 3}-lunch`,
        placeId: `m${i}`,
        day: i + 3,
        stays: stays ?? null,
      })),
    } as Planned;
  };
  const says = async (items: Moved[]) =>
    (await settleFactsChange(tx, trip, await planned(items)))
      .map(fill)
      .join(" ");
  const named = (...names: string[]) => names.map((name) => ({ name }));
  const many = (length: number, item: (i: number) => Moved) =>
    Array.from({ length }, (_, i) => item(i));

  it("names the first three places and the number of the rest", async () => {
    expect(
      await says([
        ...named("Senso-ji", "Ueno Park", "Nezu Shrine"),
        ...many(32, (i) => ({ name: `Place ${i}` })),
      ]),
    ).toBe(
      "Senso-ji, Ueno Park, Nezu Shrine and 32 more went back to Saved for later.",
    );
  });

  it("names all of four, and counts two places of one name as two", async () => {
    expect(await says(named("A", "B", "C", "D"))).toBe(
      "A, B, C and D went back to Saved for later.",
    );
    expect(await says(named("A", "B", "C", "D", "E", "E"))).toBe(
      "A, B, C and 3 more went back to Saved for later.",
    );
    expect(await says(named("A", "A", "B", "C", "D", "E"))).toBe(
      "A, B, C and 3 more went back to Saved for later.",
    );
  });

  it("names two picks that stay on another day, and the number of the other days", async () => {
    expect(await says(many(9, (i) => ({ name: `Café ${i}`, stays: 2 })))).toBe(
      "Café 0 came off day 3 and stays chosen for day 2. Café 1 came off day 4 and stays chosen for day 2. The same goes for 7 more days.",
    );
  });

  it("fits a message whatever the names are, with the drawer's line before it", async () => {
    // 160 characters, each of them a pair.
    const long = (i: number) =>
      `${"🍜".repeat(78)}${String(i).padStart(4, "0")}`;
    const plan = await planned([
      ...many(150, (i) => ({ name: long(i) })),
      ...many(150, (i) => ({ name: long(i + 150), stays: 2 })),
    ]);
    const everything: TripFacts = {
      ...facts,
      cities: [{ city: porto, nights: 2 }],
      startDate: "2027-05-10",
      datesFirmness: "FIXED",
      adults: 4,
      budgetAmount: 900,
      budgetFirmness: "FIXED",
      purpose: "Holiday",
    };
    const text = await tellFactsChange(tx, trip, [
      ...changedSentence(
        trip,
        { facts: everything },
        {
          ...plan,
          next: { ...plan.next, pace: "relaxed" },
        },
      ),
      ...(await settleFactsChange(tx, trip, plan)),
    ]);
    const body = mocks.appendMessages.mock.calls[0][2][0].body;
    expect(messageBodySchema.safeParse(body).error?.issues).toBeUndefined();
    expect(text!.isWellFormed()).toBe(true);
    // An answer in conversation puts its own words first: they have room too.
    expect(text!.length).toBeLessThan(900);

    // The most it ever names: four that went back and three that stay.
    const most = await says([
      ...many(4, (i) => ({ name: long(i) })),
      ...many(3, (i) => ({ name: long(i + 4), stays: 2 })),
    ]);
    expect(most).toContain("…");
    expect(most.length).toBeLessThan(700);
  });

  it("still names every pick in the drawer, before it saves", async () => {
    const picks = Object.fromEntries(
      [4, 5, 6, 7].flatMap((day) =>
        ["morning", "afternoon", "dinner"].map((kind) => [
          `d${day}-${kind}`,
          { placeId: "l1", minutes: null },
        ]),
      ),
    );
    const read = await mocks.readPlanState();
    mocks.readPlanState.mockResolvedValue({
      ...read,
      state: { ...read.state, picks },
    });
    const shown = await previewFactsChange("user-1", "trip-1", {
      facts: {
        ...threeAndThree,
        endDate: "2027-04-11",
        cities: [{ city: lisbon, nights: 1 }],
      },
    });
    // Twelve, less the afternoon the day of the move has no time for.
    expect(shown).toHaveLength(11);
  });
});

describe("the facts form under the plan", () => {
  const control = { operationId: "op-1", expectedRevision: 4 };
  const run = async (input: Parameters<typeof saveFacts>[0]["facts"]) => {
    await saveFacts({
      userId: "user-1",
      tripId: "trip-1",
      control,
      facts: input,
    });
    const action = mocks.runTripAction.mock.calls.at(-1)![0];
    return { action, applied: await action.apply(tx) };
  };

  beforeEach(() => {
    mocks.findEditable.mockResolvedValue(null);
    mocks.saveTripFacts.mockResolvedValue({ saved: true });
  });

  it("saves the facts, moves the picks they displace and names them, in one action (finding 9)", async () => {
    const { action, applied } = await run(threeAndThree);
    expect(action).toMatchObject({
      kind: "trip_facts_save",
      request: { action: "facts", facts: threeAndThree },
      transactionOptions: { maxWait: 10_000, timeout: 20_000 },
    });
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(
      tx,
      "user-1",
      "trip-1",
      threeAndThree,
    );
    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
    expect(applied).toEqual({
      saved: true,
      moved: "Mosteiro dos Jerónimos went back to Saved for later.",
    });
  });

  it("writes no plan when the facts are refused", async () => {
    mocks.saveTripFacts.mockResolvedValue("bad_dates");
    expect((await run(threeAndThree)).applied).toBe("bad_dates");
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
    mocks.findEditable.mockResolvedValue("archived");
    expect((await run(threeAndThree)).applied).toBe("archived");
  });
});

describe("what a save changed", () => {
  const pace = { before: "balanced", after: "balanced" } as const;
  it("names each fact whose stored value differs, never one sent unchanged", () => {
    expect(changedWords(facts, { ...facts }, pace)).toEqual([]);
    expect(
      changedWords(
        facts,
        {
          ...facts,
          startDate: "2027-04-11",
          endDate: "2027-04-16",
          budgetAmount: 120,
          purpose: "Holiday",
        },
        pace,
      ),
    ).toEqual(["the dates", "the budget", "what the trip is for"]);
    expect(
      changedWords(
        { ...facts, cities: [{ city: lisbon, nights: 4 }] },
        { ...facts, cities: [{ city: lisbon, nights: 6 }] },
        pace,
      ),
    ).toEqual(["the nights"]);
    expect(
      changedWords(
        facts,
        { ...facts, cities: [{ city: porto, nights: 6 }] },
        pace,
      ),
    ).toEqual(["the cities"]);
  });
});
