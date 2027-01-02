import { cityKeyOf, distanceKm, type City } from "@/features/places/contracts";
import {
  placeName,
  windowOf,
  type CommitmentDto,
  type TripFacts,
} from "@/features/trips/contracts";

import type {
  AssumedCity,
  BuildProgress,
  PlanBlocker,
  PlanDay,
} from "./contracts";

// The days of a trip in the order they are lived. Most trips live each date
// once. A flight east over the date line lands on an earlier date than it
// leaves: the landing date and the date of the flight then come again, in the
// city of arrival (TB-ITN-26, #119).

export const toMinutes = (clock: string) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const DAY_MS = 86_400_000;
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );

/**
 * Minutes the plan allows before and after a ticket: to the airport or station
 * and through check-in, then out of it. Any mode but a flight is ground.
 */
export const ALLOWANCE: Record<
  "FLIGHT" | "GROUND",
  { before: number; after: number }
> = {
  FLIGHT: { before: 120, after: 60 },
  GROUND: { before: 30, after: 20 },
};

/**
 * The mode a ticket records and the time allowed around it. A ticket with no
 * details has no known mode but keeps the larger, flight allowance.
 */
export function allowanceOf(commitment: CommitmentDto) {
  const mode = commitment.transportMode ?? commitment.transport?.mode ?? null;
  return {
    mode,
    ...ALLOWANCE[mode && mode !== "FLIGHT" ? "GROUND" : "FLIGHT"],
  };
}

/**
 * What the saved id of each day says: the number of its date, counted from
 * the trip's first, and a letter when the date is lived again ("3", "3r").
 * It is no day's place in the list, which a ticket can change: a pick stays
 * on its date whatever happens to the ticket.
 */
export function dayIds(days: { date: string }[]): string[] {
  const lived = new Map<string, number>();
  return days.map(({ date }) => {
    const before = lived.get(date) ?? 0;
    lived.set(date, before + 1);
    const again = before > 0 ? String.fromCharCode(113 + before) : "";
    return `${daysBetween(days[0].date, date) + 1}${again}`;
  });
}

/**
 * The days in the order a build fills them: each date once, then the days
 * that repeat one. A ticket added later then only adds days at the end, and a
 * saved build's next day stays the same day. When the trip gets longer after
 * its repeated days were built, the last dates come after those: a date the
 * build has touched no slot of is not one it has been through.
 */
export function inBuildOrder(
  days: PlanDay[],
  progress: Pick<BuildProgress, "nextDay" | "built" | "empty">,
): PlanDay[] {
  const ids = dayIds(days);
  const repeats = (_: PlanDay, at: number) => !/\d$/.test(ids[at]);
  const once = days.filter((day, at) => !repeats(day, at));
  const again = days.filter(repeats);
  const slots = (day: PlanDay) =>
    day.entries.flatMap((entry) =>
      entry.type === "open" || entry.type === "place" ? [entry.slotId] : [],
    );
  const touched = (day: PlanDay) =>
    slots(day).some(
      (id) => id in progress.built || progress.empty.includes(id),
    );
  let known = once.length;
  if (progress.nextDay > once.length && again.some(touched))
    while (
      known > 0 &&
      slots(once[known - 1]).length > 0 &&
      !touched(once[known - 1])
    )
      known -= 1;
  return [...once.slice(0, known), ...again, ...once.slice(known)];
}

/** A change of city by a ticket that lands on an earlier date than it leaves. */
type Crossing = {
  ticket: CommitmentDto;
  from: City;
  to: City;
  /** The date it leaves and the one it lands on. */
  leaves: string;
  lands: string;
  /** The part of each date lived twice that is lived in each of the two cities. */
  lived: Record<string, Partial<Record<Side, Span>>>;
};
type Side = "left" | "reached";

/** A part of a date in one city, in minutes of its clock. */
type Span = {
  from: number;
  to: number;
  /** When there is time for something, after the way in and before the way out. */
  opens: number;
  closes: number;
  /** False when the time of the flight that starts or ends it isn't known. */
  known: boolean;
};
const DAY_MINUTES = 24 * 60;

export type CalendarDay = {
  date: string;
  /** Where the traveller slept before it, and sleeps after it. */
  morning: City;
  evening: City;
  /** The city of the trip slept in before it, counted from 0; on a landing's day, the one reached. */
  stay: number;
  first: boolean;
  last: boolean;
  /** The crossing that ends this day, or that it starts with. */
  out: Crossing | null;
  into: Crossing | null;
  /** On a date lived twice: which of the two cities this day is in. */
  sides: { crossing: Crossing; side: Side }[];
};

const sameCity = (a: City, b: City) => cityKeyOf(a) === cityKeyOf(b);

export type Stay = { city: City; nights: number };

/**
 * The cities with the nights in each, or what is missing to know them. A trip
 * to one city spends all its nights there: the dates say how many, then the
 * length, then the city's own number, as the trip's facts show them.
 */
export function staysOf(facts: NightFacts): Stay[] | PlanBlocker {
  if (facts.cities.length === 0) return "where";
  if (facts.cities.length === 1) {
    const only = facts.cities[0];
    const nights =
      facts.startDate && facts.endDate
        ? daysBetween(facts.startDate, facts.endDate)
        : (facts.lengthNights ?? only.nights);
    return nights === null ? "nights" : [{ city: only.city, nights }];
  }
  const known: Stay[] = [];
  for (const { city, nights } of facts.cities) {
    if (nights === null) return "nights";
    known.push({ city, nights });
  }
  return known;
}

/**
 * `slept`: the nights are those slept in each city, not those of the calendar.
 * `aboard`: nor do they hold the nights on board between two cities.
 */
function walk(
  stays: Stay[],
  first: string,
  commitments: CommitmentDto[],
  { slept = false, aboard = false } = {},
): CalendarDay[] {
  const days: CalendarDay[] = [];
  let stay = 0;
  const put = (date: string, morning: City, evening: City) => {
    const day: CalendarDay = {
      date,
      morning,
      evening,
      stay,
      first: days.length === 0,
      last: false,
      out: null,
      into: null,
      sides: [],
    };
    days.push(day);
    return day;
  };
  const used = new Set<string>();
  const lived = stays.filter((stay) => stay.nights > 0);
  let date = first;
  put(date, stays[0].city, (lived[0] ?? stays[stays.length - 1]).city);
  let arrived: Crossing | null = null;
  let onBoard = 0;
  lived.forEach((here, index) => {
    const { city, nights } = here;
    stay = stays.indexOf(here);
    const next = lived[index + 1]?.city ?? city;
    const count = nights + (arrived && !slept ? 1 : 0) + (aboard ? onBoard : 0);
    for (let night = 1; night <= count; night += 1) {
      date = addDays(date, 1);
      const day = put(date, city, night < count ? city : next);
      if (arrived && date === arrived.leaves)
        day.sides.push({ crossing: arrived, side: "reached" });
    }
    arrived = null;
    onBoard = 0;
    if (sameCity(city, next)) return;
    const leaving = commitments.filter(
      (c) => c.kind === "TRANSPORT" && c.date === date && c.endDate,
    );
    onBoard = Math.max(
      0,
      ...leaving
        .filter((c) => c.startTime && c.endTime)
        .map((c) => daysBetween(date, c.endDate!)),
    );
    const ticket = leaving.find(
      (c) =>
        !used.has(c.id) &&
        c.endDate! < date &&
        // One that lands in the city being left brought the traveller there.
        !(
          c.transport?.destinationZone &&
          c.transport.destinationZone === city.timeZone
        ) &&
        // Nor does one that leaves from the next city bring them to it.
        !leavesFrom(c, next, city) &&
        !fliesInto(c, city, next),
    );
    if (!ticket) return;
    used.add(ticket.id);
    const crossing: Crossing = {
      ticket,
      from: city,
      to: next,
      leaves: date,
      lands: ticket.endDate!,
      lived: {},
    };
    days[days.length - 1].out = crossing;
    for (const day of days.slice(-2))
      if (day.date === crossing.leaves || day.date === crossing.lands)
        day.sides.push({ crossing, side: "left" });
    date = crossing.lands;
    stay = stays.indexOf(lived[index + 1]);
    const landing = put(date, next, next);
    landing.into = crossing;
    landing.sides.push({ crossing, side: "reached" });
    arrived = crossing;
    onBoard = 0;
  });
  days[days.length - 1].last = true;
  for (const day of days)
    for (const { crossing, side } of day.sides)
      (crossing.lived[day.date] ??= {})[side] = spanOn(
        day,
        side === "left" ? crossing.from : crossing.to,
        commitments,
      );
  return days;
}

/** The part of a day that is lived in `city`: until a ticket leaves it, from when one lands. */
function spanOn(
  day: CalendarDay,
  city: City,
  commitments: CommitmentDto[],
): Span {
  const tickets = commitments.filter((c) => c.kind === "TRANSPORT");
  const arrives =
    day.into?.ticket ??
    (day.first || !sameCity(day.morning, city)
      ? tickets.find(
          (c) =>
            c.endTime &&
            (c.endDate ?? c.date) === day.date &&
            endsAt(c, city, "destination"),
        )
      : undefined);
  const leaves =
    day.out?.ticket ??
    (day.last || !sameCity(day.evening, city)
      ? tickets.find(
          (c) =>
            c.startTime && c.date === day.date && endsAt(c, city, "origin"),
        )
      : undefined);
  // A change of city with no ticket is laid at midday.
  const from = arrives?.endTime
    ? toMinutes(arrives.endTime)
    : !arrives && !sameCity(day.morning, city)
      ? DAY_MINUTES / 2
      : 0;
  const to = leaves?.startTime
    ? toMinutes(leaves.startTime)
    : !leaves && !sameCity(day.evening, city)
      ? DAY_MINUTES / 2
      : DAY_MINUTES;
  return {
    from,
    to,
    opens: from + (arrives?.endTime ? allowanceOf(arrives).after : 0),
    closes: to - (leaves?.startTime ? allowanceOf(leaves).before : 0),
    known: !(arrives && !arrives.endTime) && !(leaves && !leaves.startTime),
  };
}

/**
 * Whether a ticket is one journey. Two days by the clock or more is a rail
 * pass, or a return trip typed as one ticket; nor is a ticket with no time.
 */
export const isJourney = (c: CommitmentDto) =>
  c.kind === "TRANSPORT" &&
  c.date !== null &&
  c.endDate !== null &&
  c.startTime !== null &&
  daysBetween(c.date, c.endDate) * 24 * 60 +
    toMinutes(c.endTime ?? "00:00") -
    toMinutes(c.startTime) <
    2 * 24 * 60;

/** How many times the trip changes city on a day when a ticket leaves. */
const ticketed = (days: CalendarDay[], commitments: CommitmentDto[]) =>
  days.filter(
    (day) =>
      !sameCity(day.morning, day.evening) &&
      commitments.some((c) => c.kind === "TRANSPORT" && c.date === day.date),
  ).length;

/**
 * Of two ways to lay out a trip with no end date, the second a night or more
 * longer, the one its tickets and stays bear out. No day is added after the
 * ticket out of the last city. Then come the changes of city on a day a ticket
 * leaves, that last ticket, the last check-out, and the trip's own length.
 */
function withoutEnd(
  shared: CalendarDay[],
  aboard: CalendarDay[],
  commitments: CommitmentDto[],
  whole: boolean,
): CalendarDay[] {
  const [early, late] = [shared, aboard].map((days) => days.at(-1)!.date);
  const city = aboard.at(-1)!.evening;
  const changes = aboard.filter((day) => !sameCity(day.morning, day.evening));
  const tickets = commitments.filter((c) => c.kind === "TRANSPORT" && c.date);
  const into = tickets.filter((c) => endsAt(c, city, "destination"));
  const onward = (c: CommitmentDto) =>
    changes.some((day) => connects(c, day.morning, day.evening));
  // Out of the city for good: a day trip comes back.
  const out = tickets.findLast(
    (c) =>
      endsAt(c, city, "origin") &&
      !onward(c) &&
      !into.some((back) => back.date! >= c.date! && !onward(back)),
  );
  // One that doesn't say that it leaves from there ("Flight to Lisbon", "KIX
  // to LHR") counts on the last day only, after the last change of city.
  const unnamed = (days: CalendarDay[], date: string) =>
    date > days.findLast((day) => !sameCity(day.morning, day.evening))!.date &&
    tickets.some(
      (c) =>
        c.date === date &&
        !into.includes(c) &&
        (c.transport
          ? [null, city.timeZone].includes(c.transport.originZone)
          : !endsAt(c, city, "origin")),
    );
  const leavesLate = unnamed(aboard, late);
  if (out ? out.date! < late : unnamed(shared, early) && !leavesLate)
    return shared;
  const more = ticketed(aboard, commitments) - ticketed(shared, commitments);
  if (more !== 0) return more > 0 ? aboard : shared;
  if (out?.date === late || leavesLate) return aboard;
  const checkOut = commitments
    .flatMap((c) => (c.kind === "STAY" && c.endDate ? [c.endDate] : []))
    .sort()
    .at(-1);
  if (checkOut === early) return shared;
  return whole && checkOut !== late ? shared : aboard;
}

/**
 * The days of a trip, from its first. The facts may share the nights over the
 * dates of the trip, or count those slept: one more for a flight back over the
 * date line, and from tickets none for a night on board. The trip's end date
 * tells which. Where the two cancel out, so that more than one way ends on it,
 * the tickets do: the way with the most changes of city on a day one leaves.
 * Without an end date a night on board is added where nothing speaks against
 * it (`withoutEnd`).
 */
export function calendarOf(
  stays: Stay[],
  first: string,
  end: string | null,
  commitments: CommitmentDto[],
  lengthNights: number | null = null,
): CalendarDay[] {
  const shared = walk(stays, first, commitments);
  if (!end) {
    // A pass is no night on board beside a ticket that gets there the same day.
    const byDay = commitments.filter(
      (c) =>
        c.kind === "TRANSPORT" &&
        (c.endDate ?? c.date) === c.date &&
        stays.some(
          ({ city }, at) => at > 0 && connects(c, stays[at - 1].city, city),
        ),
    );
    const journeys = commitments.filter(
      (c) => isJourney(c) && !byDay.some((day) => day.date === c.date),
    );
    const aboard = walk(stays, first, journeys, { aboard: true });
    // With a flight back over the date line the nights are read as counted.
    if ([...shared, ...aboard].some((day) => day.into)) return shared;
    if (shared.length === aboard.length) return shared;
    const whole =
      lengthNights !== null &&
      shared[shared.length - 1].date === addDays(first, lengthNights);
    return withoutEnd(shared, aboard, commitments, whole);
  }
  const [best = shared, ...others] = [
    shared,
    walk(stays, first, commitments, { slept: true }),
    walk(stays, first, commitments, { slept: true, aboard: true }),
  ].filter((days) => days[days.length - 1].date === end);
  return others.reduce(
    (a, b) => (ticketed(b, commitments) > ticketed(a, commitments) ? b : a),
    best,
  );
}

/** The facts that say how many nights a trip has. */
export type NightFacts = Pick<
  TripFacts,
  "cities" | "startDate" | "endDate" | "lengthNights"
>;

/** The nights of a trip as they are slept (TB-ITN-26). */
export type TripNights = {
  /**
   * The nights slept: those of the calendar, and the ones a flight back over
   * the date line between two cities of the trip repeats. Null when unknown.
   */
  total: number | null;
  /** The nights slept in each city; null where the traveller hasn't said. */
  cities: (number | null)[];
  /**
   * The same nights shared over the dates of the trip, without the repeated
   * ones: what a change is worked out from. Where such a flight is known and a
   * city's nights are not, its share by the flight's date. A city whose only
   * night is a repeated one would have none: then they are the nights slept.
   */
  shared: (number | null)[];
  /**
   * The nights as the trip's facts keep them: the form that reads back as
   * `cities`. Shared over the dates where that does; else those slept.
   */
  saved: (number | null)[];
  /** The dates that come twice. Empty on a trip without such a flight. */
  twice: string[];
  /** The date of each night slept, in order; known only with such a flight and every city's nights. */
  dates: string[];
  /** False when a ticket that goes back a day is known to be no flight. */
  flies: boolean;
};

const goesBack = (c: CommitmentDto) =>
  c.kind === "TRANSPORT" &&
  c.date !== null &&
  c.endDate !== null &&
  c.endDate < c.date;
// A form half filled in passes through dates and numbers that are none.
const isDate = (date: string | null): date is string =>
  /^2\d{3}-\d{2}-\d{2}$/.test(date ?? "") && !Number.isNaN(Date.parse(date!));
const isCount = (nights: number | null) =>
  nights === null || (Number.isInteger(nights) && nights > 0 && nights <= 365);

/** Whether a ticket has this city at one end, and not at both. */
function endsAt(
  c: CommitmentDto,
  city: City,
  end: "origin" | "destination",
): boolean {
  if (!c.transport) {
    const ends = titleEnds(c);
    if (!ends) return false;
    const [at, other] =
      end === "origin" ? [ends.from, ends.to] : [ends.to, ends.from];
    return names(at, city) && !names(other, city);
  }
  const { originZone, destinationZone } = c.transport;
  const zone = end === "origin" ? originZone : destinationZone;
  return (
    plain(placeName(c.transport[end])) === plain(city.name) ||
    (zone !== null && zone === city.timeZone && originZone !== destinationZone)
  );
}

/** Whether a ticket's details say that it leaves from `city`, and not from `other`. */
const leavesFrom = (c: CommitmentDto, city: City, other: City) =>
  c.transport !== null &&
  endsAt(c, city, "origin") &&
  plain(placeName(c.transport.origin)) !== plain(other.name) &&
  (plain(placeName(c.transport.origin)) === plain(city.name) ||
    city.timeZone !== other.timeZone);

/** Whether a ticket says that it goes from one city to the other. */
function connects(c: CommitmentDto, from: City, to: City): boolean {
  if (!c.transport) {
    const ends = titleEnds(c);
    return ends !== null && names(ends.from, from) && names(ends.to, to);
  }
  const { origin, originZone, destination, destinationZone } = c.transport;
  const at = (city: City, end: string, zone: string | null) =>
    zone && city.timeZone
      ? zone === city.timeZone
      : plain(placeName(end)) === plain(city.name);
  return at(from, origin, originZone) && at(to, destination, destinationZone);
}

/**
 * The flights back over the date line of a trip whose nights aren't all set:
 * each leaves between two cities that follow each other, and its date says
 * how many nights come before it. Null when there is none, or the nights that
 * are set leave no room for it.
 */
function flightsAhead(
  facts: NightFacts,
  total: number,
  commitments: CommitmentDto[],
): { tickets: CommitmentDto[]; shared: number[] } | null {
  const set = facts.cities.map(({ nights }) => nights);
  const shared: number[] = [];
  const tickets: CommitmentDto[] = [];
  /** Fills the cities from the last flight up to `until`, `size` nights in all. */
  const fill = (until: number, size: number): boolean => {
    const block = set.slice(shared.length, until);
    const lands = tickets.at(-1)?.endDate;
    const first = block[0];
    if (lands && first) {
      // Tickets count the nights slept: the onward one says so.
      const leavesOn = (date: string) =>
        commitments.some((c) => c.kind === "TRANSPORT" && c.date === date);
      const slept = block.includes(null)
        ? leavesOn(addDays(lands, first)) &&
          !leavesOn(addDays(lands, first + 1))
        : block.reduce<number>((sum, n) => sum + n!, 0) === size + 1;
      if (slept) block[0] = first - 1;
    }
    const open = block.filter((nights) => nights === null).length;
    const rest = size - block.reduce<number>((sum, n) => sum + (n ?? 0), 0);
    if (open === 0 ? rest !== 0 : rest < open) return false;
    let nth = 0;
    shared.push(
      ...block.map(
        (nights) =>
          nights ?? Math.floor(rest / open) + (nth++ < rest % open ? 1 : 0),
      ),
    );
    return true;
  };
  let behind = 0;
  for (let at = 1; at < facts.cities.length; at += 1) {
    const ticket = commitments.find(
      (c) =>
        goesBack(c) &&
        !tickets.includes(c) &&
        connects(c, facts.cities[at - 1].city, facts.cities[at].city),
    );
    const before = ticket && daysBetween(facts.startDate!, ticket.date!);
    if (!before || before <= behind || before >= total) continue;
    if (!fill(at, before - behind)) return null;
    tickets.push(ticket);
    behind = before;
  }
  return tickets.length > 0 && fill(set.length, total - behind)
    ? { tickets, shared }
    : null;
}

/** Each city's nights in a list of days: those slept there, and those of the calendar. */
function countNights(days: CalendarDay[], cities: number) {
  const slept = Array<number>(cities).fill(0);
  const shared = Array<number>(cities).fill(0);
  days.slice(1).forEach((day) => {
    if (day.into) shared[day.stay] -= daysBetween(day.date, day.into.leaves);
    else {
      slept[day.stay] += 1;
      shared[day.stay] += 1;
    }
  });
  return { slept, shared };
}

/**
 * The first of some ways to write down the nights slept that the calendar
 * reads back as just those. With a night on board of a later flight the ones
 * shared over the dates can look like nights counted without that one, and
 * then mean others (2, 4 and 2 for 2, 5 and 2).
 */
function savedAs(
  facts: NightFacts,
  commitments: CommitmentDto[],
  slept: number[],
  ways: number[][],
): number[] {
  const reads = (way: number[]) => {
    const stays = facts.cities.map(({ city }, at) => ({
      city,
      nights: way[at],
    }));
    const days = calendarOf(
      stays,
      facts.startDate!,
      facts.endDate,
      commitments,
    );
    return countNights(days, way.length).slept;
  };
  return (
    ways.find((way) => reads(way).every((n, at) => n === slept[at])) ?? ways[0]
  );
}

/**
 * How many nights the trip has, and how many each city: the one place that
 * says so, from the calendar the plan is laid out by (`calendarOf`), so what
 * is said and what is planned can't part. Only a flight back over the date
 * line between two cities of the trip adds to the dates and the nights as
 * entered; neither the way there nor the way home does.
 */
export function nightsOf(
  facts: NightFacts,
  commitments: CommitmentDto[],
): TripNights {
  const { cities, startDate, endDate, lengthNights } = facts;
  const entered = cities.map(({ nights }) => nights);
  const byDates =
    startDate && endDate ? daysBetween(startDate, endDate) : lengthNights;
  const plainly: TripNights = {
    total: byDates,
    cities: entered,
    shared: entered,
    saved: entered,
    twice: [],
    dates: [],
    flies: true,
  };
  if (
    cities.length < 2 ||
    !isDate(startDate) ||
    !(endDate === null || isDate(endDate)) ||
    !isCount(byDates) ||
    !entered.every(isCount) ||
    !commitments.some(goesBack)
  )
    return plainly;
  const flies = (tickets: CommitmentDto[]) =>
    tickets.every((c) => [null, "FLIGHT"].includes(allowanceOf(c).mode));
  const stays = staysOf(facts);
  if (typeof stays === "string") {
    const ahead = byDates && flightsAhead(facts, byDates, commitments);
    if (!ahead) return plainly;
    const slept = ahead.shared.map((nights, at) => {
      const behind = ahead.shared.slice(0, at).reduce((sum, n) => sum + n, 0);
      const reached =
        at > 0 &&
        ahead.tickets.some((c) => daysBetween(startDate, c.date!) === behind);
      return nights + (reached ? 1 : 0);
    });
    const shared = ahead.shared.includes(0) ? slept : ahead.shared;
    return {
      total: byDates + ahead.tickets.length,
      cities: entered.map((nights, at) => (nights === null ? null : slept[at])),
      shared,
      saved: savedAs(facts, commitments, slept, [shared, slept]),
      twice: ahead.tickets.flatMap((c) => [c.endDate!, c.date!]),
      dates: [],
      flies: flies(ahead.tickets),
    };
  }
  const days = calendarOf(stays, startDate, endDate, commitments);
  const flown = days.flatMap((day) => (day.into ? [day.into] : []));
  if (flown.length === 0) return plainly;
  const { slept, shared } = countNights(days, cities.length);
  const nights = slept.reduce((sum, n) => sum + n, 0);
  const calendar = shared.includes(0) ? slept : shared;
  return {
    // Cities that don't fill the dates leave the count to the dates, as ever.
    total: endDate
      ? byDates! +
        flown.reduce(
          (sum, { lands, leaves }) => sum + daysBetween(lands, leaves),
          0,
        )
      : nights,
    cities: slept,
    shared: calendar,
    saved: savedAs(facts, commitments, slept, [
      calendar,
      slept,
      entered as number[],
    ]),
    twice: days
      .map(({ date }) => date)
      .filter((date, at, all) => all.indexOf(date) < at),
    dates: days.slice(0, -1).flatMap((day) => (day.out ? [] : [day.date])),
    flies: flies(flown.map(({ ticket }) => ticket)),
  };
}

/**
 * The nights a traveller gives each city, as the facts keep them. They may
 * give those of the calendar or those slept. Nights that fill the calendar are
 * read as the plan reads them, or, moved on the strip (`moved`), as that shows
 * them: one more in a city reached by a flight back over the date line.
 * Where the flight no longer leaves on the day the trip changes city, no night
 * is repeated: the one too many comes off the city it flies to. Null when they
 * don't add up to the trip.
 */
export function nightsToSave(
  facts: NightFacts,
  commitments: CommitmentDto[],
  given: number[],
  moved = false,
): number[] | null {
  const on = (nights: (number | null)[]): NightFacts => ({
    ...facts,
    cities: facts.cities.map(({ city }, at) => ({ city, nights: nights[at] })),
  });
  const { startDate, endDate, lengthNights } = facts;
  const total =
    startDate && endDate ? daysBetween(startDate, endDate) : lengthNights;
  const sum = given.reduce((all, n) => all + n, 0);
  if (total === null) return given;
  const byCalendar = (nights: number[]) => {
    if (!isDate(startDate) || !nights.every((n) => n > 0 && isCount(n)))
      return nights;
    const stays = nights.map((n, at) => ({
      city: facts.cities[at].city,
      nights: n,
    }));
    const { slept } = countNights(
      walk(stays, startDate, commitments),
      nights.length,
    );
    return savedAs(facts, commitments, slept, [nights, slept]);
  };
  if (sum === total) return moved ? byCalendar(given) : given;
  if (!startDate) return null;
  const read = nightsOf(
    { ...on(given), endDate: addDays(startDate, total) },
    commitments,
  );
  const repeated = read.twice.length / 2;
  if (
    repeated > 0 &&
    read.cities.reduce<number>((all, n) => all + n!, 0) === total + repeated
  )
    return savedAs(facts, commitments, read.cities as number[], [
      read.shared as number[],
      read.cities as number[],
      given,
    ]);
  // As the trip is said to have them with its flights, wherever they leave:
  // by its nights so far, and by the flights' dates alone.
  const said = [facts, on(given.map(() => null))].map(
    (asked) => nightsOf(asked, commitments).total,
  );
  if (!said.includes(sum)) return null;
  const next = [...given];
  let extra = sum - total;
  facts.cities.forEach(({ city }, at) => {
    const flown =
      at > 0 &&
      commitments.some(
        (c) => goesBack(c) && connects(c, facts.cities[at - 1].city, city),
      );
    if (flown && extra > 0 && next[at] > 1) {
      next[at] -= 1;
      extra -= 1;
    }
  });
  while (extra > 0) {
    next[next.indexOf(Math.max(...next))] -= 1;
    extra -= 1;
  }
  return byCalendar(next);
}

/**
 * The nights with no booked stay on a trip that lives dates twice, each night
 * in its own city. Null on any other trip: a night is then a date.
 */
export function nightsUnbooked(
  facts: NightFacts,
  commitments: CommitmentDto[],
): number | null {
  const { twice, saved } = nightsOf(facts, commitments);
  const stays = staysOf({
    ...facts,
    cities: facts.cities.map(({ city }, at) => ({ city, nights: saved[at] })),
  });
  if (twice.length === 0 || typeof stays === "string") return null;
  const days = calendarOf(stays, facts.startDate!, facts.endDate, commitments);
  return days
    .slice(0, -1)
    .filter(
      (day) =>
        !day.out &&
        !commitments.some(
          (c) =>
            c.kind === "STAY" &&
            c.date !== null &&
            c.endDate !== null &&
            c.date <= day.date &&
            day.date < c.endDate &&
            isOn(day, c),
        ),
    ).length;
}

/** "2 and 3 March", "28 February and 1 March". */
function dateWords(dates: string[]): string {
  const part = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`),
    );
  const words = dates.map((date, at) =>
    part(date, {
      day: "numeric",
      ...(dates[at + 1]?.slice(0, 7) === date.slice(0, 7)
        ? {}
        : { month: "long" }),
    }),
  );
  return words.length < 3
    ? words.join(" and ")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** Why the trip has more nights than its dates count. Null where it hasn't. */
export function extraNightWords(
  nights: TripNights,
): { why: string; more: string; extra: number } | null {
  const { twice, flies } = nights;
  if (twice.length === 0) return null;
  const extra = twice.length / 2;
  const number = ["one", "two", "three", "four"][extra - 1] ?? String(extra);
  return {
    why: `You ${flies ? "fly" : "go"} back over the date line, so ${dateWords(twice)} come twice.`,
    more: `That is ${number} ${extra === 1 ? "night" : "nights"} more than the calendar shows.`,
    extra,
  };
}

const plain = (text: string) =>
  ` ${text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;
const wordsOf = (city: City) =>
  [city.name, city.region, city.country].flatMap((word) =>
    word?.trim() ? [plain(word)] : [],
  );

const names = (text: string, city: City) =>
  wordsOf(city).some((word) => text.includes(word));

/** The two ends a ticket without details names in its title: "Honolulu to Maui". */
function titleEnds(c: CommitmentDto): { from: string; to: string } | null {
  if (c.transport) return null;
  const parts = plain(c.title.replace(/→|->|[–—]| - /g, " to ")).split(" to ");
  return parts.length < 2
    ? null
    : { from: `${parts[0]} `, to: ` ${parts[parts.length - 1]}` };
}

/** Whether a ticket's title says that it flies into `city`, not out of it to `next`. */
export function fliesInto(c: CommitmentDto, city: City, next: City): boolean {
  const ends = titleEnds(c);
  return (
    ends !== null &&
    ((names(ends.to, city) && !names(ends.to, next)) ||
      (names(ends.from, next) && !names(ends.from, city)))
  );
}

/** The side of the one city of the two that `is` true of; null for both or neither. */
function only({ from, to }: Crossing, is: (city: City) => boolean) {
  const [left, reached] = [is(from), is(to)];
  return left === reached ? null : left ? ("left" as const) : "reached";
}

/** The side whose city stands nearest to a stay's confirmed address. */
function nearest({ from, to }: Crossing, c: CommitmentDto): Side | null {
  const km = ({ latitude, longitude }: City) =>
    c.located && latitude !== null && longitude !== null
      ? distanceKm(c.located, { latitude, longitude })
      : null;
  const [left, reached] = [km(from), km(to)];
  if (left === null || reached === null) return null;
  return left <= reached ? "left" : "reached";
}

/** What a thing decided says itself about which of the two cities it is in. */
function toldSide(c: CommitmentDto, crossing: Crossing): Side | null {
  if (c.transport) {
    const { origin, originZone } = c.transport;
    return (
      only(crossing, (city) => plain(city.name) === plain(placeName(origin))) ??
      (originZone
        ? only(crossing, (city) => city.timeZone === originZone)
        : null)
    );
  }
  if (c.kind === "TRANSPORT") {
    const ends = titleEnds(c);
    return ends && only(crossing, (city) => names(ends.from, city));
  }
  const text = plain(`${c.title} ${c.note ?? ""}`);
  const ours = wordsOf(crossing.from);
  const others = wordsOf(crossing.to);
  return (
    nearest(crossing, c) ??
    only(crossing, (city) =>
      (city === crossing.from ? ours : others).some(
        (word) =>
          text.includes(word) &&
          !(ours.includes(word) && others.includes(word)),
      ),
    )
  );
}

/** Whether the clock leaves room for a thing decided in one city's part of its date. */
function fits(c: CommitmentDto, span: Span | undefined): boolean {
  if (!span) return false;
  // A check-in waits for the traveller, so its time rules out neither city.
  const window = c.kind === "STAY" ? null : windowOf(c);
  if (window || c.kind === "STAY" || !c.startTime) {
    const opens = window?.from ? toMinutes(window.from) : 0;
    const closes = window?.to ? toMinutes(window.to) : DAY_MINUTES;
    return Math.max(opens, span.opens) < Math.min(closes, span.closes);
  }
  const at = toMinutes(c.startTime);
  return at >= span.opens && at < span.closes;
}

/**
 * In which of the two cities something decided on a date lived twice is: as it
 * says itself, else the one the clock leaves. When both are possible it is
 * `assumed`: the city in which most of that date is lived, or the city left
 * when that is equal or the ticket's times aren't known. Null without a date.
 */
function sideOf(
  c: CommitmentDto,
  crossing: Crossing,
): { side: Side; assumed: boolean } | null {
  const { leaves, lands, lived } = crossing;
  if (!c.date || c.date > leaves) return null;
  const known = (side: Side) => ({ side, assumed: false });
  if (c.date < lands) return known("left");
  const told = toldSide(c, crossing);
  if (told) return known(told);
  // Nobody checks in where they leave, or stays on there after it.
  if (
    c.kind === "STAY" &&
    (c.date === leaves || (c.endDate && c.endDate > leaves))
  )
    return known("reached");
  const { left, reached } = lived[c.date] ?? {};
  const [inLeft, inReached] = [fits(c, left), fits(c, reached)];
  if (!inLeft || !inReached)
    return known(
      inReached || (!inLeft && c.date === leaves) ? "reached" : "left",
    );
  if (!left!.known || !reached!.known) {
    const window = windowOf(c);
    const late = c.date === leaves && window !== null && window.to === null;
    return { side: late ? "reached" : "left", assumed: true };
  }
  const most = reached!.to - reached!.from > left!.to - left!.from;
  return { side: most ? "reached" : "left", assumed: true };
}

/** Whether a commitment can belong to a day, as far as its city goes. Its dates are for the caller. */
export function mayBeOn(day: CalendarDay, c: CommitmentDto): boolean {
  return day.sides.every(({ crossing, side }) => {
    if (c === crossing.ticket)
      return day.out === crossing || day.into === crossing;
    const its = sideOf(c, crossing);
    return !its || its.assumed || its.side === side;
  });
}

/** As `mayBeOn`, for one day only: the assumed city's, and without a date the city left. */
export function isOn(day: CalendarDay, c: CommitmentDto): boolean {
  return (
    mayBeOn(day, c) &&
    day.sides.every(
      ({ crossing, side }) =>
        c === crossing.ticket || (sideOf(c, crossing)?.side ?? "left") === side,
    )
  );
}

const NOTE_LENGTH = 500;

/** A note that also says the city, which ties what it belongs to to that city. */
export const noteIn = (note: string | null, city: string) => {
  const before = note?.trim();
  return before
    ? `${before}${/[.!?]$/.test(before) ? "" : "."} In ${city}`
    : `In ${city}`;
};

/** What the plan says on a row whose city it assumed. Null where it assumed none. */
export function assumedOn(
  day: CalendarDay,
  c: CommitmentDto,
): AssumedCity | null {
  if (c.date !== day.date) return null;
  for (const { crossing, side } of day.sides) {
    if (c === crossing.ticket || !sideOf(c, crossing)?.assumed) continue;
    const [here, there] =
      side === "left"
        ? [crossing.from, crossing.to]
        : [crossing.to, crossing.from];
    const note = noteIn(c.note, there.name);
    return {
      city: here.name,
      other: there.name,
      date: c.date,
      // A ticket's note isn't read: where it leaves from says its city.
      byNote:
        c.kind !== "TRANSPORT" &&
        note.length <= NOTE_LENGTH &&
        toldSide({ ...c, note }, crossing) ===
          (side === "left" ? "reached" : "left"),
    };
  }
  return null;
}
