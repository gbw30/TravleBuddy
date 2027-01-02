import { describe, expect, it } from "vitest";

import type { CommitmentDto } from "@/features/trips/contracts";

import {
  emptyPlanState,
  extraNightWords,
  nightsOf,
  nightsToSave,
  type NightFacts,
} from "./contracts";
import { buildPlanView } from "./day-plan";
import { displacedPicks } from "./plan-actions";

// How many nights a trip has, from the calendar its plan is laid out by
// (TB-ITN-26, TB-ITN-07, #126).

const city = (name: string, country: string, timeZone: string | null) => ({
  name,
  region: null,
  country,
  latitude: null,
  longitude: null,
  timeZone,
});
const auckland = city("Auckland", "New Zealand", "Pacific/Auckland");
const honolulu = city("Honolulu", "United States", "Pacific/Honolulu");
const tokyo = city("Tokyo", "Japan", "Asia/Tokyo");
const london = city("London", "United Kingdom", "Europe/London");
type City = typeof tokyo | ReturnType<typeof city>;

/** "2027-03-03 10:00" to "2027-03-02 20:00". */
const flight = (
  from: City,
  to: City,
  leaves: string,
  lands: string,
  over: Partial<CommitmentDto> = {},
): CommitmentDto => ({
  id: `${from.name}-${leaves}`,
  kind: "TRANSPORT",
  title: `Flight · ${from.name} → ${to.name}`,
  date: leaves.slice(0, 10),
  startTime: leaves.slice(11) || null,
  endDate: lands.slice(0, 10),
  endTime: lands.slice(11) || null,
  reference: null,
  note: null,
  located: null,
  transport: {
    mode: "FLIGHT",
    origin: from.name,
    destination: to.name,
    originZone: from.timeZone,
    destinationZone: to.timeZone,
  },
  ...over,
});
const back = flight(auckland, honolulu, "2027-03-03 10:00", "2027-03-02 20:00");
const trip = (
  cities: [City, number | null][],
  startDate: string | null = "2027-03-01",
  endDate: string | null = "2027-03-06",
  lengthNights: number | null = null,
): NightFacts => ({
  cities: cities.map(([at, nights]) => ({ city: at, nights })),
  startDate,
  endDate,
  lengthNights,
});
const two = (a: number | null, b: number | null) =>
  trip([
    [auckland, a],
    [honolulu, b],
  ]);
const daysOf = (facts: NightFacts, commitments: CommitmentDto[]) =>
  buildPlanView(emptyPlanState, {
    facts: { ...facts, timeOfYear: null },
    commitments,
    places: {},
  }).days.map(({ date, city }) => `${date} ${city}`);

describe("the nights slept with a flight back over the date line", () => {
  it("is one more than the calendar's, in the city the flight reaches", () => {
    // Saved shared over the dates, or as slept: read the same.
    for (const facts of [two(2, 3), two(2, 4)])
      expect(nightsOf(facts, [back])).toEqual({
        total: 6,
        cities: [2, 4],
        shared: [2, 3],
        saved: [2, 3],
        twice: ["2027-03-02", "2027-03-03"],
        dates: [
          "2027-03-01",
          "2027-03-02",
          "2027-03-02",
          "2027-03-03",
          "2027-03-04",
          "2027-03-05",
        ],
        flies: true,
      });
  });

  it("is known before the nights are, from the flight's own date", () => {
    for (const facts of [
      two(null, null),
      two(2, null),
      two(null, 3),
      two(null, 4),
    ]) {
      const nights = nightsOf(facts, [back]);
      expect(nights).toMatchObject({
        total: 6,
        shared: [2, 3],
        twice: ["2027-03-02", "2027-03-03"],
      });
      expect(nights.cities[1]).toBe(facts.cities[1].nights && 4);
    }
    // Shared by the flight's date, not evenly, over three cities too.
    const on = flight(honolulu, tokyo, "2027-03-06 11:00", "2027-03-07 15:00");
    const three = (...nights: (number | null)[]) =>
      trip(
        [
          [auckland, nights[0]],
          [honolulu, nights[1]],
          [tokyo, nights[2]],
        ],
        "2027-03-01",
        "2027-03-09",
      );
    expect(nightsOf(three(null, null, null), [back, on])).toMatchObject({
      total: 9,
      shared: [2, 3, 3],
    });
    // The tickets counted four nights slept in Honolulu.
    expect(nightsOf(three(2, 4, null), [back, on])).toMatchObject({
      total: 9,
      cities: [2, 4, null],
      shared: [2, 3, 3],
    });
  });

  it("counts a night on board of another flight once, and two flights back twice", () => {
    const on = flight(honolulu, tokyo, "2027-03-03 11:00", "2027-03-04 15:00");
    const aboard = nightsOf(
      trip([
        [auckland, 2],
        [honolulu, 1],
        [tokyo, 2],
      ]),
      [back, on],
    );
    expect(aboard).toMatchObject({
      total: 6,
      twice: back && ["2027-03-02", "2027-03-03"],
    });
    expect(aboard.cities.reduce<number>((sum, n) => sum + n!, 0)).toBe(6);

    const again = flight(
      tokyo,
      honolulu,
      "2027-03-09 20:00",
      "2027-03-08 23:00",
    );
    const twice = nightsOf(
      trip(
        [
          [auckland, 2],
          [honolulu, 3],
          [tokyo, 3],
          [honolulu, 2],
        ],
        "2027-03-01",
        "2027-03-11",
      ),
      [back, again],
    );
    expect(twice).toMatchObject({ total: 12, cities: [2, 4, 3, 3] });
    expect(extraNightWords(twice)).toEqual({
      why: "You fly back over the date line, so 2, 3, 8 and 9 March come twice.",
      more: "That is two nights more than the calendar shows.",
      extra: 2,
    });
  });

  it("says why in words true for the trip", () => {
    expect(extraNightWords(nightsOf(two(2, 3), [back]))).toEqual({
      why: "You fly back over the date line, so 2 and 3 March come twice.",
      more: "That is one night more than the calendar shows.",
      extra: 1,
    });
    const months = nightsOf(
      trip(
        [
          [auckland, 2],
          [honolulu, 3],
        ],
        "2027-02-27",
        "2027-03-04",
      ),
      [flight(auckland, honolulu, "2027-03-01 10:00", "2027-02-28 20:00")],
    );
    expect(extraNightWords(months)!.why).toContain("28 February and 1 March");
    const boat = nightsOf(two(2, 3), [
      {
        ...back,
        transport: { ...back.transport!, mode: "FERRY" },
      },
    ]);
    expect(extraNightWords(boat)!.why).toMatch(/^You go back/);
  });
});

describe("a trip without a flight back between two of its cities", () => {
  const same = (
    facts: NightFacts,
    commitments: CommitmentDto[],
    total: number | null,
  ) => {
    const entered = facts.cities.map(({ nights }) => nights);
    const nights = nightsOf(facts, commitments);
    expect(nights).toMatchObject({
      total,
      cities: entered,
      shared: entered,
      twice: [],
    });
    expect(extraNightWords(nights)).toBeNull();
  };

  it("keeps every number: no ticket, a flight west, a night on board", () => {
    same(two(2, 3), [], 5);
    // Over the line the other way: a date is skipped, not repeated.
    const west = flight(
      honolulu,
      auckland,
      "2027-03-03 10:00",
      "2027-03-04 17:00",
    );
    same(
      trip([
        [honolulu, 2],
        [auckland, 3],
      ]),
      [west],
      5,
    );
    const night = flight(tokyo, london, "2027-03-03 23:00", "2027-03-04 06:00");
    for (const nights of [2, 3])
      same(
        trip([
          [tokyo, 2],
          [london, nights],
        ]),
        [night],
        5,
      );
    // Nights that don't fill the dates stay as they were entered.
    same(two(1, 2), [], 5);
    same(two(null, 2), [], 5);
  });

  it("counts neither the flight into the first city nor the flight home", () => {
    const into = flight(
      auckland,
      honolulu,
      "2027-03-02 10:00",
      "2027-03-01 20:00",
    );
    const home = flight(
      tokyo,
      honolulu,
      "2027-03-06 20:00",
      "2027-03-05 23:00",
    );
    const facts = (nights: number | null): NightFacts =>
      trip([
        [honolulu, 2],
        [tokyo, nights],
      ]);
    for (const nights of [3, null]) same(facts(nights), [into, home], 5);
    same(trip([[honolulu, null]]), [into], 5);
  });

  it("has none when the flight leaves on another day than the trip changes city", () => {
    same(two(3, 2), [back], 5);
  });

  it("takes a half-typed form as it is", () => {
    same(two(Number.NaN, 2), [back], 5);
    same(two(1e9, 2), [back], 5);
    same(
      { ...two(2, 3), startDate: "20270-03-01", endDate: null },
      [back],
      null,
    );
    same({ ...two(2, 3), endDate: "2027-02-01" }, [back], -28);
  });
});

describe("the nights a traveller gives each city", () => {
  it("are kept shared over the dates, given as slept or by the calendar", () => {
    for (const set of [two(null, null), two(2, 3), two(2, 4)]) {
      expect(nightsToSave(set, [back], [2, 4])).toEqual([2, 3]);
      expect(nightsToSave(set, [back], [2, 3])).toEqual([2, 3]);
      // Off the flight's date no night is repeated.
      expect(nightsToSave(set, [back], [3, 3])).toEqual([3, 2]);
      expect(nightsToSave(set, [back], [4, 4])).toBeNull();
      expect(nightsToSave(set, [back], [1, 3])).toBeNull();
    }
  });

  it("are read by a length and no end date as well", () => {
    const facts = { ...two(null, null), endDate: null, lengthNights: 5 };
    expect(nightsOf(facts, [back]).total).toBe(6);
    const shared = nightsToSave(facts, [back], [2, 4])!;
    expect(shared).toEqual([2, 3]);
    expect(
      nightsOf(
        {
          ...facts,
          cities: facts.cities.map((c, at) => ({ ...c, nights: shared[at] })),
        },
        [back],
      ),
    ).toMatchObject({ total: 6, cities: [2, 4] });
  });

  it("need no flight to add up as before", () => {
    expect(nightsToSave(two(null, null), [], [2, 3])).toEqual([2, 3]);
    expect(nightsToSave(two(null, null), [], [2, 4])).toBeNull();
    expect(
      nightsToSave(
        { ...two(null, null), startDate: null, endDate: null },
        [],
        [2, 4],
      ),
    ).toEqual([2, 4]);
  });
});

it("moves no pick when the nights slept are saved shared", () => {
  const context = (facts: NightFacts) => ({
    facts: { ...facts, timeOfYear: null },
    commitments: [back],
    places: {},
  });
  const [slept, shared] = [two(2, 4), two(2, 3)].map(context);
  const slots = buildPlanView(emptyPlanState, slept).days.flatMap((day) =>
    day.entries.flatMap((entry) =>
      entry.type === "open" ? [entry.slotId] : [],
    ),
  );
  const picked = {
    ...emptyPlanState,
    picks: Object.fromEntries(
      slots.map((slot) => [slot, { placeId: `p-${slot}`, minutes: null }]),
    ),
  };
  expect(slots.length).toBeGreaterThan(20);
  expect(displacedPicks(picked, slept, picked, shared)).toEqual([]);
});

it("always adds up to the nights of the plan's own days, and saving them shared moves no day", () => {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return Math.floor((seed / 2147483647) * n);
  };
  const around = [tokyo, auckland, honolulu, london];
  let crossed = 0;
  for (let round = 0; round < 1000; round += 1) {
    const cities = Array.from(
      { length: 2 + random(3) },
      () => around[random(4)],
    ).filter((at, index, all) => at !== all[index - 1]);
    if (cities.length < 2) continue;
    const nights = cities.map(() => 1 + random(4));
    let on = 0;
    const date = (n: number) =>
      new Date(Date.UTC(2027, 2, 1 + n)).toISOString().slice(0, 10);
    const tickets = cities.slice(1).flatMap((to, at) => {
      on += nights[at];
      const shift = to === honolulu ? -1 : random(2);
      return random(4) === 0
        ? []
        : [
            flight(
              cities[at],
              to,
              `${date(on)} 10:00`,
              `${date(on + shift)} 20:00`,
            ),
          ];
    });
    const total = nights.reduce((sum, n) => sum + n, 0);
    const facts = trip(
      cities.map((at, index) => [at, nights[index]]),
      date(0),
      random(5) === 0 ? null : date(total),
    );
    const read = nightsOf(facts, tickets);
    const days = daysOf(facts, tickets);
    if (read.twice.length === 0) {
      expect(read.cities).toEqual(nights);
      continue;
    }
    crossed += 1;
    // A landing is a day of its own, and no night leads to it.
    expect(days.length).toBe(read.total! + 1 + read.twice.length / 2);
    expect(read.cities.reduce<number>((sum, n) => sum + n!, 0)).toBe(
      read.total,
    );
    expect(read.dates).toHaveLength(read.total!);
    const as = (list: (number | null)[]) => ({
      ...facts,
      cities: facts.cities.map((c, at) => ({ ...c, nights: list[at] })),
    });
    // The same days when they are saved, and the same nights read back.
    expect(daysOf(as(read.saved), tickets)).toEqual(days);
    expect(nightsOf(as(read.saved), tickets).cities).toEqual(read.cities);
    if (facts.endDate) expect(daysOf(as(read.cities), tickets)).toEqual(days);
  }
  expect(crossed).toBeGreaterThan(200);
});

describe("with an overnight flight west after the one back", () => {
  const on = flight(honolulu, tokyo, "2027-03-06 11:00", "2027-03-07 15:00");
  const three = (...nights: (number | null)[]) =>
    trip(
      [
        [auckland, nights[0]],
        [honolulu, nights[1]],
        [tokyo, nights[2]],
      ],
      "2027-03-01",
      "2027-03-09",
    );

  it("keeps the nights slept where the shared ones would read as others", () => {
    for (const given of [
      [2, 5, 2],
      [2, 4, 3],
      [2, 6, 1],
    ]) {
      const saved = nightsToSave(three(null, null, null), [back, on], given)!;
      expect(nightsOf(three(...saved), [back, on]).cities).toEqual(given);
    }
    expect(nightsOf(three(2, 5, 2), [back, on]).saved).toEqual([2, 5, 2]);
  });
});

it("takes a flight home from the next city for no change of city (#126)", () => {
  const queenstown = city("Queenstown", "New Zealand", "Pacific/Auckland");
  const francisco = city(
    "San Francisco",
    "United States",
    "America/Los_Angeles",
  );
  const home = flight(
    queenstown,
    francisco,
    "2027-03-08 06:00",
    "2027-03-07 21:00",
  );
  const facts = trip(
    [
      [auckland, 5],
      [queenstown, 2],
    ],
    "2027-03-03",
    "2027-03-10",
  );
  expect(nightsOf(facts, [home])).toMatchObject({ total: 7, twice: [] });
  expect(daysOf(facts, [home])).toHaveLength(8);
});
