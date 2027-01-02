import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeMemoryClient } from "@/features/memory/fake-memory-client";
import type { PlaceDto } from "@/features/places/contracts";
import { noHistory, noTaste, proposeCards } from "@/features/recommendations";
import {
  computed,
  fillAll,
  fixedSentence,
  fromPlace,
  fromTraveller,
  sentence,
} from "@/lib/wording";

// The real Memory store runs on a stand-in for its tables; the other
// services are stand-ins at their interfaces.
const state = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
  getTrip: vi.fn(),
  listTrips: vi.fn(),
  readPlanState: vi.fn(),
  getPlaces: vi.fn(),
  readPlaceTrace: vi.fn(),
  readCardWordings: vi.fn(),
  emails: {} as Record<string, string | null>,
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
  getTrip: state.getTrip,
  listTrips: state.listTrips,
}));
vi.mock("@/features/itinerary", () => ({ readPlanState: state.readPlanState }));
vi.mock("@/features/places", () => ({
  getPlaces: state.getPlaces,
  readPlaceTrace: state.readPlaceTrace,
}));
vi.mock("@/features/conversation", () => ({
  readCardWordings: state.readCardWordings,
}));

import {
  askForTrace,
  loadTraceForm,
  runTraceCommand,
  traceDatabase,
  traceFailure,
  tracePlaces,
} from "./trace-requests";

const now = new Date("2027-01-01T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
let rows: ReturnType<typeof fakeMemoryClient>["rows"];

const names: Record<string, string> = {
  p1: "Senso-ji",
  p2: "Cafe Aoi",
  p3: "Ueno Park",
  p4: "Cafe Aoi",
};
const osm = {
  origin: "OSM",
  kind: "temple",
  originRef: "node/123",
  openingHours: "Mo-Su 06:00-17:00",
  serves: [] as string[],
  servesNot: [] as string[],
  tags: { opening_hours: "Mo-Su 06:00-17:00", wikidata: "Q1" } as Record<
    string,
    string
  > | null,
  lastEditedAt: new Date("2026-03-14T10:22:41Z") as Date | null,
  fetchedAt: new Date("2026-11-01T08:00:00Z") as Date | null,
};

beforeEach(() => {
  vi.resetAllMocks();
  const fake = fakeMemoryClient();
  rows = fake.rows;
  state.emails = { u1: "ana@example.com", u2: null };
  state.client = {
    ...(fake.client as Record<string, unknown>),
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({
        email: state.emails[where.id] ?? null,
      }),
    },
  };
  // u1 owns t1; nobody else does.
  state.getTrip.mockImplementation(async (userId: string, tripId: string) =>
    userId === "u1" && tripId === "t1"
      ? { id: "t1", facts: { startDate: "2027-03-01" } }
      : null,
  );
  state.readPlanState.mockResolvedValue({
    state: {
      picks: {
        "d1-morning": { placeId: "p1", minutes: null },
        "d2-lunch": { placeId: "p2", minutes: null },
      },
      shelf: [{ placeId: "p3", reason: null }],
    },
  });
  state.getPlaces.mockImplementation(async (ids: string[]) =>
    ids.map((id) => ({ id, name: names[id] })),
  );
  state.readPlaceTrace.mockResolvedValue(osm);
  state.readCardWordings.mockResolvedValue([]);
});

describe("the form's trips and address", () => {
  it("names the trips as they came, latest first, a new one by its city and two alike by their first day, or a number", async () => {
    const trip = (id: string, title: string, over: object = {}) => ({
      id,
      title,
      cities: ["Tokyo"],
      startDate: null,
      ...over,
    });
    state.listTrips.mockResolvedValue([
      trip("a", "New trip"),
      trip("b", "Lisbon", { startDate: "2027-05-09" }),
      trip("c", "New trip", { cities: [] }),
      trip("d", "Lisbon", { archived: true }),
      trip("e", "Rome", { startDate: "2027-05-09" }),
      trip("f", "Rome", { startDate: "2027-05-21" }),
      trip("g", "Rome", { startDate: "2027-05-21" }),
      trip("h", "Oslo"),
      trip("i", "Oslo"),
    ]);
    expect(await loadTraceForm("u1")).toEqual({
      trips: [
        { id: "a", name: "Tokyo" },
        { id: "b", name: "Lisbon (9 May 2027)" },
        { id: "c", name: "New trip" },
        { id: "d", name: "Lisbon" },
        { id: "e", name: "Rome (9 May 2027)" },
        { id: "f", name: "Rome (21 May 2027) 1" },
        { id: "g", name: "Rome (21 May 2027) 2" },
        { id: "h", name: "Oslo 1" },
        { id: "i", name: "Oslo 2" },
      ],
      email: "ana@example.com",
    });
    expect((await loadTraceForm("u2")).email).toBeNull();
  });

  it("never reads the table of requests, which may not exist yet", async () => {
    state.listTrips.mockResolvedValue([]);
    state.client.traceRequest = undefined;
    await expect(loadTraceForm("u1")).resolves.toMatchObject({ trips: [] });
  });
});

describe("the places of a trip", () => {
  it("are those in its plan and in Saved for later, by name", async () => {
    expect(await tracePlaces("u1", "t1")).toEqual([
      { id: "p2", name: "Cafe Aoi" },
      { id: "p1", name: "Senso-ji" },
      { id: "p3", name: "Ueno Park" },
    ]);
  });

  it("tell two of the same name apart by where they are in the plan", async () => {
    state.readPlanState.mockResolvedValue({
      state: {
        picks: {
          "d2-lunch": { placeId: "p2", minutes: null },
          "d4-lunch": { placeId: "p2", minutes: null },
        },
        shelf: [{ placeId: "p4", reason: null }],
      },
    });
    expect(await tracePlaces("u1", "t1")).toEqual([
      { id: "p2", name: "Cafe Aoi (2 March 2027)" },
      { id: "p4", name: "Cafe Aoi (saved for later)" },
    ]);
  });

  it("are null for a trip that is not the traveller's", async () => {
    expect(await tracePlaces("u2", "t1")).toBeNull();
    expect(state.readPlanState).not.toHaveBeenCalled();
  });
});

describe("asking", () => {
  const input = {
    tripId: "t1",
    placeId: "p1",
    about: "hours" as const,
    note: "Closed on Mondays?",
  };

  it("saves the request with the place's name, and a repeat answers the same and adds nothing", async () => {
    expect(await askForTrace("u1", input)).toBe("sent");
    expect(await askForTrace("u1", input)).toBe("sent");
    expect(rows.traceRequests).toMatchObject([
      { ...input, userId: "u1", placeName: "Senso-ji" },
    ]);
  });

  it("says so when five of the account's requests are open, and saves no sixth", async () => {
    rows.traceRequests.push(
      ...["a", "b", "c", "d", "e"].map((id) => ({
        id,
        tripId: "t7",
        userId: "u1",
        placeId: id,
        note: null,
      })),
    );
    expect(await askForTrace("u1", input)).toBe("too_many");
    expect(rows.traceRequests).toHaveLength(5);
  });

  it("answers the same for another's trip and for a place that is not in it", async () => {
    state.emails.u3 = "ben@example.com";
    expect(await askForTrace("u3", input)).toBe("not_found");
    expect(await askForTrace("u1", { ...input, tripId: "gone" })).toBe(
      "not_found",
    );
    expect(await askForTrace("u1", { ...input, placeId: "p9" })).toBe(
      "not_found",
    );
    expect(rows.traceRequests).toEqual([]);
  });

  it("refuses an account with no address, before it looks at the trip", async () => {
    expect(await askForTrace("u2", input)).toBe("no_address");
    expect(state.getTrip).not.toHaveBeenCalled();
    expect(rows.traceRequests).toEqual([]);
  });
});

describe("which database the command reads", () => {
  const env = {
    DATABASE_URL: "dev-pooled",
    QA_DATABASE_URL: "qa-pooled",
    QA_DIRECT_URL: "qa-direct",
  };
  it("is development, or the target's own, as for Prisma", () => {
    expect(traceDatabase(env)).toEqual({
      name: "development",
      url: "dev-pooled",
    });
    expect(traceDatabase({ ...env, DB_TARGET: "qa" })).toEqual({
      name: "qa",
      url: "qa-direct",
    });
  });

  it("is never another one when the target is unknown or not set up", () => {
    expect(traceDatabase({ ...env, DB_TARGET: "prod" })).toEqual({
      refused: "No address is set for the prod database.",
    });
    expect(traceDatabase({ ...env, DB_TARGET: "production" })).toEqual({
      refused: "DB_TARGET must be qa or prod, or not set for development.",
    });
  });
});

const ask = (over: object = {}) =>
  rows.traceRequests.push({
    id: "7b0c1d2e-0000-4000-8000-000000000001",
    tripId: "t1",
    userId: "u1",
    placeId: "p1",
    placeName: "Senso-ji",
    about: "hours",
    note: null,
    createdAt: daysAgo(3),
    ...over,
  });
const list = async () => (await runTraceCommand([], "development", now)).text;

describe("the list of open requests", () => {
  it("starts with the database, how many are open and how many are overdue", async () => {
    expect(await list()).toBe("Database: development. 0 open, 0 overdue.");
    ask({ id: "new" });
    ask({ id: "late", createdAt: daysAgo(31), placeId: "p2" });
    ask({ id: "done", answeredAt: daysAgo(1), placeId: "p3" });
    const text = await list();
    expect(text.split("\n")[0]).toBe(
      "Database: development. 2 open, 1 overdue.",
    );
    expect(text.indexOf("late")).toBeLessThan(text.indexOf("new"));
    expect(text).not.toContain("done");
    expect(text).toContain("1 December 2026, 12:00 UTC (31 days ago) OVERDUE");
    expect(text.match(/OVERDUE/g)).toHaveLength(1);
  });

  it("counts one day as a day", async () => {
    ask({ createdAt: daysAgo(1) });
    expect(await list()).toContain("(1 day ago)");
  });

  it("is not overdue on the thirtieth day", async () => {
    ask({ createdAt: daysAgo(30) });
    expect(await list()).toContain("1 open, 0 overdue.");
  });

  it("has an answer on opening hours ready to copy, by the fixed template", async () => {
    state.readPlaceTrace.mockResolvedValue({
      ...osm,
      tags: { ...osm.tags, "check_date:opening_hours": "2026-02-01" },
    });
    ask();
    const text = await list();
    for (const line of [
      "To: ana@example.com",
      "Subject: Where a fact about Senso-ji comes from (request 7b0c1d2e)",
      "You asked where the opening hours of Senso-ji come from.",
      "Source: OpenStreetMap",
      "Record: node 123, https://www.openstreetmap.org/node/123",
      "Tag: opening_hours = Mo-Su 06:00-17:00",
      "Tag: check_date:opening_hours = 2026-02-01",
      "Last edit of the record: 14 March 2026, 10:22 UTC",
      "Fetched by TravleBuddy: 1 November 2026, 08:00 UTC",
      "This describes the place as it is stored now. It can differ from what you saw.",
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    // Only the tags of the kind asked about.
    expect(text).not.toContain("wikidata");
  });

  it("says what was not kept, and never fills it in", async () => {
    state.readPlaceTrace.mockResolvedValue({
      ...osm,
      originRef: null,
      tags: null,
      lastEditedAt: null,
      fetchedAt: null,
    });
    ask();
    const text = await list();
    for (const line of [
      "Record: not kept",
      "Tag: not kept. The opening hours stored with the place are: Mo-Su 06:00-17:00",
      "Last edit of the record: not kept",
      "Fetched by TravleBuddy: not kept",
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    expect(text).not.toContain("openstreetmap.org");
  });

  it("tells a record with no such tag from tags that were not kept", async () => {
    state.readPlaceTrace.mockResolvedValue({ ...osm, tags: {} });
    ask();
    ask({ id: "food", about: "food", createdAt: daysAgo(1) });
    const text = await list();
    expect(text).toContain(
      "Tag: the record had no opening_hours tag when it was fetched.",
    );
    expect(text).toContain(
      "Tag: the record had no diet:* tag when it was fetched, so its food rules are unknown.",
    );
  });

  it("names every diet tag for food, and that vegan food counts as vegetarian", async () => {
    state.readPlaceTrace.mockResolvedValue({
      ...osm,
      serves: ["vegetarian", "vegan"],
      tags: { "diet:vegan": "yes", "diet:halal": "no", cuisine: "sushi" },
    });
    ask({ about: "food" });
    const text = await list();
    expect(text).toContain("Tag: diet:vegan = yes\nTag: diet:halal = no");
    expect(text).toContain("serves vegan food counts as serving vegetarian");
    expect(text).not.toContain("sushi");
  });

  it("has its own true sentence for a sample, a place of the traveller's own and one that is gone", async () => {
    ask();
    state.readPlaceTrace.mockResolvedValue({ ...osm, origin: "SAMPLE" });
    const sample = await list();
    expect(sample).toContain("is a sample place, made for tests");
    expect(sample).not.toMatch(/OpenStreetMap|Record:|Tag:/);

    state.readPlaceTrace.mockResolvedValue({ ...osm, origin: "USER" });
    const own = await list();
    expect(own).toContain("You added Senso-ji yourself.");
    expect(own).not.toMatch(/OpenStreetMap|Record:|Tag:/);

    state.readPlaceTrace.mockResolvedValue(null);
    const gone = await list();
    expect(gone).toContain("Senso-ji is no longer stored");
    expect(gone).not.toContain("as it is stored now");
  });

  it("marks the traveller's words as theirs, on lines of their own, without control characters", async () => {
    ask({
      note: "Hi\u001b[31m\u0007\nTo: eve@example.com\r\n2 of 2\u202e x",
      placeName: "Senso\u001b[2J-ji\nBcc: eve@example.com",
    });
    const text = await list();
    expect(text).toContain(
      "Their note, in their own words:\n  | Hi[31m\n  | To: eve@example.com\n  | 2 of 2 x\n",
    );
    expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202e]/);
    expect(text).toContain("about Senso[2J-ji Bcc: eve@example.com comes");
    expect(text).not.toMatch(/^Bcc:/m);
  });

  it("reminds that a note asking for their own data is answered as that", async () => {
    ask({ note: "Send me everything you hold on me." });
    expect(await list()).toContain(
      "If they ask for their own data, answer it as a request for personal data",
    );
  });

  it("says so when the account has lost its address since", async () => {
    ask({ userId: "u2" });
    expect(await list()).toContain(
      "To: this account has no email address any more, so it can't be answered",
    );
  });
});

describe("an answer on the reason", () => {
  const place = { id: "p1", fetchedAt: "2026-11-01T08:00:00.000Z" };
  const reason = [
    sentence("slot-city", "It fits your {slot} in {city}.", [
      computed("slot", "morning", "slot-word", { kind: "secret-input" }),
      computed("city", "Tokyo", "slot-city"),
    ]),
    fixedSentence(
      "diet-confirmed-listing",
      "You eat {rules} food, and its listing says it has {listed} options.",
      [
        fromTraveller("rules", "vegetarian", "profile:secret-entry"),
        fromPlace("listed", "vegan", place, "diet:*"),
      ],
    ),
    fixedSentence("hours-listed", "Its listed hours cover the whole visit."),
  ];
  const wording = (over: object = {}) => ({
    shown: fillAll(reason),
    sentences: reason,
    createdAt: daysAgo(10),
    ...over,
  });

  it("gives the words of the card, and where each fact in them came from", async () => {
    state.readCardWordings.mockResolvedValue([wording()]);
    ask({ about: "reason" });
    const text = await list();
    expect(state.readCardWordings).toHaveBeenCalledWith(
      expect.anything(),
      "t1",
      "p1",
    );
    for (const line of [
      "From 22 December 2026, 12:00 UTC, its card said, among other things:",
      `"${fillAll([reason[0], reason[2]])}"`,
      '- "morning": worked out by TravleBuddy from your plan',
      '- "Tokyo": worked out by TravleBuddy from your plan',
      "- A food or allergy rule of yours played a part: from your profile, which holds what you told TravleBuddy and what it learned from your trips. This email does not say which rule. You can see your rules when you are signed in.",
      "- What the card said of the place's food: from the place's listing, tag diet:*, fetched 1 November 2026, 08:00 UTC",
      '- "Its listed hours cover the whole visit.": worked out by TravleBuddy from the opening hours in the place\'s listing, tag opening_hours',
      "Source: OpenStreetMap",
    ]) {
      expect(text.split("\n")).toContain(line);
    }
  });

  it("shows no value the words did not, and nothing from behind them", async () => {
    state.readCardWordings.mockResolvedValue([
      wording({ shown: "It fits your morning in Tokyo." }),
    ]);
    ask({ about: "reason" });
    const text = await list();
    expect(text).toContain('- "morning": worked out');
    expect(text).toContain(
      `its card said, among other things, in these or similar words:\n"${fillAll([reason[0], reason[2]])}"`,
    );
    expect(text).not.toMatch(/vegetarian|vegan|secret/);
  });

  describe("never names a food or allergy rule (TB-TRU-09)", () => {
    const SECRET = /vegan|vegetarian|halal|peanut|shellfish/i;
    const answer = async (...wordings: object[]) => {
      rows.traceRequests.length = 0;
      state.readCardWordings.mockResolvedValue(wordings);
      ask({ about: "reason" });
      const text = await list();
      expect(text).toContain("You asked where the reason");
      return text;
    };
    const eatery = (over: Partial<PlaceDto>): PlaceDto => ({
      id: "p1",
      origin: "OSM",
      name: "Sometaro",
      kind: "restaurant",
      cityKey: "tokyo|japan",
      latitude: 35.71,
      longitude: 139.79,
      address: null,
      openingHours: null,
      notable: false,
      serves: [],
      servesNot: [],
      originRef: "node/1",
      tags: {},
      lastEditedAt: null,
      fetchedAt: null,
      hoursDoubt: null,
      ...over,
    });
    const limits = [
      { food: ["vegan"] },
      { food: ["vegetarian", "halal"] },
      { allergies: ["peanut"] },
      { food: ["vegan"], allergies: ["peanut", "shellfish"] },
    ];
    const places = (["OSM", "SAMPLE"] as const).flatMap((origin) => [
      eatery({ id: `${origin}-silent`, name: `${origin} one`, origin }),
      eatery({
        id: `${origin}-yes`,
        name: `${origin} two`,
        origin,
        serves: ["vegan", "vegetarian", "halal"],
        tags: { "diet:vegan": "yes", "diet:halal": "only" },
      }),
    ]);

    it("whatever the card of a suggestion said about it", async () => {
      const templates = new Set<string>();
      for (const limit of limits) {
        const { sentences } = proposeCards({
          slot: {
            id: "d2-lunch",
            kind: "lunch",
            date: "2027-05-11",
            start: "12:30",
          },
          cityName: "Tokyo",
          from: null,
          candidates: places,
          taken: [],
          kindsInDay: [],
          history: noHistory,
          taste: { ...noTaste, ...limit } as typeof noTaste,
        });
        for (const made of Object.values(sentences)) {
          templates.add(made[1].template);
          expect(fillAll(made)).toMatch(SECRET);
          const text = await answer(
            wording({ shown: fillAll(made), sentences: made }),
          );
          expect(text).not.toMatch(SECRET);
          expect(text).toContain(
            "A food or allergy rule of yours played a part",
          );
          // The rest of the reason is still told.
          expect(text).toContain('"It fits your lunch in Tokyo.');
        }
      }
      expect([...templates].sort()).toEqual([
        "allergy-only",
        "diet-allergy-confirmed-listing",
        "diet-allergy-confirmed-sample",
        "diet-allergy-unconfirmed",
        "diet-confirmed-listing",
        "diet-confirmed-sample",
        "diet-unconfirmed",
      ]);
    });

    it("nor in a sentence it does not know, in reworded text, a tag or a ref", async () => {
      const unknown = sentence("new-one", "You avoid {thing}.", [
        fromTraveller("thing", "peanut", "profile:peanut"),
      ]);
      const tagged = fixedSentence("diet-new", "It has {x}.", [
        fromPlace("x", "vegan", place, "diet:vegan"),
      ]);
      for (const one of [
        wording({ shown: fillAll([unknown]), sentences: [unknown] }),
        wording({ shown: fillAll([tagged]), sentences: [tagged] }),
        wording({
          shown: "Good for your peanut allergy.",
          sentences: [reason[0]],
        }),
        wording({ shown: "Good for vegans.", sentences: reason }),
      ])
        expect(await answer(one)).not.toMatch(SECRET);
      expect(
        await answer(
          wording({ shown: fillAll([unknown]), sentences: [unknown] }),
        ),
      ).toContain("- Something else it said is left out of this email.");
    });

    it("nor by the title of the trip a taste is remembered from", async () => {
      const recalled = sentence(
        "interest-recalled",
        "I remember from your trip “{trip}” that you like {interest}.",
        [
          fromTraveller("trip", "Our halal week", "profile:e1"),
          fromTraveller("interest", "museums", "profile:e1"),
        ],
      );
      const text = await answer(
        wording({ shown: fillAll([recalled]), sentences: [recalled] }),
      );
      expect(text).not.toMatch(SECRET);
      expect(text).toContain(
        "“(its title is left out here)” that you like museums.",
      );
      expect(text).toContain('- "museums": from your profile');
    });

    it("quotes only the sentences on who chose a place that it knows", async () => {
      const made = [sentence("chosen-for-your-rule", "Chosen: it is vegan.")];
      expect(
        await answer(wording({ shown: fillAll(made), sentences: made })),
      ).not.toMatch(SECRET);
    });
  });

  it("adds the newest suggestion when the newest words only say who chose the place", async () => {
    const chosen = [
      fixedSentence("chosen-suggested", "I suggested this for day {day}.", [
        computed("day", "2", "plan-day", { slotId: "d2-morning" }),
      ]),
    ];
    state.readCardWordings.mockResolvedValue([
      wording({
        shown: fillAll(chosen),
        sentences: chosen,
        createdAt: daysAgo(1),
      }),
      wording(),
      wording({ shown: "Older.", createdAt: daysAgo(20) }),
    ]);
    ask({ about: "reason" });
    const text = await list();
    expect(text).toContain('"I suggested this for day 2."');
    expect(text).toContain(`"${fillAll([reason[0], reason[2]])}"`);
    expect(text).not.toContain("Older.");
  });

  /** The lines of an answer on a reason made of these sentences. */
  const linesFor = async (...sentences: (typeof reason)[number][]) => {
    state.readCardWordings.mockResolvedValue([
      wording({ shown: fillAll(sentences), sentences }),
    ]);
    ask({ about: "reason" });
    return (await list()).split("\n");
  };

  it("names every origin of a fact that rests on several", async () => {
    const origins =
      "from your profile, which holds what you told TravleBuddy and what it learned from your trips, and from your answers for this trip";
    const refs = "profile:e1,profile:e2,trip-taste:food";
    expect(
      await linesFor(
        sentence("interest-said", "You said you like {interest}.", [
          fromTraveller("interest", "museums", refs),
        ]),
      ),
    ).toContain(`- "museums": ${origins}`);
    rows.traceRequests.length = 0;
    expect(
      await linesFor(
        fixedSentence("diet-unconfirmed", "You eat {rules} food.", [
          fromTraveller("rules", "vegan and halal", refs),
        ]),
      ),
    ).toContain(
      `- A food or allergy rule of yours played a part: ${origins}. This email does not say which rule. You can see your rules when you are signed in.`,
    );
  });

  it("says there was no answer yet where the card says so", async () => {
    for (const [told, topic] of [
      ["You have not told me about food yet", "food"],
      ["You have not told me what you like to see yet", "interests"],
    ]) {
      rows.traceRequests.length = 0;
      const lines = await linesFor(
        sentence("told", "{told}.", [
          fromTraveller("told", told, `trip-taste:${topic}`),
        ]),
      );
      expect(lines).toContain(`- "${told}": there was no answer from you yet`);
      expect(lines.join()).not.toContain("from your answers");
    }
  });

  it("says a sample place's facts come from the sample data, not from a listing", async () => {
    state.readPlaceTrace.mockResolvedValue({ ...osm, origin: "SAMPLE" });
    const lines = await linesFor(
      sentence("less-touristy", "Known: {notability}.", [
        fromPlace("notability", "old", { id: "p1", fetchedAt: null }, null),
      ]),
      fixedSentence("hours-listed", "Its listed hours cover the whole visit."),
    );
    expect(lines).toContain('- "old": from the sample data');
    expect(lines.join("\n")).not.toMatch(/the place's listing|not kept/);
  });

  it("knows the older sentences that only say who chose the place", async () => {
    for (const template of ["chosen", "chosen-days"]) {
      rows.traceRequests.length = 0;
      const old = [sentence(template, "You chose this for day 2.")];
      state.readCardWordings.mockResolvedValue([
        wording({ shown: fillAll(old), sentences: old }),
        wording(),
      ]);
      ask({ about: "reason" });
      const text = await list();
      expect(text).toContain('its card said:\n"You chose this for day 2."');
      expect(text).toContain(`"${fillAll([reason[0], reason[2]])}"`);
    }
  });

  it("names the traveller's half of a sentence that records only the place's", async () => {
    const known = fromPlace("notability", "it has no entry", place, "wikidata");
    const half = async (template: string, text: string) => {
      rows.traceRequests.length = 0;
      return linesFor(sentence(template, text, [known]));
    };
    expect(
      await half("quiet-said", "You asked for quiet places, and {notability}."),
    ).toContain(
      "- What it says about you: from what you told TravleBuddy about the atmosphere you like",
    );
    expect(
      await half("lively-said", "You like lively places, and {notability}."),
    ).toContain(
      "- What it says about you: from what you told TravleBuddy about the atmosphere you like",
    );
    expect(
      await half(
        "less-touristy",
        "You asked for somewhere less touristy, and {notability}.",
      ),
    ).toContain(
      "- What it says about you: from what you said when you asked for other places",
    );
  });

  it("says of a place to eat that its card can show more than was kept", async () => {
    const chosen = [
      fixedSentence("chosen-agent", "I chose this for day {day}.", [
        computed("day", "2", "plan-day", {}),
      ]),
    ];
    const more =
      "On a place to eat, the card also says what is known about your food and allergy rules, if you gave any. This email does not repeat that.";
    state.readPlaceTrace.mockResolvedValue({ ...osm, kind: "restaurant" });
    expect(await linesFor(...chosen)).toContain(more);
    // Where a rule is spoken of already, once is enough.
    rows.traceRequests.length = 0;
    expect(await linesFor(...reason)).not.toContain(more);
    state.readPlaceTrace.mockResolvedValue(osm);
    rows.traceRequests.length = 0;
    expect(await linesFor(...chosen)).not.toContain(more);
  });

  it("says the card can show other words now", async () => {
    expect(await linesFor(...reason)).toContain(
      "These are the newest words kept for its card. The card can show others now.",
    );
  });

  it("says so when no words are on record", async () => {
    ask({ about: "reason" });
    expect(await list()).toContain(
      "The words on its card were not kept for this trip.",
    );
  });
});

describe("an answer on something else", () => {
  it("leaves a line to write, and keeps the tags out of the email", async () => {
    ask({ about: "other" });
    const text = await list();
    const [email, forYou] = text.split("For you, not for the email");
    expect(email).toContain("[WRITE YOUR ANSWER HERE]");
    expect(email).not.toContain("wikidata");
    expect(forYou).toContain("wikidata = Q1");
  });
});

describe("closing a request", () => {
  const run = (...args: string[]) => runTraceCommand(args, "development", now);

  const MAILBOX =
    'In the mailbox, also delete every sent answer older than 90 days with a subject like "Where a fact about ... comes from (request ...)": a request deleted with its trip is not named here.';

  it("ends with the mailbox also when no request was old", async () => {
    ask({ id: "a" });
    const { text } = await run("answered", "a");
    expect(text.split("\n").at(-1)).toBe(MAILBOX);
  });

  it("marks it, deletes the old ones and names the subject of each for the mailbox", async () => {
    ask({ id: "a" });
    ask({ id: "0ld00000-1", placeName: "Cafe Aoi", answeredAt: daysAgo(91) });
    const { text, code } = await run("answered", "a");
    expect(code).toBe(0);
    expect(text).toContain("Marked as answered: a");
    expect(text).toContain(
      "Subject: Where a fact about Cafe Aoi comes from (request 0ld00000)",
    );
    expect(text).toContain("Delete these in the mailbox too");
    expect(text.split("\n").at(-1)).toBe(MAILBOX);
    expect(rows.traceRequests).toMatchObject([{ id: "a", answeredAt: now }]);
  });

  it("says so for an id that is unknown or already answered, and changes nothing", async () => {
    ask({ id: "b", answeredAt: daysAgo(95) });
    for (const id of ["b", "nobody"]) {
      const { text, code } = await run("answered", id);
      expect(code).toBe(1);
      expect(text).toBe(
        `No open request has the id ${id}: it is unknown or already answered. Nothing was changed.`,
      );
    }
    expect(rows.traceRequests).toMatchObject([{ answeredAt: daysAgo(95) }]);
  });

  it("explains itself for anything else", async () => {
    for (const args of [["answered"], ["delete", "a"], ["answered", "a", "b"]])
      expect(await run(...args)).toMatchObject({
        code: 1,
        text: expect.stringContaining("npm run trace:requests"),
      });
  });
});

describe("a command that fails", () => {
  it("says in one sentence that the table is not there", () => {
    expect(
      traceFailure(Object.assign(new Error("x"), { code: "P2021" }), "qa"),
    ).toBe(
      "The table of trace requests does not exist in the qa database: its migration is not applied there.",
    );
  });

  it("never repeats an error's own words, which can hold the database's address", () => {
    const text = traceFailure(
      Object.assign(new Error("can't reach db.example.com:5432"), {
        code: "P1001",
      }),
      "prod",
    );
    expect(text).toBe("The prod database could not be read (P1001).");
    expect(traceFailure(new Error("db.example.com"), "prod")).toBe(
      "The prod database could not be read.",
    );
  });
});
