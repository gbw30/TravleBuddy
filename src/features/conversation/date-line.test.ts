import { describe, expect, it } from "vitest";

import { nightsOf } from "@/features/itinerary/contracts";
import type { CommitmentDto, TripFacts } from "@/features/trips/contracts";
import { fillAll } from "@/lib/wording";

import { emptyTripProfile, type Intent } from "./contracts";
import { nextQuestion } from "./script";
import { decide, intentOfTap, nightsWithoutStay } from "./turn";

// The nights of a trip with a flight back over the date line, in the
// conversation: asked, answered, skipped and said as they are slept
// (TB-ITN-26, TB-ITN-07, #126).

const city = (name: string, country: string, timeZone: string) => ({
  name,
  region: null,
  country,
  latitude: null,
  longitude: null,
  timeZone,
});
const auckland = city("Auckland", "New Zealand", "Pacific/Auckland");
const honolulu = city("Honolulu", "United States", "Pacific/Honolulu");
const facts = (a: number | null, b: number | null) =>
  ({
    cities: [
      { city: auckland, nights: a },
      { city: honolulu, nights: b },
    ],
    startDate: "2027-03-01",
    endDate: "2027-03-06",
    lengthNights: null,
    timeOfYear: null,
  }) as TripFacts;
const thing = (over: Partial<CommitmentDto>): CommitmentDto => ({
  id: over.title ?? "c",
  kind: "STAY",
  title: "Hotel",
  date: null,
  startTime: null,
  endDate: null,
  endTime: null,
  reference: null,
  note: null,
  located: null,
  transport: null,
  ...over,
});
const back = thing({
  kind: "TRANSPORT",
  title: "Flight · Auckland → Honolulu",
  date: "2027-03-03",
  startTime: "10:00",
  endDate: "2027-03-02",
  endTime: "20:00",
  transport: {
    mode: "FLIGHT",
    origin: "Auckland (AKL)",
    destination: "Honolulu (HNL)",
    originZone: "Pacific/Auckland",
    destinationZone: "Pacific/Honolulu",
  },
});
const question = (commitments: CommitmentDto[] = [back]) =>
  nextQuestion({
    facts: facts(null, null),
    commitments: {
      count: commitments.length,
      hasStay: false,
      tickets: commitments,
    },
    profile: emptyTripProfile,
  })!;
const why = "You fly back over the date line, so 2 and 3 March come twice.";
const more = "That is one night more than the calendar shows.";
const turn = (
  intent: Intent,
  on = facts(null, null),
  commitments: CommitmentDto[] = [back],
) => {
  const { change, sentences } = decide({
    intent,
    waiting: question(),
    trip: { facts: on, commitments },
    cities: [],
    days: [],
    limited: false,
  });
  return {
    saved:
      change?.type === "facts"
        ? change.facts.cities?.map(({ nights }) => nights)
        : null,
    says: fillAll(sentences),
  };
};
const tap = (...values: string[]) => turn(intentOfTap(question(), values));

describe("the nights question of a trip that lives two dates twice", () => {
  it("asks for the nights slept and says why there is one more", () => {
    expect(question()).toMatchObject({
      prompt: `How many nights in each city? Auckland and Honolulu share 6 nights. ${why}`,
      share: { total: 6, flown: { tickets: [back] } },
    });
    expect(question([])).toMatchObject({
      prompt:
        "How many nights in each city? Auckland and Honolulu share 5 nights.",
      share: { total: 5 },
    });
    expect(question([]).share).not.toHaveProperty("flown");
  });

  it("takes the nights slept or the calendar's, and says those slept", () => {
    const says = `Got it: Auckland, New Zealand (2 nights), then Honolulu, United States (4 nights). ${why} ${more}`;
    expect(tap("2 in Auckland", "4 in Honolulu")).toEqual({
      saved: [2, 3],
      says,
    });
    expect(tap("2 in Auckland", "3 in Honolulu")).toEqual({
      saved: [2, 3],
      says,
    });
  });

  it("never refuses nights that move the change of city off the flight's date, and says what comes of it", () => {
    expect(tap("3 in Auckland", "3 in Honolulu")).toEqual({
      saved: [3, 2],
      says: "Got it: Auckland, New Zealand (3 nights), then Honolulu, United States (2 nights). Your ticket back over the date line is not on the day you move on now, so the trip has 5 nights.",
    });
  });

  it("still asks again for nights that don't add up, by the nights slept", () => {
    expect(tap("4 in Auckland", "4 in Honolulu")).toEqual({
      saved: null,
      says: `Those add up to 8 nights, but the trip has 6 nights. Please give them again. ${why} ${more}`,
    });
  });

  it("shares them by the ticket when skipped", () => {
    expect(question().skipSays).toBe(
      "I will share the nights by your ticket. Change them under the facts.",
    );
    expect(turn({ type: "skip" })).toEqual({
      saved: [2, 3],
      says: `I shared the nights by your ticket: 2 in Auckland and 4 in Honolulu. Change it under the facts. ${why} ${more}`,
    });
  });
});

describe("the nights with no booked stay", () => {
  const open = (on: TripFacts, ...stays: CommitmentDto[]) =>
    nightsWithoutStay({ facts: on, commitments: [back, ...stays] });
  const inAuckland = thing({
    title: "Auckland hotel",
    date: "2027-03-01",
    endDate: "2027-03-03",
  });
  const inHonolulu = thing({
    title: "Honolulu hotel",
    date: "2027-03-02",
    endDate: "2027-03-06",
  });

  it("counts a date lived twice once in each city", () => {
    for (const on of [facts(2, 3), facts(2, 4), facts(null, null)]) {
      expect(open(on)).toBe(6);
      expect(open(on, inAuckland)).toBe(4);
      expect(open(on, inHonolulu)).toBe(2);
      expect(open(on, inAuckland, inHonolulu)).toBe(0);
    }
    expect(
      nightsWithoutStay({ facts: facts(2, 3), commitments: [inHonolulu] }),
    ).toBe(1);
  });

  it("says why beside the count", () => {
    const { says } = turn(
      { type: "taste", topic: "stay", values: [] },
      facts(2, 3),
    );
    expect(says).toContain(
      `6 nights have no booked stay yet. ${why} ${more} Add a stay`,
    );
  });
});

describe("nights the ticket can't go with", () => {
  it("are changed, and the reply says so", () => {
    const late = {
      ...back,
      date: "2027-03-04",
      endDate: "2027-03-03",
    };
    const on = { ...facts(null, null), endDate: "2027-03-05" } as TripFacts;
    const { saved, says } = turn(
      intentOfTap(question(), ["4 in Auckland", "1 in Honolulu"]),
      on,
      [late],
    );
    expect(saved).toEqual([3, 1]);
    expect(says).toContain(
      "Auckland, New Zealand (3 nights), then Honolulu, United States (2 nights)",
    );
    expect(says).toContain(
      "The nights you gave do not go with your ticket back over the date line, so I changed them.",
    );
    expect(
      turn(intentOfTap(question(), ["3 in Auckland", "2 in Honolulu"]), on, [
        late,
      ]).says,
    ).not.toContain("changed");
    expect(tap("2 in Auckland", "3 in Honolulu").says).not.toContain("changed");
  });
});

describe("nights given with an overnight flight west after the one back", () => {
  it("are saved and said as given", () => {
    const tokyo = city("Tokyo", "Japan", "Asia/Tokyo");
    const on = thing({
      id: "on",
      kind: "TRANSPORT",
      title: "Flight · Honolulu → Tokyo",
      date: "2027-03-06",
      startTime: "11:00",
      endDate: "2027-03-07",
      endTime: "15:00",
    });
    const trip = {
      ...facts(null, null),
      cities: [...facts(null, null).cities, { city: tokyo, nights: null }],
      endDate: "2027-03-09",
    } as TripFacts;
    const asked = nextQuestion({
      facts: trip,
      commitments: { count: 2, hasStay: false, tickets: [back, on] },
      profile: emptyTripProfile,
    })!;
    const { saved, says } = turn(
      intentOfTap(asked, ["2 in Auckland", "5 in Honolulu", "2 in Tokyo"]),
      trip,
      [back, on],
    );
    expect(saved).toEqual([2, 5, 2]);
    expect(says).toContain(
      "Auckland, New Zealand (2 nights), then Honolulu, United States (5 nights), then Tokyo, Japan (2 nights)",
    );
  });
});

it("saves on a skip the nights the slip opens with", () => {
  const tokyo = city("Tokyo", "Japan", "Asia/Tokyo");
  const on = thing({
    id: "on",
    kind: "TRANSPORT",
    title: "Flight · Honolulu → Tokyo",
    date: "2027-03-07",
    startTime: "11:00",
    endDate: "2027-03-08",
    endTime: "15:00",
  });
  const trip = {
    ...facts(null, null),
    cities: [...facts(null, null).cities, { city: tokyo, nights: null }],
    endDate: "2027-03-10",
  } as TripFacts;
  const { saved, says } = turn({ type: "skip" }, trip, [back, on]);
  const kept = {
    ...trip,
    cities: trip.cities.map((stay, at) => ({ ...stay, nights: saved![at] })),
  };
  expect(nightsOf(kept, [back, on]).cities).toEqual([2, 5, 3]);
  expect(says).toContain("2 in Auckland, 5 in Honolulu and 3 in Tokyo");
});
