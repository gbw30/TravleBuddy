import { describe, expect, it } from "vitest";

import { fillAll } from "@/lib/wording";

import type { PlanDay } from "@/features/itinerary/contracts";
import type { CommitmentDto, TripFacts } from "@/features/trips/contracts";

import { emptyTripProfile, type Intent } from "./contracts";
import { QUESTIONS, readiness, type ScriptState } from "./script";
import {
  decide,
  decideDifference,
  intentOfTap,
  labelsOf,
  nightsWithoutStay,
  readinessNote,
  stateAfter,
  type DecideInput,
} from "./turn";

const city = (name: string, country = "Japan") => ({
  name,
  region: null,
  country,
  latitude: 35.6,
  longitude: 139.7,
  timeZone: "Asia/Tokyo",
});
const noFacts: TripFacts = {
  cities: [],
  startDate: null,
  endDate: null,
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: null,
  children: null,
  budgetAmount: null,
  budgetCurrency: null,
  budgetBasis: null,
  budgetFirmness: null,
  purpose: null,
};
const tokyoInMay: TripFacts = {
  ...noFacts,
  cities: [{ city: city("Tokyo"), nights: 4 }],
  startDate: "2027-05-10",
  endDate: "2027-05-14",
};
const stay = (date: string | null, endDate: string | null): CommitmentDto => ({
  id: `stay-${date}`,
  kind: "STAY",
  title: "Hotel",
  date,
  startTime: null,
  endDate,
  endTime: null,
  reference: null,
  note: null,
  located: null,
  transport: null,
});
const days: PlanDay[] = [1, 2, 3].map((number) => ({
  day: number,
  date: `2027-05-1${number - 1}`,
  city: "Tokyo",
  stayNote: null,
  returnNote: null,
  entries: [
    number === 1
      ? {
          type: "place",
          slotId: "d1-morning",
          kind: "morning",
          cityKey: "tokyo|japan",
          city: "Tokyo",
          placeId: "p1",
          start: "09:00",
          minutes: 90,
          minutesEstimated: true,
          travelIn: null,
          flags: [],
        }
      : {
          type: "open",
          slotId: `d${number}-morning`,
          kind: "morning",
          start: "09:00",
          cityKey: "tokyo|japan",
          city: "Tokyo",
        },
    {
      type: "open",
      slotId: `d${number}-lunch`,
      kind: "lunch",
      start: "12:30",
      cityKey: "tokyo|japan",
      city: "Tokyo",
    },
  ],
}));

const runFull = (intent: Intent, over: Partial<DecideInput> = {}) =>
  decide({
    intent,
    waiting: null,
    trip: { facts: noFacts, commitments: [] },
    cities: [],
    days: [],
    limited: false,
    ...over,
  });
/** The decision without its sentences, which have their own test. */
const run = (intent: Intent, over: Partial<DecideInput> = {}) => {
  const { sentences, ...decision } = runFull(intent, over);
  void sentences;
  return decision;
};

describe("what the agent says", () => {
  it("is the fill of named sentences, each fact with a source", () => {
    const decision = runFull(
      { type: "facts", adults: 2, purpose: "{a gap}" },
      { waiting: QUESTIONS.pace },
    );
    expect(decision.says).toBe(fillAll(decision.sentences));
    expect(decision.sentences[0]).toMatchObject({
      template: "facts-saved",
      version: 1,
    });
    expect(decision.sentences[0].facts[0].source).toEqual({
      type: "traveller",
      ref: "message:previous",
    });
    expect(decision.says).toContain("the trip is for: {a gap}");
    const taste = runFull({
      type: "taste",
      topic: "pace",
      values: ["relaxed"],
    });
    expect(taste.sentences[0].facts[0].source).toEqual({
      type: "traveller",
      ref: "trip-taste:pace",
    });
  });
});

describe("tapped choices", () => {
  it("become a taste answer made of the question's own values", () => {
    expect(
      intentOfTap(QUESTIONS.interests, [
        "museums",
        "views",
        "museums",
        "casinos",
      ]),
    ).toEqual({
      type: "taste",
      topic: "interests",
      values: ["museums", "views"],
    });
    expect(intentOfTap(QUESTIONS.pace, ["relaxed", "packed"])).toMatchObject({
      values: ["relaxed"],
    });
    expect(intentOfTap(QUESTIONS.pace, ["warp speed"])).toEqual({
      type: "none",
    });
  });

  it("become facts for a fact question", () => {
    expect(intentOfTap(QUESTIONS.who, ["2+1"])).toEqual({
      type: "facts",
      adults: 2,
      children: 1,
    });
    expect(intentOfTap(QUESTIONS.firmness, ["FLEXIBLE+FIXED"])).toEqual({
      type: "facts",
      datesFirmness: "FLEXIBLE",
      budgetFirmness: "FIXED",
    });
    expect(intentOfTap(QUESTIONS.purpose, ["Honeymoon"])).toEqual({
      type: "facts",
      purpose: "Honeymoon",
    });
    expect(intentOfTap(QUESTIONS.decided, ["nothing"])).toEqual({
      type: "skip",
    });
  });

  it("are shown by their labels", () => {
    expect(labelsOf(QUESTIONS.interests, ["museums", "views"])).toEqual([
      "Museums and exhibitions",
      "Views",
    ]);
  });
});

describe("a skip", () => {
  it("uses the default for a taste question and says so", () => {
    expect(run({ type: "skip" }, { waiting: QUESTIONS.pace })).toEqual({
      change: {
        type: "taste",
        topic: "pace",
        answer: { values: ["balanced"], source: "default" },
      },
      says: "I will keep a balanced pace.",
    });
  });

  it("leaves breakfast out when the question is skipped, and says so", () => {
    expect(run({ type: "skip" }, { waiting: QUESTIONS.breakfast })).toEqual({
      change: {
        type: "taste",
        topic: "breakfast",
        answer: { values: ["none"], source: "default" },
      },
      says: "I will leave breakfast out; tell me if you want some.",
    });
  });

  it("goes by what is remembered when the profile can answer, kept as a default", () => {
    const waiting = {
      ...QUESTIONS.interests,
      remembered: ["museums", "views"],
    };
    expect(run({ type: "skip" }, { waiting })).toEqual({
      change: {
        type: "taste",
        topic: "interests",
        answer: { values: ["museums", "views"], source: "default" },
      },
      says: "I will go with what I remember: museums and exhibitions and views.",
    });
  });

  it("remembers a skipped fact question and says what it will assume", () => {
    expect(run({ type: "skip" }, { waiting: QUESTIONS.who })).toEqual({
      change: { type: "skip_fact", topic: "who" },
      says: "I will plan for two adults until you tell me otherwise.",
    });
  });

  it("changes nothing when no question is waiting", () => {
    expect(run({ type: "skip" })).toMatchObject({
      change: null,
    });
  });
});

describe("the nights in each city (2B)", () => {
  const place = (name: string) => city(name, "Portugal");
  const facts: TripFacts = {
    ...noFacts,
    cities: [
      { city: place("Lisbon"), nights: null },
      { city: place("Porto"), nights: null },
    ],
    startDate: "2027-04-10",
    endDate: "2027-04-16",
  };
  const trip = { facts, commitments: [] };
  const waiting = {
    ...QUESTIONS.nights,
    share: {
      cities: [
        { name: "Lisbon", nights: null },
        { name: "Porto", nights: null },
      ],
      total: 6,
      startDate: "2027-04-10",
    },
  };
  const nights = (...pairs: [string, number][]): Intent => ({
    type: "facts",
    nights: pairs.map(([name, count]) => ({ city: name, nights: count })),
  });

  it("splits the nights evenly when skipped, the earlier cities taking any extra, and says so", () => {
    expect(run({ type: "skip" }, { waiting, trip })).toEqual({
      change: {
        type: "facts",
        facts: {
          cities: [
            { city: place("Lisbon"), nights: 3 },
            { city: place("Porto"), nights: 3 },
          ],
        },
      },
      says: "I split the nights evenly: 3 in Lisbon and 3 in Porto. Change it under the facts.",
    });
    const week = { ...facts, endDate: "2027-04-17" };
    expect(
      run({ type: "skip" }, { waiting, trip: { facts: week, commitments: [] } })
        .says,
    ).toBe(
      "I split the nights evenly: 4 in Lisbon and 3 in Porto. Change it under the facts.",
    );
    const one = {
      ...facts,
      cities: [facts.cities[0], { ...facts.cities[1], nights: 1 }],
    };
    expect(
      run({ type: "skip" }, { waiting, trip: { facts: one, commitments: [] } })
        .says,
    ).toBe(
      "I kept the nights you set and split the rest evenly: 5 in Lisbon and 1 in Porto. Change it under the facts.",
    );
    // Nights set that leave too few for the rest are shared out afresh, and
    // the agent does not claim to have kept them.
    const three = {
      ...facts,
      cities: [
        { city: place("Lisbon"), nights: 5 },
        { city: place("Porto"), nights: null },
        { city: place("Faro"), nights: null },
      ],
    };
    expect(
      run(
        { type: "skip" },
        { waiting, trip: { facts: three, commitments: [] } },
      ),
    ).toEqual({
      change: {
        type: "facts",
        facts: {
          cities: [
            { city: place("Lisbon"), nights: 2 },
            { city: place("Porto"), nights: 2 },
            { city: place("Faro"), nights: 2 },
          ],
        },
      },
      says: "The nights you set did not fit the trip, so I split them all evenly: 2 in Lisbon, 2 in Porto and 2 in Faro. Change it under the facts.",
    });
    // A set value that happens to match the fresh split is no reason to say
    // "kept" while another set value is dropped.
    const dropped = {
      ...facts,
      cities: [
        { city: place("Lisbon"), nights: 2 },
        { city: place("Porto"), nights: null },
        { city: place("Faro"), nights: 9 },
      ],
    };
    expect(
      run(
        { type: "skip" },
        { waiting, trip: { facts: dropped, commitments: [] } },
      ).says,
    ).toBe(
      "The nights you set did not fit the trip, so I split them all evenly: 2 in Lisbon, 2 in Porto and 2 in Faro. Change it under the facts.",
    );
  });

  it("sets the nights aside, and says so, when they cannot be split", () => {
    // 200 nights over two cities would put 100 in each, past the 90 a city may have.
    const long = {
      ...facts,
      startDate: null,
      endDate: null,
      lengthNights: 200,
      timeOfYear: 4,
    };
    expect(
      run(
        { type: "skip" },
        { waiting, trip: { facts: long, commitments: [] } },
      ),
    ).toEqual({
      change: { type: "skip_fact", topic: "nights" },
      says: "I could not split the nights between the cities, so I left them unset. Set them under the facts.",
    });
  });

  it("never rewords what it says about the nights: each sentence names the facts or asks again", () => {
    const fixedOnly = (decision: { sentences?: { fixed?: boolean }[] }) =>
      decision.sentences?.every((said) => said.fixed === true);
    expect(fixedOnly(runFull({ type: "skip" }, { waiting, trip }))).toBe(true);
    for (const pairs of [
      [["Lisbon", 4]],
      [
        ["Lisbon", 4],
        ["Porto", 3],
      ],
      [
        ["Lisbon", 3],
        ["Porto", 2],
        ["Faro", 1],
      ],
    ] as [string, number][][]) {
      expect(fixedOnly(runFull(nights(...pairs), { waiting, trip }))).toBe(
        true,
      );
    }
  });

  it("saves nights that name every city and add up to the trip", () => {
    expect(run(nights(["Lisbon", 4], ["porto", 2]), { waiting, trip })).toEqual(
      {
        change: {
          type: "facts",
          facts: {
            cities: [
              { city: place("Lisbon"), nights: 4 },
              { city: place("Porto"), nights: 2 },
            ],
          },
        },
        says: "Got it: Lisbon, Portugal (4 nights), then Porto, Portugal (2 nights).",
      },
    );
  });

  it("says what is wrong and asks again when a city is missing, the total is off, or a city has no night", () => {
    expect(run(nights(["Lisbon", 4]), { waiting, trip })).toEqual({
      change: null,
      says: "I need the nights in Porto as well. Please give a number for every city.",
    });
    expect(run(nights(["Lisbon", 4], ["Porto", 3]), { waiting, trip })).toEqual(
      {
        change: null,
        says: "Those add up to 7 nights, but the trip has 6 nights. Please give them again.",
      },
    );
    expect(run(nights(["Lisbon", 6], ["Porto", 0]), { waiting, trip })).toEqual(
      {
        change: null,
        says: "Every city needs at least one night. Please give them again.",
      },
    );
    expect(
      run(nights(["Lisbon", 3], ["Porto", 2], ["Faro", 1]), { waiting, trip }),
    ).toEqual({
      change: null,
      says: "I could not match Faro to a city of this trip. Please give the nights again.",
    });
  });

  it("saves cities and their nights given together on a trip with no cities yet", () => {
    const told: Intent = {
      type: "facts",
      cities: ["Lisbon", "Porto"],
      nights: [
        { city: "Lisbon", nights: 4 },
        { city: "Porto", nights: 2 },
      ],
    };
    const empty = { facts: noFacts, commitments: [] };
    expect(
      run(told, { trip: empty, cities: [place("Lisbon"), place("Porto")] }),
    ).toEqual({
      change: {
        type: "facts",
        facts: {
          cities: [
            { city: place("Lisbon"), nights: 4 },
            { city: place("Porto"), nights: 2 },
          ],
        },
      },
      says: "Got it: Lisbon, Portugal (4 nights), then Porto, Portugal (2 nights).",
    });
    // The total is the message's own when it gives one.
    expect(
      run(
        { ...told, lengthNights: 5 },
        { trip: empty, cities: [place("Lisbon"), place("Porto")] },
      ),
    ).toEqual({
      change: null,
      says: "Those add up to 6 nights, but the trip has 5 nights. Please give them again.",
    });
    // With no city found, the nights wait and the rest is saved.
    const lost = runFull(
      { ...told, adults: 2 },
      { trip: empty, cities: [null, null] },
    );
    expect(lost.change).toEqual({ type: "facts", facts: { adults: 2 } });
    expect(lost.says).toBe(
      'Got it: 2 adults. I could not find "Lisbon" and "Porto". Please pick them under the facts. The trip has no cities yet, so I did not set the nights. Give them again once it has its cities.',
    );
    expect(lost.sentences.every((made, i) => i === 0 || made.fixed)).toBe(true);
  });

  it("reads the nights slip's tap as one value per city", () => {
    expect(intentOfTap(waiting, ["4 in Lisbon", "2 in Porto"])).toEqual(
      nights(["Lisbon", 4], ["Porto", 2]),
    );
  });
});

describe("a taste answer", () => {
  it("is saved as told, in the traveller's words back", () => {
    expect(
      run(
        { type: "taste", topic: "interests", values: ["museums", "views"] },
        { waiting: QUESTIONS.interests },
      ),
    ).toEqual({
      change: {
        type: "taste",
        topic: "interests",
        answer: { values: ["museums", "views"], source: "told" },
      },
      says: "Noted: museums and exhibitions and views.",
    });
  });

  it("is saved even when a different question is waiting", () => {
    const decision = run(
      { type: "taste", topic: "food", values: ["vegetarian"] },
      { waiting: QUESTIONS.pace },
    );
    expect(decision.change).toMatchObject({ type: "taste", topic: "food" });
  });

  it("says how many nights have no booked stay when the stay question is answered", () => {
    const trip = {
      facts: tokyoInMay,
      commitments: [stay("2027-05-10", "2027-05-12")],
    };
    expect(
      run({ type: "taste", topic: "stay", values: ["hotel"] }, { trip }).says,
    ).toBe(
      "Noted: a hotel. 2 nights have no booked stay yet. Add a stay under Already decided when you book one.",
    );
    // How many nights lack a stay is never reworded: a rewording once dropped its verb.
    const sentences = runFull(
      { type: "taste", topic: "stay", values: ["hotel"] },
      { trip },
    ).sentences!;
    expect(
      sentences.find(({ template }) => template === "stay-nights-open")?.fixed,
    ).toBe(true);
  });
});

describe("nights without a booked stay", () => {
  it("counts the nights no stay covers", () => {
    const of = (...commitments: CommitmentDto[]) =>
      nightsWithoutStay({ facts: tokyoInMay, commitments });
    expect(of()).toBe(4);
    expect(of(stay("2027-05-10", "2027-05-14"))).toBe(0);
    expect(
      of(stay("2027-05-10", "2027-05-11"), stay("2027-05-13", "2027-05-14")),
    ).toBe(2);
    // A stay with no dates covers nothing that can be counted.
    expect(of(stay(null, null))).toBe(4);
  });

  it("goes by the length when there are no dates, and cannot tell once a stay exists", () => {
    const rough = { ...noFacts, lengthNights: 5 };
    expect(nightsWithoutStay({ facts: rough, commitments: [] })).toBe(5);
    expect(
      nightsWithoutStay({ facts: rough, commitments: [stay(null, null)] }),
    ).toBeNull();
    expect(nightsWithoutStay({ facts: noFacts, commitments: [] })).toBeNull();
  });
});

describe("facts", () => {
  it("sets the cities of a trip that has none, once each is found", () => {
    const decision = run(
      { type: "facts", cities: ["tokyo", "kyoto"] },
      { waiting: QUESTIONS.where, cities: [city("Tokyo"), city("Kyoto")] },
    );
    expect(decision.change).toEqual({
      type: "facts",
      facts: {
        cities: [
          { city: city("Tokyo"), nights: null },
          { city: city("Kyoto"), nights: null },
        ],
      },
    });
    expect(decision.says).toBe("Got it: Tokyo, Japan, then Kyoto, Japan.");
  });

  it("saves no city when one of them was not found, and says which", () => {
    expect(
      run(
        { type: "facts", cities: ["Tokyo", "Atlantis"] },
        { waiting: QUESTIONS.where, cities: [city("Tokyo"), null] },
      ),
    ).toEqual({
      change: null,
      says: 'I could not find "Atlantis". Please pick it under the facts.',
    });
  });

  it("does not replace cities a trip already has, but saves the other facts", () => {
    const decision = run(
      { type: "facts", cities: ["Kyoto"], adults: 2, children: 0 },
      { trip: { facts: tokyoInMay, commitments: [] }, cities: [city("Kyoto")] },
    );
    expect(decision.change).toEqual({
      type: "facts",
      facts: { adults: 2, children: 0 },
    });
    expect(decision.says).toBe(
      "Got it: 2 adults. The cities are already set. You can change them under the facts.",
    );
  });

  it("says so when the city lookup cannot be reached", () => {
    expect(
      run({ type: "facts", cities: ["Tokyo"] }, { cities: "unavailable" }),
    ).toMatchObject({
      change: null,
      says: "I cannot look up cities right now. Please add them under the facts.",
    });
  });

  it("saves dates, and refuses dates that would end the trip before it starts", () => {
    expect(
      run(
        { type: "facts", startDate: "2027-05-10", endDate: "2027-05-14" },
        { waiting: QUESTIONS.when },
      ),
    ).toEqual({
      change: {
        type: "facts",
        facts: { startDate: "2027-05-10", endDate: "2027-05-14" },
      },
      says: "Got it: Mon, 10 May 2027 to Fri, 14 May 2027.",
    });
    // The trip already ends on 14 May; a new start after that is not saved.
    expect(
      run(
        { type: "facts", startDate: "2027-06-01" },
        { trip: { facts: tokyoInMay, commitments: [] } },
      ),
    ).toMatchObject({
      change: null,
      says: "Those dates would end the trip before it starts. Please give me both dates.",
    });
    expect(
      run({ type: "facts", startDate: "2027-05-14", endDate: "2027-05-10" })
        .change,
    ).toBeNull();
  });

  it("refuses a date that does not exist", () => {
    const decision = run({ type: "facts", startDate: "2027-02-30" });
    expect(decision.change).toBeNull();
    expect(decision.says).toMatch(/^That does not fit:/);
  });

  it("saves a length with a month, who is travelling, and a purpose", () => {
    expect(run({ type: "facts", lengthNights: 5, timeOfYear: 10 }).says).toBe(
      "Got it: 5 nights in October.",
    );
    expect(run({ type: "facts", adults: 2, children: 2 }).says).toBe(
      "Got it: 2 adults and 2 children.",
    );
    expect(run({ type: "facts", adults: 1, children: 0 }).says).toBe(
      "Got it: 1 adult.",
    );
    expect(
      run(
        { type: "facts", purpose: "Honeymoon" },
        { waiting: QUESTIONS.purpose },
      ),
    ).toMatchObject({
      says: "Got it: the trip is for: Honeymoon.",
    });
  });

  it("saves a budget for the trip unless it is per day, and asks the currency when there is none", () => {
    expect(
      run({ type: "facts", budgetAmount: 300000, budgetCurrency: "JPY" }),
    ).toMatchObject({
      change: {
        facts: {
          budgetAmount: 300000,
          budgetCurrency: "JPY",
          budgetBasis: "TRIP",
        },
      },
      says: "Got it: a budget of 300,000 JPY for the trip.",
    });
    expect(
      run({
        type: "facts",
        budgetAmount: 150,
        budgetCurrency: "EUR",
        budgetBasis: "DAY",
      }).says,
    ).toBe("Got it: a budget of 150 EUR a day.");
    expect(run({ type: "facts", budgetAmount: 2000 })).toEqual({
      change: null,
      says: "Which currency is that budget in?",
    });
    // A new amount keeps the currency the trip already has.
    const trip = {
      facts: {
        ...noFacts,
        budgetCurrency: "USD" as const,
        budgetBasis: "DAY" as const,
      },
      commitments: [],
    };
    expect(run({ type: "facts", budgetAmount: 90 }, { trip }).change).toEqual({
      type: "facts",
      facts: { budgetAmount: 90, budgetBasis: "DAY" },
    });
  });
});

describe("a commitment told in conversation", () => {
  it("is checked like the form's and added with its day and time", () => {
    expect(
      run(
        {
          type: "commitment",
          kind: "RESERVATION",
          title: "teamLab Planets",
          date: "2027-05-13",
          startTime: "15:00",
        },
        { waiting: QUESTIONS.decided },
      ),
    ).toEqual({
      change: {
        type: "commitment",
        commitment: {
          kind: "RESERVATION",
          title: "teamLab Planets",
          date: "2027-05-13",
          startTime: "15:00",
          endDate: null,
          endTime: null,
          timeShape: null,
          reference: null,
          note: null,
          located: null,
          transportMode: null,
        },
      },
      says: "Added to what is already decided: teamLab Planets on Thu, 13 May 2027 at 15:00.",
    });
  });

  it("adds a ticket only with its type, and asks for it otherwise", () => {
    const ticket = {
      type: "commitment" as const,
      kind: "TRANSPORT" as const,
      title: "Train to Kyoto",
    };
    expect(run({ ...ticket, transportMode: "TRAIN" }).change).toMatchObject({
      type: "commitment",
      commitment: { kind: "TRANSPORT", transportMode: "TRAIN" },
    });
    expect(run(ticket)).toEqual({
      change: null,
      says: "I could not add that: A ticket needs its type: flight, train, bus or ferry. You can add it under Already decided.",
    });
  });

  it("is added without a day when none was given, and says so", () => {
    expect(
      run({ type: "commitment", kind: "MUST_SEE", title: "Ghibli Museum" })
        .says,
    ).toBe(
      "Added to what is already decided: Ghibli Museum. It has no day yet. Set one under Already decided.",
    );
  });

  it("is refused with the form's own message when it does not fit", () => {
    expect(
      run({
        type: "commitment",
        kind: "RESERVATION",
        title: "Dinner",
        startTime: "19:00",
      }),
    ).toEqual({
      change: null,
      says: "I could not add that: A time needs a date. You can add it under Already decided.",
    });
  });
});

describe("a day to work on", () => {
  it("points at the day's first open slot, or the part named", () => {
    expect(run({ type: "go_to", day: 2 }, { days })).toEqual({
      change: { type: "go_to", slotId: "d2-morning" },
      says: "Day 2 it is.",
    });
    expect(run({ type: "go_to", day: 1 }, { days }).change).toEqual({
      type: "go_to",
      slotId: "d1-lunch",
    });
    expect(
      run({ type: "go_to", day: 1, part: "morning" }, { days }),
    ).toMatchObject({
      change: { slotId: "d1-morning" },
      says: "Day 1 it is, morning.",
    });
  });

  it("says how long the trip is when the day does not exist, and what is missing when no day does", () => {
    expect(run({ type: "go_to", day: 9 }, { days })).toMatchObject({
      change: null,
      says: "This trip has 3 days.",
    });
    expect(run({ type: "go_to", day: 1 }).says).toBe(
      "I cannot lay out the days yet. I need to know where you are going and when.",
    );
  });
});

describe("a message the agent cannot act on", () => {
  it("is answered with what the traveller can do, and with the limited mode named when it applies", () => {
    expect(run({ type: "none" }, { waiting: QUESTIONS.pace }).says).toBe(
      "I did not catch that. You can tap a choice, type a short answer, or skip the question.",
    );
    expect(run({ type: "none" }).says).toMatch(
      /^I did not catch that\. You can tell me a fact/,
    );
    expect(
      run({ type: "none" }, { waiting: QUESTIONS.pace, limited: true }).says,
    ).toMatch(/^I am in a limited mode/);
    expect(run({ type: "none" }, { limited: true })).toMatchObject({
      change: null,
    });
  });
});

describe("something worth remembering for every trip", () => {
  it("is offered when a dietary rule is given for a trip, in words the profile can file", () => {
    const decision = run(
      { type: "taste", topic: "food", values: ["vegetarian", "gluten-free"] },
      { waiting: QUESTIONS.food },
    );
    expect(decision).toEqual({
      change: {
        type: "taste",
        topic: "food",
        answer: { values: ["vegetarian", "gluten-free"], source: "told" },
      },
      says: "Noted: vegetarian and gluten-free.",
      offer: { texts: ["Vegetarian", "Gluten-free"], hard: true },
    });
  });

  it("is not offered for a rule the profile already holds, or for no restrictions", () => {
    expect(
      run(
        { type: "taste", topic: "food", values: ["vegetarian"] },
        { knownRules: ["vegetarian"] },
      ).offer,
    ).toBeUndefined();
    expect(
      run(
        { type: "taste", topic: "food", values: ["vegetarian", "vegan"] },
        { knownRules: ["vegetarian"] },
      ).offer,
    ).toEqual({
      texts: ["Vegan"],
      hard: true,
    });
    expect(
      run({ type: "taste", topic: "food", values: ["none"] }).offer,
    ).toBeUndefined();
    expect(
      run({ type: "taste", topic: "pace", values: ["relaxed"] }).offer,
    ).toBeUndefined();
  });

  it("is offered, and nothing is changed, when the traveller says something about themselves in general", () => {
    expect(
      run({ type: "statement", text: "I'm allergic to shellfish", rule: true }),
    ).toEqual({
      change: null,
      says: "You said: “I'm allergic to shellfish”.",
      offer: { texts: ["I'm allergic to shellfish"], hard: true },
    });
    expect(run({ type: "statement", text: "I hate queues" }).offer).toEqual({
      texts: ["I hate queues"],
      hard: false,
    });
  });
});

describe("an answer to why this trip is different", () => {
  const question = QUESTIONS.difference;

  it("marks the trip as different with the purpose tapped", () => {
    expect(
      decideDifference(question, { type: "answer", values: ["Honeymoon"] }),
    ).toMatchObject({
      said: "Yes, it is a honeymoon",
      change: { type: "difference", because: "Honeymoon" },
      says: "Understood: this trip is different. I will plan it your way, and I will not take it as your usual.",
    });
  });

  it("leaves it an ordinary trip for 'no', a skip, or a typed no", () => {
    const ordinary = {
      change: { type: "difference", because: null },
      says: "Understood. I will treat it as an ordinary trip.",
    };
    expect(
      decideDifference(question, { type: "answer", values: ["ordinary"] }),
    ).toMatchObject({ ...ordinary, said: "No, just this once" });
    expect(decideDifference(question, { type: "skip" })).toMatchObject({
      ...ordinary,
      said: "Skip",
    });
    for (const text of ["No", "not really, same as usual", "It isn't"]) {
      expect(
        decideDifference(question, { type: "say", text }),
        text,
      ).toMatchObject(ordinary);
    }
  });

  it("takes typed words as the traveller's own reason", () => {
    expect(
      decideDifference(question, {
        type: "say",
        text: " We are travelling with my parents ",
      }),
    ).toMatchObject({
      said: "We are travelling with my parents",
      change: {
        type: "difference",
        because: "We are travelling with my parents",
      },
    });
    expect(
      (
        decideDifference(question, { type: "say", text: "x".repeat(200) })
          ?.change as { because: string }
      ).because,
    ).toHaveLength(120);
  });

  it("is null for a tapped value that is not one of the choices", () => {
    expect(
      decideDifference(question, { type: "answer", values: ["Holiday"] }),
    ).toBeNull();
  });

  it("settles the question in the script's state", () => {
    const state = {
      facts: noFacts,
      commitments: { count: 0, hasStay: false },
      profile: emptyTripProfile,
    };
    expect(
      stateAfter(state, { type: "difference", because: "Work" }).differs,
    ).toBe(true);
    expect(
      stateAfter(state, { type: "difference", because: null }).differs,
    ).toBe(false);
  });
});

describe("saying when a topic becomes ready", () => {
  const state = (over: Partial<ScriptState> = {}): ScriptState => ({
    facts: noFacts,
    commitments: { count: 0, hasStay: false },
    profile: emptyTripProfile,
    ...over,
  });
  const note = (
    before: ScriptState,
    intent: Intent,
    over: Partial<DecideInput> = {},
  ) => {
    const { change } = run(intent, {
      trip: { facts: before.facts, commitments: [] },
      ...over,
    });
    return fillAll(
      readinessNote(
        readiness(before),
        readiness(stateAfter(before, change)),
        change,
      ),
    );
  };

  it("says what is still needed after a fact that is not enough", () => {
    expect(
      note(
        state(),
        { type: "facts", cities: ["Tokyo"] },
        { cities: [city("Tokyo")] },
      ),
    ).toBe("Before I can suggest places I still need when, or for how long.");
  });

  it("says when it can start suggesting places, and when it can suggest meals", () => {
    const withCity = state({
      facts: { ...noFacts, cities: tokyoInMay.cities },
    });
    expect(
      note(withCity, {
        type: "facts",
        startDate: "2027-05-10",
        endDate: "2027-05-14",
      }),
    ).toBe("I know enough to start suggesting places for your days.");
    const ready = state({ facts: tokyoInMay });
    expect(
      note(ready, { type: "taste", topic: "food", values: ["vegetarian"] }),
    ).toBe("I think I know enough to suggest places to eat.");
    expect(
      note(ready, { type: "taste", topic: "pace", values: ["relaxed"] }),
    ).toBe("");
  });

  it("moves the script on after a skipped fact and after a commitment", () => {
    const skipped = stateAfter(state(), { type: "skip_fact", topic: "budget" });
    expect(skipped.profile.skippedFacts).toEqual(["budget"]);
    const added = stateAfter(
      state(),
      run({ type: "commitment", kind: "STAY", title: "Hotel" }).change,
    );
    expect(added.commitments.count).toBe(1);
  });
});
