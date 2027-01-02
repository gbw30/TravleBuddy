import {
  cityKeyOf,
  distanceKm,
  isMealKind,
  isOpenFor,
  legOf,
  parseOpeningHours,
  travelEstimate,
  visitMinutes,
  type City,
  type PlaceDto,
  type TravelMeans,
} from "@/features/places/contracts";
import {
  placeName,
  windowOf,
  type CommitmentDto,
  type TimeShape,
  type TripFacts,
} from "@/features/trips/contracts";

import {
  addDays,
  allowanceOf,
  assumedOn,
  calendarOf,
  dayIds,
  fliesInto,
  isJourney,
  isOn,
  mayBeOn,
  staysOf,
  toMinutes,
  type CalendarDay,
} from "./calendar";
import {
  isMeal,
  SLOT_KINDS,
  slotWords,
  type Pace,
  type PlanDay,
  type PlanEntry,
  type PickPreview,
  type PlanFlag,
  type PlanState,
  type PlanView,
  type SlotKind,
} from "./contracts";
import { offsetAt, ticketLength, ticketMinutes } from "./local-time";

// Lays a plan out from the traveller's choices and the trip's facts, and
// checks it against the rules of PRD 9.3. Pure: no clock, no randomness, no
// database, so the same inputs always give the same plan (TB-ITN-17).

/** An entry before it is given its city. */
type Unlaid = PlanEntry extends infer E
  ? E extends unknown
    ? Omit<E, "city">
    : never
  : never;

export type PlanContext = {
  facts: Pick<
    TripFacts,
    "cities" | "startDate" | "endDate" | "lengthNights" | "timeOfYear"
  >;
  /** In the order they should be fitted: by date, then time, then age. */
  commitments: CommitmentDto[];
  places: Record<string, PlaceDto>;
  /**
   * Minutes the whole day is moved by the traveller's "shape of the day":
   * earlier for early starts, later for late nights (PRD 9.4). Nothing
   * already decided moves with it.
   */
  dayShift?: number;
  /** The way of getting around the traveller named; legs are timed by it. */
  means?: TravelMeans;
  /** What the traveller said about breakfast; nothing said is none. */
  breakfast?: "included" | "suggest" | "none";
};

// The default day and the pace table of PRD 9.4.
const DAY_START = 9 * 60;
const DAY_END = 21 * 60 + 30;
const templates: Record<Pace, [SlotKind, number][]> = {
  relaxed: [
    ["morning", 600],
    ["lunch", 750],
    ["afternoon", 870],
    ["dinner", 1140],
  ],
  balanced: [
    ["morning", 570],
    ["lunch", 750],
    ["afternoon", 840],
    ["afternoon-2", 960],
    ["dinner", 1140],
  ],
  packed: [
    ["morning", 540],
    ["morning-2", 645],
    ["lunch", 750],
    ["afternoon", 840],
    ["afternoon-2", 960],
    ["dinner", 1140],
  ],
};
/** Minutes added to each travel leg, and minutes to wander or rest in a day. */
const paceRules: Record<Pace, { buffer: number; wander: number }> = {
  packed: { buffer: 10, wander: 0 },
  balanced: { buffer: 20, wander: 60 },
  relaxed: { buffer: 30, wander: 120 },
};
/** A slot may start this much later than usual before it is dropped for the day. */
const LATE_START = 90;
const MEAL_MINUTES = 75;
/** A meal may start this much later than usual; after that it is no longer a gap to fill. */
const MEAL_LATE = 60;
/** An assumed transfer, with no ticket, keeps these. */
const ASSUMED_BEFORE = 60;
const ASSUMED_AFTER = 30;
/** Breakfast starts with the day, if the day starts in this window, and takes this long. */
export const BREAKFAST = { from: 450, until: 600, minutes: 45 };
/** A ticket from an earlier date that lands by this time still leaves a night at the stay. */
export const NIGHT_AT_STAY_UNTIL = 3 * 60;
/** Less time than this between lunch and something decided is not time to wander. */
const MIN_WANDER = 30;
const ASSUMED_TRANSFER_START = 12 * 60;

const toClock = (minutes: number) => {
  const capped = Math.min(Math.max(Math.round(minutes), 0), 1439);
  return `${String(Math.floor(capped / 60)).padStart(2, "0")}:${String(capped % 60).padStart(2, "0")}`;
};
/**
 * The slot of one kind on one day. `day` is the id of the day (`dayIds`): the
 * number of its date, and a letter when the date is lived again: "d3-rlunch".
 */
export function slotId(day: number | string, kind: SlotKind): string {
  const [, number, again] = /^(\d+)(\D?)$/.exec(String(day))!;
  return `d${number}-${again}${kind}`;
}

/** A slot's id read back: the number of its day's date, and its kind. Null when it is none. */
export function readSlotId(id: string): { day: number; kind: SlotKind } | null {
  const [, day, kind] = /^d(\d+)-[r-z]?(.+)$/.exec(id) ?? [];
  const known = SLOT_KINDS.find((item) => item === kind);
  return known ? { day: Number(day), kind: known } : null;
}

/**
 * The day assumed as the first when a trip has only a length and a rough time
 * of year (PRD 9.7): the second Monday of that month, in the first year where
 * it is still ahead of `today`.
 */
export function provisionalStart(
  facts: Pick<TripFacts, "startDate" | "lengthNights" | "timeOfYear">,
  today: string,
): string | null {
  if (facts.startDate || !facts.lengthNights || !facts.timeOfYear) return null;
  const year = Number(today.slice(0, 4));
  for (const candidate of [year, year + 1]) {
    const first = new Date(Date.UTC(candidate, facts.timeOfYear - 1, 1));
    const toMonday = (8 - first.getUTCDay()) % 7;
    const date = addDays(first.toISOString().slice(0, 10), toMonday + 7);
    if (date > today) return date;
  }
  return null;
}

type Segment = { city: City; from: number; until: number };
type Fixed = {
  commitment: CommitmentDto;
  start: number;
  end: number;
  /** How long it lasts when it ends on a later day; null when that isn't known. */
  length?: number | null;
  /** Set on a step laid inside a window of the day, not at a set time. `to` null: open-ended. */
  window?: { shape: TimeShape; from: number; to: number | null };
};

/** Travel between two cities with no ticket: distance at a train's pace, plus getting to and from it. */
function transferMinutes(from: City, to: City): number {
  if (
    from.latitude === null ||
    from.longitude === null ||
    to.latitude === null ||
    to.longitude === null
  ) {
    return 180;
  }
  const km = distanceKm(
    { latitude: from.latitude, longitude: from.longitude },
    { latitude: to.latitude, longitude: to.longitude },
  );
  return Math.max(60, Math.round(((km / 70) * 60 + 60) / 15) * 15);
}

// Further than any way within a day's city. Over the date line two cities
// share a date, so a stay of the one can stand in the other's day (#119).
const ANOTHER_CITY_KM = 500;
type Spot = { latitude: number | null; longitude: number | null };
const isFar = (from: Spot | null, to: Spot) =>
  from !== null &&
  from.latitude !== null &&
  from.longitude !== null &&
  to.latitude !== null &&
  to.longitude !== null &&
  distanceKm(
    { latitude: from.latitude, longitude: from.longitude },
    { latitude: to.latitude, longitude: to.longitude },
  ) > ANOTHER_CITY_KM;

/**
 * The stay that covers a night: from its check-in date up to, but not
 * including, its end date. With no end date it covers only the check-in night.
 * A stay with a confirmed position wins over one without, and one whose
 * position is far from `city`, where the night is spent, doesn't count.
 */
function stayForNight(
  commitments: CommitmentDto[],
  night: string,
  city?: City,
): CommitmentDto | null {
  const covering = commitments.filter(
    (c) =>
      c.kind === "STAY" &&
      c.date !== null &&
      c.date <= night &&
      night <
        (c.endDate && c.endDate > c.date ? c.endDate : addDays(c.date, 1)) &&
      !(city && isFar(c.located, city)),
  );
  return covering.find((c) => c.located) ?? covering[0] ?? null;
}

/** The stay of the night before a day, where the day starts in `city`: a confirmed one, or any. */
export const morningStayOf = (
  commitments: CommitmentDto[],
  date: string,
  city: City,
) => stayForNight(commitments, addDays(date, -1), city);

/** Whether a ticket has the traveller on board all day: it left before `date` and lands after it. */
const aboardAllDay = (c: CommitmentDto, date: string) =>
  c.date !== null &&
  c.endDate !== null &&
  c.date < date &&
  date < c.endDate &&
  isJourney(c);

/** Whether something decided starts before the trip's first day and ends on it or later. */
const startsBefore = (c: CommitmentDto, first: string) =>
  c.date !== null && c.date < first && (c.endDate ?? c.date) >= first;

/** Why something that starts before the trip and ends after it is on no day. */
const aroundTrip = ({ kind }: CommitmentDto) =>
  kind === "STAY"
    ? "It starts before the trip and ends after it, so no day has its check-in or check-out. Its nights count as booked."
    : "It starts before the trip and ends after it. Check its dates.";

/**
 * Minutes from the start of a booking to its end on a later day, by the clock
 * of the city it is in. Null when its end has no time.
 */
function lengthToLaterDay(
  c: CommitmentDto,
  timeZone: string | null,
): number | null {
  const zone = timeZone ?? "UTC";
  const length = ticketLength({
    ...c,
    originZone: zone,
    destinationZone: zone,
  });
  return length !== null && length > 0 ? length : null;
}

/** When a commitment with a time starts and ends on one day. */
function fixedOn(
  commitment: CommitmentDto,
  date: string,
  timeZone: string | null,
): Fixed | null {
  // A ticket that left on an earlier day shows where it lands. So does one
  // into the first city that leaves, by the calendar, after it lands.
  if (
    commitment.date !== date &&
    commitment.endDate === date &&
    commitment.endTime
  ) {
    const landing = toMinutes(commitment.endTime);
    return { commitment, start: landing, end: landing };
  }
  // A window is not an appointment: it is laid at the first gap inside it.
  const window = windowOf(commitment);
  if (window && commitment.date === date) {
    const from = window.from ? toMinutes(window.from) : 0;
    const to = window.to ? toMinutes(window.to) : null;
    // A window shorter than the step holds it for the window's length.
    const usual = commitment.kind === "STAY" ? 30 : 60;
    const length =
      to !== null && to > from ? Math.min(usual, to - from) : usual;
    return {
      commitment,
      start: from,
      end: from + length,
      window: { shape: window.shape, from, to },
    };
  }
  if (commitment.date !== date || !commitment.startTime) return null;
  const start = toMinutes(commitment.startTime);
  const sameDay = (commitment.endDate ?? date) === date;
  // A stay is its check-in. A ticket ends at its arrival clock, or fills the
  // evening when it lands another day; it has no length of its own to guess.
  const isTicket = commitment.kind === "TRANSPORT";
  const end =
    commitment.kind === "STAY"
      ? start + 30
      : isTicket
        ? sameDay
          ? commitment.endTime
            ? toMinutes(commitment.endTime)
            : start
          : DAY_END
        : commitment.endTime && sameDay && toMinutes(commitment.endTime) > start
          ? toMinutes(commitment.endTime)
          : sameDay
            ? start + 60
            : DAY_END;
  return {
    commitment,
    start,
    end,
    ...(sameDay || isTicket || commitment.kind === "STAY"
      ? {}
      : { length: lengthToLaterDay(commitment, timeZone) }),
  };
}

export function buildPlanView(
  state: PlanState,
  context: PlanContext,
): PlanView {
  const shift = context.dayShift ?? 0;
  const base = {
    pace: state.pace,
    provisionalDates: false,
    shelf: [...state.shelf],
    unplaced: [],
  };
  const stayList = staysOf(context.facts);
  if (typeof stayList === "string") {
    return { ...base, days: [], blockers: [stayList] };
  }
  const first = context.facts.startDate ?? state.provisionalStart;
  if (!first) return { ...base, days: [], blockers: ["when"] };

  const { buffer, wander } = paceRules[state.pace];
  const calendar = calendarOf(
    stayList,
    first,
    context.facts.startDate && context.facts.endDate,
    context.commitments,
    context.facts.lengthNights,
  );
  const ids = dayIds(calendar);

  const unplaced: PlanView["unplaced"] = [];
  const lastDate = calendar[calendar.length - 1].date;
  for (const commitment of context.commitments) {
    if (
      commitment.date &&
      ((commitment.endDate ?? commitment.date) < first ||
        commitment.date > lastDate)
    ) {
      unplaced.push({
        commitmentId: commitment.id,
        title: commitment.title,
        reason: "Its date is outside the trip's days.",
      });
    } else if (
      startsBefore(commitment, first) &&
      commitment.endDate! > lastDate
    ) {
      unplaced.push({
        commitmentId: commitment.id,
        title: commitment.title,
        reason: aroundTrip(commitment),
      });
    }
  }

  // Pass 1: each day's segments (where the traveller is, and when), its fixed
  // blocks, and the slots that remain.
  type DraftSlot = { id: string; kind: SlotKind; earliest: number; city: City };
  type Draft = {
    day: number;
    on: CalendarDay;
    date: string;
    city: City;
    segments: Segment[];
    fixed: Fixed[];
    transfer: Extract<Unlaid, { type: "transfer" }> | null;
    /** Time allowed to get to and from tickets today. */
    allowances: Extract<Unlaid, { type: "allowance" }>[];
    /** The row out of the ticket that changes city: the one allowance in the new city's part. */
    arrival: Extract<Unlaid, { type: "allowance" }> | null;
    /** When the transfer arrives, by the clock of the city of arrival. */
    landsAt: number;
    /** When the traveller leaves the morning's city, on a day with two segments. */
    leaves: number;
    /** The segment in tonight's city, where a window today waits; -1 when it is not reached today. */
    stayIn: number;
    slots: DraftSlot[];
    /** When breakfast where the traveller stays is shown, if it is. */
    stayBreakfast: number | null;
    /** Slot id to the must-include that holds it. */
    held: Map<string, CommitmentDto>;
    /** Commitments with a date but no time that take no slot: stays, tickets. */
    notes: CommitmentDto[];
    /** The ticket that has the traveller on board all day, if one does. */
    aboard: CommitmentDto | undefined;
    /** The stay of the night before, where the day starts; and of tonight, where it ends. */
    morningStay: CommitmentDto | null;
    eveningStay: CommitmentDto | null;
  };
  const drafts: Draft[] = [];

  /**
   * Whether a ticket lands on an earlier date than it leaves and brings the
   * traveller into the first city: the trip starts with its landing, and its
   * departure is over (TB-ITN-26).
   */
  const startsTrip = (c: CommitmentDto) => {
    if (c.kind !== "TRANSPORT" || c.endDate !== first) return false;
    if (!c.date || c.date <= first) return false;
    if (calendar.some((day) => day.out?.ticket === c)) return false;
    const from = c.transport?.originZone;
    const home = stayList[0].city.timeZone;
    if (from && home) return from !== home;
    // With a zone unknown, it is the ticket of a day that changes city,
    // unless its title says that it flies into that city.
    return !calendar.some(
      (day) =>
        day.date === c.date &&
        cityKeyOf(day.morning) !== cityKeyOf(day.evening) &&
        !fliesInto(c, day.morning, day.evening),
    );
  };
  /** The cue of a ticket that goes back a day, on the one day that gives it. */
  const backADay = (c: CommitmentDto, date: string) =>
    c.kind === "TRANSPORT" &&
    c.date &&
    c.endDate &&
    c.endDate < c.date &&
    (startsTrip(c) || c.date === date)
      ? { backADay: { left: c.date, lands: c.endDate } }
      : {};
  /** Whether a ticket lands on this date by the calendar, but leaves after it: nothing has landed yet. */
  const notLeftYet = (c: CommitmentDto, on: CalendarDay) =>
    c.kind === "TRANSPORT" &&
    c.date !== null &&
    c.date > on.date &&
    on.into?.ticket !== c;

  calendar.forEach((on, index) => {
    const day = index + 1;
    const { date, morning: morningCity, evening: eveningCity } = on;
    // What is decided, but for what belongs to the other day of this date.
    const here = context.commitments.filter((c) => isOn(on, c));
    const timed = here.filter((c) =>
      startsTrip(c) ? on.first : !notLeftYet(c, on),
    );
    const fixed = timed.flatMap(
      (c) => fixedOn(c, date, morningCity.timeZone) ?? [],
    );
    // What started before the trip and ends today, at a time not given. With
    // no times at all only a stay or a ticket is a note: the rest gets a slot.
    const endsSometime = here.filter(
      (c) =>
        startsBefore(c, first) &&
        c.endDate === date &&
        !c.endTime &&
        (c.startTime || c.kind === "STAY" || c.kind === "TRANSPORT"),
    );
    // Neither has a day cut by a flight over the date line whose time isn't known.
    const aboard = here.find((c) => aboardAllDay(c, date));
    const noTime =
      aboard !== undefined ||
      (on.out !== null && !on.out.ticket.startTime) ||
      (on.into !== null && !on.into.ticket.endTime);
    // A landing with no time is a note on its day.
    const landsSometime = here.filter(
      (c) =>
        !c.endTime && (c === on.into?.ticket || (on.first && startsTrip(c))),
    );
    // Tickets that leave today.
    const tickets = fixed.filter(
      (f) => f.commitment.kind === "TRANSPORT" && f.commitment.date === date,
    );

    let from = DAY_START + shift;
    let until = DAY_END + shift;
    // A ticket landing on the first day, or leaving on the last, bounds it.
    const landing = timed.filter(
      (c) =>
        c.kind === "TRANSPORT" && c.endTime && (c.endDate ?? c.date) === date,
    );
    // On the first day any ticket that lands bounds it. Later only one that
    // left on an earlier day does: a night flight lands in the new city.
    const landed = landing.filter((c) => on.first || c.date !== date);
    const allowances: Draft["allowances"] = [];
    let landedFrom = null as {
      ticket: CommitmentDto;
      row: Draft["allowances"][number];
    } | null;
    if (landed.length > 0) {
      const last = landed.reduce((a, b) =>
        toMinutes(b.endTime!) > toMinutes(a.endTime!) ? b : a,
      );
      const { mode, after } = allowanceOf(last);
      const at = toMinutes(last.endTime!);
      from = Math.max(from, at + after);
      landedFrom = {
        ticket: last,
        row: {
          type: "allowance",
          way: "from",
          mode,
          start: toClock(at),
          minutes: after,
        },
      };
      allowances.push(landedFrom.row);
    }
    if (on.last && !on.first && tickets.length > 0) {
      const first = tickets.reduce((a, b) => (b.start < a.start ? b : a));
      const { mode, before: wanted } = allowanceOf(first.commitment);
      // A flight in the small hours leaves less than the full time before it.
      const rowStart = Math.max(0, first.start - wanted);
      const before = first.start - rowStart;
      until = Math.min(until, rowStart);
      allowances.push({
        type: "allowance",
        way: "to",
        mode,
        start: toClock(rowStart),
        minutes: before,
      });
    }

    let segments: Segment[];
    let transfer: Draft["transfer"] = null;
    let landsAt = 0;
    let leaves = 0;
    let arrival: Draft["arrival"] = null;
    if (noTime) {
      // No time in any city, so no slot, no breakfast and no assumed journey.
      segments = [{ city: morningCity, from, until: 0 }];
    } else if (cityKeyOf(morningCity) === cityKeyOf(eveningCity)) {
      segments = [{ city: morningCity, from, until }];
    } else {
      // The day the traveller changes city: by their ticket, or by an
      // assumed transfer when there is none (PRD 9.7).
      const ticket = tickets[0];
      const leave = ticket
        ? ticket.start
        : toMinutes(
            state.transferTimes[ids[index]] ?? toClock(ASSUMED_TRANSFER_START),
          );
      const travel = ticket ? 0 : transferMinutes(morningCity, eveningCity);
      // The clock of the city of arrival may differ from the one left
      // behind (TB-ITN-16). Nothing shifts when either zone is unknown.
      const ahead =
        ticket || !morningCity.timeZone || !eveningCity.timeZone
          ? 0
          : offsetAt(eveningCity.timeZone, date, leave) -
            offsetAt(morningCity.timeZone, date, leave);
      const arrive = ticket
        ? ticket.end
        : Math.max(leave, leave + travel + ahead);
      landsAt = arrive;
      leaves = leave;
      if (!ticket) {
        transfer = {
          type: "transfer",
          from: morningCity.name,
          to: eveningCity.name,
          start: toClock(leave),
          minutes: travel,
          arriveLocal:
            ahead !== 0 && leave + travel + ahead >= leave && arrive < 24 * 60
              ? toClock(arrive)
              : null,
        };
      }
      // A ticket that does not land today, or has no arrival time, leaves
      // the rest of the day unplanned: the next city starts tomorrow. So
      // does a day that ends over the date line, whatever flies to it first.
      const lands =
        !ticket ||
        (!on.out &&
          ticket.commitment.endTime !== null &&
          (ticket.commitment.endDate ?? date) === date);
      const { mode, before, after } = ticket
        ? allowanceOf(ticket.commitment)
        : { mode: null, before: ASSUMED_BEFORE, after: ASSUMED_AFTER };
      if (ticket) {
        allowances.push({
          type: "allowance",
          way: "to",
          mode,
          start: toClock(leave - before),
          // A ticket in the small hours leaves only the time since midnight.
          minutes: Math.min(before, leave),
        });
        // On the first day the landing above may already be this ticket's row.
        if (lands && landedFrom?.ticket === ticket.commitment) {
          arrival = landedFrom.row;
        } else if (lands) {
          arrival = {
            type: "allowance",
            way: "from",
            mode,
            start: toClock(arrive),
            minutes: after,
          };
          allowances.push(arrival);
        }
      }
      segments = [{ city: morningCity, from, until: leave - before }];
      if (lands)
        segments.push({ city: eveningCity, from: arrive + after, until });
    }

    const slots: DraftSlot[] = [];
    // Breakfast starts with the day, and only a day that starts in the
    // morning has one. Day 1 has no night behind it, so none is "at the
    // stay"; nor has a morning after a night on a ticket that lands today,
    // unless it lands early enough to sleep there.
    const overnight = landed.some(
      (c) => c.date !== date && toMinutes(c.endTime!) > NIGHT_AT_STAY_UNTIL,
    );
    const dayStart = segments[0].from;
    let stayBreakfast: number | null = null;
    if (
      dayStart >= BREAKFAST.from &&
      dayStart <= BREAKFAST.until &&
      segments[0].until >= dayStart + BREAKFAST.minutes
    ) {
      const taken = fixed.some(
        (f) =>
          f.commitment.kind !== "STAY" &&
          !f.window &&
          f.start < dayStart + BREAKFAST.minutes &&
          dayStart < f.end,
      );
      if (context.breakfast === "suggest") {
        if (!taken) {
          slots.push({
            id: slotId(ids[index], "breakfast"),
            kind: "breakfast",
            earliest: dayStart,
            city: segments[0].city,
          });
        }
      } else if (
        context.breakfast === "included" &&
        index > 0 &&
        !overnight &&
        !taken
      ) {
        stayBreakfast = dayStart;
      }
    }
    for (const [kind, standard] of templates[state.pace]) {
      const usual = standard + shift;
      const segment = segments.find(
        (s) => s.from <= usual + LATE_START && usual + 60 <= s.until,
      );
      if (!segment) continue;
      if (isMeal(kind) && segment.from > usual + MEAL_LATE) continue;
      const earliest = Math.max(usual, segment.from);
      const taken = fixed.some(
        (f) =>
          f.commitment.kind !== "STAY" &&
          !f.window &&
          f.start < earliest + 60 &&
          earliest < f.end,
      );
      if (!taken) {
        slots.push({
          id: slotId(ids[index], kind),
          kind,
          earliest,
          city: segment.city,
        });
      }
    }

    const stayIn = segments.findIndex(
      (s) => cityKeyOf(s.city) === cityKeyOf(eveningCity),
    );
    drafts.push({
      day,
      on,
      date,
      city: morningCity,
      segments,
      fixed,
      transfer,
      allowances,
      arrival,
      landsAt,
      leaves,
      aboard,
      stayIn,
      slots,
      stayBreakfast,
      held: new Map(),
      // A window in a city the traveller does not reach today has no time today.
      notes: [
        ...landsSometime,
        ...endsSometime,
        ...(stayIn === -1
          ? fixed
              .filter((f) => f.window && f.window.shape !== "BEFORE")
              .map((f) => f.commitment)
          : []),
      ],
      morningStay: stayForNight(here, addDays(date, -1), morningCity),
      eveningStay: stayForNight(here, date, eveningCity),
    });
  });

  // Pass 2: must-includes with no time take their slots before anything
  // optional (TB-FIX-04). The traveller's picks are not consulted, so the
  // same commitments always land in the same slots.
  const freeSlot = (draft: Draft, wantMeal: boolean | null) =>
    draft.slots.find(
      (slot) =>
        !draft.held.has(slot.id) &&
        slot.kind !== "breakfast" &&
        (wantMeal === null || isMeal(slot.kind) === wantMeal),
    );
  for (const commitment of context.commitments) {
    if (commitment.startTime || windowOf(commitment)) continue;
    if (startsTrip(commitment)) continue;
    // What started before the trip is on the day it ends.
    const before = startsBefore(commitment, first);
    const date = before ? commitment.endDate : commitment.date;
    if (unplaced.some((u) => u.commitmentId === commitment.id)) continue;
    const dated = drafts
      .filter((draft) => draft.date === date && mayBeOn(draft.on, commitment))
      // On a date lived twice: the day in the city it is in, or assumed in, first.
      .sort(
        (a, b) =>
          Number(isOn(b.on, commitment)) - Number(isOn(a.on, commitment)),
      );
    if (commitment.kind === "STAY" || commitment.kind === "TRANSPORT") {
      // A stay or a ticket with no time takes no part of the day.
      if (!before) (dated[0] ?? drafts[0]).notes.push(commitment);
      continue;
    }
    const candidates = commitment.date ? dated : drafts;
    let placed = false;
    for (const draft of candidates) {
      const slot =
        commitment.kind === "RESERVATION"
          ? // A booking with no time is most often dinner.
            (draft.slots.find(
              (s) => s.kind === "dinner" && !draft.held.has(s.id),
            ) ??
            freeSlot(draft, true) ??
            freeSlot(draft, null))
          : freeSlot(draft, false);
      if (slot) {
        draft.held.set(slot.id, commitment);
        placed = true;
        break;
      }
    }
    if (!placed) {
      unplaced.push({
        commitmentId: commitment.id,
        title: commitment.title,
        reason: commitment.date
          ? "That day has no free slot. Give it a time, or move it to another day."
          : "No day has a free slot. Give it a date and time.",
      });
    }
  }

  // Pass 3: walk each day in time order, working out start times, travel and flags.
  // The same days with nothing picked: an open slot that fits there, and no
  // longer does, was pushed out by the picks before it.
  const bare =
    Object.keys(state.picks).length > 0
      ? buildPlanView({ ...state, picks: {} }, context)
      : null;
  const usedPicks = new Set<string>();
  const notes: ({ key: string; text: string } | null | undefined)[] = [];
  const days: PlanDay[] = drafts.map((draft) => {
    // A step's segment: 0 for where the day starts, 1 after the city
    // changes. Steps go by segment, then time: across the date line the
    // clock of the city of arrival can read earlier than the one left.
    type Step = { at: number; segment: number } & (
      | { fixed: Fixed }
      | { transfer: NonNullable<Draft["transfer"]> }
      | { allowance: Draft["allowances"][number] }
      | { slot: DraftSlot }
      | { checkIn: Fixed }
      | { breakfast: true }
    );
    const changes = draft.segments.length > 1;
    // A booking goes with the city whose local window holds its time. Across
    // the date line both windows can hold it, and the clock before the
    // departure then means the city left behind.
    const segmentOf = (fixed: Fixed) => {
      const usual = changes && fixed.start > draft.leaves ? 1 : 0;
      if (!changes || fixed.commitment.kind === "TRANSPORT") return usual;
      const holds = (s: Segment) =>
        s.from <= fixed.start && fixed.start <= s.until;
      const holder = draft.segments.findIndex(holds);
      return holds(draft.segments[usual]) || holder === -1 ? usual : holder;
    };
    const steps: Step[] = [
      ...(draft.stayBreakfast === null
        ? []
        : [{ at: draft.stayBreakfast, segment: 0, breakfast: true as const }]),
      // A window waits until the traveller is in its city and out of any
      // station or airport, and is laid at the first gap after that. One that
      // ends "by" a time is laid before the traveller leaves the city.
      // A "by" the day starts too late for is laid before the day starts,
      // as an allowance is.
      ...draft.fixed.flatMap((checkIn) => {
        const { window } = checkIn;
        const segment = window?.shape === "BEFORE" ? 0 : draft.stayIn;
        if (!window || segment === -1) return [];
        const length = checkIn.end - checkIn.start;
        const first = Math.max(window.from, draft.segments[segment].from);
        const early =
          window.shape === "BEFORE" &&
          window.to !== null &&
          first + length > window.to;
        return [
          {
            at: early ? Math.max(0, window.to! - length) : first,
            segment,
            checkIn,
          },
        ];
      }),
      ...draft.fixed
        .filter((fixed) => !fixed.window)
        .map((fixed) => ({
          // On day 1, a ticket into the first city that lands earlier by the
          // clock than it left is over before the day starts: it goes first.
          at:
            draft.day === 1 &&
            fixed.end < fixed.start &&
            fixed.commitment.kind === "TRANSPORT" &&
            fixed.commitment.date === draft.date &&
            fixed.commitment.endDate === draft.date &&
            !(changes && fixed.start >= draft.leaves)
              ? -1
              : fixed.start,
          segment: segmentOf(fixed),
          fixed,
        })),
      // Only the way out of the ticket that changes city is in the new one.
      ...draft.allowances.map((allowance) => ({
        at: toMinutes(allowance.start),
        segment: allowance === draft.arrival ? 1 : 0,
        allowance,
      })),
      ...(draft.transfer
        ? [
            {
              at: toMinutes(draft.transfer.start),
              segment: 0,
              transfer: draft.transfer,
            },
          ]
        : []),
      ...draft.slots.map((slot) => ({
        at: slot.earliest,
        segment: draft.segments.findIndex((s) => s.city === slot.city),
        slot,
      })),
    ].sort((a, b) => a.segment - b.segment || a.at - b.at);

    const entries: PlanEntry[] = [];
    let city = draft.city.name;
    const put = (entry: Unlaid) => {
      const c =
        entry.type === "commitment" &&
        context.commitments.find(({ id }) => id === entry.commitmentId);
      const assumed = c && assumedOn(draft.on, c);
      entries.push({
        ...entry,
        city,
        ...(assumed ? { assumed } : {}),
      } as PlanEntry);
    };
    for (const commitment of draft.notes) {
      put({
        type: "commitment",
        commitmentId: commitment.id,
        commitmentKind: commitment.kind,
        title:
          commitment.kind === "STAY" && startsBefore(commitment, first)
            ? `Check out of ${commitment.title}`
            : commitment.title,
        start: null,
        minutes: null,
        slotId: null,
        ticket: null,
        ...backADay(commitment, draft.date),
      });
    }
    let clock = draft.segments[0].from;
    type Point = { latitude: number; longitude: number };
    // The day starts where the traveller slept, when that is confirmed.
    let lastPoint = (draft.morningStay?.located ?? null) as Point | null;
    let lastPlaceName: string | null = null;
    // The last place laid out, while nothing else has come after it: the way
    // back to the stay starts there.
    let lastPlace = null as {
      flags: PlanFlag[];
      point: Point;
      until: number;
    } | null;
    let lastPick = null as { flags: PlanFlag[]; segment: number } | null;
    // The day's last place, wherever it ends up: the way back is from it.
    let finalPlace = null as {
      index: number;
      point: Point | null;
      end: number;
      name: string;
    } | null;
    // A check-in that waits for a booking it would run into.
    let waiting = null as Extract<Step, { checkIn: Fixed }> | null;

    const layCheckIn = (
      step: Extract<Step, { checkIn: Fixed }>,
      position: number,
    ) => {
      const { commitment, start, end, window } = step.checkIn;
      const spot = commitment.located;
      // From the last point in this city; a station has no position.
      const leg =
        spot && lastPoint && !isFar(lastPoint, spot)
          ? travelEstimate(lastPoint, spot, context.means)
          : null;
      // Laid before the day starts, it waits for nothing earlier.
      const before = step.at < draft.segments[step.segment].from;
      const at = before
        ? step.at
        : Math.max(step.at, clock + (leg ? leg.minutes + buffer : 0));
      // It and its leg never run into a booking listed after it: it goes after.
      const booking = steps
        .slice(position + 1)
        .find(
          (later) =>
            "fixed" in later &&
            later.segment === step.segment &&
            later.fixed.commitment.kind !== "TRANSPORT",
        );
      if (booking && booking.at < at + (end - start)) {
        waiting = step;
        return;
      }
      // Never moved outside its window: what does not fit is said so. A
      // booking is named only when one is in the window.
      if (window?.to != null && at + (end - start) > window.to) {
        const booked = draft.fixed.some(
          (other) =>
            !other.window &&
            other.start < other.end &&
            other.start < window.to! &&
            window.from < other.end,
        );
        unplaced.push({
          commitmentId: commitment.id,
          title: commitment.title,
          reason: booked
            ? "It does not fit inside its window today. Widen the window, or move what is booked in it."
            : "It does not fit inside its window today. Widen the window.",
        });
        return;
      }
      put({
        type: "commitment",
        commitmentId: commitment.id,
        commitmentKind: commitment.kind,
        title: spot ? `Check in at ${commitment.title}` : commitment.title,
        window: {
          ...windowOf(commitment)!,
          name: commitment.title,
        },
        start: toClock(at),
        minutes: end - start,
        slotId: null,
        ticket: null,
        ...(spot
          ? {
              travelIn: leg ? legOf(leg) : null,
            }
          : {}),
      });
      clock = Math.max(clock, at + (end - start));
      lastPoint = spot;
      lastPlace = null;
    };

    steps.forEach((step, position) => {
      city =
        draft.segments[
          Math.max(0, Math.min(step.segment, draft.segments.length - 1))
        ].city.name;
      if ("breakfast" in step) {
        // Breakfast where the traveller stays takes its time, as a slot does.
        // It follows an errand laid before the day starts.
        const at = Math.max(step.at, clock);
        put({
          type: "breakfast-at-stay",
          start: toClock(at),
          minutes: BREAKFAST.minutes,
        });
        clock = at + BREAKFAST.minutes;
        lastPoint = draft.morningStay?.located ?? null;
        return;
      }
      if ("checkIn" in step) {
        layCheckIn(step, position);
        return;
      }
      if ("fixed" in step) {
        const { commitment, start, end, length } = step.fixed;
        // A ticket seen on its departure day; one landing today is a point.
        const ticketBound =
          commitment.kind === "TRANSPORT" && commitment.date === draft.date;
        put({
          type: "commitment",
          commitmentId: commitment.id,
          commitmentKind: commitment.kind,
          title: commitment.title,
          // A stay's last morning: its end time reads "Check out by".
          ...(commitment.kind === "STAY" && commitment.date !== draft.date
            ? {
                window: {
                  shape: "BEFORE" as const,
                  from: null,
                  to: commitment.endTime,
                  name: commitment.title,
                },
              }
            : {}),
          start: toClock(start),
          minutes: ticketBound
            ? ticketMinutes(commitment)
            : length !== undefined
              ? length
              : end - start,
          slotId: null,
          ticket:
            ticketBound && commitment.transport
              ? {
                  from: placeName(commitment.transport.origin),
                  to: placeName(commitment.transport.destination),
                  arrives: commitment.endTime,
                  arrivesOn:
                    commitment.endDate && commitment.endDate !== draft.date
                      ? commitment.endDate
                      : null,
                }
              : null,
          ...backADay(commitment, draft.date),
        });
        // A ticket that lands earlier by the clock than it left crossed the
        // date line: the day goes on by the clock it lands in. One listed
        // first (at -1) is already behind the day's start.
        clock = end < start && step.at >= 0 ? end : Math.max(clock, end);
        lastPoint = null;
        lastPlace = null;
        if (waiting) {
          const checkIn = waiting;
          waiting = null;
          layCheckIn(checkIn, position);
        }
        return;
      }
      if ("allowance" in step) {
        put(step.allowance);
        if (step.allowance.way === "from") {
          clock = Math.max(clock, step.at + step.allowance.minutes);
        }
        lastPoint = null;
        lastPlace = null;
        return;
      }
      if ("transfer" in step) {
        put(step.transfer);
        clock = Math.max(clock, draft.landsAt);
        lastPoint = null;
        lastPlace = null;
        return;
      }

      const { slot } = step;
      const held = draft.held.get(slot.id);
      const pick = state.picks[slot.id];
      const place = pick ? context.places[pick.placeId] : undefined;
      const segment = draft.segments.find((s) => s.city === slot.city)!;

      if (held) {
        put({
          type: "commitment",
          commitmentId: held.id,
          commitmentKind: held.kind,
          title: held.title,
          start: null,
          minutes: null,
          slotId: slot.id,
          ticket: null,
        });
        clock = Math.max(clock, slot.earliest) + 60;
        lastPoint = null;
        lastPlace = null;
      } else if (pick && place) {
        usedPicks.add(slot.id);
        const point =
          place.latitude === null || place.longitude === null
            ? null
            : { latitude: place.latitude, longitude: place.longitude };
        const leg =
          lastPoint && point && !isFar(lastPoint, point)
            ? travelEstimate(lastPoint, point, context.means)
            : null;
        const start = Math.max(
          slot.earliest,
          clock + (leg ? leg.minutes + buffer : 0),
        );
        const minutes =
          pick.minutes ??
          (slot.kind === "breakfast"
            ? BREAKFAST.minutes
            : visitMinutes(place.kind));
        const end = start + minutes;

        const flags: PlanFlag[] = [];
        const open = isOpenFor(
          parseOpeningHours(place.openingHours),
          draft.date,
          toClock(start),
          minutes,
        );
        if (open === "closed") {
          flags.push({
            rule: "closed",
            message: `${place.name} is not open for the whole of this visit.`,
            fix: "Move it to another slot, shorten the visit, or swap it.",
          });
        } else if (open === "unknown") {
          flags.push({
            rule: "hours-unknown",
            message: "Opening hours are not known. Check before you go.",
            fix: null,
          });
        }
        const next = steps
          .slice(position + 1)
          .find((later) => "fixed" in later || "transfer" in later);
        if (next && next.at < end) {
          const what =
            "fixed" in next ? next.fixed.commitment.title : "your transfer";
          flags.push({
            rule: "overlap",
            message: `Runs into ${what} at ${toClock(next.at)}.`,
            fix: "Shorten the visit, move it earlier, or swap it.",
          });
        }
        if (end > segment.until) {
          flags.push({
            rule: "day",
            message: `Ends at ${toClock(end)}, after the day does.`,
            fix: "Move it earlier or shorten the visit.",
          });
        }
        if (place.cityKey !== cityKeyOf(slot.city)) {
          flags.push({
            rule: "city",
            message: `${place.name} is not in ${slot.city.name}, where you are at this time.`,
            fix: "Move it to a day in its own city.",
          });
        }

        const entry: Extract<Unlaid, { type: "place" }> = {
          type: "place",
          slotId: slot.id,
          kind: slot.kind,
          cityKey: cityKeyOf(slot.city),
          placeId: place.id,
          start: toClock(start),
          minutes,
          minutesEstimated: pick.minutes === null,
          travelIn: leg ? legOf(leg) : null,
          flags,
        };
        put(entry);
        clock = end;
        lastPoint = point;
        lastPlace = point ? { flags, point, until: segment.until } : null;
        lastPlaceName = place.name;
        lastPick = { flags, segment: step.segment };
        finalPlace = {
          index: entries.length - 1,
          point,
          end,
          name: place.name,
        };
      } else {
        const start = Math.max(slot.earliest, clock);
        // It needs an hour before its part of the day ends, or before
        // something decided in it begins.
        const decided = steps
          .slice(position + 1)
          .find((later) => "fixed" in later || "transfer" in later);
        const until =
          decided?.segment === step.segment
            ? Math.min(segment.until, decided.at)
            : segment.until;
        const bareStart = bare?.days[draft.day - 1].entries.find(
          (entry) => entry.type === "open" && entry.slotId === slot.id,
        )?.start;
        if (
          start + 60 > until &&
          lastPick?.segment === step.segment &&
          bareStart != null &&
          toMinutes(bareStart) + 60 <= until &&
          !lastPick.flags.some((flag) => flag.rule === "day")
        ) {
          lastPick.flags.push({
            rule: "day",
            message: `Leaves no time for ${slotWords(slot.kind)} before ${toClock(until)}.`,
            fix: "Move it earlier or shorten the visit.",
          });
        }
        // An open slot comes after the last place, so the way back follows it.
        lastPlace = null;
        put({
          type: "open",
          slotId: slot.id,
          kind: slot.kind,
          start: toClock(start),
          cityKey: cityKeyOf(slot.city),
        });
        // A lunch not chosen yet still takes its time, so what follows is
        // laid out as it will be once there is one.
        if (slot.kind === "lunch") clock = start + MEAL_MINUTES;
        if (slot.kind === "breakfast") clock = start + BREAKFAST.minutes;
      }

      // Time to wander or rest follows lunch, with the last place as its area.
      // It ends where something decided, a transfer, or the way to a
      // ticket begins.
      if (slot.kind === "lunch" && wander > 0) {
        const start = Math.max(clock, slot.earliest + MEAL_MINUTES);
        const next = steps
          .slice(position + 1)
          .find(
            (later) =>
              "fixed" in later ||
              "transfer" in later ||
              ("allowance" in later && later.allowance.way === "to"),
          );
        const minutes = Math.min(wander, next ? next.at - start : wander);
        if (minutes >= MIN_WANDER) {
          put({
            type: "wander",
            start: toClock(start),
            minutes,
            area: lastPlaceName,
          });
          clock = start + minutes;
        }
      }
    });

    // The way back to where the traveller sleeps tonight.
    const evening = draft.eveningStay?.located;
    if (evening && lastPlace && !isFar(lastPlace.point, evening)) {
      const back = travelEstimate(lastPlace.point, evening, context.means);
      put({
        type: "return",
        stay: draft.eveningStay!.title,
        start: toClock(clock),
        travel: { means: back.means, minutes: back.minutes },
      });
      if (
        clock + back.minutes + buffer > lastPlace.until &&
        !lastPlace.flags.some((flag) => flag.rule === "day")
      ) {
        lastPlace.flags.push({
          rule: "day",
          message: `The way back to ${draft.eveningStay!.title} ends at ${toClock(clock + back.minutes + buffer)}, after the day does.`,
          fix: "Move it earlier or shorten the visit.",
        });
      }
    }
    // When the last place does not end the day and nothing after it goes to
    // the stay, the way back is listed right after it only before a booking
    // it ends ahead of, buffer included. Before an open slot, whose cards
    // measure from the last place, or from a place with no position, the day
    // says it is not counted.
    let returnNote: string | null = null;
    const after = finalPlace ? entries.slice(finalPlace.index + 1) : [];
    if (
      evening &&
      !lastPlace &&
      finalPlace &&
      after.every(
        (entry) =>
          entry.type === "open" ||
          entry.type === "wander" ||
          (entry.type === "commitment" &&
            entry.commitmentKind !== "TRANSPORT" &&
            entry.commitmentKind !== "STAY"),
      )
    ) {
      const back =
        finalPlace.point &&
        !isFar(finalPlace.point, evening) &&
        travelEstimate(finalPlace.point, evening, context.means);
      const next = after[0];
      if (
        back &&
        next?.type === "commitment" &&
        next.start !== null &&
        after.every((entry) => entry.type !== "open") &&
        finalPlace.end + back.minutes + buffer <= toMinutes(next.start)
      ) {
        entries.splice(finalPlace.index + 1, 0, {
          city: entries[finalPlace.index].city,
          type: "return",
          stay: draft.eveningStay!.title,
          start: toClock(finalPlace.end),
          travel: { means: back.means, minutes: back.minutes },
        });
      } else {
        returnNote = `The way back from ${finalPlace.name} is not counted.`;
      }
    }

    // What this day would say, so a run of days with the same missing stay
    // says it once. Null: every stay of the day is confirmed. Undefined:
    // nothing is chosen. A day with one confirmed stay and one not names the
    // one that is not.
    const stays = [draft.morningStay, draft.eveningStay].filter(
      (stay) => stay !== null,
    );
    const unconfirmed = [
      ...new Set(stays.filter((stay) => !stay.located).map((stay) => stay.id)),
    ];
    // A day that changes stays names the one with no address, and which way.
    const { morningStay: left, eveningStay: next } = draft;
    const moving = left && next && left.id !== next.id;
    const text =
      stays.length === 0
        ? "Travel from where you stay is not counted."
        : !moving
          ? "Travel from where you stay is not counted. Add its address."
          : !left.located && !next.located
            ? `The way from ${left.title} and to ${next.title} is not counted. Add their addresses.`
            : !left.located
              ? `The way from ${left.title} is not counted. Add its address.`
              : `The way to ${next.title} is not counted. Add its address.`;
    const unsaid = entries.some((entry) => entry.type === "place")
      ? {
          key:
            stays.length > 0
              ? `${unconfirmed.join("|")}|${text}`
              : `|${draft.city.name}`,
          text,
        }
      : undefined;
    notes.push(stays.length > 0 && unconfirmed.length === 0 ? null : unsaid);

    return {
      day: draft.day,
      date: draft.date,
      city: draft.city.name,
      entries,
      stayNote: null,
      returnNote,
      ...(draft.aboard?.endDate && entries.length === 0
        ? {
            aboard: {
              to: draft.aboard.transport
                ? placeName(draft.aboard.transport.destination)
                : null,
              lands: draft.aboard.endDate,
              flight: allowanceOf(draft.aboard).mode === "FLIGHT",
            },
          }
        : {}),
    };
  });

  // The note about a missing stay is said on the first day of a run of days
  // that would say the same.
  let said: string | null = null;
  days.forEach((day, index) => {
    const note = notes[index];
    if (note === undefined) return;
    if (note === null) said = null;
    else if (note.key !== said) {
      day.stayNote = note.text;
      said = note.key;
    }
  });

  // A pick whose slot no longer exists is never dropped: it waits on the shelf (PRD 9.6).
  const shelf = [...state.shelf];
  for (const [id, pick] of Object.entries(state.picks)) {
    if (usedPicks.has(id) || !context.places[pick.placeId]) continue;
    if (shelf.some((item) => item.placeId === pick.placeId)) continue;
    shelf.push({
      placeId: pick.placeId,
      reason: "Its slot is no longer free in the plan.",
    });
  }

  return {
    days,
    blockers: [],
    pace: state.pace,
    provisionalDates: !context.facts.startDate,
    shelf,
    unplaced,
  };
}

/** Whether a place of this kind suits a slot: meals at meal times, the rest between. */
export function kindSuitsSlot(kind: PlaceDto["kind"], slot: SlotKind): boolean {
  if (slot === "dinner") return kind === "restaurant";
  if (slot === "breakfast") return kind === "cafe" || kind === "bakery";
  return isMeal(slot)
    ? kind === "restaurant" || kind === "cafe"
    : !isMealKind(kind) && kind !== "bar";
}

/**
 * What the place in `slotId` means for its day, read from the plan laid out
 * with it (M2). The free time is counted only when the next row, past any
 * time to wander, is something decided: a booking with a time, or a journey.
 */
export function pickPreview(
  view: PlanView,
  slotId: string,
): PickPreview | null {
  for (const day of view.days) {
    const at = day.entries.findIndex(
      (entry) => entry.type === "place" && entry.slotId === slotId,
    );
    const entry = day.entries[at];
    if (!entry || entry.type !== "place") continue;
    const end = toMinutes(entry.start) + entry.minutes;
    const next = day.entries.slice(at + 1).find((row) => row.type !== "wander");
    // A check-in is laid after its leg and the buffer (layCheckIn): that
    // time is not free.
    const fixed =
      next?.type === "transfer"
        ? { start: next.start, before: `the journey to ${next.to}`, way: 0 }
        : next?.type === "commitment" && next.start !== null
          ? {
              start: next.start,
              before: `“${next.title}”`,
              way: next.travelIn
                ? next.travelIn.minutes + paceRules[view.pace].buffer
                : 0,
            }
          : null;
    const gap = fixed ? toMinutes(fixed.start) - end - fixed.way : 0;
    return {
      start: entry.start,
      end: toClock(end),
      free: fixed && gap > 0 ? { minutes: gap, before: fixed.before } : null,
      travel: entry.travelIn,
    };
  }
  return null;
}
