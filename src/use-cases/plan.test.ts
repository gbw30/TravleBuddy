import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlanState } from "@/features/itinerary/contracts";
import {
  cityKeyOf,
  type City,
  type PlaceDto,
} from "@/features/places/contracts";
import type { TripDetail } from "@/features/trips/contracts";
import { fillAll } from "@/lib/wording";

// The stores are stand-ins. Laying the plan out and ranking the cards are the
// real ones.
const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  readPlanState: vi.fn(),
  writePlanVersion: vi.fn(),
  readBuild: vi.fn(),
  getPlaces: vi.fn(),
  listSights: vi.fn(),
  listFoodNear: vi.fn(),
  gatherSights: vi.fn(),
  placesReady: vi.fn(),
  recordPresented: vi.fn(),
  readPresented: vi.fn(),
  readCardRecord: vi.fn(),
  readDiscards: vi.fn(),
  readTripTaste: vi.fn(),
  readProfile: vi.fn(),
  appendMessages: vi.fn(),
  recordWordings: vi.fn(),
  usesSamplePlaces: vi.fn(),
  removeOwnPlace: vi.fn(),
  listTrips: vi.fn(),
  advanceTripRevision: vi.fn(),
  runTripAction: vi.fn(),
  findEditable: vi.fn(),
  findPlacesByName: vi.fn(),
  addOwnPlace: vi.fn(),
  wordingMode: vi.fn(),
  modelCall: vi.fn(),
  readWordings: vi.fn(),
  readUsage: vi.fn(),
  addUsage: vi.fn(),
  aiShareLeft: vi.fn(),
  addAiSpend: vi.fn(),
  saveTripFacts: vi.fn(),
  undoPlan: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { name: "db" } }));
vi.mock("@/features/fair-use", () => ({
  aiShareLeft: mocks.aiShareLeft,
  addAiSpend: mocks.addAiSpend,
}));
vi.mock("@/features/trips", () => ({
  getTrip: mocks.getTrip,
  findEditable: mocks.findEditable,
  listTrips: mocks.listTrips,
  advanceTripRevision: mocks.advanceTripRevision,
  saveTripFacts: mocks.saveTripFacts,
}));
vi.mock("@/features/itinerary", async (actual) => ({
  ...(await actual<typeof import("@/features/itinerary")>()),
  // The build's progress is a column of the plan's row.
  readPlanState: async (...args: unknown[]) => ({
    ...(await mocks.readPlanState(...args)),
    build: await mocks.readBuild(...args),
  }),
  writePlanVersion: mocks.writePlanVersion,
  undoPlan: mocks.undoPlan,
}));
vi.mock("@/features/places", () => ({
  getPlaces: mocks.getPlaces,
  listSights: mocks.listSights,
  listFoodNear: mocks.listFoodNear,
  // What is read ahead is what the lists answer. A test can say that the
  // places still have to be gathered.
  readCityPlaces: async (city: City, food: boolean, userId: string) => ({
    cityKey: cityKeyOf(city),
    food,
    places: await (food
      ? mocks.listFoodNear(city, null, userId)
      : mocks.listSights(city, userId)),
  }),
  placesFor: (
    read: { cityKey: string; food: boolean; places: PlaceDto[] },
    city: City,
    point: object | null,
  ) =>
    mocks.placesReady() &&
    read.cityKey === cityKeyOf(city) &&
    read.food === (point !== null)
      ? read.places
      : null,
  gatherSights: mocks.gatherSights,
  gatherFoodNear: vi.fn(),
  addOwnPlace: mocks.addOwnPlace,
  findPlacesByName: mocks.findPlacesByName,
  usesSamplePlaces: mocks.usesSamplePlaces,
  removeOwnPlace: mocks.removeOwnPlace,
}));
vi.mock("@/features/recommendations", async (actual) => ({
  ...(await actual<typeof import("@/features/recommendations")>()),
  recordPresented: mocks.recordPresented,
  readPresented: mocks.readPresented,
  readCardRecord: mocks.readCardRecord,
  readDiscards: mocks.readDiscards,
  recordCard: vi.fn(),
  recordDiscards: vi.fn(),
}));
vi.mock("@/features/memory", async (actual) => ({
  ...(await actual<typeof import("@/features/memory")>()),
  readTripTaste: mocks.readTripTaste,
  readProfile: mocks.readProfile,
}));
vi.mock("@/features/conversation", async (actual) => ({
  ...(await actual<typeof import("@/features/conversation")>()),
  appendMessages: mocks.appendMessages,
  recordWordings: mocks.recordWordings,
  readWordings: mocks.readWordings,
  wordingMode: mocks.wordingMode,
  modelCall: mocks.modelCall,
  readUsage: mocks.readUsage,
  addUsage: mocks.addUsage,
}));
vi.mock("./trip-action", () => ({
  runTripAction: mocks.runTripAction,
  Refusal: class {
    constructor(readonly message: string) {}
  },
}));

import {
  addTripPlace,
  findTripPlaces,
  loadPlan,
  removeTripPlace,
  runPlanAction,
  tripsAlsoHolding,
} from "./plan";
import { planChange, settleFactsChange } from "./facts-change";

const tokyo = {
  name: "Tokyo",
  region: null,
  country: "Japan",
  latitude: 35.68,
  longitude: 139.76,
  timeZone: "Asia/Tokyo",
};
const place = (id: string, kind: PlaceDto["kind"], name = id): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name,
  kind,
  cityKey: "tokyo|japan",
  latitude: 35.7,
  longitude: 139.77,
  address: null,
  openingHours: null,
  notable: false,
  serves: [],
  servesNot: [],
  originRef: null,
  tags: {},
  lastEditedAt: null,
  fetchedAt: null,
  hoursDoubt: null,
});
const sights = [
  place("s1", "temple", "Senso-ji"),
  place("s2", "museum", "Tokyo National Museum"),
  place("s3", "park", "Ueno Park"),
];
const food = [
  place("f1", "restaurant", "Soba House"),
  place("f2", "cafe", "Kissa Ko"),
];
const trip = (over: Partial<TripDetail> = {}) =>
  ({
    id: "trip-1",
    archived: false,
    planningMode: "GUIDED",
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
    },
    commitments: [],
    clashes: [],
    ...over,
  }) as TripDetail;
const state = (over: Partial<PlanState> = {}): PlanState => ({
  pace: "balanced",
  provisionalStart: null,
  picks: {},
  shelf: [],
  transferTimes: {},
  ...over,
});
const load = (slot?: string) => loadPlan("user-1", "trip-1", slot, false);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getTrip.mockResolvedValue(trip());
  mocks.readPlanState.mockResolvedValue({ state: state(), canUndo: false });
  mocks.readBuild.mockResolvedValue(null);
  mocks.getPlaces.mockResolvedValue([]);
  mocks.listSights.mockResolvedValue(sights);
  mocks.listFoodNear.mockResolvedValue(food);
  mocks.gatherSights.mockResolvedValue({ status: "ready" });
  mocks.placesReady.mockReturnValue(true);
  mocks.readDiscards.mockResolvedValue([]);
  mocks.readPresented.mockResolvedValue([]);
  mocks.readCardRecord.mockResolvedValue([]);
  mocks.listTrips.mockResolvedValue([]);
  mocks.wordingMode.mockReturnValue("off");
  mocks.readWordings.mockResolvedValue([]);
  mocks.readUsage.mockResolvedValue({ inputTokens: 0, outputTokens: 0 });
  mocks.aiShareLeft.mockResolvedValue(true);
  mocks.readTripTaste.mockResolvedValue({});
  mocks.readProfile.mockResolvedValue({ entries: [] });
  // Every card is shown for the first time.
  mocks.recordPresented.mockImplementation(
    async (_db, _trip, _slot, ids) => ids,
  );
});

describe("proposals in guided planning", () => {
  it("proposes for the first sight slot and saves the proposal to the conversation, naming its slot", async () => {
    const plan = await load();

    expect(plan?.proposal?.slotId).toBe("d1-morning");
    expect(plan?.proposal?.cards).toHaveLength(3);
    expect(plan?.holding).toBeNull();
    expect(mocks.appendMessages).toHaveBeenCalledTimes(1);
    const [, tripId, [message]] = mocks.appendMessages.mock.calls[0];
    expect(tripId).toBe("trip-1");
    expect(message).toMatchObject({
      from: "agent",
      body: { kind: "proposal", slotId: "d1-morning" },
    });
    expect(message.body.text).toMatch(
      /^For day 1, morning at \d\d:\d\d, I suggest one of these\.$/,
    );
    expect([...message.body.placeNames].sort()).toEqual([
      "Senso-ji",
      "Tokyo National Museum",
      "Ueno Park",
    ]);
    // It is recorded with the sentence it was made of.
    expect(message.sentences).toHaveLength(1);
    expect(message.sentences[0]).toMatchObject({ template: "proposal-offer" });
    expect(fillAll(message.sentences)).toBe(message.body.text);
  });

  it("ranks by the taste the traveller told, and the reason names it", async () => {
    mocks.readTripTaste.mockResolvedValue({
      interests: { values: ["museums"], source: "told" },
    });
    const [first, second] = (await load())!.proposal!.cards;
    expect(first.name).toBe("Tokyo National Museum");
    expect(first.reason).toContain(
      "You said you like museums and exhibitions.",
    );
    expect(second.reason).toContain("It is not one of the interests you named");
  });

  it("starts from the personal profile, and the reason names the trip the memory comes from", async () => {
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          id: "e1",
          topic: "interests",
          value: "museums",
          sureness: "think",
          source: { type: "trip", tripId: "t0", tripTitle: "Lisbon in spring" },
        },
      ],
    });
    const [first] = (await load())!.proposal!.cards;
    expect(first.name).toBe("Tokyo National Museum");
    expect(first.reason).toContain(
      "I remember from your trip “Lisbon in spring” that you like museums and exhibitions.",
    );
    // What is said for this trip wins over the memory.
    mocks.readTripTaste.mockResolvedValue({
      interests: { values: ["nature"], source: "told" },
    });
    const [now] = (await load())!.proposal!.cards;
    expect(now.name).toBe("Ueno Park");
    expect(now.reason).toContain("You said you like parks and nature.");
  });

  it("does not hold back meals from a traveller whose dietary rules are remembered", async () => {
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          id: "e2",
          topic: "dietary_rules",
          value: "vegetarian",
          sureness: "always",
          source: { type: "told" },
        },
      ],
    });
    const plan = await load("d1-lunch");
    expect(plan?.holding).toBeNull();
    expect(plan?.proposal?.cards[0].reason).toContain(
      "You eat vegetarian food",
    );
  });

  it("keeps the remembered hard limits on every meal: no conflicting place, and the rest marked", async () => {
    const limit = (topic: string, value: string) => ({
      id: `${topic}-${value}`,
      topic,
      value,
      sureness: "always",
      source: { type: "told" },
    });
    mocks.readProfile.mockResolvedValue({
      entries: [
        limit("dietary_rules", "vegetarian"),
        limit("allergies", "shellfish"),
      ],
    });
    mocks.listFoodNear.mockResolvedValue([
      { ...food[0], servesNot: ["vegetarian"] },
      { ...food[1], serves: ["vegetarian"] },
    ]);
    // The trip's own food answer cannot take a remembered rule away.
    mocks.readTripTaste.mockResolvedValue({
      food: { values: ["none"], source: "told" },
    });
    const cards = (await load("d1-lunch"))!.proposal!.cards;
    expect(cards.map((card) => card.name)).toEqual(["Kissa Ko"]);
    expect(cards[0].unconfirmed).toEqual(["shellfish allergy"]);
    expect(cards[0].reason).toContain(
      "The sample data says it serves vegetarian food",
    );
    expect(cards[0].essentials).toContain("not confirmed: shellfish allergy");
  });

  it("measures the first slot of a day, and the slot after a check-in, from the stay once its address is confirmed", async () => {
    const stay = {
      id: "s1",
      kind: "STAY",
      title: "Hotel Aurora",
      date: "2027-05-10",
      startTime: "15:00",
      endDate: "2027-05-12",
      endTime: null,
      reference: null,
      note: null,
      located: {
        latitude: 35.69,
        longitude: 139.7,
        ref: "way/1",
        address: "Hotel Aurora, Tokyo",
      },
      transport: null,
    };
    mocks.getTrip.mockResolvedValue(trip({ commitments: [stay] as never }));

    // Day 2 starts where the traveller slept.
    const morning = (await load("d2-morning"))!.proposal!.cards;
    expect(morning.every((card) => card.travel !== null)).toBe(true);

    // The late afternoon of day 1 follows the check-in.
    const after = (await load("d1-afternoon-2"))!.proposal!.cards;
    expect(after.every((card) => card.travel !== null)).toBe(true);

    // With no confirmed address there is nothing to measure from.
    mocks.getTrip.mockResolvedValue(
      trip({ commitments: [{ ...stay, located: null }] as never }),
    );
    const unknown = (await load("d2-morning"))!.proposal!.cards;
    expect(unknown.every((card) => card.travel === null)).toBe(true);
  });

  it("still measures the first slot from the stay when the day starts with a commitment with no time", async () => {
    const stay = {
      id: "stay",
      kind: "STAY",
      title: "Hotel Aurora",
      date: "2027-05-10",
      startTime: null,
      endDate: "2027-05-12",
      endTime: null,
      reference: null,
      note: null,
      located: {
        latitude: 35.69,
        longitude: 139.7,
        ref: "way/1",
        address: "Hotel Aurora, Tokyo",
      },
      transport: null,
    };
    const ticketNoTime = {
      ...stay,
      id: "train",
      kind: "TRANSPORT",
      title: "Train ticket, time to come",
      date: "2027-05-11",
      endDate: null,
      located: null,
    };
    mocks.getTrip.mockResolvedValue(
      trip({ commitments: [stay, ticketNoTime] as never }),
    );
    const plan = (await load("d2-morning"))!;
    expect(plan.view.days[1].entries[0]).toMatchObject({
      commitmentId: "train",
      start: null,
    });
    expect(plan.proposal!.cards.every((card) => card.travel !== null)).toBe(
      true,
    );
  });

  it("measures an open slot after the last place from that place, with no way back listed before it", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({
        commitments: [
          {
            id: "stay",
            kind: "STAY",
            title: "Hotel Aurora",
            date: "2027-05-10",
            startTime: null,
            endDate: "2027-05-12",
            endTime: null,
            reference: null,
            note: null,
            located: {
              latitude: 35.69,
              longitude: 139.7,
              ref: "way/1",
              address: "Hotel Aurora, Tokyo",
            },
            transport: null,
          },
        ] as never,
      }),
    );
    mocks.readPlanState.mockResolvedValue({
      state: state({ picks: { "d2-morning": { placeId: "s1", minutes: 60 } } }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([sights[0]]);
    const plan = (await load("d2-afternoon"))!;
    expect(plan.view.days[1].entries.map((e) => e.type).slice(0, 2)).toEqual([
      "place",
      "open",
    ]);
    expect(plan.view.days[1].returnNote).toBe(
      `The way back from ${sights[0].name} is not counted.`,
    );
    expect(plan.proposal!.cards.every((card) => card.travel !== null)).toBe(
      true,
    );
  });

  it("treats a sample address as no position once the sample places are off", async () => {
    const stay = {
      id: "s1",
      kind: "STAY",
      title: "Hotel Aurora",
      date: "2027-05-10",
      startTime: null,
      endDate: "2027-05-12",
      endTime: null,
      reference: null,
      note: null,
      located: {
        latitude: 35.69,
        longitude: 139.7,
        ref: "sample/centre",
        address: "Sample address, city centre",
      },
      transport: null,
    };
    mocks.getTrip.mockResolvedValue(trip({ commitments: [stay] as never }));
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d2-afternoon": { placeId: "s1", minutes: null } },
      }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([sights[0]]);
    const day2 = async (sampleMode: boolean) => {
      mocks.usesSamplePlaces.mockReturnValue(sampleMode);
      const plan = (await load("d2-morning"))!;
      return {
        cards: plan.proposal!.cards,
        day: plan.view.days[1],
      };
    };

    const off = await day2(false);
    expect(off.cards.every((card) => card.travel === null)).toBe(true);
    expect(off.day.entries.find((e) => e.type === "place")).toMatchObject({
      travelIn: null,
    });
    expect(off.day.stayNote).toBe(
      "Travel from where you stay is not counted. Add its address.",
    );

    const on = await day2(true);
    expect(on.cards.every((card) => card.travel !== null)).toBe(true);
    expect(on.day.entries.find((e) => e.type === "place")).toMatchObject({
      travelIn: { means: "transit" },
    });
    expect(on.day.stayNote).toBeNull();
  });

  it("does not save the same proposal twice", async () => {
    mocks.recordPresented.mockResolvedValue([]);
    expect((await load())?.proposal?.cards).toHaveLength(3);
    expect(mocks.appendMessages).not.toHaveBeenCalled();
  });

  it("holds back a meal until the food question is answered or skipped, and says so", async () => {
    const plan = await load("d1-lunch");
    expect(plan).toMatchObject({
      proposal: null,
      holding: "food",
      shelfOffer: null,
    });
    expect(mocks.listFoodNear).not.toHaveBeenCalled();
    expect(mocks.recordPresented).not.toHaveBeenCalled();
    expect(mocks.appendMessages).not.toHaveBeenCalled();
  });

  it("proposes the meal once food is answered, or skipped with its default", async () => {
    for (const answer of [
      { values: ["vegetarian"], source: "told" },
      { values: ["none"], source: "default" },
    ]) {
      mocks.readTripTaste.mockResolvedValue({ food: answer });
      const plan = await load("d1-lunch");
      expect(plan?.holding).toBeNull();
      expect(plan?.proposal?.slotId).toBe("d1-lunch");
      expect(plan?.proposal?.cards.map((card) => card.name).sort()).toEqual([
        "Kissa Ko",
        "Soba House",
      ]);
    }
    expect(mocks.appendMessages.mock.calls[0][2][0].body.text).toMatch(
      /^For day 1, lunch at \d\d:\d\d, I suggest one of these\.$/,
    );
  });

  it("holds back when only meals are left to fill", async () => {
    // Every sight slot of the trip is filled.
    const days = (await load())!.view.days;
    const picks = Object.fromEntries(
      days.flatMap((day) =>
        day.entries.flatMap((entry) =>
          entry.type === "open" &&
          entry.kind !== "lunch" &&
          entry.kind !== "dinner"
            ? [[entry.slotId, { placeId: "s1", minutes: null }]]
            : [],
        ),
      ),
    );
    mocks.readPlanState.mockResolvedValue({
      state: state({ picks }),
      canUndo: true,
    });
    mocks.getPlaces.mockResolvedValue([sights[0]]);
    expect(await load()).toMatchObject({ proposal: null, holding: "food" });
  });
});

/** A model that rewords every sentence by `version`. */
const rewords = (version: (text: string) => string) =>
  vi.fn(async (request: { messages: { content: string }[] }) => {
    const { texts } = JSON.parse(request.messages[0].content) as {
      texts: string[][];
    };
    return {
      stop_reason: "end_turn",
      content: [
        {
          type: "text",
          text: JSON.stringify({
            versions: texts.map((text) => text.map(version)),
          }),
        },
      ],
      usage: { input_tokens: 400, output_tokens: 40 },
    };
  });

describe("the proposal's message, worded", () => {
  const shown = () => mocks.appendMessages.mock.calls[0][2][0];

  it("is the template with wording off", async () => {
    await load();
    expect(shown().body.text).toMatch(
      /^For day 1, morning at \d\d:\d\d, I suggest one of these\.$/,
    );
    expect(shown().wording).toEqual({ fallback: "off" });
    expect(mocks.modelCall).not.toHaveBeenCalled();
  });

  it("shows an accepted version and records the model", async () => {
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(
      // "pick" is no listed synonym of "suggest"; "recommend" is.
      rewords((text) => text.replace("I suggest", "I would recommend")),
    );
    await load();
    expect(shown().body.text).toMatch(/I would recommend one of these\.$/);
    expect(shown().wording).toMatchObject({ model: expect.any(String) });
    // The record keeps the template, so the shown words can be checked.
    expect(fillAll(shown().sentences)).toMatch(/I suggest one of these\.$/);
  });

  it("shows the template when the version adds a number", async () => {
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(
      rewords((text) => text.replace("I suggest", "I suggest 3 of")),
    );
    await load();
    expect(shown().body.text).toMatch(/I suggest one of these\.$/);
    expect(shown().wording).toMatchObject({
      fallback: "digit",
      inputTokens: expect.any(Number),
      outputTokens: expect.any(Number),
    });
  });

  it("is not worded again on a read that proposes nothing new", async () => {
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(rewords((text) => text));
    mocks.recordPresented.mockResolvedValue([]);
    await load();
    expect(mocks.appendMessages).not.toHaveBeenCalled();
  });
});

describe("the report of a build, worded on read", () => {
  const built = () => {
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d1-morning": { placeId: "s1", minutes: null } },
      }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([sights[0]]);
    mocks.readBuild.mockResolvedValue({
      nextDay: 2,
      built: { "d1-morning": "s1" },
      close: [],
      empty: [],
      unreachable: false,
    });
  };
  const rows = () => mocks.recordWordings.mock.calls.flatMap(([, , r]) => r);

  it("is the template with wording off, and recorded as one", async () => {
    built();
    const plan = await load();
    expect(plan?.build?.built).toContain("I chose 1 place to see.");
    expect(
      rows().find((row) => row.subject.startsWith("report:")),
    ).toMatchObject({ wordedBy: "template", fallback: "off" });
  });

  it("shows an accepted version and records it as the model's", async () => {
    built();
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(
      rewords((text) => text.replace("I chose", "I picked")),
    );
    const plan = await load();
    expect(plan?.build?.built).toContain("I picked 1 place to see.");
    const recorded = rows().find(
      (row) => row.subject === "report:2" && row.wordedBy === "model",
    );
    expect(recorded?.shown).toMatch(/^I picked 1 place to see\.$/);
    expect(fillAll(recorded?.sentences)).toBe("I chose 1 place to see.");
  });

  it("shows the template when the version adds a claim", async () => {
    built();
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(
      rewords((text) => text.replace("I chose", "I chose the best")),
    );
    const plan = await load();
    expect(plan?.build?.built).toContain("I chose 1 place to see.");
    expect(
      rows().find(
        (row) => row.subject === "report:2" && row.fallback === "claim",
      ),
    ).toBeDefined();
  });

  it("is never worded by a read that shows no reasons", async () => {
    built();
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(rewords((text) => text));
    mocks.findPlacesByName.mockResolvedValue({ status: "ok", places: [] });
    await findTripPlaces("user-1", "trip-1", "d1-morning", "senso");
    expect(mocks.modelCall).not.toHaveBeenCalled();
  });
});

describe("the record of a card's reason", () => {
  it("is the shown text, with its sentences, and is the same on the next read", async () => {
    const first = await load();
    const rows = () => mocks.recordWordings.mock.calls.flatMap(([, , r]) => r);
    const proposed = rows().filter((row) =>
      row.subject.startsWith("card:d1-morning:"),
    );
    expect(proposed).toHaveLength(3);
    for (const card of first?.proposal?.cards ?? []) {
      const row = proposed.find((r) => r.subject.endsWith(`:${card.placeId}`));
      expect(row).toMatchObject({
        shown: card.reason,
        wordedBy: "template",
        fallback: "off",
      });
      expect(row.sentences.length).toBeGreaterThan(0);
    }
    const again = await load();
    const keys = (rs: typeof proposed) =>
      rs.map((r) => `${r.subject}|${r.factsKey}`).sort();
    // The same facts give the same key, so the store writes nothing new.
    expect(keys(rows().slice(-proposed.length))).toEqual(keys(proposed));
    expect(again?.proposal?.cards.map((c) => c.reason)).toEqual(
      first?.proposal?.cards.map((c) => c.reason),
    );
    expect(first?.proposal).not.toHaveProperty("sentences");
  });
});

describe("a repeat of a read", () => {
  it("writes nothing: its words and its cards are on record", async () => {
    await load();
    const rows = mocks.recordWordings.mock.calls.flatMap(([, , r]) => r);
    mocks.readWordings.mockResolvedValue(rows);
    mocks.readPresented.mockResolvedValue(sights.map(({ id }) => id));
    mocks.recordWordings.mockClear();
    mocks.recordPresented.mockClear();
    await load();
    expect(mocks.recordWordings.mock.calls.flatMap(([, , r]) => r)).toEqual([]);
    expect(mocks.recordPresented.mock.calls.flatMap((call) => call[3])).toEqual(
      [],
    );
  });

  it("still records the cards of a slot that opens because its place is gone", async () => {
    // Day 1's morning looks filled, so the slot after it is the likely focus
    // and the one whose records are read. Its place no longer exists.
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d1-morning": { placeId: "gone", minutes: null } },
      }),
      canUndo: true,
    });
    mocks.readPresented.mockImplementation(async (_db, _trip, slot) =>
      slot === "d1-morning" ? [] : sights.map(({ id }) => id),
    );
    const plan = await load();
    expect(plan?.proposal?.slotId).toBe("d1-morning");
    expect(mocks.recordPresented.mock.calls[0][3]).toHaveLength(3);
  });
});

describe("what a proposal puts on record", () => {
  it("is never the cards as shown when their words fail, or the next read would bring no message", async () => {
    mocks.recordWordings.mockImplementation(async (_db, _trip, rows) => {
      if (rows.length > 0) throw new Error("database down");
    });
    await expect(load()).rejects.toThrow("database down");
    expect(mocks.recordPresented).not.toHaveBeenCalled();

    mocks.recordWordings.mockResolvedValue(undefined);
    await load();
    expect(mocks.appendMessages).toHaveBeenCalledTimes(1);
  });

  it("is not paid for twice when another read words the cards while this one gathers", async () => {
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(rewords((text) => text));
    await loadPlan("user-1", "trip-1", undefined, true);
    expect(mocks.modelCall).toHaveBeenCalled();
    const rows = mocks.recordWordings.mock.calls.flatMap(([, , r]) => r);

    mocks.modelCall.mockClear();
    mocks.placesReady.mockReturnValue(false);
    mocks.gatherSights.mockImplementation(async () => {
      mocks.readWordings.mockResolvedValue(rows);
      return { status: "ready" };
    });
    mocks.recordPresented.mockResolvedValue([]);
    await loadPlan("user-1", "trip-1", undefined, true);
    expect(mocks.gatherSights).toHaveBeenCalledTimes(1);
    expect(mocks.modelCall).not.toHaveBeenCalled();
  });
});

describe("the facts of a reason that rest on the profile", () => {
  it("cite the entry's id, read through to the record", async () => {
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          id: "entry-9",
          topic: "interests",
          value: "museums",
          sureness: "always",
          source: { type: "told" },
        },
      ],
    });
    await load();
    const refs = mocks.recordWordings.mock.calls
      .flatMap(([, , rows]) => rows)
      .flatMap((row) => row.sentences)
      .flatMap((sentence) => sentence.facts)
      .flatMap((fact) =>
        fact.source.type === "traveller" ? [fact.source.ref] : [],
      );
    expect(refs).toContain("profile:entry-9");
  });
});

describe("proposals outside guided planning", () => {
  it("never wait for the food question and are not written to a conversation", async () => {
    mocks.getTrip.mockResolvedValue(trip({ planningMode: "QUICK" }));
    const plan = await load("d1-lunch");
    expect(plan?.holding).toBeNull();
    expect(plan?.proposal?.slotId).toBe("d1-lunch");
    expect(mocks.appendMessages).not.toHaveBeenCalled();
  });

  it("are not made for an archived trip", async () => {
    mocks.getTrip.mockResolvedValue(trip({ archived: true }));
    expect(await load()).toMatchObject({
      proposal: null,
      holding: null,
      shelfOffer: null,
    });
    expect(mocks.recordPresented).not.toHaveBeenCalled();
  });
});

describe("a finished build with a slot still open", () => {
  beforeEach(() => {
    mocks.readBuild.mockResolvedValue({
      nextDay: 99,
      built: {},
      close: [],
      empty: [],
      unreachable: false,
    });
  });

  it("has no cards made, recorded or announced that nobody asked for (TB-CRD-12)", async () => {
    expect(await load()).toMatchObject({ proposal: null, holding: null });
    expect(await load("d9-nowhere")).toMatchObject({ proposal: null });
    expect(mocks.recordPresented).not.toHaveBeenCalled();
    expect(mocks.appendMessages).not.toHaveBeenCalled();
    expect(mocks.gatherSights).not.toHaveBeenCalled();
  });

  it("has them for a slot that is named", async () => {
    expect((await load("d1-morning"))?.proposal?.slotId).toBe("d1-morning");
  });
});

describe("the agent's offer of a saved place", () => {
  const shelved = place("s9", "viewpoint", "Tokyo Skytree");
  beforeEach(() => {
    mocks.readPlanState.mockResolvedValue({
      state: state({ shelf: [{ placeId: "s9", reason: null }] }),
      canUndo: true,
    });
    mocks.getPlaces.mockResolvedValue([shelved]);
  });

  it("names a shelved place that fits the open slot in focus", async () => {
    expect((await load())?.shelfOffer).toEqual({
      placeId: "s9",
      name: "Tokyo Skytree",
      slotId: "d1-morning",
    });
  });

  it("offers nothing for a slot the place does not suit, or one in another city", async () => {
    mocks.readTripTaste.mockResolvedValue({
      food: { values: ["none"], source: "told" },
    });
    expect((await load("d1-lunch"))?.shelfOffer).toBeNull();
    mocks.getPlaces.mockResolvedValue([{ ...shelved, cityKey: "kyoto|japan" }]);
    expect((await load())?.shelfOffer).toBeNull();
  });
});

describe("the shape of the day in a plan", () => {
  const firstStart = async () => {
    const plan = await load();
    const entry = plan?.view.days[0].entries.find(
      (item) => item.type === "open",
    );
    return entry?.type === "open" ? entry.start : null;
  };
  const remembered = (value: string) => ({
    entries: [
      {
        topic: "day_shape",
        value,
        sureness: "always",
        source: { type: "told" },
      },
    ],
  });

  it("moves the day an hour earlier for a traveller who likes early starts, and later for late nights", async () => {
    const usual = await firstStart();
    mocks.readProfile.mockResolvedValue(remembered("early"));
    const early = await firstStart();
    mocks.readProfile.mockResolvedValue(remembered("late"));
    const late = await firstStart();
    const hour = (clock: string | null) => Number(clock?.slice(0, 2));
    expect(hour(early)).toBe(hour(usual) - 1);
    expect(hour(late)).toBe(hour(usual) + 1);
  });

  it("goes by what was said for this trip where it differs from the profile", async () => {
    const usual = await firstStart();
    mocks.readProfile.mockResolvedValue(remembered("early"));
    mocks.readTripTaste.mockResolvedValue({
      day_shape: { values: ["neither"], source: "told" },
    });
    expect(await firstStart()).toBe(usual);
  });

  it("lays out a change to the plan from the same shifted day", async () => {
    mocks.readProfile.mockResolvedValue(remembered("early"));
    await answerPace("packed");
    // A packed day for an early riser has its first slot at eight.
    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
    const plan = await load();
    expect(
      plan?.view.days[0].entries.some((item) => item.type === "open"),
    ).toBe(true);
  });
});

describe("the pace a new plan starts at", () => {
  const pace = (value: string) => ({
    entries: [
      { topic: "pace", value, sureness: "always", source: { type: "told" } },
    ],
  });
  const sightsADay = async () => {
    const plan = await load();
    return {
      pace: plan?.view.pace,
      sights: plan?.view.days[1].entries.filter(
        (entry) =>
          entry.type === "open" &&
          entry.kind !== "lunch" &&
          entry.kind !== "dinner",
      ).length,
    };
  };

  it("is the remembered pace while nobody has changed the plan", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: false,
      fresh: true,
    });
    expect(await sightsADay()).toEqual({ pace: "balanced", sights: 3 });
    mocks.readProfile.mockResolvedValue(pace("relaxed"));
    expect(await sightsADay()).toEqual({ pace: "relaxed", sights: 2 });
    mocks.readProfile.mockResolvedValue(pace("packed"));
    expect(await sightsADay()).toEqual({ pace: "packed", sights: 4 });
  });

  it("is this trip's own answer where it differs from the profile", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: false,
      fresh: true,
    });
    mocks.readProfile.mockResolvedValue(pace("relaxed"));
    mocks.readTripTaste.mockResolvedValue({
      pace: { values: ["packed"], source: "told" },
    });
    expect((await sightsADay()).pace).toBe("packed");
  });

  it("gives way to the plan's own pace once the plan has been changed", async () => {
    mocks.readProfile.mockResolvedValue(pace("relaxed"));
    mocks.readPlanState.mockResolvedValue({
      state: state({ pace: "balanced" }),
      canUndo: true,
      fresh: false,
    });
    expect((await sightsADay()).pace).toBe("balanced");
  });

  it("writes no plan version when the pace answered is the one the plan already starts at", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: false,
      fresh: true,
    });
    mocks.readProfile.mockResolvedValue(pace("relaxed"));
    await answerPace("relaxed");
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
    await answerPace("packed");
    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
  });
});

/** The pace answer in conversation: planned, then settled, as a facts save is. */
async function answerPace(pace: "relaxed" | "balanced" | "packed") {
  const tx = { name: "tx" } as never;
  const planned = await planChange(tx, "user-1", trip(), { pace });
  return planned ? settleFactsChange(tx, trip(), planned) : [];
}

describe("a trip deleted while its plan is read", () => {
  it("answers as a trip that does not exist, not as a failure", async () => {
    // The cards shown are recorded against the trip, which is gone by then.
    mocks.recordPresented.mockRejectedValue(new Error("foreign key"));
    mocks.getTrip.mockResolvedValueOnce(trip()).mockResolvedValueOnce(null);
    expect(await load()).toBeNull();
  });

  it("still fails when the trip is there and something else went wrong", async () => {
    mocks.recordPresented.mockRejectedValue(new Error("database down"));
    await expect(load()).rejects.toThrow("database down");
  });
});

describe("cards that would break a rule of the plan", () => {
  it("are not offered: a lunch that would run into something decided gives way to one that fits", async () => {
    // Meals are proposed once the food question is answered.
    mocks.readTripTaste.mockResolvedValue({
      food: { values: ["none"], source: "told" },
    });
    // Without anything decided, both places to eat are offered.
    expect(
      (await load("d1-lunch"))?.proposal?.cards.map((card) => card.name).sort(),
    ).toEqual(["Kissa Ko", "Soba House"]);
    // A lunch from 12:30 takes until 13:45; this is decided from 13:30.
    mocks.getTrip.mockResolvedValue(
      trip({
        commitments: [
          {
            id: "c-1",
            kind: "RESERVATION",
            title: "teamLab Planets",
            date: "2027-05-10",
            startTime: "13:30",
            endDate: null,
            endTime: "15:00",
            reference: null,
            note: null,
            located: null,
            transport: null,
          },
        ],
      }),
    );
    const plan = await load("d1-lunch");
    const lunch = plan?.view.days[0].entries.find(
      (entry) => entry.type === "open" && entry.kind === "lunch",
    );
    // The slot is there. The restaurant's 75 minutes would overlap what is
    // decided; the cafe's shorter stop fits before it, so only it is offered.
    expect(lunch).toBeDefined();
    expect(plan?.proposal?.cards.map((card) => card.name)).toEqual([
      "Kissa Ko",
    ]);
    expect(plan?.proposal?.short).toBe(true);
    // The other days' lunches are untouched.
    expect((await load("d2-lunch"))?.proposal?.cards.length).toBeGreaterThan(0);
  });
});

describe("a card that breaks a rule its slot did not", () => {
  const booking = (startTime: string, endTime: string) => ({
    id: "c-1",
    kind: "RESERVATION",
    title: "Tea ceremony",
    date: "2027-05-10",
    startTime,
    endDate: null,
    endTime,
    reference: null,
    note: null,
    located: null,
    transport: null,
  });

  it("is refused when it trades one broken rule for another, however many there are", async () => {
    // A 240-minute morning leaves no time for lunch before 14:00. Any lunch
    // picked now runs into the tea ceremony instead: one flag for another.
    mocks.getTrip.mockResolvedValue(
      trip({ commitments: [booking("14:00", "15:00")] as never }),
    );
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d1-morning": { placeId: "s2", minutes: 240 } },
      }),
      canUndo: true,
    });
    mocks.getPlaces.mockResolvedValue(sights);
    mocks.readTripTaste.mockResolvedValue({
      food: { values: ["none"], source: "told" },
    });
    const plan = await load("d1-lunch");
    const morning = plan?.view.days[0].entries.find(
      (entry) => entry.type === "place" && entry.slotId === "d1-morning",
    );
    expect(morning?.type === "place" && morning.flags).toContainEqual(
      expect.objectContaining({
        rule: "day",
        message: "Leaves no time for lunch before 14:00.",
      }),
    );
    expect(plan?.proposal?.cards).toEqual([]);
  });

  it("is refused when it leaves no time for the open slot after it", async () => {
    // A two-hour museum from 14:00 leaves no hour for the second afternoon
    // before 17:00; the shorter places do.
    mocks.getTrip.mockResolvedValue(
      trip({ commitments: [booking("17:00", "18:00")] as never }),
    );
    const names = (await load("d1-afternoon"))?.proposal?.cards.map(
      (card) => card.name,
    );
    expect(names?.length).toBeGreaterThan(0);
    expect(names).not.toContain("Tokyo National Museum");
  });
});

describe("a place the traveller has already decided", () => {
  it("is not offered again as a card, whatever the case of its name", async () => {
    const names = async () =>
      (await load("d1-morning"))?.proposal?.cards.map((card) => card.name);
    expect(await names()).toContain("Senso-ji");
    mocks.getTrip.mockResolvedValue(
      trip({
        commitments: [
          {
            id: "c-1",
            kind: "RESERVATION",
            title: " senso-JI",
            date: "2027-05-11",
            startTime: "15:00",
            endDate: null,
            endTime: "16:00",
            reference: null,
            note: null,
            located: null,
            transport: null,
          },
        ],
      }),
    );
    const offered = await names();
    expect(offered).not.toContain("Senso-ji");
    expect(offered?.length).toBeGreaterThan(0);
  });
});

describe("a breakfast place on another day", () => {
  const picked = (id: string) => ({ placeId: id, minutes: null });
  const names = async (slot: string) =>
    (await load(slot))?.proposal?.cards.map((card) => card.name) ?? [];
  const pickedAt = (slot: string) => {
    mocks.readTripTaste.mockResolvedValue({
      breakfast: { values: ["suggest"], source: "told" },
      food: { values: [], source: "told" },
    });
    mocks.readPlanState.mockResolvedValue({
      state: state({ picks: { [slot]: picked("f2") } }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([food[1]]);
  };

  it("is offered again for another day's breakfast, never for the same day or another meal", async () => {
    pickedAt("d1-breakfast");
    expect(await names("d2-breakfast")).toContain("Kissa Ko");
    expect(await names("d2-lunch")).not.toContain("Kissa Ko");
    expect(await names("d1-lunch")).not.toContain("Kissa Ko");
  });

  it("is not offered for breakfast when it is a lunch place", async () => {
    pickedAt("d1-lunch");
    expect(await names("d2-breakfast")).not.toContain("Kissa Ko");
  });
});

describe("what the plan says of its chosen places", () => {
  const picked = (id: string) => ({ placeId: id, minutes: null });
  const withPick = () => {
    mocks.readPlanState.mockResolvedValue({
      state: state({ picks: { "d1-morning": picked("s1") } }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([sights[0]]);
  };

  const builtAt = (slotId: string) =>
    mocks.readBuild.mockResolvedValue({
      nextDay: 2,
      built: { [slotId]: "s1" },
      close: [],
      empty: [],
      unreachable: false,
    });
  /** What happened to Senso-ji's card, ten minutes apart. */
  const happened = (...events: [string, string][]) =>
    mocks.readCardRecord.mockResolvedValue(
      events.map(([action, slotId], i) => ({
        placeId: "s1",
        slotId,
        action,
        createdAt: new Date(Date.UTC(2027, 0, 1, 9, i * 10)),
      })),
    );
  const said = async () => (await load())?.chosen.s1.reason;

  it("says who chose a place, as the record has it (TB-RSN-05)", async () => {
    withPick();
    happened(["PRESENTED", "search"], ["PICKED", "d1-morning"]);
    expect(await said()).toBe("You chose this for day 1.");
    happened(["PRESENTED", "d1-morning"], ["PICKED", "d1-morning"]);
    expect(await said()).toBe("I suggested this and you picked it for day 1.");
    // No record of how it came into the plan: nothing is claimed.
    happened();
    expect(await said()).toBe("This is in your plan for day 1.");
    builtAt("d1-morning");
    expect(await said()).toBe("I chose this for day 1.");
    // The traveller moved it: their day, and still not their choice of place.
    builtAt("d1-afternoon");
    expect(await said()).toBe("I chose this place, and you put it on day 1.");
    expect(mocks.readCardRecord).toHaveBeenCalledWith(
      expect.anything(),
      "trip-1",
      ["s1"],
    );
  });

  it("says for each day who chose a place found first and suggested later (#106, 1)", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d2-breakfast": picked("f2"), "d3-breakfast": picked("f2") },
      }),
      canUndo: false,
    });
    mocks.readTripTaste.mockResolvedValue({
      breakfast: { values: ["suggest"], source: "told" },
    });
    mocks.getPlaces.mockResolvedValue([food[1]]);
    happened(
      ["PRESENTED", "search"],
      ["PICKED", "d2-breakfast"],
      ["PRESENTED", "d3-breakfast"],
      ["PICKED", "d3-breakfast"],
    );
    const events = (await mocks.readCardRecord()) as { placeId: string }[];
    mocks.readCardRecord.mockResolvedValue(
      events.map((event) => ({ ...event, placeId: "f2" })),
    );
    expect((await load())?.chosen.f2.reason).toBe(
      "I suggested this and you picked it for day 3. You chose this for day 2.",
    );
  });

  it("does not credit an undone build with the traveller's own find (#106, 4)", async () => {
    withPick();
    builtAt("d2-morning");
    happened(
      ["PRESENTED", "build:d2-morning"],
      ["PRESENTED", "search"],
      ["PICKED", "d1-morning"],
    );
    expect(await said()).toBe("This is in your plan for day 1.");
  });

  it("does not record proposals as shown while it looks for a place by name", async () => {
    mocks.findPlacesByName.mockResolvedValue({
      status: "ok",
      places: [sights[0]],
    });
    await findTripPlaces("user-1", "trip-1", "d1-morning", "senso");
    expect(mocks.recordPresented.mock.calls.map((call) => call[2])).toEqual([
      "search",
    ]);
  });

  it("knows a place added by hand", async () => {
    withPick();
    mocks.getPlaces.mockResolvedValue([{ ...sights[0], origin: "USER" }]);
    happened(["PICKED", "d1-morning"]);
    expect(await said()).toBe("You chose this for day 1.");
  });

  it("never sends who chose a place to the model, which could turn I and you around", async () => {
    withPick();
    happened(["PRESENTED", "d1-morning"], ["PICKED", "d1-morning"]);
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(vi.fn().mockRejectedValue(new Error()));
    expect(await said()).toBe("I suggested this and you picked it for day 1.");
    const row = mocks.recordWordings.mock.calls
      .flatMap(([, , r]) => r)
      .find((r) => r.subject === "card:d1-morning:s1");
    expect(row).toMatchObject({ wordedBy: "template", fallback: "fixed" });
  });

  it("records a place the traveller searched for, and shows it even when that fails", async () => {
    mocks.findPlacesByName.mockResolvedValue({
      status: "ok",
      places: [sights[0]],
    });
    const find = () =>
      findTripPlaces("user-1", "trip-1", "d1-morning", "senso");
    await find();
    expect(mocks.recordPresented).toHaveBeenLastCalledWith(
      expect.anything(),
      "trip-1",
      "search",
      ["s1"],
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.recordPresented.mockImplementation(async (_db, _trip, slot, ids) => {
      if (slot === "search") throw new Error("down");
      return ids;
    });
    expect(await find()).toMatchObject({
      status: "ok",
      cards: [{ placeId: "s1" }],
    });
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it("says who chose a place chosen on two days, for each day, and drops a leg the days do not share", async () => {
    // The build chose Senso-ji for day 1's afternoon, after Ueno Park; the
    // traveller chose it again to start day 2.
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: {
          "d1-morning": picked("s3"),
          "d1-afternoon": picked("s1"),
          "d2-morning": picked("s1"),
        },
      }),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue([sights[0], sights[2]]);
    mocks.readBuild.mockResolvedValue({
      nextDay: 3,
      built: { "d1-afternoon": "s1" },
      close: [],
      empty: [],
      unreachable: false,
    });
    happened(["PRESENTED", "d2-morning"], ["PICKED", "d2-morning"]);
    const plan = await load();
    const rows = plan!.view.days.flatMap((day) =>
      day.entries.filter(
        (entry) => entry.type === "place" && entry.placeId === "s1",
      ),
    );
    expect(rows.map((row) => row.type === "place" && !!row.travelIn)).toEqual([
      true,
      false,
    ]);
    expect(plan?.chosen.s1.reason).toBe(
      "I chose this for day 1. I suggested this and you picked it for day 2.",
    );
    expect(plan?.chosen.s1.travel).toBeNull();
    expect(plan?.chosen.s1.essentials).not.toMatch(/min/);
  });

  it("times travel from the stop before, and not from a place before a booking", async () => {
    withPick();
    const slot = "d1-afternoon";
    expect((await load(slot))?.proposal?.cards[0].travel).not.toBeNull();
    mocks.getTrip.mockResolvedValue(
      trip({
        commitments: [
          {
            id: "c-1",
            kind: "RESERVATION",
            title: "teamLab Planets",
            date: "2027-05-10",
            startTime: "13:00",
            endDate: null,
            endTime: "14:00",
            reference: null,
            note: null,
            located: null,
            transport: null,
          },
        ],
      }),
    );
    const plan = await load(slot);
    expect(plan?.proposal?.slotId).toBe(slot);
    expect(plan?.proposal?.cards[0].travel).toBeNull();
    expect(plan?.proposal?.cards[0].reason).toMatch(/^It fits your afternoon/);
  });
});

describe("a place to eat against the traveller's rules (TB-MEM-05, TB-TRU-05)", () => {
  const limit = (topic: string, value: string) => ({
    id: `${topic}-${value}`,
    topic,
    value,
    sureness: "always",
    source: { type: "told" },
  });
  const rules = (...entries: ReturnType<typeof limit>[]) =>
    mocks.readProfile.mockResolvedValue({ entries });
  const shellfish = limit("allergies", "shellfish");
  const vegetarian = limit("dietary_rules", "vegetarian");
  const ALLERGY =
    "You have a shellfish allergy, and place data cannot tell whether a place is safe for it, so check with the venue.";
  const pick = (placeId: string) => ({ placeId, minutes: null });
  const planWith = (over: Partial<PlanState>, places: PlaceDto[]) => {
    mocks.readPlanState.mockResolvedValue({
      state: state(over),
      canUndo: false,
    });
    mocks.getPlaces.mockResolvedValue(places);
  };
  const find = async (place: PlaceDto) => {
    mocks.findPlacesByName.mockResolvedValue({ status: "ok", places: [place] });
    const result = await findTripPlaces("user-1", "trip-1", "d1-lunch", "soba");
    if (result.status !== "ok") throw new Error(result.status);
    return result.cards[0];
  };

  it("marks a place found by name, and says to check with the venue", async () => {
    rules(shellfish);
    const card = await find(food[0]);
    expect(card.essentials).toBe(
      "Restaurant · not confirmed: shellfish allergy",
    );
    expect(card.unconfirmed).toEqual(["shellfish allergy"]);
    expect(card.ruleNote).toBe(ALLERGY);
  });

  it("marks a place on the shelf", async () => {
    rules(shellfish);
    planWith({ shelf: [{ placeId: "f1", reason: null }] }, [food[0]]);
    const card = (await load())!.chosen.f1;
    expect(card.unconfirmed).toEqual(["shellfish allergy"]);
    expect(card.reason).toBe(`You saved this for later. ${ALLERGY}`);
  });

  it("marks a place already in the plan, by the rules as they are at each read", async () => {
    planWith({ picks: { "d1-lunch": pick("f1") } }, [food[0]]);
    const before = (await load())!.chosen.f1;
    expect(before.unconfirmed).toBeUndefined();
    expect(before.reason).toBe("This is in your plan for day 1.");

    rules(shellfish);
    // A rule given for this trip alone counts as well.
    mocks.readTripTaste.mockResolvedValue({
      food: { values: ["vegan"], source: "told" },
    });
    const card = (await load())!.chosen.f1;
    expect(card.unconfirmed).toEqual(["vegan", "shellfish allergy"]);
    expect(card.essentials).toContain(
      "not confirmed: vegan, shellfish allergy",
    );
    expect(card.reason).toBe(
      "This is in your plan for day 1. You eat vegan food and have a shellfish allergy, and the place data confirms neither, so check with the venue.",
    );
    // Worked out at each read, never kept: only who chose it is on record.
    const kept = mocks.recordWordings.mock.calls
      .flatMap(([, , rows]) => rows)
      .filter((row) => row.subject === "card:d1-lunch:f1");
    expect(kept.length).toBeGreaterThan(0);
    for (const row of kept) {
      expect(JSON.stringify(row)).not.toMatch(/shellfish|vegan/);
    }

    rules();
    mocks.readTripTaste.mockResolvedValue({});
    expect((await load())!.chosen.f1.unconfirmed).toBeUndefined();
  });

  it("has no mark when the listing confirms the rule, and still names it", async () => {
    rules(vegetarian);
    const green = { ...food[0], serves: ["vegetarian"] };
    planWith({ picks: { "d1-lunch": pick("f1") } }, [green]);
    for (const card of [(await load())!.chosen.f1, await find(green)]) {
      expect(card.unconfirmed).toBeUndefined();
      expect(card.essentials).not.toContain("not confirmed");
      expect(card.ruleNote).toBe(
        "You eat vegetarian food, and the sample data says it serves it.",
      );
      expect(card.reason).toContain(card.ruleNote);
    }
  });

  it("says nothing of food on a place that is not for eating", async () => {
    rules(vegetarian, shellfish);
    planWith({ picks: { "d1-morning": pick("s1") } }, [sights[0]]);
    for (const card of [(await load())!.chosen.s1, await find(sights[0])]) {
      expect(card.unconfirmed).toBeUndefined();
      expect(card.ruleNote).toBeUndefined();
      expect(card.reason).not.toMatch(/vegetarian|allergy/);
    }
  });

  it("marks a market that stands in a meal slot, is found or is on the shelf, and not one among the sights", async () => {
    rules(shellfish);
    const market = place("m1", "market", "Nishiki Market");
    planWith({ picks: { "d1-lunch": pick("m1") } }, [market]);
    const lunch = (await load())!.chosen.m1;
    expect(lunch.unconfirmed).toEqual(["shellfish allergy"]);
    expect(lunch.reason).toBe(`This is in your plan for day 1. ${ALLERGY}`);
    expect((await find(market)).unconfirmed).toEqual(["shellfish allergy"]);
    planWith({ shelf: [{ placeId: "m1", reason: null }] }, [market]);
    expect((await load())!.chosen.m1.unconfirmed).toEqual([
      "shellfish allergy",
    ]);

    planWith({ picks: { "d1-morning": pick("m1") } }, [market]);
    expect((await load())!.chosen.m1.unconfirmed).toBeUndefined();
  });

  it("never offers a shelved place whose listing breaks a rule for a meal", async () => {
    rules(vegetarian);
    const shelf = [
      { placeId: "f1", reason: null },
      { placeId: "f2", reason: null },
    ];
    const grill = { ...food[0], servesNot: ["vegetarian"] };
    planWith({ shelf: shelf.slice(0, 1) }, [grill]);
    expect((await load("d1-lunch"))!.shelfOffer).toBeNull();
    // No vegetarian food is no vegan food either.
    rules(limit("dietary_rules", "vegan"));
    expect((await load("d1-lunch"))!.shelfOffer).toBeNull();
    rules(vegetarian);
    // The next one that fits is offered instead.
    planWith({ shelf }, [grill, food[1]]);
    expect((await load("d1-lunch"))!.shelfOffer?.placeId).toBe("f2");
  });

  it("saves no place by hand when the rules can't be read, and reads them once", async () => {
    const add = () =>
      addTripPlace("user-1", "trip-1", "d1-lunch", {
        name: "Soba House",
        kind: "restaurant",
      });
    mocks.addOwnPlace.mockResolvedValue({ ...food[0], origin: "USER" });
    await add();
    expect(mocks.readProfile).toHaveBeenCalledTimes(1);
    expect(mocks.readTripTaste).toHaveBeenCalledTimes(1);

    mocks.addOwnPlace.mockClear();
    mocks.readProfile.mockRejectedValue(new Error("down"));
    await expect(add()).rejects.toThrow("down");
    expect(mocks.addOwnPlace).not.toHaveBeenCalled();
  });

  it("marks a place the traveller added by hand", async () => {
    rules(vegetarian);
    // It has no listing, so nothing can say no for it.
    mocks.addOwnPlace.mockResolvedValue({ ...grill, origin: "USER" });
    const card = await addTripPlace("user-1", "trip-1", "d1-lunch", {
      name: "Soba House",
      kind: "restaurant",
    });
    expect(card?.saysNo).toBeUndefined();
    expect(card?.unconfirmed).toEqual(["vegetarian"]);
    expect(card?.ruleNote).toContain("so check with the venue.");
  });

  const vegan = limit("dietary_rules", "vegan");
  const halal = limit("dietary_rules", "halal");
  const grill = { ...food[0], servesNot: ["vegetarian"] };

  it("says a listing's no outright: found by name, on the shelf and in the plan", async () => {
    rules(vegetarian);
    const note =
      "You eat vegetarian food. The sample data says it has no vegetarian options. Check with the venue.";
    const cards = [await find(grill)];
    planWith({ shelf: [{ placeId: "f1", reason: null }] }, [grill]);
    cards.push((await load())!.chosen.f1);
    planWith({ picks: { "d1-lunch": pick("f1") } }, [grill]);
    cards.push((await load())!.chosen.f1);
    for (const card of cards) {
      expect(card.ruleNote).toBe(note);
      expect(card.reason).toContain(note);
      expect(card.saysNo).toEqual(["vegetarian"]);
      // It is a no, not a doubt.
      expect(card.unconfirmed).toBeUndefined();
      expect(card.essentials).toBe(
        "Restaurant · sample data says no vegetarian options",
      );
    }
    expect(cards[2].reason).toBe(`This is in your plan for day 1. ${note}`);
  });

  it("says a real listing is one", async () => {
    rules(vegetarian);
    const card = await find({ ...grill, origin: "OSM" });
    expect(card.ruleNote).toBe(
      "You eat vegetarian food. Its listing says it has no vegetarian options. Check with the venue.",
    );
    expect(card.essentials).toBe(
      "Restaurant · listing says no vegetarian options",
    );
  });

  it("keeps a listing's no to a diet apart from an allergy, which no listing can tell", async () => {
    rules(vegetarian, shellfish);
    const card = await find(grill);
    expect(card.ruleNote).toBe(
      "You eat vegetarian food. The sample data says it has no vegetarian options. Place data cannot tell whether it is safe for your shellfish allergy. Check with the venue.",
    );
    expect(card.saysNo).toEqual(["vegetarian"]);
    expect(card.unconfirmed).toEqual(["shellfish allergy"]);
    expect(card.essentials).toBe(
      "Restaurant · sample data says no vegetarian options · not confirmed: shellfish allergy",
    );
  });

  it("says each of several rules as the listing has it", async () => {
    rules(vegetarian, vegan, halal);
    const card = await find({
      ...food[0],
      origin: "OSM",
      serves: ["vegetarian"],
      servesNot: ["vegan"],
    });
    expect(card.ruleNote).toBe(
      "You eat vegetarian, vegan and halal food. Its listing says it has vegetarian options but no vegan options. It does not say whether halal food is served. Check with the venue.",
    );
    expect(card.saysNo).toEqual(["vegan"]);
    expect(card.unconfirmed).toEqual(["halal"]);

    const both = await find({
      ...food[0],
      servesNot: ["vegetarian", "vegan", "halal"],
    });
    expect(both.ruleNote).toBe(
      "You eat vegetarian, vegan and halal food. The sample data says it has no vegetarian, vegan or halal options. Check with the venue.",
    );
  });

  it("takes a no to vegetarian as a no for a vegan, in the listing's own words", async () => {
    for (const given of [[vegan], [vegetarian, vegan]]) {
      rules(...given);
      const card = await find({ ...grill, origin: "OSM" });
      expect(card.ruleNote).toBe(
        `You eat ${given.map(({ value }) => value).join(" and ")} food. Its listing says it has no vegetarian options. Check with the venue.`,
      );
      expect(card.saysNo).toEqual(["vegetarian"]);
      expect(card.unconfirmed).toBeUndefined();
      expect(card.essentials).toBe(
        "Restaurant · listing says no vegetarian options",
      );
    }
    // It does not hold the other way round.
    rules(vegetarian);
    const card = await find({ ...food[0], servesNot: ["vegan"] });
    expect(card.saysNo).toBeUndefined();
    expect(card.unconfirmed).toEqual(["vegetarian"]);
  });

  it("names a no and an allergy in the report of a Quick plan, also for the traveller's own pick", async () => {
    rules(vegetarian, shellfish);
    planWith({ picks: { "d1-lunch": pick("f1") } }, [grill]);
    mocks.readBuild.mockResolvedValue({
      nextDay: 99,
      built: {},
      close: [],
      empty: [],
      unreachable: false,
    });
    expect((await load())!.build!.unsure.map(({ line }) => line)).toEqual([
      `The sample data says ${food[0].name} has no vegetarian options. Check before you go.`,
      "Place data cannot tell whether a place to eat is safe for your shellfish allergy. Check before you go.",
    ]);
  });
});

describe("undoing the last change", () => {
  const tx = { name: "tx" };
  const undo = async () => {
    mocks.runTripAction.mockImplementation(({ apply }) => apply(tx));
    return runPlanAction({
      userId: "user-1",
      tripId: "trip-1",
      control: { operationId: "op-1", expectedRevision: 1 },
      action: { type: "undo" },
    });
  };
  // The trip's dates now, as a drawer save left them; the dates it replaced.
  const dates = { startDate: "2027-05-10", endDate: "2027-05-12" };
  const earlier = { startDate: "2027-05-01", endDate: "2027-05-03" };
  const restores = { before: earlier, after: dates };

  beforeEach(() => {
    mocks.findEditable.mockResolvedValue(null);
    mocks.saveTripFacts.mockResolvedValue({ saved: true });
    mocks.undoPlan.mockResolvedValue(true);
  });

  it("puts back the facts a facts save replaced, with its picks, in one step (finding 8)", async () => {
    const calls: string[] = [];
    mocks.saveTripFacts.mockImplementation(async () => {
      calls.push("facts");
      return { saved: true };
    });
    mocks.undoPlan.mockImplementation(async () => calls.push("plan"));
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores,
    });
    expect(await undo()).toEqual({
      summary: "Undid the last change and put back the dates",
    });
    // The ledger refuses an archived trip, or one that is not theirs.
    expect(mocks.runTripAction).toHaveBeenCalledWith(
      expect.objectContaining({ editable: true }),
    );
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(
      tx,
      "user-1",
      "trip-1",
      earlier,
    );
    expect(calls).toEqual(["facts", "plan"]);
  });

  it("never puts back a fact the traveller changed again since, and says so (fix round 2, A)", async () => {
    // The drawer saved the dates and the adults together; the form then
    // changed the adults again, which writes no plan version.
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores: {
        before: { ...earlier, adults: 2 },
        after: { ...dates, adults: 3 },
      },
    });
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...trip().facts, ...dates, adults: 4 } }),
    );
    expect(await undo()).toEqual({
      summary:
        "Undid the last change and put back the dates, but kept who is travelling as you changed it since",
    });
    expect(mocks.saveTripFacts).toHaveBeenCalledTimes(1);
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(
      tx,
      "user-1",
      "trip-1",
      earlier,
    );
    expect(mocks.undoPlan).toHaveBeenCalledWith(tx, "trip-1");

    // Every fact changed since: none is written, and the summary says so.
    mocks.saveTripFacts.mockClear();
    mocks.getTrip.mockResolvedValue(
      trip({
        facts: {
          ...trip().facts,
          startDate: "2027-06-01",
          endDate: "2027-06-03",
          adults: 4,
        },
      }),
    );
    expect(await undo()).toEqual({
      summary:
        "Undid the last change but kept the dates and who is travelling as you changed them since",
    });
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
  });

  it("only moves the plan back after a change of picks", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores: null,
    });
    expect(await undo()).toEqual({ summary: "Undid the last change" });
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(mocks.undoPlan).toHaveBeenCalledWith(tx, "trip-1");
  });

  it("changes nothing when the facts cannot be put back, or there is nothing to undo", async () => {
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores: { before: { startDate: "not a date" }, after: dates },
    });
    expect(await undo()).toMatchObject({
      message: "The last change cannot be undone.",
    });
    // Facts kept without the values the save wrote cannot be checked.
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores: earlier,
    });
    expect(await undo()).toMatchObject({
      message: "The last change cannot be undone.",
    });
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: true,
      fresh: false,
      restores,
    });
    mocks.saveTripFacts.mockResolvedValue("bad_dates");
    expect(await undo()).toBe("bad_dates");
    mocks.readPlanState.mockResolvedValue({
      state: state(),
      canUndo: false,
      fresh: false,
      restores,
    });
    expect(await undo()).toMatchObject({
      message: "There is nothing to undo.",
    });
    expect(mocks.undoPlan).not.toHaveBeenCalled();
  });
});

describe("removing a place the traveller added", () => {
  const picked = (id: string) => ({ placeId: id, minutes: null });
  const control = { operationId: "op-1", expectedRevision: 1 };
  const tx = { name: "tx" };
  /** Runs the change the use-case hands to the ledger, as the ledger would. */
  const remove = async () => {
    mocks.runTripAction.mockImplementation(({ apply }) => apply(tx));
    return removeTripPlace({
      userId: "user-1",
      tripId: "trip-1",
      placeId: "own",
      control,
    });
  };

  it("reopens its slots, leaves the shelf, and says it was removed", async () => {
    mocks.removeOwnPlace.mockResolvedValue("Aunt's flat");
    mocks.readPlanState.mockResolvedValue({
      state: state({
        picks: { "d1-morning": picked("own"), "d2-morning": picked("s1") },
        shelf: [{ placeId: "own", reason: null }],
      }),
      canUndo: false,
    });
    expect(await remove()).toEqual({ summary: "Aunt's flat was removed." });
    expect(mocks.removeOwnPlace).toHaveBeenCalledWith(tx, "user-1", "own");
    expect(mocks.writePlanVersion).toHaveBeenCalledWith(
      tx,
      "trip-1",
      expect.objectContaining({
        picks: { "d2-morning": picked("s1") },
        shelf: [],
      }),
      "Aunt's flat was removed.",
    );
  });

  it("refuses a place that is not the traveller's own, and changes no plan", async () => {
    mocks.removeOwnPlace.mockResolvedValue(null);
    expect(await remove()).toMatchObject({
      message: "That place is not one you added.",
    });
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
  });

  it("saves no new plan when the plan never held it", async () => {
    mocks.removeOwnPlace.mockResolvedValue("Aunt's flat");
    expect(await remove()).toEqual({ summary: "Aunt's flat was removed." });
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
  });

  it("reopens the slot in every other trip that holds it, and says so there", async () => {
    mocks.removeOwnPlace.mockResolvedValue("Aunt's flat");
    mocks.listTrips.mockResolvedValue([
      { id: "trip-1", title: "Tokyo" },
      { id: "trip-2", title: "Lisbon and Porto" },
      { id: "trip-3", title: "Never used it" },
    ]);
    const plans: Record<string, PlanState> = {
      "trip-1": state({ picks: { "d1-morning": picked("own") } }),
      "trip-2": state({
        picks: { "d2-lunch": picked("own"), "d1-morning": picked("s1") },
      }),
      "trip-3": state({ picks: { "d1-morning": picked("s1") } }),
    };
    mocks.readPlanState.mockImplementation(async (_db, id: string) => ({
      state: plans[id],
      canUndo: false,
    }));
    await remove();
    // Locked with the trip itself, before anything is written.
    expect(mocks.runTripAction).toHaveBeenCalledWith(
      expect.objectContaining({ alsoChanges: ["trip-2", "trip-3"] }),
    );
    const written = mocks.writePlanVersion.mock.calls.map(([, id, next]) => [
      id,
      Object.keys(next.picks),
    ]);
    expect(written).toEqual([
      ["trip-2", ["d1-morning"]],
      ["trip-1", []],
    ]);
    expect(mocks.writePlanVersion.mock.calls[0][3]).toBe(
      "Aunt's flat was removed.",
    );
    expect(mocks.appendMessages).toHaveBeenCalledWith(tx, "trip-2", [
      {
        from: "agent",
        body: { kind: "text", text: "Aunt's flat was removed." },
      },
    ]);
    expect(mocks.advanceTripRevision).toHaveBeenCalledWith(
      tx,
      "user-1",
      "trip-2",
      undefined,
    );
    expect(mocks.advanceTripRevision).not.toHaveBeenCalledWith(
      tx,
      "user-1",
      "trip-3",
      undefined,
    );
  });

  it("names the other trips that hold a place of the traveller's own, for the confirm step", async () => {
    mocks.getPlaces.mockResolvedValue([
      { ...place("own", "museum"), origin: "USER" },
    ]);
    mocks.listTrips.mockResolvedValue([
      { id: "trip-1", title: "Tokyo" },
      { id: "trip-2", title: "Lisbon and Porto" },
      { id: "trip-3", title: "Never used it" },
    ]);
    mocks.readPlanState.mockImplementation(async (_db, id: string) => ({
      state:
        id === "trip-3"
          ? state()
          : state({ shelf: [{ placeId: "own", reason: null }] }),
      canUndo: false,
    }));
    expect(await tripsAlsoHolding("user-1", "trip-1", "own")).toEqual([
      { id: "trip-2", title: "Lisbon and Porto" },
    ]);
    // Not a place of their own: nothing to say.
    mocks.getPlaces.mockResolvedValue([place("own", "museum")]);
    expect(await tripsAlsoHolding("user-1", "trip-1", "own")).toEqual([]);
  });

  it("leaves an archived trip alone, and does not name it", async () => {
    mocks.removeOwnPlace.mockResolvedValue("Aunt's flat");
    mocks.getPlaces.mockResolvedValue([
      { ...place("own", "museum"), origin: "USER" },
    ]);
    mocks.listTrips.mockResolvedValue([
      { id: "trip-2", title: "Old trip", archived: true },
    ]);
    mocks.readPlanState.mockResolvedValue({
      state: state({ picks: { "d1-morning": picked("own") } }),
      canUndo: false,
    });
    expect(await tripsAlsoHolding("user-1", "trip-1", "own")).toEqual([]);
    await remove();
    expect(mocks.writePlanVersion.mock.calls.map(([, id]) => id)).toEqual([
      "trip-1",
    ]);
    expect(mocks.advanceTripRevision).not.toHaveBeenCalled();
  });

  it("answers null for a trip that is not the traveller's", async () => {
    mocks.getTrip.mockResolvedValue(null);
    expect(await tripsAlsoHolding("user-1", "trip-9", "own")).toBeNull();
    expect(mocks.listTrips).not.toHaveBeenCalled();
  });
});

describe("a read that shows no reasons", () => {
  it("never asks the model, even with wording on (the city for a place search)", async () => {
    mocks.wordingMode.mockReturnValue("on");
    mocks.modelCall.mockReturnValue(vi.fn());
    mocks.readWordings.mockResolvedValue([]);
    mocks.findPlacesByName.mockResolvedValue({ status: "ok", places: [] });
    await findTripPlaces("user-1", "trip-1", "d1-morning", "senso");
    expect(mocks.findPlacesByName).toHaveBeenCalledTimes(1);
    expect(mocks.modelCall).not.toHaveBeenCalled();
    // Nothing of the plan is shown by a search, so nothing is recorded.
    expect(mocks.recordWordings).not.toHaveBeenCalled();
  });
});
