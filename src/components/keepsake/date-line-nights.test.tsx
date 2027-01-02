import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { nightsOf } from "@/features/itinerary/contracts";
import type { CommitmentDto, TripFacts } from "@/features/trips/contracts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

import {
  DatesControl,
  dragLine,
  fitNights,
  NightsSlip,
  nightsAs,
  pressNights,
  stepNights,
} from "./answer-slip";
import { DateLineStamp } from "./date-line-stamp";
import { editNights, WhereFields } from "./facts-fields";
import {
  draftChange,
  newDraft,
  nightsAt,
  sleptAt,
  type Draft,
} from "./trip-facts-drawer";
import { TripSoFar } from "./trip-so-far";
import {
  cityNights,
  factSentences,
  TripPapers,
  whenWords,
} from "./trip-papers";

// The nights of a trip with a flight back over the date line, on the screens:
// one more than between its dates, and a small stamp that says why
// (TB-ITN-26, TB-ITN-07, #126).

const city = (name: string, country: string, timeZone: string) => ({
  name,
  region: null,
  country,
  latitude: null,
  longitude: null,
  timeZone,
});
const facts = (a: number | null, b: number | null): TripFacts => ({
  cities: [
    { city: city("Auckland", "New Zealand", "Pacific/Auckland"), nights: a },
    { city: city("Honolulu", "United States", "Pacific/Honolulu"), nights: b },
  ],
  startDate: "2027-03-01",
  endDate: "2027-03-06",
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: 2,
  children: 0,
  budgetAmount: null,
  budgetCurrency: null,
  budgetBasis: null,
  budgetFirmness: null,
  purpose: null,
});
const back: CommitmentDto = {
  id: "back",
  kind: "TRANSPORT",
  title: "Flight · Auckland → Honolulu",
  date: "2027-03-03",
  startTime: "10:00",
  endDate: "2027-03-02",
  endTime: "20:00",
  reference: null,
  note: null,
  located: null,
  transport: {
    mode: "FLIGHT",
    origin: "Auckland",
    destination: "Honolulu",
    originZone: "Pacific/Auckland",
    destinationZone: "Pacific/Honolulu",
  },
};
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the trip's papers and words", () => {
  it("count the nights slept, from either way they are saved", () => {
    for (const on of [facts(2, 3), facts(2, 4)]) {
      expect(whenWords(on, [back])).toBe("1–6 Mar 2027, 6 nights");
      expect(cityNights(on, [back])).toEqual([2, 4]);
      expect(factSentences(on, null, [back])).toContain(
        "Auckland 2 nights and Honolulu 4 nights.",
      );
      const papers = text(
        renderToStaticMarkup(<TripPapers facts={on} commitments={[back]} />),
      );
      expect(papers).toContain("1–6 Mar 2027, 6 nights");
      expect(papers).toContain("Auckland 2 nights and Honolulu 4 nights");
    }
    // The same number before the nights are shared.
    expect(whenWords(facts(null, null), [back])).toBe("1–6 Mar 2027, 6 nights");
    expect(whenWords(facts(2, 3), [])).toBe("1–6 Mar 2027, 5 nights");
  });
});

describe("the trip facts drawer", () => {
  it("opens with the nights slept and sends nothing", () => {
    for (const on of [facts(2, 3), facts(2, 4)]) {
      expect(sleptAt(on, newDraft(), [back])).toMatchObject({
        total: 6,
        cities: [2, 4],
      });
      expect(draftChange(on, null, newDraft(), [back]).facts).toEqual({});
      // Moved and moved back is nothing either.
      const moved = { ...newDraft(), nights: [2, 3] };
      expect(draftChange(on, null, moved, [back]).facts).toEqual({});
      const who = { ...newDraft(), edits: { adults: 3 } };
      expect(draftChange(on, null, who, [back]).facts).toEqual({ adults: 3 });
    }
  });

  it("saves moved nights shared over the dates, and counts one less once they are off the flight's date", () => {
    for (const on of [facts(2, 3), facts(2, 4)]) {
      const draft = { ...newDraft(), nights: [3, 2] };
      const change = draftChange(on, null, draft, [back]);
      expect(change.ready).toBe(true);
      expect(change.facts.cities!.map(({ nights }) => nights)).toEqual([3, 2]);
      expect(sleptAt(on, draft, [back])).toMatchObject({
        total: 5,
        cities: [3, 2],
        twice: [],
      });
    }
  });

  it("fits new dates from the calendar's nights, never from those slept", () => {
    const dates = (start: string, end: string) => ({
      ...newDraft(),
      dates: { start, end, choosing: "end" as const, problem: null },
    });
    // A day longer: the flight still leaves on the day the trip changes city.
    const longer = dates("2027-03-01", "2027-03-07");
    for (const on of [facts(2, 3), facts(2, 4)]) {
      expect(nightsAt(on, longer, [back])).toMatchObject({
        nights: [2, 4],
        fits: true,
      });
      expect(sleptAt(on, longer, [back])).toMatchObject({
        total: 7,
        cities: [2, 5],
      });
    }
    // A week later the flight is outside the trip: five nights, whatever was saved.
    const later = dates("2027-03-08", "2027-03-13");
    expect(draftChange(facts(2, 3), null, later, [back]).facts).toEqual({
      startDate: "2027-03-08",
      endDate: "2027-03-13",
    });
    expect(
      draftChange(facts(2, 4), null, later, [back]).facts.cities!.map(
        ({ nights }) => nights,
      ),
    ).toEqual([2, 3]);
  });

  it("shows unset nights as the flight's date shares them", () => {
    expect(nightsAt(facts(null, null), newDraft(), [back])).toEqual({
      nights: [2, 3],
      fits: true,
      send: false,
    });
  });
});

describe("the nights moved by hand, with an overnight flight west after the one back", () => {
  const tokyo = city("Tokyo", "Japan", "Asia/Tokyo");
  const on: CommitmentDto = {
    ...back,
    id: "on",
    title: "Flight · Honolulu → Tokyo",
    date: "2027-03-06",
    startTime: "11:00",
    endDate: "2027-03-07",
    endTime: "15:00",
    transport: {
      mode: "FLIGHT",
      origin: "Honolulu",
      destination: "Tokyo",
      originZone: "Pacific/Honolulu",
      destinationZone: "Asia/Tokyo",
    },
  };
  const three = (...nights: number[]): TripFacts => ({
    ...facts(nights[0], nights[1]),
    cities: [
      ...facts(nights[0], nights[1]).cities,
      { city: tokyo, nights: nights[2] },
    ],
    endDate: "2027-03-09",
  });
  /** One press in the drawer: what it then shows, and what Save keeps. */
  function press(
    initial: TripFacts,
    draft: Draft,
    tickets: CommitmentDto[],
    at: number,
    by: 1 | -1,
  ) {
    const before = sleptAt(initial, draft, tickets);
    const nights = pressNights(
      before.shared as number[],
      at,
      by,
      (on) => stepNights(on, at, by),
      before,
      (on) => sleptAt(initial, { ...draft, nights: on }, tickets),
    );
    if (!nights) return null;
    const next = { ...draft, nights };
    const { cities } = draftChange(initial, null, next, tickets).facts;
    return {
      next,
      shown: sleptAt(initial, next, tickets).cities,
      kept: nightsOf({ ...initial, ...(cities ? { cities } : {}) }, tickets)
        .cities,
    };
  }

  it("shows every press, and saves what it shows", () => {
    for (const stored of [three(2, 3, 3), three(2, 4, 3), three(2, 4, 2)]) {
      expect(sleptAt(stored, newDraft(), [back, on]).cities).toEqual([2, 4, 3]);
      const first = press(stored, newDraft(), [back, on], 1, 1)!;
      expect(first.shown).toEqual([2, 5, 2]);
      expect(first.kept).toEqual([2, 5, 2]);
      const second = press(stored, first.next, [back, on], 1, 1)!;
      expect(second.shown).toEqual([2, 6, 1]);
      expect(second.kept).toEqual([2, 6, 1]);
    }
  });

  let seed = 11;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return Math.floor((seed / 2147483647) * n);
  };
  const date = (n: number) =>
    new Date(Date.UTC(2027, 2, 1 + n)).toISOString().slice(0, 10);
  const [auckland, honolulu] = facts(1, 1).cities.map((entry) => entry.city);
  /** A trip with a ticket for most changes of city; `line`: some fly back a day. */
  function anyTrip(line: boolean) {
    const around = line
      ? [auckland, honolulu, tokyo]
      : [auckland, tokyo, city("Porto", "Portugal", "Europe/Lisbon")];
    const cities = Array.from(
      { length: 2 + random(3) },
      () => around[random(3)],
    ).filter((at, index, all) => at !== all[index - 1]);
    if (cities.length < 2) return null;
    const nights = cities.map(() => 1 + random(4));
    let behind = 0;
    const tickets = cities.slice(1).flatMap((to, at) => {
      behind += nights[at];
      return random(5) === 0
        ? []
        : [
            {
              ...back,
              id: String(at),
              title: "Flight",
              date: date(behind),
              endDate: date(behind + (to === honolulu ? -1 : random(2))),
              transport: {
                mode: "FLIGHT",
                origin: cities[at].name,
                destination: to.name,
                originZone: cities[at].timeZone,
                destinationZone: to.timeZone,
              },
            },
          ];
    });
    const total = nights.reduce((a, b) => a + b, 0);
    const initial: TripFacts = {
      ...facts(1, 1),
      cities: cities.map((at, index) => ({ city: at, nights: nights[index] })),
      endDate: date(total),
    };
    return { initial, tickets, total };
  }

  it("does so over many trips and presses, and never moves a city the other way", () => {
    let crossed = 0;
    for (let round = 0; round < 500; round += 1) {
      const trip = anyTrip(true);
      if (!trip) continue;
      const { initial, tickets } = trip;
      if (nightsOf(initial, tickets).twice.length > 0) crossed += 1;
      let draft = newDraft();
      for (let n = 0; n < 6; n += 1) {
        const before = sleptAt(initial, draft, tickets).cities;
        const at = random(before.length);
        const by = random(2) ? 1 : -1;
        const moved = press(initial, draft, tickets, at, by);
        if (!moved) continue;
        const label = JSON.stringify([initial.cities, tickets, before, at, by]);
        expect(moved.shown, label).not.toEqual(before);
        expect((moved.shown[at]! - before[at]!) * by, label).toBeGreaterThan(
          -1,
        );
        expect(moved.kept, label).toEqual(moved.shown);
        draft = moved.next;
      }
    }
    expect(crossed).toBeGreaterThan(100);
  });

  it("leaves a trip without such a flight to the plain rule, press for press", () => {
    // The rule as it was before nights slept: step what is shown, fit it to the dates.
    const plainPress = (
      shown: number[],
      total: number,
      at: number,
      by: 1 | -1,
    ) => {
      const next = stepNights(shown, at, by);
      return next && fitNights(next, total);
    };
    for (let round = 0; round < 600; round += 1) {
      const trip = anyTrip(false);
      if (!trip) continue;
      const { tickets } = trip;
      // Dates that the nights don't fill, too.
      const size = trip.initial.cities.length;
      const total = Math.max(size, trip.total + random(7) - 3);
      const initial = { ...trip.initial, endDate: date(total) };
      const stored = initial.cities.map(({ nights }) => nights as number);
      let draft = newDraft();
      let shown = stored;
      for (let n = 0; n < 6; n += 1) {
        const at = random(size);
        const by = random(2) ? 1 : -1;
        const plain = plainPress(shown, total, at, by);
        const moved = press(initial, draft, tickets, at, by);
        const label = JSON.stringify([stored, total, shown, at, by]);
        expect(moved?.shown ?? null, label).toEqual(plain);
        if (!moved || !plain) continue;
        const sent = draftChange(initial, null, moved.next, tickets).facts;
        expect(
          sent.cities?.map(({ nights }) => nights),
          label,
        ).toEqual(plain.join() === stored.join() ? undefined : plain);
        draft = moved.next;
        shown = plain;
      }
    }
  });

  it("gives 3 and 1 for every press where 4 and 2 stand on four nights", () => {
    const trip: TripFacts = {
      ...facts(4, 2),
      cities: [
        { city: city("Porto", "Portugal", "Europe/Lisbon"), nights: 4 },
        { city: city("London", "United Kingdom", "Europe/London"), nights: 2 },
      ],
      endDate: "2027-03-05",
    };
    for (const at of [0, 1])
      for (const by of [1, -1] as const)
        expect(press(trip, newDraft(), [], at, by)!.shown).toEqual([3, 1]);
  });

  describe("typed in the brief", () => {
    type Typing = { on: TripFacts; fields: (number | null)[] };
    const open = (on: TripFacts, tickets: CommitmentDto[]): Typing => ({
      on,
      fields: nightsOf(on, tickets).cities,
    });
    const type = (
      { on, fields }: Typing,
      tickets: CommitmentDto[],
      at: number,
      nights: number | null,
    ): Typing => {
      const edited = editNights(on, tickets, fields, at, nights);
      return { on: { ...on, cities: edited.cities }, fields: edited.fields };
    };
    const saved = ({ on }: Typing) => on.cities.map(({ nights }) => nights);

    it("moves nothing when a field is emptied and filled again", () => {
      const before = open(three(2, 3, 3), [back]);
      expect(before.fields).toEqual([2, 4, 3]);
      const empty = type(before, [back], 2, null);
      expect(empty.fields).toEqual([2, 4, null]);
      const after = type(empty, [back], 2, 3);
      expect(after.fields).toEqual([2, 4, 3]);
      expect(nightsOf(after.on, [back])).toMatchObject({
        total: 9,
        cities: [2, 4, 3],
      });
    });

    it("keeps 5, 3, and 3 and 3 as typed, and saves them so", () => {
      const before = open(facts(2, 3), [back]);
      expect(before.fields).toEqual([2, 4]);
      const five = type(before, [back], 1, 5);
      expect(five.fields).toEqual([2, 5]);
      expect(saved(five)).toEqual([2, 5]);
      const fewer = type(before, [back], 1, 3);
      expect(fewer.fields).toEqual([2, 3]);
      const both = type(fewer, [back], 0, 3);
      expect(both.fields).toEqual([3, 3]);
      expect(saved(both)).toEqual([3, 3]);
    });

    it("reads back right on a trip with a length and no last day", () => {
      const rough = { ...facts(2, 3), endDate: null, lengthNights: 5 };
      const after = type(
        type(open(rough, [back]), [back], 1, null),
        [back],
        1,
        4,
      );
      expect(after.fields).toEqual([2, 4]);
      expect(nightsOf(after.on, [back]).cities).toEqual([2, 4]);
    });

    it("holds every number over many trips, and saves just those without a flight back", () => {
      for (const line of [true, false])
        for (let round = 0; round < 400; round += 1) {
          const trip = anyTrip(line);
          if (!trip) continue;
          const { tickets } = trip;
          let state = open(trip.initial, tickets);
          for (let n = 0; n < 6; n += 1) {
            const at = random(state.fields.length);
            const typed = random(6) === 0 ? null : 1 + random(9);
            const want = [...state.fields];
            want[at] = typed;
            state = type(state, tickets, at, typed);
            expect(state.fields).toEqual(want);
            if (!line) expect(saved(state)).toEqual(want);
            const read = nightsOf(state.on, tickets);
            const sum = (list: (number | null)[]) =>
              list.reduce<number>((a, b) => a + (b ?? 0), 0);
            // Nights slept that fill the trip are read as typed.
            if (
              !want.includes(null) &&
              read.twice.length > 0 &&
              sum(want) === read.total &&
              sum(read.cities) === read.total
            )
              expect(read.cities).toEqual(want);
          }
        }
    });
  });
});

describe("the strip of nights", () => {
  const slip = (flown: boolean) =>
    renderToStaticMarkup(
      <NightsSlip
        cities={[
          { name: "Auckland", nights: null },
          { name: "Honolulu", nights: null },
        ]}
        total={flown ? 6 : 5}
        startDate="2027-03-01"
        flown={
          flown ? { facts: facts(null, null), tickets: [back] } : undefined
        }
        busy={false}
        onConfirm={vi.fn()}
      />,
    );

  it("has a cell for every night slept, with its own date", () => {
    const html = slip(true);
    expect(html.match(/h-\[46px\]/g)).toHaveLength(6);
    expect(html).toContain(
      'aria-valuetext="Auckland 2 nights, Honolulu 4 nights"',
    );
    expect(html).toContain("You reach Honolulu on Tue 2 Mar.");
    const dates = [...html.matchAll(/>(\d+)<\/span><\/small>/g)].map(
      (m) => m[1],
    );
    expect(dates).toEqual(["1", "2", "2", "3", "4", "5"]);
    expect(slip(false).match(/h-\[46px\]/g)).toHaveLength(5);
  });

  it("keeps a dragged line where the pointer is, as the repeated night goes and comes", () => {
    const shownFor = (nights: number[]) =>
      nightsAs(facts(null, null), [back], nights).cities as number[];
    for (let share = 0; share <= 1; share += 0.01) {
      const ends = [
        [2, 3],
        [3, 2],
        [1, 4],
      ].map((nights) => dragLine(nights, shownFor(nights), 0, share));
      // The same place from every start, and held there.
      expect(ends[1]).toEqual(ends[0]);
      expect(ends[2]).toEqual(ends[0]);
    }
    expect(dragLine([2, 3], [2, 4], 0, 2 / 6)).toEqual([2, 3]);
    // A trip without such a flight: to the nearest night, as ever.
    expect(dragLine([2, 3], [2, 3], 0, 0.6)).toEqual([3, 2]);
  });
});

describe("the stamp beside the count", () => {
  const html = renderToStaticMarkup(
    <DateLineStamp
      why="You fly back."
      more="That is one night more."
      extra={1}
    />,
  );

  it("is one button, described by the words of its closed slip", () => {
    expect(html).toMatch(/<button[^>]*aria-expanded="false"/);
    const id = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toMatch(
      new RegExp(`id="${id}"[^>]*>You fly back. That is one night more.<`),
    );
    expect(html).toMatch(/<span id="[^"]+" hidden="" class="absolute /);
    expect(html).toContain("Close");
  });
});

describe("the stamp with two flights back", () => {
  it("counts both nights", () => {
    const html = renderToStaticMarkup(
      <DateLineStamp why="a" more="b" extra={2} />,
    );
    expect(text(html)).toContain("+2");
    expect(html).toContain(
      'aria-label="+2, why there are 2 nights more than the dates count"',
    );
  });
});

describe("the dates, read out", () => {
  it("say the nights slept, as the page shows them", () => {
    const status = (nights?: number | null) =>
      />([^<]*)<\/p>/.exec(
        renderToStaticMarkup(
          <DatesControl
            month="2027-03"
            dates={{
              start: "2027-03-01",
              end: "2027-03-06",
              choosing: "start",
              problem: null,
            }}
            nights={nights}
            onDates={vi.fn()}
            saysRange={false}
          />,
        ).replace(/^[^]*role="status"/, "<p"),
      )![1];
    expect(status(6)).toContain("6 nights");
    expect(status()).toContain("5 nights");
    expect(status(null)).toContain("5 nights");
  });
});

describe("the nights in the brief's first step", () => {
  const fields = (on: TripFacts, tickets?: CommitmentDto[]) =>
    renderToStaticMarkup(
      <WhereFields facts={on} commitments={tickets} set={vi.fn()} />,
    );
  const values = (html: string) =>
    [...html.matchAll(/data-field="nights-\d"[^>]*value="(\d*)"/g)].map(
      (m) => m[1],
    );

  it("are those slept, with the stamp beside their sum", () => {
    for (const on of [facts(2, 3), facts(2, 4)]) {
      const html = fields(on, [back]);
      expect(values(html)).toEqual(["2", "4"]);
      expect(text(html)).toContain("6 nights in all");
      expect(html.match(/date-line-stamp/g)).toHaveLength(1);
    }
  });

  it("are as entered, with no stamp, on any other trip", () => {
    for (const tickets of [undefined, []]) {
      const html = fields(facts(2, 3), tickets);
      expect(values(html)).toEqual(["2", "3"]);
      expect(html).not.toContain("in all");
      expect(html).not.toContain("date-line-stamp");
    }
  });
});

describe("the trip so far", () => {
  it("counts the nights slept too", () => {
    const html = renderToStaticMarkup(
      <TripSoFar facts={facts(2, 3)} commitments={[back]} asking={null} />,
    );
    expect(html).toContain("1–6 Mar 2027, 6 nights");
    expect(html).toContain("4 nights");
  });
});
