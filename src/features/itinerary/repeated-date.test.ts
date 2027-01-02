import { describe, expect, it } from "vitest";

import type { PlaceDto } from "@/features/places/contracts";
import { factsFromTickets } from "@/features/trips";
import type { CommitmentDto } from "@/features/trips/contracts";

import {
  emptyPlanState,
  planActionSchema,
  type PlanDay,
  type PlanState,
} from "./contracts";
import { buildPlanView, type PlanContext } from "./day-plan";
import {
  applyPlanAction,
  displacedPicks,
  settle,
  type Applied,
} from "./plan-actions";

describe("the id of a repeated day's slot", () => {
  it("is let through at its longest in every action that names a slot", () => {
    const slotId = "d400-rafternoon-2";
    for (const action of [
      { type: "pick", slotId, placeId: "p" },
      { type: "move", fromSlotId: slotId, toSlotId: "d3-rlunch" },
      { type: "remove", slotId },
      { type: "minutes", slotId, minutes: 60 },
      { type: "others", slotId, placeIds: ["p"], reasons: [] },
    ])
      expect(planActionSchema.safeParse(action).success, action.type).toBe(
        true,
      );
  });
});

// A flight east over the date line lands on an earlier date than it leaves:
// that date, and the day of the flight, are lived twice, once in each city
// (TB-ITN-26, TB-ITN-07, #119).

const city = (
  name: string,
  country: string,
  latitude: number,
  longitude: number,
  timeZone: string,
) => ({ name, region: null, country, latitude, longitude, timeZone });
const auckland = city(
  "Auckland",
  "New Zealand",
  -36.85,
  174.76,
  "Pacific/Auckland",
);
const honolulu = city(
  "Honolulu",
  "United States",
  21.31,
  -157.86,
  "Pacific/Honolulu",
);
const tokyo = city("Tokyo", "Japan", 35.68, 139.76, "Asia/Tokyo");
type City = typeof tokyo;

const thing = (over: Partial<CommitmentDto>): CommitmentDto => ({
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
const flight = (
  from: City | null,
  to: City | null,
  leaves: string,
  lands: string,
  over: Partial<CommitmentDto> = {},
) =>
  thing({
    title: from && to ? `Flight ${from.name} to ${to.name}` : "Flight",
    kind: "TRANSPORT",
    date: leaves.slice(0, 10),
    startTime: leaves.slice(11),
    endDate: lands.slice(0, 10),
    endTime: lands.slice(11),
    transport:
      from && to
        ? {
            mode: "FLIGHT",
            origin: from.name,
            destination: to.name,
            originZone: from.timeZone,
            destinationZone: to.timeZone,
          }
        : null,
    ...over,
  });
const east = flight(auckland, honolulu, "2027-03-03 10:00", "2027-03-02 20:00");
const stayAt = (at: City, over: Partial<CommitmentDto>) =>
  thing({
    kind: "STAY",
    located: {
      latitude: at.latitude + 0.01,
      longitude: at.longitude + 0.01,
      ref: "node/1",
      address: "1 Street",
    },
    ...over,
  });
const place = (
  id: string,
  at: City,
  over: Partial<PlaceDto> = {},
): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name: id,
  kind: "museum",
  cityKey: `${at.name}|${at.country}`.toLowerCase(),
  latitude: at.latitude,
  longitude: at.longitude,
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
  ...over,
});
const context = (
  cities: [City, number | null][],
  startDate: string,
  endDate: string | null,
  commitments: CommitmentDto[],
  over: Partial<PlanContext> = {},
): PlanContext => ({
  facts: {
    cities: cities.map(([at, nights]) => ({ city: at, nights })),
    startDate,
    endDate,
    lengthNights: null,
    timeOfYear: null,
  },
  commitments,
  places: {},
  ...over,
});
const two: [City, number][] = [
  [auckland, 2],
  [honolulu, 3],
];
const trip = (commitments: CommitmentDto[], over: Partial<PlanContext> = {}) =>
  context(two, "2027-03-01", "2027-03-06", commitments, over);
const state = (picks: Record<string, string> = {}): PlanState => ({
  ...emptyPlanState,
  picks: Object.fromEntries(
    Object.entries(picks).map(([slot, placeId]) => [
      slot,
      { placeId, minutes: null },
    ]),
  ),
});
const days = (on: PlanContext, picks: Record<string, string> = {}) =>
  buildPlanView(state(picks), on).days;
/** "3 03-02 Auckland" */
const head = (day: PlanDay) =>
  `${day.day} ${day.date.slice(5)} ${[...new Set([day.city, ...day.entries.map((entry) => entry.city)])].join("/")}`;
const ids = (day: PlanDay) =>
  day.entries.flatMap((entry) =>
    (entry.type === "open" || entry.type === "place") && entry.slotId
      ? [entry.slotId]
      : [],
  );
/** The days that list something, as "4 03-02 Honolulu". */
const listed = (plan: PlanDay[], id: string) =>
  plan
    .filter((day) =>
      day.entries.some(
        (entry) => entry.type === "commitment" && entry.commitmentId === id,
      ),
    )
    .map(head);
const whole = (id: string) =>
  ["morning", "lunch", "afternoon", "afternoon-2", "dinner"].map(
    (kind) => id + kind,
  );

describe("a date lived twice, once in each city", () => {
  it("lays out Auckland up to the flight, then Honolulu from its landing date on", () => {
    const plan = days(trip([east]));
    expect(plan.map(head)).toEqual([
      "1 03-01 Auckland",
      "2 03-02 Auckland",
      "3 03-03 Auckland",
      "4 03-02 Honolulu",
      "5 03-03 Honolulu",
      "6 03-04 Honolulu",
      "7 03-05 Honolulu",
      "8 03-06 Honolulu",
    ]);
    expect(plan[2].entries).toMatchObject([
      { type: "allowance", way: "to", start: "08:00" },
      { type: "commitment", start: "10:00" },
    ]);
    expect(plan[3].entries).toMatchObject([
      { type: "commitment", commitmentId: east.id, start: "20:00" },
      { type: "allowance", way: "from", start: "20:00", minutes: 60 },
    ]);
    expect(ids(plan[4])).toEqual(whole("d3-r"));
    // Every other day keeps the id its date has without the flight.
    expect(ids(plan[1])).toEqual(whole("d2-"));
    expect(ids(plan[5])).toEqual(whole("d4-"));
    expect(ids(plan[7])).toEqual(whole("d6-"));
  });

  it("leaves the evening open when there is time for it, and saves a pick there", () => {
    const early = { ...east, endTime: "13:00" };
    const on = trip([early], { places: { poke: place("poke", honolulu) } });
    const view = buildPlanView(state(), on);
    expect(ids(view.days[3])).toEqual([
      "d2-rafternoon",
      "d2-rafternoon-2",
      "d2-rdinner",
    ]);
    const pick = planActionSchema.parse({
      type: "pick",
      slotId: "d2-rafternoon-2",
      placeId: "poke",
    });
    const applied = applyPlanAction(state(), view, pick as never) as Applied;
    expect(applied.summary).toBe("Picked a place for day 4");
    const after = buildPlanView(applied.state, on);
    expect(after.days[3].entries).toContainEqual(
      expect.objectContaining({ type: "place", placeId: "poke", flags: [] }),
    );
    expect(settle(applied.state, after).picks).toEqual(applied.state.picks);
  });

  it("includes breakfast where the traveller slept, on the repeated day of the flight", () => {
    const plan = days(trip([east], { breakfast: "included" }));
    expect(plan[4].entries[0].type).toBe("breakfast-at-stay");
    expect(plan[3].entries.map((entry) => entry.type)).not.toContain(
      "breakfast-at-stay",
    );
  });

  it("checks opening hours on the weekday of each date", () => {
    // 2 March 2027 is a Tuesday, 3 March a Wednesday.
    const shut = place("shut", honolulu, {
      openingHours: "Mo-Su 09:00-18:00; We off",
    });
    const on = trip([east], { places: { shut } });
    const flags = (slot: string) =>
      days(on, { [slot]: "shut" })
        .flatMap((day) => day.entries)
        .flatMap((entry) =>
          entry.type === "place" ? entry.flags.map((flag) => flag.rule) : [],
        );
    expect(flags("d3-rmorning")).toEqual(["closed"]);
    expect(flags("d4-morning")).toEqual([]);
  });
});

describe("the nights of a trip with a date lived twice", () => {
  const dated = (on: PlanContext) => days(on).map(head);
  const expected = dated(trip([east]));

  it("takes the nights slept, as the tickets count them, for the same days", () => {
    // Landed 2 March, leaving on the 6th: four nights in Honolulu.
    const slept: [City, number][] = [
      [auckland, 2],
      [honolulu, 4],
    ];
    expect(expected).toHaveLength(8);
    expect(dated(context(slept, "2027-03-01", "2027-03-06", [east]))).toEqual(
      expected,
    );
  });

  it("takes one night slept, leaving again on the date the flight left", () => {
    const on = flight(honolulu, tokyo, "2027-03-03 11:00", "2027-03-04 15:00");
    const plan = days(
      context(
        [
          [auckland, 2],
          [honolulu, 1],
          // As the ticket form counts: the night on board is in no city.
          [tokyo, 2],
        ],
        "2027-03-01",
        "2027-03-06",
        [east, on],
      ),
    );
    expect(plan.map(head)).toEqual([
      "1 03-01 Auckland",
      "2 03-02 Auckland",
      "3 03-03 Auckland",
      "4 03-02 Honolulu",
      "5 03-03 Honolulu",
      "6 03-04 Tokyo",
      "7 03-05 Tokyo",
      "8 03-06 Tokyo",
    ]);
    expect(listed(plan, east.id)).toEqual([
      "3 03-03 Auckland",
      "4 03-02 Honolulu",
    ]);
    expect(listed(plan, on.id)).toEqual(["5 03-03 Honolulu", "6 03-04 Tokyo"]);
  });
});

describe("what is decided on a date lived twice", () => {
  const where = (item: CommitmentDto, ...also: CommitmentDto[]) =>
    listed(days(trip([east, item, ...also])), item.id);

  it("puts a stay with an address in its own city, with no way across the sea", () => {
    const waikiki = stayAt(honolulu, {
      title: "Waikiki",
      date: "2027-03-02",
      startTime: "15:00",
      endDate: "2027-03-06",
      endTime: "11:00",
    });
    const harbour = stayAt(auckland, {
      title: "Harbour",
      date: "2027-03-01",
      startTime: "15:00",
      endDate: "2027-03-03",
      endTime: "07:00",
    });
    expect(where(waikiki)).toEqual(["4 03-02 Honolulu", "8 03-06 Honolulu"]);
    expect(where(harbour)).toEqual(["1 03-01 Auckland", "3 03-03 Auckland"]);
    const plan = days(
      trip([harbour, east, waikiki], {
        places: { a: place("a", auckland), h: place("h", honolulu) },
      }),
      { "d2-dinner": "a", "d3-rmorning": "h", "d3-rdinner": "h" },
    );
    const back = (day: PlanDay) =>
      day.entries.flatMap((entry) =>
        entry.type === "return" ? [entry.stay] : [],
      );
    expect(plan.map(back)).toEqual([
      [],
      ["Harbour"],
      [],
      [],
      ["Waikiki"],
      [],
      [],
      [],
    ]);
    const legs = plan.flatMap((day) =>
      day.entries.flatMap((entry) =>
        "travelIn" in entry && entry.travelIn ? [entry.travelIn.minutes] : [],
      ),
    );
    expect(Math.max(...legs)).toBeLessThan(120);
  });

  it("puts a stay with no address by its dates: one that goes on after the flight is in the new city", () => {
    const stay = (date: string, endDate: string) =>
      where(
        thing({
          kind: "STAY",
          title: "Hotel",
          date,
          startTime: "15:00",
          endDate,
        }),
      )[0];
    expect(stay("2027-03-02", "2027-03-06")).toBe("4 03-02 Honolulu");
    expect(stay("2027-03-03", "2027-03-06")).toBe("5 03-03 Honolulu");
    expect(stay("2027-03-02", "2027-03-03")).toBe("2 03-02 Auckland");
  });

  it("puts a booking by the city its title or note names", () => {
    const dinner = (over: Partial<CommitmentDto>) =>
      where(thing({ date: "2027-03-02", startTime: "21:15", ...over }));
    expect(dinner({ title: "Dinner, HONOLULU harbour" })).toEqual([
      "4 03-02 Honolulu",
    ]);
    expect(dinner({ title: "Dinner", note: "in Auckland" })).toEqual([
      "2 03-02 Auckland",
    ]);
  });

  it("else by the clock, and where the clock can't tell, in the city most of the date is lived in", () => {
    const at = (date: string, startTime: string) =>
      where(thing({ date, startTime }));
    // After the way to the 10:00 flight has begun, only Honolulu is left.
    expect(at("2027-03-03", "15:00")).toEqual(["5 03-03 Honolulu"]);
    // At 07:00 both are possible: ten hours in Auckland, the whole day in Honolulu.
    expect(at("2027-03-03", "07:00")).toEqual(["5 03-03 Honolulu"]);
    expect(at("2027-03-02", "12:00")).toEqual(["2 03-02 Auckland"]);
    expect(at("2027-03-02", "21:15")).toEqual(["2 03-02 Auckland"]);
    expect(
      where(thing({ kind: "OTHER", date: "2027-03-03", timeShape: "ANY" })),
    ).toEqual(["5 03-03 Honolulu"]);
  });

  it("gives a must-see with a date and no time the first free slot of either day", () => {
    const wish = thing({ kind: "MUST_SEE", title: "Wish", date: "2027-03-03" });
    expect(where(wish)).toEqual(["5 03-03 Honolulu"]);
    expect(where({ ...wish, date: "2027-03-02" })).toEqual([
      "2 03-02 Auckland",
    ]);
  });

  it("puts another ticket by where it leaves from", () => {
    const hop = flight(
      honolulu,
      { ...honolulu, name: "Maui" },
      "2027-03-03 07:00",
      "2027-03-03 07:45",
    );
    expect(where(hop)).toEqual(["5 03-03 Honolulu"]);
  });

  it("lists everything decided once, whatever its date", () => {
    for (const date of ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04"])
      for (const startTime of ["00:30", "09:00", "10:00", "21:30"])
        expect(where(thing({ date, startTime }))).toHaveLength(1);
  });
});

describe("a pick, whatever happens to the ticket", () => {
  const places = {
    a: place("a", auckland),
    h: place("h", honolulu),
    r: place("r", honolulu),
  };
  const on = (view: ReturnType<typeof buildPlanView>) =>
    Object.fromEntries(
      view.days.flatMap((day) =>
        day.entries.flatMap((entry) =>
          entry.type === "place"
            ? [[entry.placeId, `${day.date.slice(5)} ${entry.city}`]]
            : [],
        ),
      ),
    );

  it("keeps its date and city when the ticket is added, moved and taken away", () => {
    const picks = state({ "d2-lunch": "a", "d4-lunch": "h" });
    const kept = { a: "03-02 Auckland", h: "03-04 Honolulu" };
    for (const tickets of [
      [],
      [east],
      [{ ...east, startTime: "12:00", endTime: "22:00" }],
      [flight(auckland, honolulu, "2027-03-03 10:00", "2027-03-03 20:00")],
    ]) {
      expect(on(buildPlanView(picks, trip(tickets, { places })))).toEqual(kept);
    }
  });

  it("goes to the shelf with a reason when its repeated day is gone, and back when it returns", () => {
    const picks = state({ "d3-rlunch": "r", "d4-lunch": "h" });
    const without = buildPlanView(picks, trip([], { places }));
    expect(on(without)).toEqual({ h: "03-04 Honolulu" });
    expect(without.shelf).toEqual([
      { placeId: "r", reason: "Its slot is no longer free in the plan." },
    ]);
    expect(on(buildPlanView(picks, trip([east], { places })))).toEqual({
      r: "03-03 Honolulu",
      h: "03-04 Honolulu",
    });
  });

  it("is named when a change of facts takes the repeated day away", () => {
    const picks = state({ "d3-rlunch": "r", "d4-lunch": "h" });
    const now = trip([east], { places });
    const changed = {
      ...now,
      facts: {
        ...now.facts,
        cities: [
          { city: auckland, nights: 1 },
          { city: honolulu, nights: 4 },
        ],
      },
    };
    expect(displacedPicks(picks, now, picks, changed)).toEqual([
      {
        slotId: "d3-rlunch",
        placeId: "r",
        day: 5,
        date: "2027-03-03",
        reason: "Day 5's lunch is no longer in the plan.",
        stays: null,
      },
    ]);
    // With no days before the change, the id says which pick it was.
    const unknown = {
      ...now,
      facts: {
        ...now.facts,
        cities: [
          { city: auckland, nights: null },
          { city: honolulu, nights: 4 },
        ],
      },
    };
    expect(displacedPicks(picks, unknown, picks, changed)).toMatchObject([
      { slotId: "d3-rlunch", placeId: "r" },
    ]);
  });

  it("moves between the two days of one date", () => {
    const ctx = trip([{ ...east, endTime: "13:00" }], { places });
    const picks = state({ "d2-rdinner": "h" });
    const moved = applyPlanAction(picks, buildPlanView(picks, ctx), {
      type: "move",
      fromSlotId: "d2-rdinner",
      toSlotId: "d2-dinner",
    }) as Applied;
    expect(moved.summary).toBe("Moved a place to day 2");
    expect(moved.state.picks).toEqual({
      "d2-dinner": { placeId: "h", minutes: null },
    });
  });

  it("keeps the time of an assumed journey on its date, after the repeated days", () => {
    const maui = { ...honolulu, name: "Maui" };
    const ctx = (tickets: CommitmentDto[]) =>
      context(
        [
          [auckland, 2],
          [honolulu, 2],
          [maui, 1],
        ],
        "2027-03-01",
        "2027-03-06",
        tickets,
      );
    const view = buildPlanView(state(), ctx([east]));
    expect(head(view.days[6])).toBe("7 03-05 Honolulu/Maui");
    const moved = applyPlanAction(state(), view, {
      type: "transfer",
      day: 7,
      start: "08:00",
    }) as Applied;
    expect(moved.summary).toBe("Moved the transfer on day 7");
    const journeys = (tickets: CommitmentDto[]) =>
      buildPlanView(moved.state, ctx(tickets)).days.flatMap((day) =>
        day.entries.flatMap((entry) =>
          entry.type === "transfer"
            ? [`${day.date.slice(5)} ${entry.start}`]
            : [],
        ),
      );
    expect(journeys([east])).toEqual(["03-05 08:00"]);
    expect(journeys([])).toEqual(["03-03 12:00", "03-05 08:00"]);
  });
});

describe("flights that repeat no date, or not in the trip's own days", () => {
  it("leaves out the departure of a flight into the first city, which is over", () => {
    const plan = days(
      context([[honolulu, 4]], "2027-03-02", "2027-03-06", [east]),
    );
    expect(plan.map(head)).toEqual([
      "1 03-02 Honolulu",
      "2 03-03 Honolulu",
      "3 03-04 Honolulu",
      "4 03-05 Honolulu",
      "5 03-06 Honolulu",
    ]);
    expect(listed(plan, east.id)).toEqual(["1 03-02 Honolulu"]);
    expect(ids(plan[1])).toEqual(whole("d2-"));
  });

  it("does so also when the trip changes city on the date that flight left", () => {
    const maui = { ...honolulu, name: "Maui" };
    const plan = days(
      context(
        [
          [honolulu, 1],
          [maui, 3],
        ],
        "2027-03-02",
        "2027-03-06",
        [east],
      ),
    );
    expect(plan).toHaveLength(5);
    expect(listed(plan, east.id)).toEqual(["1 03-02 Honolulu"]);
    expect(plan[1].entries.map((entry) => entry.type)).toContain("transfer");
  });

  it("repeats nothing for a flight home on the last day", () => {
    const home = flight(
      auckland,
      honolulu,
      "2027-03-06 10:00",
      "2027-03-05 20:00",
    );
    const plan = days(
      context([[auckland, 5]], "2027-03-01", "2027-03-06", [home]),
    );
    expect(plan).toHaveLength(6);
    expect(listed(plan, home.id)).toEqual(["6 03-06 Auckland"]);
  });

  it("repeats nothing for a flight west, a landing earlier by the clock, or a train", () => {
    for (const ticket of [
      flight(auckland, honolulu, "2027-03-03 10:00", "2027-03-04 20:00"),
      flight(auckland, honolulu, "2027-03-03 20:00", "2027-03-03 08:00"),
      flight(auckland, honolulu, "2027-03-03 10:00", "2027-03-03 12:00", {
        transportMode: "TRAIN",
      }),
    ]) {
      expect(days(trip([ticket]))).toHaveLength(6);
    }
  });

  it("lays out a ticket with no zones by its two dates", () => {
    const plain = flight(null, null, "2027-03-03 10:00", "2027-03-02 20:00");
    expect(days(trip([plain])).map(head)).toEqual(days(trip([east])).map(head));
  });

  it("lays out two such flights in one trip, with the days of the flight back between them", () => {
    const west = flight(
      honolulu,
      auckland,
      "2027-03-05 09:00",
      "2027-03-06 16:00",
    );
    const again = flight(
      auckland,
      honolulu,
      "2027-03-08 10:00",
      "2027-03-07 20:00",
      { id: "again" },
    );
    for (const nights of [
      [2, 2, 3, 2],
      // The nights slept: one more after each flight east.
      [2, 3, 3, 3],
    ]) {
      const plan = days(
        context(
          [auckland, honolulu, auckland, honolulu].map((at, index) => [
            at,
            nights[index],
          ]),
          "2027-03-01",
          "2027-03-10",
          [east, west, again],
        ),
      );
      expect(plan.map((day) => day.date.slice(8))).toEqual(
        "01 02 03 02 03 04 05 06 07 08 07 08 09 10".split(" "),
      );
      const all = plan.flatMap(ids);
      expect(new Set(all).size).toBe(all.length);
    }
  });
});

describe("a night on board between two cities (TB-ITN-07)", () => {
  // Nights from tickets: 1 to 3 March in Auckland, 4 to 6 March in Tokyo. The
  // night on board is in neither.
  const night = flight(auckland, tokyo, "2027-03-03 22:00", "2027-03-04 05:00");
  const home = flight(tokyo, null, "2027-03-06 18:00", "2027-03-07 09:00", {
    title: "Flight home",
  });
  const lived = (nights: [City, number][], end: string) =>
    buildPlanView(state(), context(nights, "2027-03-01", end, [night, home]));

  it("does not end the plan a day early when the nights come from tickets", () => {
    const view = lived(
      [
        [auckland, 2],
        [tokyo, 2],
      ],
      "2027-03-06",
    );
    expect(view.days.map(({ date }) => date)).toEqual([
      "2027-03-01",
      "2027-03-02",
      "2027-03-03",
      "2027-03-04",
      "2027-03-05",
      "2027-03-06",
    ]);
    expect(view.unplaced).toEqual([]);
  });

  it("knows the night on a train inside one time zone too", () => {
    const osaka = city("Osaka", "Japan", 34.69, 135.5, "Asia/Tokyo");
    const train = flight(tokyo, osaka, "2027-03-03 22:00", "2027-03-04 06:30");
    const plan = days(
      context(
        [
          [tokyo, 2],
          [osaka, 2],
        ],
        "2027-03-01",
        "2027-03-06",
        [train],
      ),
    );
    expect(plan.at(-1)?.date).toBe("2027-03-06");
  });

  it("lays out the same days when the traveller counted that night", () => {
    const counted: [City, number][] = [
      [auckland, 2],
      [tokyo, 3],
    ];
    const tickets: [City, number][] = [
      [auckland, 2],
      [tokyo, 2],
    ];
    expect(lived(counted, "2027-03-06")).toEqual(lived(tickets, "2027-03-06"));
  });
});

describe("nights from tickets, with a flight back a day and a night on board", () => {
  const sf = city(
    "San Francisco",
    "United States",
    37.77,
    -122.42,
    "America/Los_Angeles",
  );
  const newYork = city(
    "New York",
    "United States",
    40.71,
    -74,
    "America/New_York",
  );
  const all = [auckland, honolulu, tokyo, newYork, sf];
  /** Facts as the ticket form reads them from the legs, and the days laid out. */
  const planOf = (legs: CommitmentDto[]) => {
    const facts = factsFromTickets(
      legs.map((leg) => ({
        mode: "FLIGHT" as const,
        from: leg.transport!.origin,
        to: leg.transport!.destination,
        departDate: leg.date!,
        departTime: leg.startTime!,
        arriveDate: leg.endDate!,
        arriveTime: leg.endTime!,
        reference: null,
      })),
    );
    return buildPlanView(
      state(),
      context(
        facts.stops.map(({ place: name, nights }) => [
          all.find((at) => at.name === name)!,
          nights,
        ]),
        facts.startDate!,
        facts.endDate,
        legs,
      ),
    );
  };
  /** The legs that leave on no day of their own city, or with the next city not the one they fly to. */
  const wrong = (legs: CommitmentDto[]) => {
    const { days: plan, unplaced } = planOf(legs);
    const assumed = plan.some((day) =>
      day.entries.some((entry) => entry.type === "transfer"),
    );
    return [
      ...(assumed ? ["an assumed journey"] : []),
      ...unplaced.map((item) => item.title),
      ...legs.slice(1, -1).flatMap((leg) => {
        const at = plan.findIndex((day) =>
          day.entries.some(
            (entry) =>
              entry.type === "commitment" &&
              entry.commitmentId === leg.id &&
              entry.ticket,
          ),
        );
        return plan[at]?.city === leg.transport!.origin &&
          plan[at + 1]?.city === leg.transport!.destination
          ? []
          : [leg.title];
      }),
    ];
  };

  it("repeats the dates of the one and leaves out the night of the other", () => {
    const legs = [
      flight(sf, auckland, "2027-02-27 20:00", "2027-03-01 06:00"),
      east,
      flight(honolulu, tokyo, "2027-03-06 11:00", "2027-03-07 15:00"),
      flight(tokyo, sf, "2027-03-10 17:00", "2027-03-10 10:00"),
    ];
    expect(wrong(legs)).toEqual([]);
    expect(planOf(legs).days.map(head)).toEqual([
      "1 03-01 Auckland",
      "2 03-02 Auckland",
      "3 03-03 Auckland",
      "4 03-02 Honolulu",
      "5 03-03 Honolulu",
      "6 03-04 Honolulu",
      "7 03-05 Honolulu",
      "8 03-06 Honolulu",
      "9 03-07 Tokyo",
      "10 03-08 Tokyo",
      "11 03-09 Tokyo",
      "12 03-10 Tokyo",
    ]);
  });

  it("does so too when the night on board comes first", () => {
    const legs = [
      flight(sf, honolulu, "2027-03-01 08:00", "2027-03-01 11:00"),
      flight(honolulu, auckland, "2027-03-03 12:00", "2027-03-04 19:00"),
      flight(auckland, honolulu, "2027-03-08 10:00", "2027-03-07 20:00"),
      flight(honolulu, sf, "2027-03-10 12:00", "2027-03-10 20:00"),
    ];
    expect(wrong(legs)).toEqual([]);
    expect(planOf(legs).days.map((day) => day.date.slice(8))).toEqual(
      "01 02 03 04 05 06 07 08 07 08 09 10".split(" "),
    );
  });

  it("puts every leg of real flights on the day the plan changes city", () => {
    const utc = {
      "San Francisco": -8,
      Auckland: 13,
      Honolulu: -10,
      Tokyo: 9,
      "New York": -5,
    };
    type Name = keyof typeof utc;
    const hours: Record<string, number> = {
      "Auckland Honolulu": 9,
      "Auckland Tokyo": 11,
      "Auckland New York": 16.5,
      "Auckland San Francisco": 12.5,
      "Honolulu Tokyo": 8,
      "Honolulu New York": 10,
      "Honolulu San Francisco": 5,
      "New York Tokyo": 13.5,
      "San Francisco Tokyo": 10.5,
      "New York San Francisco": 6,
    };
    const local = (at: number, of: City) =>
      new Date(at + utc[of.name as Name] * 3_600_000)
        .toISOString()
        .slice(0, 16)
        .replace("T", " ");
    const stops = [auckland, honolulu, tokyo, newYork];
    const faults: string[] = [];
    let trips = 0;
    let both = 0;
    for (const a of stops)
      for (const b of stops)
        for (const c of stops) {
          if (a === b || b === c) continue;
          const route = [sf, a, b, c, sf];
          let now = Date.UTC(2027, 2, 1, 4 + trips * 5);
          const legs = route.slice(1).map((to, index) => {
            const from = route[index];
            const length =
              hours[[from.name, to.name].sort().join(" ")] * 3_600_000;
            const leg = flight(
              from,
              to,
              local(now, from),
              local(now + length, to),
              {
                id: `leg-${index}`,
              },
            );
            now +=
              length + (2 + ((trips + index) % 3)) * 86_400_000 + 7 * 3_600_000;
            return leg;
          });
          trips += 1;
          const between = legs.slice(1, -1);
          if (
            between.some((leg) => leg.endDate! < leg.date!) &&
            between.some((leg) => leg.endDate! > leg.date!)
          )
            both += 1;
          for (const fault of wrong(legs))
            faults.push(`${route.map((at) => at.name).join(" > ")}: ${fault}`);
        }
    expect(trips).toBe(36);
    expect(both).toBe(4);
    expect(faults).toEqual([]);
  });
});

describe("the cue of a flight back a day (TB-ITN-26)", () => {
  const cues = (plan: PlanDay[]) =>
    plan.flatMap((day) =>
      day.entries.flatMap((entry) =>
        entry.type === "commitment" && entry.backADay
          ? [[head(day), entry.backADay]]
          : [],
      ),
    );
  const back = { left: "2027-03-03", lands: "2027-03-02" };

  it("stands at the landing when the flight brings the traveller into the first city", () => {
    const on = context([[honolulu, 5]], "2027-03-02", "2027-03-07", [east]);
    expect(cues(days(on))).toEqual([["1 03-02 Honolulu", back]]);
  });

  it("stands at the departure of any other, once, with or without the ticket's details", () => {
    for (const ticket of [east, { ...east, transport: null }]) {
      expect(cues(days(trip([ticket])))).toEqual([["3 03-03 Auckland", back]]);
    }
  });

  it("is on no ordinary ticket", () => {
    const west = flight(
      honolulu,
      auckland,
      "2027-03-03 10:00",
      "2027-03-04 20:00",
    );
    expect(cues(days(trip([west])))).toEqual([]);
  });
});

describe("what the title of a ticket without details says (TB-ITN-26)", () => {
  const maui = city("Maui", "United States", 20.8, -156.3, "Pacific/Honolulu");
  const bare = (title: string, leaves: string, lands: string) =>
    flight(null, null, leaves, lands, { id: title, title });

  it("does not take a flight to the city for the one out of it", () => {
    const into = bare(
      "Flight NZ 10 to Honolulu",
      "2027-03-03 10:00",
      "2027-03-02 20:00",
    );
    const plan = days(
      context(
        [
          [honolulu, 1],
          [maui, 3],
        ],
        "2027-03-02",
        "2027-03-06",
        [into],
      ),
    );
    expect(plan.map((day) => day.date.slice(8))).toEqual(
      "02 03 04 05 06".split(" "),
    );
    expect(listed(plan, into.id)).toEqual(["1 03-02 Honolulu"]);
  });

  it("lists a flight out of the city reached under that city", () => {
    for (const title of ["Flight Honolulu to Maui", "Honolulu → Maui"]) {
      const on = bare(title, "2027-03-02 22:00", "2027-03-02 22:45");
      expect(listed(days(trip([east, on])), on.id)).toEqual([
        "4 03-02 Honolulu",
      ]);
    }
  });
});

describe("a flight back a day with a time unknown (TB-ITN-26)", () => {
  const dates = "01 02 03 02 03 04 05 06".split(" ");

  it("repeats both dates, and plans nothing where the time is not known", () => {
    for (const [startTime, endTime] of [
      [null, null],
      ["10:00", null],
      [null, "20:00"],
    ]) {
      const plan = days(trip([{ ...east, startTime, endTime }]));
      expect(plan.map((day) => day.date.slice(8))).toEqual(dates);
      // Never an assumed journey beside the ticket.
      expect(
        plan.flatMap((day) => day.entries).map((entry) => entry.type),
      ).not.toContain("transfer");
      expect([ids(plan[2]), ids(plan[3])]).toEqual([[], []]);
      expect(ids(plan[1])).toEqual(whole("d2-"));
      expect(ids(plan[4])).toEqual(whole("d3-r"));
      // The ticket is on both days, with the cue on the first.
      expect(listed(plan, east.id)).toEqual([
        "3 03-03 Auckland",
        "4 03-02 Honolulu",
      ]);
    }
  });

  it("starts a trip whose first city it lands in, once", () => {
    for (const startTime of [null, "10:00"]) {
      const on = context([[honolulu, 5]], "2027-03-02", "2027-03-07", [
        { ...east, startTime, endTime: null },
      ]);
      expect(listed(days(on), east.id)).toEqual(["1 03-02 Honolulu"]);
    }
  });
});

describe("what is said of a pick the change takes off its day", () => {
  it("does not say the trip ends sooner when it ends on the same date", () => {
    const late = flight(
      auckland,
      honolulu,
      "2027-03-06 10:00",
      "2027-03-05 20:00",
    );
    const on = (nights: [City, number][]) =>
      context(nights, "2027-03-01", "2027-03-07", [late], {
        places: { h: place("h", honolulu) },
      });
    const picks = state({ "d6-rmorning": "h" });
    const before = on([
      [auckland, 5],
      [honolulu, 1],
    ]);
    const after = on([
      [auckland, 4],
      [honolulu, 2],
    ]);
    expect(
      displacedPicks(picks, before, picks, after).map(({ reason }) => reason),
    ).toEqual(["Day 8's morning is no longer in the plan."]);
  });
});
