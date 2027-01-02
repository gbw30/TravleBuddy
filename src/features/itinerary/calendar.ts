import { cityKeyOf, distanceKm, type City } from "@/features/places/contracts";
import {
  placeName,
  windowOf,
  type CommitmentDto,
} from "@/features/trips/contracts";

import type { BuildProgress, PlanDay } from "./contracts";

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
  /** When the way to it begins, by the clock of the city left. Infinity when its time is not known. */
  wayOut: number;
};
type Side = "left" | "reached";

export type CalendarDay = {
  date: string;
  /** Where the traveller slept before it, and sleeps after it. */
  morning: City;
  evening: City;
  first: boolean;
  last: boolean;
  /** The crossing that ends this day, or that it starts with. */
  out: Crossing | null;
  into: Crossing | null;
  /** On a date lived twice: which of the two cities this day is in. */
  sides: { crossing: Crossing; side: Side }[];
};

const sameCity = (a: City, b: City) => cityKeyOf(a) === cityKeyOf(b);

type Stay = { city: City; nights: number };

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
  const put = (date: string, morning: City, evening: City) => {
    const day: CalendarDay = {
      date,
      morning,
      evening,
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
  lived.forEach(({ city, nights }, index) => {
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
      wayOut: ticket.startTime
        ? toMinutes(ticket.startTime) - allowanceOf(ticket).before
        : Infinity,
    };
    days[days.length - 1].out = crossing;
    for (const day of days.slice(-2))
      if (day.date === crossing.leaves || day.date === crossing.lands)
        day.sides.push({ crossing, side: "left" });
    date = crossing.lands;
    const landing = put(date, next, next);
    landing.into = crossing;
    landing.sides.push({ crossing, side: "reached" });
    arrived = crossing;
    onBoard = 0;
  });
  days[days.length - 1].last = true;
  return days;
}

/** How many times the trip changes city on a day when a ticket leaves. */
const ticketed = (days: CalendarDay[], commitments: CommitmentDto[]) =>
  days.filter(
    (day) =>
      !sameCity(day.morning, day.evening) &&
      commitments.some((c) => c.kind === "TRANSPORT" && c.date === day.date),
  ).length;

/**
 * The days of a trip, from its first. The facts may share the nights over the
 * dates of the trip, or count those slept: one more for a flight back over the
 * date line, and from tickets none for a night on board. The trip's end date
 * tells which. Where the two cancel out, so that more than one way ends on it,
 * the tickets do: the way with the most changes of city on a day one leaves.
 */
export function calendarOf(
  stays: Stay[],
  first: string,
  end: string | null,
  commitments: CommitmentDto[],
): CalendarDay[] {
  const shared = walk(stays, first, commitments);
  if (!end) return shared;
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

/**
 * In which of the two cities something decided on a date lived twice is. Null
 * when nothing it says can tell.
 */
function sideOf(c: CommitmentDto, crossing: Crossing): Side | null {
  const { leaves, lands, wayOut } = crossing;
  if (!c.date || c.date > leaves) return null;
  if (c.date < lands) return "left";
  if (c.transport) {
    const { origin, originZone } = c.transport;
    const from =
      only(crossing, (city) => plain(city.name) === plain(placeName(origin))) ??
      (originZone && only(crossing, (city) => city.timeZone === originZone));
    if (from) return from;
  } else if (c.kind === "TRANSPORT") {
    const ends = titleEnds(c);
    const from = ends && only(crossing, (city) => names(ends.from, city));
    if (from) return from;
  } else {
    const text = plain(`${c.title} ${c.note ?? ""}`);
    const ours = wordsOf(crossing.from);
    const others = wordsOf(crossing.to);
    const told =
      nearest(crossing, c) ??
      only(crossing, (city) =>
        (city === crossing.from ? ours : others).some(
          (word) =>
            text.includes(word) &&
            !(ours.includes(word) && others.includes(word)),
        ),
      );
    if (told) return told;
  }
  if (c.kind === "STAY") {
    // Nobody checks in where they leave, or stays on there after it.
    return c.date === leaves || (c.endDate && c.endDate > leaves)
      ? "reached"
      : null;
  }
  // Once the way to the flight has begun, the city left is behind.
  if (c.date !== leaves) return null;
  const window = windowOf(c);
  if (window)
    return window.to !== null && toMinutes(window.to) <= wayOut
      ? null
      : "reached";
  return c.startTime && toMinutes(c.startTime) >= wayOut ? "reached" : null;
}

/** Whether a commitment can belong to a day, as far as its city goes. Its dates are for the caller. */
export function mayBeOn(day: CalendarDay, c: CommitmentDto): boolean {
  return day.sides.every(({ crossing, side }) =>
    c === crossing.ticket
      ? day.out === crossing || day.into === crossing
      : (sideOf(c, crossing) ?? side) === side,
  );
}

/** As `mayBeOn`, for one day only: what can't be told stays in the city left. */
export function isOn(day: CalendarDay, c: CommitmentDto): boolean {
  return (
    mayBeOn(day, c) &&
    day.sides.every(
      ({ crossing, side }) =>
        side === "left" ||
        c === crossing.ticket ||
        sideOf(c, crossing) !== null,
    )
  );
}
