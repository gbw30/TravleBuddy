import { describe, expect, it } from "vitest";

import type { PlaceDto } from "@/features/places/contracts";
import type { CommitmentDto } from "@/features/trips/contracts";
import { inZone, SERVER_ZONES } from "@/lib/in-zone";

import { emptyPlanState, type PlanEntry, type PlanState } from "./contracts";
import { buildPlanView, provisionalStart, type PlanContext } from "./day-plan";

// TB-ITN-16: all times are stored and shown in the local time of the place,
// and are correct across time zones and clock changes. A plan holds calendar
// dates and wall-clock times of the place, so these tests move the server's
// clock, cross a clock change, and cross from one zone into another.

const city = (
  name: string,
  latitude: number,
  longitude: number,
  timeZone: string | null,
) => ({ name, region: null, country: name, latitude, longitude, timeZone });
const tokyo = city("Tokyo", 35.6769, 139.7639, "Asia/Tokyo");
const honolulu = city("Honolulu", 21.3069, -157.8583, "Pacific/Honolulu");
const london = city("London", 51.5074, -0.1278, "Europe/London");
const newYork = city("New York", 40.7128, -74.006, "America/New_York");

const place = (
  id: string,
  at: typeof tokyo,
  openingHours: string | null,
): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name: id,
  kind: "museum",
  cityKey: `${at.name.toLowerCase()}|${at.country.toLowerCase()}`,
  latitude: at.latitude,
  longitude: at.longitude,
  address: null,
  openingHours,
  notable: true,
  serves: [],
  servesNot: [],
  originRef: null,
  tags: {},
  lastEditedAt: null,
  fetchedAt: null,
  hoursDoubt: null,
});
const commitment = (over: Partial<CommitmentDto>): CommitmentDto => ({
  id: over.title ?? "c",
  kind: "RESERVATION",
  title: "Booked",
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
const trip = (
  cities: { city: typeof tokyo; nights: number | null }[],
  startDate: string,
  endDate: string,
  over: Partial<PlanContext> = {},
): PlanContext => ({
  facts: { cities, startDate, endDate, lengthNights: null, timeOfYear: null },
  commitments: [],
  places: {},
  ...over,
});
const state = (over: Partial<PlanState> = {}): PlanState => ({
  ...emptyPlanState,
  ...over,
});
const pick = (placeId: string) => ({ placeId, minutes: null });
const slots = (entries: PlanEntry[]) =>
  entries.flatMap((entry) =>
    entry.type === "open" || entry.type === "place"
      ? [`${entry.kind} ${entry.start}`]
      : [],
  );
const flags = (entries: PlanEntry[]) =>
  entries.flatMap((entry) =>
    entry.type === "place" ? entry.flags.map((flag) => flag.rule) : [],
  );

describe("a plan, wherever the server's clock is", () => {
  it("is tested by a runner that can move its clock", () => {
    expect(
      inZone("Pacific/Kiritimati", () =>
        new Date(2027, 0, 1).getTimezoneOffset(),
      ),
    ).toBe(-840);
    expect(
      inZone("America/Los_Angeles", () =>
        new Date(2027, 0, 1).getTimezoneOffset(),
      ),
    ).toBe(480);
  });

  it("has the same days, dates, times and flags for a trip in Tokyo and one in Honolulu", () => {
    for (const where of [tokyo, honolulu]) {
      const build = () =>
        buildPlanView(
          state({
            pace: "packed",
            // Monday 10 May 2027: closed on Mondays, so the pick is flagged.
            picks: {
              "d1-afternoon": pick("museum"),
              "d2-morning": pick("museum-2"),
            },
          }),
          trip([{ city: where, nights: null }], "2027-05-10", "2027-05-13", {
            places: {
              museum: place("museum", where, "Tu-Su 09:00-17:00; Mo off"),
              "museum-2": place("museum-2", where, "Tu-Su 09:00-17:00; Mo off"),
            },
            commitments: [
              commitment({
                title: "Flight in",
                kind: "TRANSPORT",
                date: "2027-05-10",
                startTime: "07:10",
                endTime: "08:25",
              }),
              commitment({
                title: "Dinner",
                date: "2027-05-11",
                startTime: "19:00",
                endTime: "21:00",
              }),
              commitment({
                title: "Flight out",
                kind: "TRANSPORT",
                date: "2027-05-13",
                startTime: "23:30",
                endDate: "2027-05-14",
                endTime: "06:00",
              }),
            ],
          }),
        );
      const usual = inZone("UTC", build);
      expect(usual.days.map((day) => day.date)).toEqual([
        "2027-05-10",
        "2027-05-11",
        "2027-05-12",
        "2027-05-13",
      ]);
      expect(flags(usual.days[0].entries)).toContain("closed");
      expect(flags(usual.days[1].entries)).not.toContain("closed");
      for (const zone of SERVER_ZONES) {
        expect(inZone(zone, build), `${where.name}, server in ${zone}`).toEqual(
          usual,
        );
      }
    }
  });

  it("assumes the same first day for a trip that has only a length and a month", () => {
    const facts = { startDate: null, lengthNights: 3, timeOfYear: 5 };
    for (const zone of SERVER_ZONES) {
      inZone(zone, () => {
        // The second Monday of May 2027.
        expect(provisionalStart(facts, "2027-01-15"), zone).toBe("2027-05-10");
        expect(provisionalStart(facts, "2027-05-10"), zone).toBe("2028-05-08");
      });
    }
  });
});

describe("a trip across a clock change", () => {
  it("has one day for each date, and every day has the same hours", () => {
    // London goes forward on Sunday 28 March 2027; New York goes back on Sunday 7 November 2027.
    for (const [where, first, last, dates] of [
      [
        london,
        "2027-03-26",
        "2027-03-30",
        ["2027-03-26", "2027-03-27", "2027-03-28", "2027-03-29", "2027-03-30"],
      ],
      [
        newYork,
        "2027-11-05",
        "2027-11-09",
        ["2027-11-05", "2027-11-06", "2027-11-07", "2027-11-08", "2027-11-09"],
      ],
    ] as const) {
      // The server's own clock changes on the same night, or on another, or never.
      for (const zone of ["Europe/London", "America/New_York", "UTC"]) {
        const view = inZone(zone, () =>
          buildPlanView(
            state(),
            trip([{ city: where, nights: null }], first, last),
          ),
        );
        expect(
          view.days.map((day) => day.date),
          `${where.name}, server in ${zone}`,
        ).toEqual(dates);
        expect(
          new Set(view.days.map((day) => slots(day.entries).join())).size,
        ).toBe(1);
        expect(slots(view.days[2].entries)).toEqual([
          "morning 09:30",
          "lunch 12:30",
          "afternoon 14:45",
          "afternoon-2 16:00",
          "dinner 19:00",
        ]);
      }
    }
  });

  it("still knows which day of the week it is", () => {
    const view = inZone("Europe/London", () =>
      buildPlanView(
        state({
          picks: { "d3-morning": pick("shop"), "d4-morning": pick("shop-2") },
        }),
        trip([{ city: london, nights: null }], "2027-03-26", "2027-03-30", {
          places: {
            shop: place("shop", london, "Mo-Sa 09:00-18:00; Su off"),
            "shop-2": place("shop-2", london, "Mo-Sa 09:00-18:00; Su off"),
          },
        }),
      ),
    );
    // Sunday 28 March, the day the clocks change, and the Monday after.
    expect(flags(view.days[2].entries)).toEqual(["closed"]);
    expect(flags(view.days[3].entries)).toEqual([]);
  });
});

describe("travel between two cities whose clocks differ", () => {
  // Two towns an hour and a half apart, on either side of a border.
  const west = city("Vila Real", 37.19, -7.42, "Europe/Lisbon");
  const east = city("Huelva", 37.26, -6.95, "Europe/Madrid");
  const day2 = (from: typeof west, to: typeof west) =>
    buildPlanView(
      state(),
      trip(
        [
          { city: from, nights: 1 },
          { city: to, nights: 1 },
        ],
        "2027-05-10",
        "2027-05-12",
      ),
    ).days[1].entries;
  const transfer = (entries: PlanEntry[]) =>
    entries.find((entry) => entry.type === "transfer") as Extract<
      PlanEntry,
      { type: "transfer" }
    >;
  const after = (entries: PlanEntry[]) =>
    slots(
      entries.slice(
        entries.findIndex((entry) => entry.type === "transfer") + 1,
      ),
    );

  it("arrives by the clock of the city it arrives in", () => {
    // Leaves at 12:00 and takes an hour and a half. Spain is an hour ahead.
    const eastward = day2(west, east);
    expect(transfer(eastward)).toMatchObject({
      start: "12:00",
      minutes: 90,
      arriveLocal: "14:30",
    });
    expect(after(eastward)[0]).toBe("afternoon 15:00");
    // The other way the clock goes back an hour.
    const westward = day2(east, west);
    expect(transfer(westward)).toMatchObject({
      start: "12:00",
      minutes: 90,
      arriveLocal: "12:30",
    });
    // Arriving at 12:30 there, half an hour later lunch is still to be had.
    expect(after(westward)[0]).toBe("lunch 13:00");
  });

  it("is laid out as before when the clocks agree, or one of them is not known", () => {
    for (const to of [
      { ...east, timeZone: "Europe/Lisbon" },
      { ...east, timeZone: null },
    ]) {
      const entries = day2(west, to);
      expect(transfer(entries)).toMatchObject({
        start: "12:00",
        minutes: 90,
        arriveLocal: null,
      });
      // A lunch that would start at two is past the lunch window: none is left open.
      expect(after(entries)[0]).toBe("afternoon 14:00");
    }
  });

  it("never arrives before it leaves, even across the date line", () => {
    const entries = day2(
      { ...west, timeZone: "Asia/Tokyo" },
      { ...east, timeZone: "Pacific/Honolulu" },
    );
    expect(transfer(entries)).toMatchObject({
      start: "12:00",
      minutes: 90,
      arriveLocal: null,
    });
    expect(after(entries)[0]).toBe("lunch 12:30");
  });
});

describe("a ticket that lands the day after it leaves", () => {
  it("keeps the landing day free until an hour after it has landed", () => {
    // London on Monday, a night flight on Tuesday, Tokyo from Wednesday afternoon.
    const view = buildPlanView(
      state(),
      trip(
        [
          { city: london, nights: 1 },
          { city: tokyo, nights: 2 },
        ],
        "2027-05-10",
        "2027-05-13",
        {
          commitments: [
            commitment({
              title: "Flight",
              kind: "TRANSPORT",
              date: "2027-05-11",
              startTime: "19:00",
              endDate: "2027-05-12",
              endTime: "15:00",
            }),
          ],
        },
      ),
    );
    // Tuesday: London until an hour before the flight, then nothing.
    expect(slots(view.days[1].entries)).toEqual([
      "morning 09:30",
      "lunch 12:30",
      "afternoon 14:45",
      "afternoon-2 16:00",
    ]);
    // Wednesday: nothing in Tokyo before 16:00, an hour after landing at 15:00.
    expect(slots(view.days[2].entries)).toEqual([
      "afternoon-2 16:00",
      "dinner 19:00",
    ]);
    // Thursday is a whole day.
    expect(slots(view.days[3].entries)).toHaveLength(5);
  });
});

describe("a ticket across the date line", () => {
  const zoned = (leaves: string, lands: string, destZone: string | null) =>
    commitment({
      title: "Flight",
      kind: "TRANSPORT",
      date: "2027-05-11",
      startTime: leaves,
      endDate: "2027-05-11",
      endTime: lands,
      transport: {
        mode: "FLIGHT",
        origin: "Tokyo",
        destination: "Honolulu",
        originZone: "Asia/Tokyo",
        destinationZone: destZone,
      },
    });
  const view = (destZone: string | null) =>
    buildPlanView(
      state(),
      trip(
        [
          { city: tokyo, nights: 1 },
          { city: honolulu, nights: 2 },
        ],
        "2027-05-10",
        "2027-05-13",
        { commitments: [zoned("18:00", "06:30", destZone)] },
      ),
    );

  it("puts the Honolulu dinner after landing, and gives the ticket its real length", () => {
    const day = view("Pacific/Honolulu").days[1];
    expect(slots(day.entries)).toContain("dinner 19:00");
    expect(day.entries.find((e) => e.type === "commitment")).toMatchObject({
      start: "18:00",
      minutes: 450,
      ticket: {
        from: "Tokyo",
        to: "Honolulu",
        arrives: "06:30",
        arrivesOn: null,
      },
    });
  });

  it("lists the Tokyo part of the day, then the Honolulu part, each in its own clock's order", () => {
    const rows = view("Pacific/Honolulu").days[1].entries.map((e) =>
      e.type === "open"
        ? `${e.kind} ${e.start}`
        : e.type === "allowance"
          ? `${e.way} ${e.start}`
          : `${e.type} ${e.start}`,
    );
    expect(rows).toEqual([
      "morning 09:30",
      "lunch 12:30",
      "wander 13:45",
      "afternoon 14:45",
      "to 16:00",
      "commitment 18:00",
      "from 06:30",
      "afternoon-2 16:00",
      "dinner 19:00",
    ]);
  });

  it("gives every row its city, and a booking goes with the city whose window holds its time", () => {
    const booking = commitment({
      title: "Early swim",
      kind: "RESERVATION",
      date: "2027-05-11",
      startTime: "08:00",
    });
    const day = buildPlanView(
      state(),
      trip(
        [
          { city: tokyo, nights: 1 },
          { city: honolulu, nights: 2 },
        ],
        "2027-05-10",
        "2027-05-13",
        { commitments: [zoned("18:00", "06:30", "Pacific/Honolulu"), booking] },
      ),
    ).days[1];
    const at = (title: string) =>
      day.entries.find((e) => e.type === "commitment" && e.title === title)!;
    // 08:00 is before Tokyo's day starts and after Honolulu's allowance ends.
    expect(at("Early swim").city).toBe("Honolulu");
    expect(at("Flight").city).toBe("Tokyo");
    expect(
      day.entries.find((e) => e.type === "allowance" && e.way === "from")!.city,
    ).toBe("Honolulu");
    expect(day.entries[0].city).toBe("Tokyo");
    expect(day.entries.at(-1)!.city).toBe("Honolulu");
  });

  it("shows no length and no 60-minute end when a zone is unknown", () => {
    const entry = view(null).days[1].entries.find(
      (e) => e.type === "commitment",
    );
    expect(entry).toMatchObject({ start: "18:00", minutes: null });
  });
});

describe("a flight in the air for a whole day (#119)", () => {
  const sydney = city("Sydney", -33.8688, 151.2093, "Australia/Sydney");
  const flight = (over: Partial<CommitmentDto> = {}) =>
    commitment({
      title: "Flight",
      kind: "TRANSPORT",
      date: "2027-03-03",
      startTime: "21:30",
      endDate: "2027-03-05",
      endTime: "06:10",
      ...over,
    });
  const view = (
    nights: [number, number],
    commitments: CommitmentDto[],
    over: Partial<PlanContext> = {},
  ) =>
    buildPlanView(
      state({ picks: { "d4-lunch": pick("opera") } }),
      trip(
        [
          { city: london, nights: nights[0] },
          { city: sydney, nights: nights[1] },
        ],
        "2027-03-01",
        "2027-03-07",
        {
          commitments,
          places: { opera: place("opera", sydney, null) },
          ...over,
        },
      ),
    );

  it("leaves the day between empty, and keeps a place chosen there for later", () => {
    const plan = view([2, 4], [flight()], { breakfast: "included" });
    expect(plan.days[3].date).toBe("2027-03-04");
    expect(plan.days[3].entries).toEqual([]);
    expect(plan.shelf.map((item) => item.placeId)).toEqual(["opera"]);
    // The day it leaves and the day it lands are as they were.
    expect(slots(plan.days[2].entries)).toContain("lunch 12:30");
    expect(slots(plan.days[4].entries)).toContain("dinner 19:00");
  });

  it("assumes no journey on that day when the nights put the change of city there", () => {
    expect(view([3, 3], [flight()]).days[3].entries).toEqual([]);
  });

  describe("what that day says (TB-ITN-24)", () => {
    const booked = (over: Partial<CommitmentDto["transport"]> = {}) =>
      flight({
        transport: {
          mode: "FLIGHT",
          origin: "London",
          destination: "Sydney",
          originZone: "Europe/London",
          destinationZone: "Australia/Sydney",
          ...over,
        },
      });

    it("says where the ticket goes and the day it lands, on that day only", () => {
      // The second has the nights put the change of city on the day on board.
      for (const nights of [
        [2, 4],
        [3, 3],
      ] as [number, number][]) {
        expect(
          view(nights, [booked()]).days.map((day) => day.aboard ?? null),
        ).toEqual([
          null,
          null,
          null,
          { to: "Sydney", lands: "2027-03-05", flight: true },
          null,
          null,
          null,
        ]);
      }
    });

    it("names the ticket's own city on the way home, not the trip's", () => {
      const plan = buildPlanView(
        state({}),
        trip([{ city: sydney, nights: 4 }], "2027-02-27", "2027-03-05", {
          commitments: [booked({ origin: "Sydney", destination: "London" })],
        }),
      );
      const day = plan.days.find(({ date }) => date === "2027-03-04")!;
      expect(day.city).toBe("Sydney");
      expect(day.aboard?.to).toBe("London");
    });

    it("says no more than the ticket does", () => {
      expect(view([2, 4], [flight()]).days[3].aboard).toEqual({
        to: null,
        lands: "2027-03-05",
        flight: false,
      });
      expect(
        view([2, 4], [booked({ mode: "TRAIN" })]).days[3].aboard?.flight,
      ).toBe(false);
    });

    it("says nothing on a day that has something on it", () => {
      const dinner = commitment({
        id: "dinner",
        title: "Dinner",
        kind: "RESERVATION",
        date: "2027-03-04",
        startTime: "19:00",
        endTime: "21:00",
      });
      const day = view([2, 4], [booked(), dinner]).days[3];
      expect(day.entries).toHaveLength(1);
      expect(day.aboard).toBeUndefined();
    });
  });

  it("gives a must-see no time there, and says so", () => {
    const wish = commitment({
      id: "wish",
      title: "See the harbour",
      kind: "MUST_SEE",
      date: "2027-03-04",
    });
    const plan = view([2, 4], [flight(), wish]);
    expect(plan.days[3].entries).toEqual([]);
    expect(plan.unplaced.map((item) => item.commitmentId)).toEqual(["wish"]);
  });

  it("empties nothing for a ticket with no time, such as a rail pass", () => {
    const pass = flight({ startTime: null, endTime: null });
    expect(slots(view([2, 4], [pass]).days[3].entries)).toHaveLength(5);
  });

  it("empties nothing for a ticket of two days or more: a pass, or a return trip typed as one", () => {
    for (const [endDate, endTime] of [
      ["2027-03-05", "21:30"],
      ["2027-03-06", "06:10"],
    ]) {
      const pass = flight({ endDate, endTime });
      expect(slots(view([2, 4], [pass]).days[3].entries)).toHaveLength(5);
    }
  });

  it("counts no way back from a place in another city", () => {
    const plan = buildPlanView(
      state({ picks: { "d1-dinner": pick("opera") } }),
      trip([{ city: london, nights: 2 }], "2027-03-01", "2027-03-03", {
        commitments: [
          commitment({
            kind: "STAY",
            title: "Hotel",
            date: "2027-03-01",
            endDate: "2027-03-03",
            located: {
              address: "London",
              ref: "test:1",
              latitude: london.latitude!,
              longitude: london.longitude!,
            },
          }),
        ],
        places: { opera: place("opera", sydney, null) },
      }),
    );
    expect(plan.days[0].entries).toContainEqual(
      expect.objectContaining({ type: "place", placeId: "opera" }),
    );
    expect(plan.days[0].entries.map((e) => e.type)).not.toContain("return");
  });
});

describe("a ticket that lands on an earlier date than it leaves (#119)", () => {
  const auckland = city("Auckland", -36.8509, 174.7645, "Pacific/Auckland");
  const flight = commitment({
    title: "Flight",
    kind: "TRANSPORT",
    date: "2027-03-03",
    startTime: "10:00",
    endDate: "2027-03-02",
    endTime: "20:00",
    transport: {
      mode: "FLIGHT",
      origin: "Auckland",
      destination: "Honolulu",
      originZone: "Pacific/Auckland",
      destinationZone: "Pacific/Honolulu",
    },
  });
  const days = (
    cities: { city: typeof tokyo; nights: number }[],
    start: string,
    ticket = flight,
  ) =>
    buildPlanView(
      state(),
      trip(cities, start, "2027-03-06", { commitments: [ticket] }),
    ).days;
  const whole = [
    "morning 09:30",
    "lunch 12:30",
    "afternoon 14:45",
    "afternoon-2 16:00",
    "dinner 19:00",
  ];
  const tickets = (entries: PlanEntry[]) =>
    entries.filter((e) => e.type === "commitment" || e.type === "allowance");

  it("keeps the day before the flight whole, in the city it leaves from", () => {
    const plan = days(
      [
        { city: auckland, nights: 2 },
        { city: honolulu, nights: 3 },
      ],
      "2027-03-01",
    );
    expect(plan[1]).toMatchObject({ date: "2027-03-02", city: "Auckland" });
    expect(slots(plan[1].entries)).toEqual(whole);
    expect(tickets(plan[1].entries)).toEqual([]);
    // The ticket is on the day it leaves, with the date it lands on.
    expect(plan[2].entries).toMatchObject([
      { type: "allowance", way: "to", start: "08:00" },
      { type: "commitment", ticket: { arrivesOn: "2027-03-02" } },
    ]);
    // Then the landing date and the day of the flight again, in Honolulu.
    expect(slots(plan[3].entries)).toEqual([]);
    expect(slots(plan[4].entries)).toEqual(whole);
  });

  it("does so when that day is the trip's first, with or without zones", () => {
    for (const ticket of [flight, { ...flight, transport: null }]) {
      const [first] = days(
        [
          { city: auckland, nights: 1 },
          { city: honolulu, nights: 3 },
        ],
        "2027-03-02",
        ticket,
      );
      expect(slots(first.entries)).toEqual(whole);
      expect(tickets(first.entries)).toEqual([]);
    }
  });

  it("counts no way between the two cities, whose hotels share a date", () => {
    const hotel = (at: typeof honolulu, from: string, to: string) =>
      commitment({
        id: `hotel-${at.name}`,
        kind: "STAY",
        title: `Hotel ${at.name}`,
        date: from,
        startTime: "15:00",
        endDate: to,
        located: {
          address: at.name,
          ref: "test:1",
          latitude: at.latitude!,
          longitude: at.longitude!,
        },
      });
    const view = buildPlanView(
      state({ picks: { "d2-dinner": pick("zoo") } }),
      trip(
        [
          { city: auckland, nights: 2 },
          { city: honolulu, nights: 3 },
        ],
        "2027-03-01",
        "2027-03-06",
        {
          // The one across the sea first, so the order doesn't save it.
          commitments: [
            hotel(honolulu, "2027-03-02", "2027-03-06"),
            hotel(auckland, "2027-03-01", "2027-03-03"),
            flight,
          ],
          places: { zoo: place("zoo", auckland, null) },
        },
      ),
    );
    const entries = view.days[1].entries;
    expect(entries).toContainEqual(
      expect.objectContaining({ type: "return", stay: "Hotel Auckland" }),
    );
    for (const entry of entries) {
      const leg =
        "travelIn" in entry
          ? entry.travelIn
          : "travel" in entry
            ? entry.travel
            : null;
      expect(leg?.minutes ?? 0).toBeLessThan(120);
    }
  });

  it("still starts the first day after the landing when the flight brings the traveller to the first city", () => {
    const [first] = days([{ city: honolulu, nights: 4 }], "2027-03-02");
    expect(slots(first.entries)).toEqual([]);
    expect(tickets(first.entries)).toMatchObject([
      { type: "commitment", start: "20:00" },
      { type: "allowance", way: "from", start: "20:00" },
    ]);
  });
});
