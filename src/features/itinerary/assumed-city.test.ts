import { describe, expect, it } from "vitest";

import type { CommitmentDto } from "@/features/trips/contracts";

import { emptyPlanState, noteIn, type AssumedCity } from "./contracts";
import { buildPlanView } from "./day-plan";

// A flight leaves Auckland on 3 March at 10:00 and lands in Honolulu on
// 2 March at 20:00: both dates are lived in both cities (TB-ITN-26, #126).

const at = (
  name: string,
  country: string,
  latitude: number,
  longitude: number,
  timeZone: string,
) => ({ name, region: null, country, latitude, longitude, timeZone });
const auckland = at(
  "Auckland",
  "New Zealand",
  -36.85,
  174.76,
  "Pacific/Auckland",
);
const honolulu = at(
  "Honolulu",
  "United States",
  21.31,
  -157.86,
  "Pacific/Honolulu",
);
const sydney = at("Sydney", "Australia", -33.87, 151.21, "Australia/Sydney");
type City = typeof auckland;

const thing = (over: Partial<CommitmentDto>): CommitmentDto => ({
  id: "c",
  kind: "RESERVATION",
  title: "Dinner",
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
  from: City,
  to: City,
  leaves: [string, string | null],
  lands: [string, string | null],
) =>
  thing({
    id: `${from.name}-${to.name}`,
    kind: "TRANSPORT",
    title: `Flight ${from.name} to ${to.name}`,
    date: leaves[0],
    startTime: leaves[1],
    endDate: lands[0],
    endTime: lands[1],
    transport: {
      mode: "FLIGHT",
      origin: from.name,
      destination: to.name,
      originZone: from.timeZone,
      destinationZone: to.timeZone,
    },
  });
const east = flight(
  auckland,
  honolulu,
  ["2027-03-03", "10:00"],
  ["2027-03-02", "20:00"],
);

type Trip = { cities?: [City, number][]; start?: string; end?: string };
/** Each row of one thing decided: its city, and what the plan says it assumed. */
function rows(
  item: CommitmentDto,
  tickets: CommitmentDto[] = [east],
  {
    cities = [
      [auckland, 2],
      [honolulu, 3],
    ],
    start = "2027-03-01",
    end = "2027-03-06",
  }: Trip = {},
) {
  const view = buildPlanView(
    { ...emptyPlanState, picks: {} },
    {
      facts: {
        cities: cities.map(([city, nights]) => ({ city, nights })),
        startDate: start,
        endDate: end,
        lengthNights: null,
        timeOfYear: null,
      },
      commitments: [...tickets, item],
      places: {},
    },
  );
  return view.days.flatMap((day) =>
    day.entries.flatMap(
      (entry): { city: string; assumed: AssumedCity | null }[] =>
        entry.type === "commitment" && entry.commitmentId === item.id
          ? [{ city: entry.city, assumed: entry.assumed ?? null }]
          : [],
    ),
  );
}
const second = { date: "2027-03-02" };
const third = { date: "2027-03-03" };
const inAuckland = {
  city: "Auckland",
  assumed: {
    city: "Auckland",
    other: "Honolulu",
    date: second.date,
    byNote: true,
  },
};
const inHonolulu = {
  city: "Honolulu",
  assumed: {
    city: "Honolulu",
    other: "Auckland",
    date: third.date,
    byNote: true,
  },
};

describe("the city assumed on a date lived twice", () => {
  it("is the one in which most of that date is lived", () => {
    expect(rows(thing({ ...second, startTime: "21:15" }))).toEqual([
      inAuckland,
    ]);
    expect(rows(thing({ ...third, startTime: "07:00" }))).toEqual([inHonolulu]);
  });

  it("is so for things with no set time too", () => {
    for (const kind of ["RESERVATION", "MUST_SEE", "OTHER"] as const) {
      expect(rows(thing({ kind, ...second })), kind).toEqual([inAuckland]);
      expect(rows(thing({ kind, ...third })), kind).toEqual([inHonolulu]);
    }
    expect(rows(thing({ ...third, kind: "OTHER", timeShape: "ANY" }))).toEqual([
      inHonolulu,
    ]);
  });

  it("counts from when a ticket brought the traveller to the city left", () => {
    // Landed in Auckland at 21:30 on 2 March: two and a half hours of it there.
    const tickets = [
      flight(sydney, auckland, [second.date, "16:20"], [second.date, "21:30"]),
      east,
    ];
    const trip: Trip = {
      cities: [
        [sydney, 1],
        [auckland, 1],
        [honolulu, 3],
      ],
    };
    expect(
      rows(thing({ ...second, startTime: "23:00" }), tickets, trip),
    ).toEqual([
      {
        city: "Honolulu",
        assumed: {
          city: "Honolulu",
          other: "Auckland",
          date: second.date,
          byNote: true,
        },
      },
    ]);
  });

  it("is the city left when that is equal, or the ticket has no times", () => {
    const even = [
      flight(sydney, auckland, [second.date, "14:50"], [second.date, "20:00"]),
      east,
    ];
    const trip: Trip = {
      cities: [
        [sydney, 1],
        [auckland, 1],
        [honolulu, 3],
      ],
    };
    expect(rows(thing({ ...second, startTime: "22:00" }), even, trip)).toEqual([
      inAuckland,
    ]);
    const untimed = flight(
      auckland,
      honolulu,
      [third.date, null],
      [second.date, null],
    );
    expect(
      rows(thing({ ...second, startTime: "21:15" }), [untimed])[0]?.city,
    ).toBe("Auckland");
  });
});

describe("no assumption", () => {
  const plain = (item: Partial<CommitmentDto>) => rows(thing(item));

  it("where the clock leaves one city", () => {
    // Before the landing, and in the hour it takes out of the airport.
    for (const startTime of ["12:00", "20:30"])
      expect(plain({ ...second, startTime })).toEqual([
        { city: "Auckland", assumed: null },
      ]);
    // Once the way to the 10:00 flight has begun.
    for (const startTime of ["08:00", "15:00"])
      expect(plain({ ...third, startTime })).toEqual([
        { city: "Honolulu", assumed: null },
      ]);
    expect(
      plain({ ...second, startTime: "18:00", timeShape: "BEFORE" }),
    ).toEqual([{ city: "Auckland", assumed: null }]);
  });

  it("where the title or the note names one, or the date is lived once", () => {
    expect(
      plain({ ...second, startTime: "21:15", note: "in Honolulu" }),
    ).toEqual([{ city: "Honolulu", assumed: null }]);
    expect(plain({ date: "2027-03-01", startTime: "19:00" })).toEqual([
      { city: "Auckland", assumed: null },
    ]);
    expect(plain({ date: "2027-03-04", startTime: "19:00" })).toEqual([
      { city: "Honolulu", assumed: null },
    ]);
  });

  it("on a trip with no such flight", () => {
    expect(rows(thing({ ...second, startTime: "21:15" }), [])).toEqual([
      { city: "Auckland", assumed: null },
    ]);
  });

  it("on the flight itself", () => {
    for (const row of rows(east, [])) expect(row.assumed).toBeNull();
  });
});

describe("the correction by a note", () => {
  // Landing at noon, the second 2 March has room for something with no time.
  const noon = flight(
    auckland,
    honolulu,
    [third.date, "10:00"],
    [second.date, "12:00"],
  );

  it("puts it in the other city, with nothing more to say, whatever it is", () => {
    for (const kind of ["RESERVATION", "MUST_SEE", "OTHER", "STAY"] as const)
      for (const note of [null, "Table by the window", "Ask for Ana."])
        for (const when of [second, { ...second, startTime: "21:15" }]) {
          const item = thing({
            kind,
            note,
            ...when,
            ...(kind === "STAY" ? { endDate: third.date } : {}),
          });
          const [before] = rows(item, [noon]);
          expect(before, `${kind} ${note}`).toEqual(inAuckland);
          const after = rows(
            { ...item, note: noteIn(note, before.assumed!.other) },
            [noon],
          );
          expect(after.length).toBeGreaterThan(0);
          for (const row of after)
            expect(row).toEqual({ city: "Honolulu", assumed: null });
        }
  });

  it("is said once for a stay, on the row of the date it is about", () => {
    const stay = rows(
      thing({
        kind: "STAY",
        title: "Hotel",
        ...second,
        startTime: "15:00",
        endDate: third.date,
        endTime: "07:00",
      }),
    );
    expect(stay.filter((row) => row.assumed)).toHaveLength(1);
  });

  it("keeps the note and adds the city", () => {
    expect(noteIn(null, "Honolulu")).toBe("In Honolulu");
    expect(noteIn("  ", "Honolulu")).toBe("In Honolulu");
    expect(noteIn("By the window", "Honolulu")).toBe(
      "By the window. In Honolulu",
    );
    expect(noteIn("By the window.", "Honolulu")).toBe(
      "By the window. In Honolulu",
    );
  });

  it("is not offered where it would not work", () => {
    const byNote = (over: Partial<CommitmentDto>) =>
      rows(thing({ ...second, startTime: "21:15", ...over }))[0]?.assumed
        ?.byNote;
    expect(byNote({})).toBe(true);
    // No room: 500 is the most a note holds.
    expect(byNote({ note: "x".repeat(487) })).toBe(true);
    expect(byNote({ note: "x".repeat(488) })).toBe(false);
    // Both are named already, so one more name settles nothing.
    expect(byNote({ title: "Auckland Grill, Honolulu" })).toBe(false);
    // A ticket goes by where it leaves from.
    expect(
      byNote({ kind: "TRANSPORT", title: "Bus", transportMode: "BUS" }),
    ).toBe(false);
  });
});
