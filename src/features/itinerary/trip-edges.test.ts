import { describe, expect, it } from "vitest";

import type { CommitmentDto } from "@/features/trips/contracts";

import { emptyPlanState, nightsOf, type PlanView } from "./contracts";
import { buildPlanView, morningStayOf, type PlanContext } from "./day-plan";

// What crosses the first or last day of a trip, a night on board without an
// end date, and a booking past midnight (TB-ITN-02, TB-ITN-07, #134).

const city = (name: string, timeZone = "Asia/Tokyo") => ({
  name,
  region: null,
  country: name === "London" ? "United Kingdom" : "Japan",
  latitude: null,
  longitude: null,
  timeZone,
});
const tokyo = city("Tokyo");
const kyoto = city("Kyoto");
const osaka = city("Osaka");
const decided = (over: Partial<CommitmentDto>): CommitmentDto => ({
  id: over.title ?? "c",
  kind: "STAY",
  title: "Hotel",
  date: "2027-03-08",
  startTime: "15:00",
  endDate: "2027-03-12",
  endTime: null,
  reference: null,
  note: null,
  located: null,
  transport: null,
  ...over,
});
const ticket = (title: string, leaves: string, lands: string) =>
  decided({
    kind: "TRANSPORT",
    title,
    date: leaves.slice(0, 10),
    startTime: leaves.slice(11) || null,
    endDate: lands.slice(0, 10),
    endTime: lands.slice(11) || null,
  });
const march: PlanContext["facts"] = {
  cities: [{ city: tokyo, nights: 4 }],
  startDate: "2027-03-10",
  endDate: "2027-03-14",
  lengthNights: null,
  timeOfYear: null,
};
const plan = (
  commitments: CommitmentDto[],
  facts: Partial<PlanContext["facts"]> = {},
) =>
  buildPlanView(emptyPlanState, {
    facts: { ...march, ...facts },
    commitments,
    places: {},
  });
/** Each row of something decided: "12 11:00 Hotel". */
const rows = (view: PlanView) =>
  view.days.flatMap((day) =>
    day.entries.flatMap((entry) =>
      entry.type === "commitment"
        ? [`${day.date.slice(8)} ${entry.start ?? "-"} ${entry.title}`]
        : [],
    ),
  );
const open = (view: PlanView, at: number) =>
  view.days[at].entries.flatMap((entry) =>
    entry.type === "open" ? [entry.start] : [],
  );

describe("what starts before the trip", () => {
  it("shows a stay's check-out on its day, with or without a time", () => {
    expect(rows(plan([decided({})]))).toEqual(["12 - Check out of Hotel"]);
    expect(rows(plan([decided({ startTime: null })]))).toEqual([
      "12 - Check out of Hotel",
    ]);
    const timed = plan([decided({ endTime: "11:00" })]);
    expect(rows(timed)).toEqual(["12 11:00 Hotel"]);
    expect(
      timed.days[2].entries.find((entry) => entry.type === "commitment"),
    ).toMatchObject({ window: { shape: "BEFORE", to: "11:00" } });
  });

  it("is where the traveller sleeps until its check-out", () => {
    const at = (date: string) => morningStayOf([decided({})], date, tokyo);
    expect(at("2027-03-10")?.title).toBe("Hotel");
    expect(at("2027-03-12")?.title).toBe("Hotel");
    expect(at("2027-03-13")).toBeNull();
  });

  it("shows where a ticket lands, and offers nothing before it", () => {
    const view = plan([
      ticket("Flight", "2027-03-09 22:00", "2027-03-10 13:00"),
    ]);
    expect(rows(view)).toEqual(["10 13:00 Flight"]);
    expect(open(view, 0).every((start) => start >= "14:00")).toBe(true);
    expect(open(view, 0)).not.toEqual([]);
  });

  it("notes a landing with no time, and offers that day as usual", () => {
    for (const leaves of ["2027-03-09 22:00", "2027-03-09"]) {
      const view = plan([ticket("Flight", leaves, "2027-03-10")]);
      expect(rows(view)).toEqual(["10 - Flight"]);
      expect(open(view, 0)).toEqual(open(plan([]), 0));
    }
    // The second leg says when the traveller is there.
    const two = plan([
      ticket("London to Dubai", "2027-03-09 14:00", "2027-03-10"),
      ticket("Dubai to Tokyo", "2027-03-10 03:00", "2027-03-10 17:00"),
    ]);
    expect(open(two, 0)).toEqual(["19:00"]);
  });

  it("is on board until it lands a day into the trip, but not on a pass or a ticket with no time", () => {
    const view = plan([ticket("Flight", "2027-03-09 22:00", "2027-03-11")]);
    expect(rows(view)).toEqual(["11 - Flight"]);
    expect(view.days[0].aboard).toMatchObject({ lands: "2027-03-11" });
    for (const [leaves, lands] of [
      ["2027-03-08 09:00", "2027-03-12"],
      ["2027-03-09", "2027-03-11"],
    ]) {
      const pass = plan([ticket("Pass", leaves, lands)]);
      expect(rows(pass)).toEqual([`${lands.slice(8)} - Pass`]);
      expect(pass.days.map((_, at) => open(pass, at))).toEqual(
        plan([]).days.map((_, at) => open(plan([]), at)),
      );
    }
  });

  it("gives a must-see, booking or other thing with no times a slot on its last day", () => {
    for (const [kind, slot] of [
      ["MUST_SEE", "d3-morning"],
      ["RESERVATION", "d3-dinner"],
      ["OTHER", "d3-morning"],
    ] as const) {
      const view = plan([decided({ kind, startTime: null })]);
      expect(rows(view)).toEqual(["12 - Hotel"]);
      expect(
        view.days[2].entries.find((entry) => entry.type === "commitment"),
      ).toMatchObject({ slotId: slot });
      expect(open(view, 2)).toHaveLength(open(plan([]), 2).length - 1);
    }
  });

  it("is said when it also ends after the trip", () => {
    for (const kind of ["STAY", "TRANSPORT", "OTHER"] as const) {
      const view = plan([decided({ kind, endDate: "2027-03-16" })]);
      expect(rows(view)).toEqual([]);
      expect(view.unplaced.map((item) => item.reason)).toEqual([
        expect.stringMatching(/^It starts before the trip and ends after it/),
      ]);
    }
  });

  it("is never gone and never there twice", () => {
    for (const kind of [
      "STAY",
      "TRANSPORT",
      "RESERVATION",
      "MUST_SEE",
      "OTHER",
    ] as const)
      for (const endDate of ["2027-03-10", "2027-03-12", "2027-03-14"])
        for (const [startTime, endTime] of [
          ["15:00", "11:00"],
          ["15:00", null],
          [null, null],
        ]) {
          const view = plan([decided({ kind, endDate, startTime, endTime })]);
          expect(rows(view)).toHaveLength(1);
          expect(rows(view)[0].slice(0, 2)).toBe(endDate.slice(8));
          expect(view.unplaced).toEqual([]);
        }
  });
});

it("keeps what starts in the trip and ends after it on the day it starts", () => {
  const view = plan([
    decided({ date: "2027-03-13", endDate: "2027-03-16" }),
    ticket("Flight", "2027-03-14 22:00", "2027-03-15 07:00"),
  ]);
  expect(rows(view)).toEqual(["13 15:00 Hotel", "14 22:00 Flight"]);
  expect(view.unplaced).toEqual([]);
});

describe("a night on board on a trip with no end date", () => {
  const on = ticket("Tokyo to Kyoto", "2027-03-12 22:00", "2027-03-13 07:00");
  const next = ticket("Kyoto to Osaka", "2027-03-16 10:00", "2027-03-16 11:00");
  const nights = (...counts: number[]) => ({
    endDate: null,
    cities: [tokyo, kyoto, osaka]
      .slice(0, counts.length)
      .map((at, index) => ({ city: at, nights: counts[index] })),
  });
  const journeys = (view: PlanView) =>
    view.days.flatMap((day) =>
      day.entries.filter((entry) => entry.type === "transfer"),
    );

  it("is planned with every night the tickets count", () => {
    // 10 to 12 in Tokyo, on board, 13 to 16 in Kyoto.
    const two = plan([on], nights(2, 3));
    expect(two.days.at(-1)!.date).toBe("2027-03-16");
    const three = plan([on, next], nights(2, 3, 2));
    expect(three.days.at(-1)!.date).toBe("2027-03-18");
    expect(journeys(three)).toEqual([]);
    expect(three.days[6].entries.at(-1)?.city).toBe("Osaka");
  });

  it("is the same plan as with the end date the tickets give", () => {
    expect(plan([on, next], nights(2, 3, 2)).days).toEqual(
      plan([on, next], { ...nights(2, 3, 2), endDate: "2027-03-18" }).days,
    );
  });

  it("is held by the nights when the length says so, or the next ticket does", () => {
    expect(end([on], { ...nights(2, 3), lengthNights: 5 })).toBe("2027-03-15");
    expect(end([on], { ...nights(2, 3), lengthNights: 6 })).toBe("2027-03-16");
    expect(end([on, next], nights(2, 4, 2))).toBe("2027-03-18");
  });

  const end = (...args: Parameters<typeof plan>) =>
    plan(...args).days.at(-1)!.date;

  it("is in the nights when the flight home leaves on their last day", () => {
    const home = (title: string, date: string) =>
      ticket(title, `${date} 12:00`, `${date} 20:00`);
    for (const title of [
      "Kyoto to London",
      "Flight home",
      "Flight to London",
      // Named by its airport, or by a city near the last one.
      "KIX to LHR",
      "Osaka to London",
    ]) {
      const view = plan([on, home(title, "2027-03-16")], nights(2, 4));
      expect(view.days.at(-1)!.date).toBe("2027-03-16");
      expect(open(view, 6)).toEqual([]);
      // And not in them when it leaves a day later, whatever the length says.
      for (const lengthNights of [null, 5])
        expect(
          end([on, home(title, "2027-03-16")], {
            ...nights(2, 3),
            lengthNights,
          }),
        ).toBe("2027-03-16");
    }
    // A day after the last change of city, with the night already in the nights.
    const train = ticket(
      "Kyoto to Osaka",
      "2027-03-15 10:00",
      "2027-03-15 11:00",
    );
    for (const title of ["Flight home", "Flight to London"])
      expect(end([on, train, home(title, "2027-03-16")], nights(2, 3, 1))).toBe(
        "2027-03-16",
      );
    // A night train into the last city.
    const late = ticket(
      "Kyoto to Osaka",
      "2027-03-14 22:00",
      "2027-03-15 06:00",
    );
    const day = ticket(
      "Tokyo to Kyoto",
      "2027-03-12 10:00",
      "2027-03-12 12:00",
    );
    expect(
      end([day, late, home("Osaka to London", "2027-03-17")], nights(2, 2, 3)),
    ).toBe("2027-03-17");
  });

  it("is in the nights when the last check-out is on their last day", () => {
    const hotel = decided({ date: "2027-03-13", endDate: "2027-03-16" });
    expect(end([on, hotel], nights(2, 4))).toBe("2027-03-16");
    expect(end([on, hotel], nights(2, 3))).toBe("2027-03-16");
  });

  it("is not made of a rail pass or a day pass", () => {
    const pass = ticket("Pass", "2027-03-12 09:00", "2027-03-19 09:00");
    expect(end([pass], nights(2, 3))).toBe("2027-03-15");
    const day = ticket(
      "Tokyo to Kyoto",
      "2027-03-12 10:00",
      "2027-03-12 12:00",
    );
    const metro = ticket("Metro", "2027-03-12 15:00", "2027-03-13 15:00");
    expect(end([day, metro], nights(2, 3))).toBe("2027-03-15");
  });

  it("leaves the count of nights with a flight back a day as it was", () => {
    const at = (name: string, timeZone: string) => ({
      ...city(name, timeZone),
      country: name,
    });
    const facts = {
      ...march,
      endDate: null,
      cities: [
        { city: at("Auckland", "Pacific/Auckland"), nights: 2 },
        { city: at("Honolulu", "Pacific/Honolulu"), nights: 3 },
        { city: at("Osaka", "Asia/Tokyo"), nights: 2 },
      ],
    };
    const back = ticket(
      "Auckland to Honolulu",
      "2027-03-12 10:00",
      "2027-03-11 20:00",
    );
    const west = ticket(
      "Honolulu to Osaka",
      "2027-03-15 11:00",
      "2027-03-16 15:00",
    );
    expect(nightsOf(facts, [back, west])).toMatchObject({
      total: 8,
      cities: [2, 4, 2],
      twice: ["2027-03-11", "2027-03-12"],
    });
  });
});

describe("the length of a booking that ends on a later day", () => {
  const night = (over: Partial<CommitmentDto>, facts = {}) =>
    plan(
      [
        decided({
          kind: "RESERVATION",
          title: "Club",
          date: "2027-03-11",
          startTime: "22:30",
          endDate: "2027-03-12",
          endTime: "01:00",
          ...over,
        }),
      ],
      facts,
    ).days[1].entries.find((entry) => entry.type === "commitment");

  it("is its real one, or none when its end has no time", () => {
    expect(night({})).toMatchObject({ start: "22:30", minutes: 150 });
    expect(night({ startTime: "20:00" })).toMatchObject({ minutes: 300 });
    expect(night({ endTime: null })).toMatchObject({ minutes: null });
  });

  it("moves no check-in that waits for it", () => {
    const view = plan([
      decided({
        date: "2027-03-11",
        startTime: "22:15",
        endDate: "2027-03-14",
      }),
      decided({
        kind: "RESERVATION",
        title: "Club",
        date: "2027-03-11",
        startTime: "22:30",
        endDate: "2027-03-12",
        endTime: "01:00",
      }),
    ]);
    expect(rows(view)).toContain("11 22:15 Hotel");
  });

  it("follows the clock of its city when that changes in the night", () => {
    // The clock goes from 01:00 to 02:00 in London on 28 March 2027.
    expect(
      night(
        { date: "2027-03-27", endDate: "2027-03-28", endTime: "03:00" },
        {
          cities: [{ city: city("London", "Europe/London"), nights: 4 }],
          startDate: "2027-03-26",
          endDate: "2027-03-30",
        },
      ),
    ).toMatchObject({ minutes: 210 });
  });
});
