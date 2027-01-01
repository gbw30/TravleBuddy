import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeMemoryClient } from "@/features/memory/fake-memory-client";
import type { PlaceKind } from "@/features/places/contracts";

// The Memory service is the real one, on a stand-in for its tables, and so
// are the record of cards and the rule on who chose a place. Trips, the saved
// plan, the places and the discards are stand-ins.
const state = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
  finished: [] as { id: string; title: string; finishedAt: string }[],
  /** Per trip, the place in each slot. */
  picks: {} as Record<string, Record<string, string>>,
  /** Per trip, what its build's progress says it put where. None: never built. */
  built: {} as Record<string, Record<string, string>>,
  discards: {} as Record<string, (string | null)[]>,
}));
vi.mock("@/lib/db", () => ({
  db: new Proxy(
    {},
    {
      get: (_target, key: string) =>
        key === "$transaction"
          ? (run: (tx: unknown) => unknown) => run(state.client)
          : state.client[key],
    },
  ),
}));
vi.mock("@/features/trips", () => ({
  listFinishedTrips: vi.fn(async () => state.finished),
}));
vi.mock("@/features/itinerary", async (actual) => ({
  ...(await actual<typeof import("@/features/itinerary")>()),
  readPlanState: vi.fn(async (_db: unknown, tripId: string) => ({
    state: {
      picks: Object.fromEntries(
        Object.entries(state.picks[tripId] ?? {}).map(([slot, placeId]) => [
          slot,
          { placeId, minutes: null },
        ]),
      ),
    },
    canUndo: false,
    build: state.built[tripId] ? { built: state.built[tripId] } : null,
  })),
}));
vi.mock("@/features/places", () => ({
  // A stand-in place id is "kind:name"; a name that starts with "own" was entered by hand.
  getPlaces: vi.fn(async (ids: string[]) =>
    ids.map((id) => ({
      id,
      kind: id.split(":")[0] as PlaceKind,
      origin: id.split(":")[1].startsWith("own") ? "USER" : "OSM",
    })),
  ),
}));
vi.mock("@/features/recommendations", async (actual) => ({
  ...(await actual<typeof import("@/features/recommendations")>()),
  whoChose: vi.fn(
    (await actual<typeof import("@/features/recommendations")>()).whoChose,
  ),
  readDiscards: vi.fn(async (_db: unknown, tripId: string) =>
    (state.discards[tripId] ?? []).map((reason) => ({ placeId: "p", reason })),
  ),
}));

import {
  readProfile,
  resetProfile,
  saveStated,
  saveTripAnswer,
  saveTripDifference,
} from "@/features/memory";
import { getPlaces } from "@/features/places";
import {
  OWN_SEARCH,
  recordBuilt,
  recordCard,
  whoChose,
  type WhoChose,
} from "@/features/recommendations";

import {
  gatherEvidence,
  learnFromTrips,
  learnQuietly,
  tripShows,
  tripsThatShowed,
} from "./learning";
import { removeEntry } from "./profile";

const tx = () => state.client as never;
const told = (...values: string[]) => ({ values, source: "told" as const });
/** A finished trip, named by its title. */
const finish = (title: string, finishedAt: string) =>
  state.finished.push({ id: title, title, finishedAt });
const lines = async () =>
  (await readProfile(tx(), "ana")).entries.map(
    (entry) =>
      `${entry.topic}=${entry.value} (${entry.sureness}, ${entry.source.type === "trip" ? entry.source.tripTitle : "told"})`,
  );

type CardRow = {
  tripId: string;
  slotId: string;
  placeId: string;
  action: string;
  createdAt: Date;
};
/** A stand-in for the record of cards, each row a minute after the one before. */
const cardEvents = () => {
  const rows: CardRow[] = [];
  const add = (row: Omit<CardRow, "createdAt">) =>
    rows.push({
      ...row,
      createdAt: new Date(Date.UTC(2027, 0, 1, 9, rows.length)),
    });
  return {
    create: async ({ data }: { data: Omit<CardRow, "createdAt"> }) => add(data),
    createMany: async ({ data }: { data: Omit<CardRow, "createdAt">[] }) =>
      data.forEach(add),
    findMany: vi.fn(
      async ({
        where,
      }: {
        where: {
          tripId: string;
          action: { in: string[] };
          placeId: { in: string[] };
        };
      }) =>
        rows.filter(
          (row) =>
            row.tripId === where.tripId &&
            where.action.in.includes(row.action) &&
            where.placeId.in.includes(row.placeId),
        ),
    ),
  };
};
const cards = () => state.client.cardEvent as ReturnType<typeof cardEvents>;

/** The place stands in the slot now. What led to it is recorded apart. */
const stands = (tripId: string, slotId: string, placeId: string) => {
  state.picks[tripId] = { ...state.picks[tripId], [slotId]: placeId };
};
/** A card shown for a slot, or a find of the traveller's own search. */
const shown = (tripId: string, slotId: string, placeId: string) =>
  cards().create({ data: { tripId, slotId, placeId, action: "PRESENTED" } });
const picked = (tripId: string, slotId: string, placeId: string) =>
  recordCard(tx(), tripId, slotId, placeId, "PICKED");
/** A build puts the place in the slot, as the plan, its progress and the record have it. */
const builds = async (tripId: string, slotId: string, placeId: string) => {
  stands(tripId, slotId, placeId);
  state.built[tripId] = { ...state.built[tripId], [slotId]: placeId };
  await recordBuilt(tx(), tripId, [{ slotId, placeId }]);
};
/** The traveller moves the place. Moves are not recorded, and the build's progress forgets it. */
const moves = (tripId: string, from: string, to: string) => {
  const placeId = state.picks[tripId][from];
  delete state.picks[tripId][from];
  delete state.built[tripId]?.[from];
  stands(tripId, to, placeId);
};
/** The traveller picks suggestions of these kinds, one for each slot from `first`. */
const picksSuggestions = async (
  tripId: string,
  kinds: PlaceKind[],
  first = 0,
) => {
  for (const [index, kind] of kinds.entries()) {
    const slotId = `d1-slot${first + index}`;
    const placeId = `${kind}:${first + index}`;
    await shown(tripId, slotId, placeId);
    await picked(tripId, slotId, placeId);
    stands(tripId, slotId, placeId);
  }
};

beforeEach(() => {
  state.client = {
    ...(fakeMemoryClient().client as unknown as Record<string, unknown>),
    cardEvent: cardEvents(),
  };
  vi.mocked(whoChose).mockClear();
  vi.mocked(getPlaces).mockClear();
  state.finished = [];
  state.picks = {};
  state.built = {};
  state.discards = {};
});

describe("what one trip showed", () => {
  it("is what the traveller said, leaving out no-preference answers, defaults and dietary rules", () => {
    expect(
      tripShows(
        {
          pace: told("relaxed"),
          interests: told("museums", "views"),
          atmosphere: told("either"),
          day_shape: { values: ["early"], source: "default" },
          food: told("vegetarian"),
        },
        [],
        [],
      ),
    ).toEqual([
      { topic: "pace", value: "relaxed" },
      { topic: "interests", value: "museums" },
      { topic: "interests", value: "views" },
    ]);
  });

  it("is also the kinds of place chosen: two of an interest show it, one does not", () => {
    expect(
      tripShows({}, ["museum", "museum", "park", "temple", "sight"], []),
    ).toEqual([
      { topic: "interests", value: "museums" },
      { topic: "interests", value: "history" },
    ]);
    expect(tripShows({}, ["museum"], [])).toEqual([]);
  });

  it("is a taste for quiet when places were turned down as crowded more than one set's worth", () => {
    const crowded = [
      "too_touristy",
      "too_touristy",
      "too_busy",
      "too_touristy",
    ];
    expect(tripShows({}, [], crowded)).toEqual([
      { topic: "atmosphere", value: "quiet" },
    ]);
    expect(tripShows({}, [], crowded.slice(0, 3))).toEqual([]);
    expect(
      tripShows({}, [], ["too_far", "too_far", "too_far", "too_far", null]),
    ).toEqual([]);
  });

  it("names a value once, however it showed", () => {
    expect(
      tripShows({ interests: told("museums") }, ["museum", "museum"], []),
    ).toEqual([{ topic: "interests", value: "museums" }]);
  });
});

describe("learning from finished trips", () => {
  it("learns nothing from one trip, and a taste once two ordinary trips show it", async () => {
    finish("Tokyo", "2027-05-14T10:00:00.000Z");
    await saveTripAnswer(tx(), "Tokyo", "pace", told("relaxed"));
    expect(await learnFromTrips("ana")).toBe(false);
    expect(await lines()).toEqual([]);

    finish("Lisbon", "2027-09-02T10:00:00.000Z");
    await saveTripAnswer(tx(), "Lisbon", "pace", told("relaxed"));
    expect(await learnFromTrips("ana")).toBe(true);
    expect(await lines()).toEqual(["pace=relaxed (think, Lisbon)"]);
    // Learning again from the same trips changes nothing.
    expect(await learnFromTrips("ana")).toBe(false);
  });

  it("learns an interest from the places chosen in two trips", async () => {
    finish("Tokyo", "2027-05-14T10:00:00.000Z");
    finish("Lisbon", "2027-09-02T10:00:00.000Z");
    await picksSuggestions("Tokyo", ["museum", "museum", "park"]);
    await picksSuggestions("Lisbon", ["museum", "museum"]);
    await learnFromTrips("ana");
    expect(await lines()).toEqual(["interests=museums (think, Lisbon)"]);
  });

  it("does not count places a build chose as the traveller's own choices", async () => {
    finish("Tokyo", "2027-05-14T10:00:00.000Z");
    finish("Lisbon", "2027-09-02T10:00:00.000Z");
    await picksSuggestions("Tokyo", ["museum", "museum", "park"]);
    // In Lisbon the build chose both museums; the traveller chose none.
    await builds("Lisbon", "d1-slot0", "museum:0");
    await builds("Lisbon", "d1-slot1", "museum:1");
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    // One museum of the traveller's own is still not two.
    await picksSuggestions("Lisbon", ["museum"], 2);
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    await picksSuggestions("Lisbon", ["museum"], 3);
    await learnFromTrips("ana");
    expect(await lines()).toEqual(["interests=museums (think, Lisbon)"]);
  });

  it("learns nothing from places a build chose and the traveller only moved (#111)", async () => {
    for (const [title, date] of [
      ["Tokyo", "2027-05-14"],
      ["Lisbon", "2027-09-02"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      for (const index of [0, 1]) {
        await builds(title, `d1-slot${index}`, `museum:${index}`);
        moves(title, `d1-slot${index}`, `d2-slot${index}`);
      }
    }
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
  });

  it("learns nothing from a trip marked as different", async () => {
    finish("Tokyo", "2027-05-14T10:00:00.000Z");
    finish("Honeymoon", "2027-09-02T10:00:00.000Z");
    await saveTripAnswer(tx(), "Tokyo", "pace", told("packed"));
    await saveTripAnswer(tx(), "Honeymoon", "pace", told("packed"));
    await saveTripDifference(tx(), "Honeymoon", "Honeymoon");
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    expect(
      (await gatherEvidence("ana")).map((trip) => [
        trip.tripId,
        trip.different,
      ]),
    ).toEqual([
      ["Tokyo", false],
      ["Honeymoon", true],
    ]);
    // Marked ordinary after all: it counts.
    await saveTripDifference(tx(), "Honeymoon", null);
    await learnFromTrips("ana");
    expect(await lines()).toEqual(["pace=packed (think, Honeymoon)"]);
  });

  it("never replaces what the traveller stated", async () => {
    await saveStated(tx(), "ana", "pace", "packed");
    for (const [title, date] of [
      ["Tokyo", "2027-05-14"],
      ["Lisbon", "2027-09-02"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      await saveTripAnswer(tx(), title, "pace", told("relaxed"));
      await saveTripAnswer(tx(), title, "interests", told("views"));
    }
    await learnFromTrips("ana");
    expect(await lines()).toEqual([
      "pace=packed (always, told)",
      "interests=views (think, Lisbon)",
    ]);
  });

  it("stops counting a trip that is reopened or deleted", async () => {
    for (const [title, date] of [
      ["Tokyo", "2027-05-14"],
      ["Lisbon", "2027-09-02"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      await saveTripAnswer(tx(), title, "pace", told("relaxed"));
    }
    await learnFromTrips("ana");
    expect(await lines()).toHaveLength(1);
    state.finished.pop();
    expect(await learnFromTrips("ana")).toBe(true);
    expect(await lines()).toEqual([]);
  });

  it("does not learn a deleted entry again from the same trips, but does from new ones", async () => {
    for (const [title, date] of [
      ["Tokyo", "2027-05-14"],
      ["Lisbon", "2027-09-02"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      await saveTripAnswer(tx(), title, "pace", told("relaxed"));
    }
    await learnFromTrips("ana");
    expect(await tripsThatShowed("ana", "pace", "relaxed")).toEqual([
      "Tokyo",
      "Lisbon",
    ]);
    const [entry] = (await readProfile(tx(), "ana")).entries;
    await removeEntry("ana", entry.id);

    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    // One new trip is not enough: the two old ones no longer count for this value.
    finish("Porto", "2028-03-01T10:00:00.000Z");
    await saveTripAnswer(tx(), "Porto", "pace", told("relaxed"));
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    finish("Seville", "2028-05-01T10:00:00.000Z");
    await saveTripAnswer(tx(), "Seville", "pace", told("relaxed"));
    await learnFromTrips("ana");
    expect(await lines()).toEqual(["pace=relaxed (think, Seville)"]);
  });

  it("does not learn a reset profile back from trips finished before the reset", async () => {
    for (const [title, date] of [
      ["Tokyo", "2027-05-14"],
      ["Lisbon", "2027-09-02"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      await saveTripAnswer(tx(), title, "pace", told("relaxed"));
    }
    await learnFromTrips("ana");
    await resetProfile(tx(), "ana", new Date("2028-01-01T00:00:00Z"));
    await learnFromTrips("ana");
    expect(await lines()).toEqual([]);
    expect(await gatherEvidence("ana")).toEqual([]);
    // Trips finished afterwards teach as usual.
    for (const [title, date] of [
      ["Porto", "2028-03-01"],
      ["Seville", "2028-05-01"],
    ]) {
      finish(title, `${date}T10:00:00.000Z`);
      await saveTripAnswer(tx(), title, "pace", told("packed"));
    }
    await learnFromTrips("ana");
    expect(await lines()).toEqual(["pace=packed (think, Seville)"]);
  });

  describe("an entry learned before from places the traveller only moved (#111)", () => {
    beforeEach(async () => {
      for (const [title, date] of [
        ["Tokyo", "2027-05-14"],
        ["Lisbon", "2027-09-02"],
      ]) {
        finish(title, `${date}T10:00:00.000Z`);
        await picksSuggestions(title, ["museum", "museum"]);
      }
      await learnFromTrips("ana");
      expect(await lines()).toEqual(["interests=museums (think, Lisbon)"]);
      // The entry stands; the places behind it turn out to be a build's.
      state.client.cardEvent = cardEvents();
      state.picks = {};
      for (const title of ["Tokyo", "Lisbon"]) {
        for (const index of [0, 1]) {
          await builds(title, `d1-slot${index}`, `museum:${index}`);
          moves(title, `d1-slot${index}`, `d2-slot${index}`);
        }
      }
    });

    it("goes at the next learning", async () => {
      expect(await learnFromTrips("ana")).toBe(true);
      expect(await lines()).toEqual([]);
    });

    it("can be deleted before that, and stays away", async () => {
      expect(await tripsThatShowed("ana", "interests", "museums")).toEqual([]);
      const [entry] = (await readProfile(tx(), "ana")).entries;
      await removeEntry("ana", entry.id);
      expect(await learnFromTrips("ana")).toBe(false);
      expect(await lines()).toEqual([]);
    });
  });

  it("does not let a failure to learn reach the traveller's own change", async () => {
    state.client = {};
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await expect(learnQuietly("ana")).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("which places show a taste: those the traveller chose (#111)", () => {
  const A = "d1-morning";
  const B = "d2-morning";
  /** What the trip showed, and who chose each place by the shared rule. */
  const shows = async () => {
    vi.mocked(whoChose).mockClear();
    const [trip] = await gatherEvidence("ana");
    return {
      shown: trip.shown.map((item) => item.value),
      who: vi.mocked(whoChose).mock.results.map((result) => result.value),
    };
  };
  // One museum is the traveller's pick, so that the place under test decides.
  beforeEach(async () => {
    finish("Tokyo", "2027-05-14T10:00:00.000Z");
    await picksSuggestions("Tokyo", ["museum"]);
  });

  it.each<[WhoChose, string, boolean, () => Promise<void>]>([
    [
      "traveller",
      "found by their own search",
      true,
      async () => {
        await shown("Tokyo", OWN_SEARCH, "museum:x");
        await picked("Tokyo", A, "museum:x");
        stands("Tokyo", A, "museum:x");
      },
    ],
    [
      "traveller",
      "entered by hand, beside a build",
      true,
      async () => {
        await builds("Tokyo", B, "park:b");
        await picked("Tokyo", A, "museum:own");
        stands("Tokyo", A, "museum:own");
      },
    ],
    [
      "suggested",
      "picked from a card",
      true,
      async () => {
        await shown("Tokyo", A, "museum:x");
        await picked("Tokyo", A, "museum:x");
        stands("Tokyo", A, "museum:x");
      },
    ],
    [
      "agent",
      "left where a build put it",
      false,
      () => builds("Tokyo", A, "museum:x"),
    ],
    [
      "moved",
      "put elsewhere than a build did",
      false,
      async () => {
        await builds("Tokyo", A, "museum:x");
        moves("Tokyo", A, B);
      },
    ],
    [
      "unknown",
      "without any record",
      false,
      async () => stands("Tokyo", A, "museum:x"),
    ],
  ])("%s, %s: counts is %s", async (answer, _how, counts, happens) => {
    await happens();
    const { shown: values, who } = await shows();
    expect(who).toContain(answer);
    expect(values).toEqual(counts ? ["museums"] : []);
  });

  it("learns from the picks of a trip that never had a build", async () => {
    await picksSuggestions("Tokyo", ["museum"], 1);
    expect(state.built).toEqual({});
    expect(await shows()).toEqual({
      shown: ["museums"],
      who: ["suggested", "suggested"],
    });
  });

  it("knows an old build that only its progress remembers", async () => {
    state.built.Tokyo = { [A]: "museum:x" };
    stands("Tokyo", A, "museum:x");
    expect(await shows()).toEqual({ shown: [], who: ["suggested", "agent"] });
    // Moved, with the progress still naming the old slot.
    delete state.picks.Tokyo[A];
    stands("Tokyo", B, "museum:x");
    expect(await shows()).toEqual({ shown: [], who: ["suggested", "moved"] });
  });

  it("reads the whole old build, so a doubt about a find teaches nothing", async () => {
    // The build placed a park that has since left the plan, before builds were recorded.
    state.built.Tokyo = { [B]: "park:gone" };
    await shown("Tokyo", OWN_SEARCH, "museum:x");
    await picked("Tokyo", A, "museum:x");
    stands("Tokyo", A, "museum:x");
    expect(await shows()).toEqual({ shown: [], who: ["suggested", "unknown"] });
    // The same build on record: it never placed this museum.
    await recordBuilt(tx(), "Tokyo", [{ slotId: B, placeId: "park:gone" }]);
    expect(await shows()).toEqual({
      shown: ["museums"],
      who: ["suggested", "traveller"],
    });
  });

  it("counts a place in two slots once, and if it was chosen for either", async () => {
    // The one museum again on another day: still one museum.
    await shown("Tokyo", B, "museum:0");
    await picked("Tokyo", B, "museum:0");
    stands("Tokyo", B, "museum:0");
    expect((await shows()).shown).toEqual([]);
    // A second one, which a build put on day 1 and the traveller picked for day 3.
    await builds("Tokyo", A, "museum:x");
    expect((await shows()).shown).toEqual([]);
    await shown("Tokyo", "d3-morning", "museum:x");
    await picked("Tokyo", "d3-morning", "museum:x");
    stands("Tokyo", "d3-morning", "museum:x");
    expect(await shows()).toEqual({
      shown: ["museums"],
      who: ["suggested", "agent", "suggested"],
    });
  });

  it("reads the places and the record once for each trip", async () => {
    await picksSuggestions("Tokyo", ["museum", "park", "temple"], 1);
    finish("Lisbon", "2027-09-02T10:00:00.000Z");
    await picksSuggestions("Lisbon", ["museum", "museum"]);
    await gatherEvidence("ana");
    expect(cards().findMany).toHaveBeenCalledTimes(2);
    expect(getPlaces).toHaveBeenCalledTimes(2);
  });
});
