import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlaceDto } from "@/features/places/contracts";
import type { TripDetail, TripFacts } from "@/features/trips/contracts";
import { fill } from "@/lib/wording";

// The plan's layout and the displacement rule are real; the stores are stand-ins.
const mocks = vi.hoisted(() => ({
  readPlanState: vi.fn(),
  writePlanVersion: vi.fn(),
  appendMessages: vi.fn(),
  getTrip: vi.fn(),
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
vi.mock("@/features/trips", () => ({ getTrip: mocks.getTrip }));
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
  changedWords,
  planChange,
  previewFactsChange,
  settleFactsChange,
} from "./facts-change";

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

  it("on save, shelves them in one plan version and says what changed in fixed words", async () => {
    const planned = await planChange(tx, "user-1", trip, {
      facts: threeAndThree,
      pace: "relaxed",
    });
    await settleFactsChange(tx, trip, planned);

    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
    const [, , state] = mocks.writePlanVersion.mock.calls[0];
    expect(state.pace).toBe("relaxed");
    expect(state.picks).toEqual({
      "d2-morning": { placeId: "l2", minutes: null },
    });
    expect(state.shelf).toEqual([
      { placeId: "l1", reason: "Day 4's dinner is now in Porto." },
    ]);

    const [, tripId, [message]] = mocks.appendMessages.mock.calls[0];
    expect(tripId).toBe("trip-1");
    expect(message).toMatchObject({ from: "agent", body: { kind: "text" } });
    expect(message.body.text).toBe(
      "You changed the nights in each city and the pace. I kept everything else you told me. Mosteiro dos Jerónimos went back to Saved for later.",
    );
    expect(
      message.sentences.every((made: { fixed?: true }) => made.fixed),
    ).toBe(true);
    expect(message.sentences.map(fill).join(" ")).toBe(message.body.text);
  });

  it("writes no plan version when the days stay as they were, and says only what changed", async () => {
    const planned = await planChange(tx, "user-1", trip, {
      facts: { adults: 3, children: 1 },
    });
    await settleFactsChange(tx, trip, planned);
    expect(mocks.writePlanVersion).not.toHaveBeenCalled();
    expect(mocks.appendMessages.mock.calls[0][2][0].body.text).toBe(
      "You changed who is travelling. I kept everything else you told me.",
    );
  });

  it("says nothing when nothing changed, or when the trip is not planned in conversation", async () => {
    await settleFactsChange(
      tx,
      trip,
      await planChange(tx, "user-1", trip, { facts: { adults: 2 } }),
    );
    const quick = { ...trip, planningMode: "QUICK" } as TripDetail;
    await settleFactsChange(
      tx,
      quick,
      await planChange(tx, "user-1", quick, { facts: threeAndThree }),
    );
    expect(mocks.appendMessages).not.toHaveBeenCalled();
    // The quick trip's displaced pick is still shelved.
    expect(mocks.writePlanVersion).toHaveBeenCalledTimes(1);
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
