"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { shareNights, type Question } from "@/features/conversation/contracts";
import {
  nightsOf,
  nightsToSave,
  type TripNights,
} from "@/features/itinerary/contracts";
import { DATES_ORDER_MESSAGE } from "@/features/trips/contracts";

import { addDays, nightsBetween, shortDayLabel } from "./format";
import { button, chip } from "./styles";

// The answer slip (2B): a question answered by drawing the answer on a slip
// of paper. Each slip answers its question as a conversation turn, the same
// way a tapped choice does; typing and Skip stay beside it.

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const nightWords = (count: number) =>
  `${count} ${count === 1 ? "night" : "nights"}`;

/**
 * One night more or fewer in a city. The night comes from, or goes to, a
 * neighbour, so the total never changes and no city drops below one night.
 * Null when it cannot.
 */
export function stepNights(
  nights: number[],
  at: number,
  by: 1 | -1,
): number[] | null {
  // The cities after it first, then the ones before, nearest first.
  const all = [...nights.keys()];
  const others = [
    ...all.filter((index) => index > at),
    ...all.filter((index) => index < at).reverse(),
  ];
  const other =
    by === -1
      ? nights[at] > 1
        ? others[0]
        : undefined
      : others.find((index) => nights[index] > 1);
  if (other === undefined) return null;
  const next = [...nights];
  next[at] += by;
  next[other] -= by;
  return next;
}

/**
 * The nights after one press that gives city `at` more (`by` 1) or fewer. On a
 * trip that lives dates twice some nights would show as those on the screen,
 * or the other way round for that city: a press goes past them. Null when
 * there is nothing to go to.
 */
export function pressNights(
  nights: number[],
  at: number,
  by: 1 | -1,
  step: (nights: number[]) => number[] | null,
  slept?: TripNights,
  read?: (nights: number[]) => TripNights,
): number[] | null {
  let next = step(nights);
  if (!slept?.twice.length || !read) return next;
  for (let last = nights; next; ) {
    const shows = read(next).cities;
    if (
      shows.join() !== slept.cities.join() &&
      (shows[at]! - slept.cities[at]!) * by >= 0
    )
      return next;
    // A line at its end stays where it is.
    if (next.join() === last.join()) return null;
    last = next;
    next = step(next);
  }
  return null;
}

/**
 * The line after city `at` moved to `boundary` nights from the start of the
 * trip. Only the two cities beside the line change, and each keeps a night.
 */
export function moveLine(
  nights: number[],
  at: number,
  boundary: number,
): number[] {
  const before = sum(nights.slice(0, at));
  const pair = nights[at] + nights[at + 1];
  const left = Math.min(Math.max(boundary - before, 1), pair - 1);
  const next = [...nights];
  next[at] = left;
  next[at + 1] = pair - left;
  return next;
}

/**
 * The line after city `at` dragged to `share` of the strip's width, where the
 * strip shows `shown` nights. The night that the flight on this very line
 * repeats is left out: moved off the flight's date and back, when that night
 * goes and comes again, the line stays under the pointer.
 */
export function dragLine(
  nights: number[],
  shown: number[],
  at: number,
  share: number,
): number[] {
  const repeated = (city: number) => shown[city] - nights[city];
  const width = sum(shown) - repeated(at + 1);
  const before = sum(shown.slice(0, at + 1)) - sum(nights.slice(0, at + 1));
  return moveLine(nights, at, Math.round(share * width) - before);
}

/**
 * The nights per city for a trip that is now `total` nights long: the cities
 * keep their nights from the first on, and the last cities take the change,
 * each keeping a night. Null when the trip is shorter than its cities.
 */
export function fitNights(nights: number[], total: number): number[] | null {
  if (total < nights.length) return null;
  const next = [...nights];
  let rest = total - sum(next);
  for (let at = next.length - 1; rest !== 0 && at >= 0; at--) {
    const by = rest > 0 ? rest : Math.max(rest, 1 - next[at]);
    next[at] += by;
    rest -= by;
  }
  return next;
}

/** A slip of paper, handed over by the agent. */
function Slip({ children }: { children: ReactNode }) {
  return (
    <div className="grid max-w-[560px] gap-3 rounded-sheet bg-stamp-paper p-4 shadow-print sm:p-[18px]">
      {children}
    </div>
  );
}

/**
 * − and + around a number, each named for the screen reader. Without
 * `words` it counts a city's nights.
 */
export function Stepper({
  name,
  value,
  canLess,
  canMore,
  onLess,
  onMore,
  words = {
    less: `One night fewer in ${name}`,
    more: `One night more in ${name}`,
    unit: `${value === 1 ? "night" : "nights"} in ${name}`,
  },
}: {
  name: string;
  /** Null shows a dash: nothing is set yet. */
  value: number | null;
  canLess: boolean;
  canMore: boolean;
  onLess: () => void;
  onMore: () => void;
  words?: { less: string; more: string; unit: string };
}) {
  // At its limit a button stays focusable (aria-disabled), so focus is not lost.
  const step =
    "grid size-8 place-items-center rounded-full pointer-coarse:size-11 bg-ink/6 text-[17px] leading-none transition-colors duration-150 ease-settle hover:bg-ink/12 aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-ink/6";
  return (
    <span className="inline-flex items-center gap-2">
      {name}
      <span className="inline-flex items-center gap-0.5 rounded-full bg-white p-[3px] shadow-[inset_0_0_0_1px_rgb(29_26_22/0.3)]">
        <button
          type="button"
          className={step}
          aria-label={words.less}
          aria-disabled={!canLess}
          onClick={() => canLess && onLess()}
        >
          −
        </button>
        <span
          aria-live="polite"
          className="min-w-7 text-center font-mono text-[15px] font-medium tabular-nums"
        >
          {value ?? "—"}
          <span className="sr-only"> {words.unit}</span>
        </span>
        <button
          type="button"
          className={step}
          aria-label={words.more}
          aria-disabled={!canMore}
          onClick={() => canMore && onMore()}
        >
          +
        </button>
      </span>
    </span>
  );
}

/**
 * The key a nights strip is drawn under. The strip keeps the nights it was
 * opened with, so a change to the trip's total, its cities or the nights they
 * have (saved in the trip facts drawer while the question waits) draws it afresh.
 */
export function nightsSlipKey(share: NonNullable<Question["share"]>): string {
  const { flown } = share;
  return [
    share.total,
    share.cities.map((city) => `${city.name}=${city.nights ?? ""}`).join("|"),
    ...(flown ? nightsOf(flown.facts, flown.tickets).twice : []),
  ].join(":");
}

/** The nights slept on a trip if its facts kept these. */
export const nightsAs = (
  facts: Parameters<typeof nightsOf>[0],
  tickets: Parameters<typeof nightsOf>[1],
  nights: number[],
) =>
  nightsOf(
    {
      ...facts,
      cities: facts.cities.map(({ city }, at) => ({
        city,
        nights: nights[at],
      })),
    },
    tickets,
  );

/**
 * How many nights in each city: the trip's nights as a strip, divided by
 * dragging a line, with a stepper for each city for keyboards and screen
 * readers. The total always stays the trip's nights. Confirm answers the
 * nights question with every city's nights.
 */
export function NightsSlip({
  cities,
  total,
  startDate,
  flown,
  busy,
  onConfirm,
}: {
  /** The trip's cities in order, with the nights each already has. */
  cities: { name: string; nights: number | null }[];
  /** The trip's nights; at least one per city. */
  total: number;
  startDate: string | null;
  /** The trip, where a flight back over the date line repeats a night of it. */
  flown?: NonNullable<Question["share"]>["flown"];
  busy: boolean;
  onConfirm: (nights: number[]) => void;
}) {
  const [nights, setNights] = useState(
    () =>
      (flown
        ? (nightsOf(flown.facts, flown.tickets).saved as number[])
        : shareNights(
            cities.map((entry) => entry.nights),
            total,
          )) ?? [],
  );
  const kept = (moved: number[]) =>
    (flown && nightsToSave(flown.facts, flown.tickets, moved, true)) ?? moved;
  const read =
    flown &&
    ((moved: number[]) => nightsAs(flown.facts, flown.tickets, kept(moved)));
  const slept = flown && nightsAs(flown.facts, flown.tickets, nights);
  return (
    <Slip>
      <NightsControl
        names={cities.map((entry) => entry.name)}
        startDate={startDate}
        nights={nights}
        slept={slept}
        read={read}
        onNights={(next) => setNights(kept(next))}
      />
      <div>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => onConfirm((slept?.cities as number[]) ?? nights)}
        >
          Confirm
        </button>
      </div>
    </Slip>
  );
}

/**
 * The nights strip and its steppers, on the answer slip and in the trip
 * facts drawer (F2). The total is the sum of `nights` and never changes here.
 * Where a flight back over the date line repeats a night, it shows the nights
 * slept: one more in the city the flight reaches, while the line before that
 * city stands on the flight's date.
 */
export function NightsControl({
  names,
  startDate,
  nights: kept,
  slept,
  read,
  onNights,
}: {
  names: string[];
  startDate: string | null;
  /** Every city's nights, at least one each. */
  nights: number[];
  slept?: TripNights;
  /** What nights moved here would show. Left out where that is what they are. */
  read?: (nights: number[]) => TripNights;
  /** Nights moved here fill the calendar: `nightsToSave` with `moved`. */
  onNights: (nights: number[]) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Everything moves in the nights of the calendar, however they are kept.
  const nights = (slept?.shared as number[]) ?? kept;
  const shown = slept?.twice.length ? (slept.cities as number[]) : nights;
  /** The repeated nights of city `at`. */
  const extra = (at: number) => shown[at] - nights[at];
  const total = sum(shown);
  const dateOf = (night: number) =>
    shown === nights || !slept?.dates.length
      ? addDays(startDate!, night)
      : slept.dates[night];
  const change = (next: number[] | null) => next && onNights(next);
  const press = (index: number, by: 1 | -1) =>
    pressNights(
      nights,
      index,
      by,
      (on) => stepNights(on, index, by),
      slept,
      read,
    );

  // The line after city `at`, where `boundary` nights of the trip are behind it.
  // The gap between nights narrows on a long trip, so all its gaps together
  // stay under 120 px and the strip fits a 320 px screen.
  const gap = total <= 30 ? 4 : total <= 100 ? 1 : 0;
  const lineAt = (boundary: number) =>
    `calc((100% - ${(total - 1) * gap}px) * ${boundary / total} + ${boundary * gap - gap / 2}px)`;
  const owner = shown.flatMap((count, index) =>
    Array<number>(count).fill(index),
  );

  function drag(at: number, x: number) {
    const box = strip.current?.getBoundingClientRect();
    if (!box) return;
    onNights(dragLine(nights, shown, at, (x - box.left) / box.width));
  }

  function keys(at: number, event: KeyboardEvent) {
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
      Home: -total,
      End: total,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    change(
      pressNights(
        nights,
        at,
        moves[event.key] > 0 ? 1 : -1,
        (on) => moveLine(on, at, sum(on.slice(0, at + 1)) + moves[event.key]),
        slept,
        read,
      ),
    );
  }

  const arrivals = startDate
    ? names
        .slice(1)
        .map(
          (name, index) =>
            `${name} on ${shortDayLabel(dateOf(sum(shown.slice(0, index + 1))))}`,
        )
    : [];

  return (
    <>
      <div
        aria-hidden
        className="grid gap-1"
        style={{ gridTemplateColumns: shown.map((n) => `${n}fr`).join(" ") }}
      >
        {names.map((name, index) => (
          <span
            key={index}
            className={`truncate border-t-2 pt-1.5 font-mono text-[11px] font-medium tracking-[0.12em] uppercase ${index % 2 ? "border-ink text-ink" : "border-terracotta text-terracotta-deep"}`}
          >
            {name} · {nightWords(shown[index])}
          </span>
        ))}
      </div>
      <div
        ref={strip}
        className="relative grid"
        style={{
          gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`,
          gap: `${gap}px`,
        }}
      >
        {owner.map((city, night) => (
          <span key={night} aria-hidden className="grid gap-1.5 text-center">
            {startDate && total <= 14 && (
              <small className="font-mono text-[11px] leading-tight tracking-[0.06em] text-muted uppercase">
                {shortDayLabel(dateOf(night))
                  .split(" ")
                  .slice(0, 2)
                  .map((word) => (
                    <span key={word} className="block">
                      {word}
                    </span>
                  ))}
              </small>
            )}
            <i
              className={`block h-[46px] rounded-photo ${city % 2 ? "bg-ink/12 shadow-[inset_0_0_0_1px_rgb(29_26_22/0.25)]" : "bg-terracotta/18 shadow-[inset_0_0_0_1px_rgb(164_80_44/0.32)]"}`}
            />
          </span>
        ))}
        {nights.slice(0, -1).map((_, at) => (
          <span
            key={at}
            role="slider"
            tabIndex={0}
            aria-label={`Where ${names[at]} ends and ${names[at + 1]} begins`}
            aria-valuemin={1 + extra(at)}
            aria-valuemax={nights[at] + nights[at + 1] - 1 + extra(at)}
            aria-valuenow={shown[at]}
            aria-valuetext={`${names[at]} ${nightWords(shown[at])}, ${names[at + 1]} ${nightWords(shown[at + 1])}`}
            onKeyDown={(event) => keys(at, event)}
            onPointerDown={(event) =>
              event.currentTarget.setPointerCapture(event.pointerId)
            }
            onPointerMove={(event) =>
              event.currentTarget.hasPointerCapture(event.pointerId) &&
              drag(at, event.clientX)
            }
            className="absolute -bottom-1.5 grid h-[58px] w-6 -translate-x-1/2 cursor-ew-resize touch-none place-items-center"
            style={{ left: lineAt(sum(shown.slice(0, at + 1))) }}
          >
            <span className="grid h-full w-3.5 place-items-center rounded-full bg-ink shadow-print">
              <span className="h-[7px] w-1.5 border-y-[1.5px] border-paper" />
            </span>
          </span>
        ))}
      </div>
      <p className="mt-1 text-[13px]">
        Drag a line to the night you move on.
        {arrivals.length > 0 && ` You reach ${arrivals.join(", then ")}.`}
      </p>
      <hr className="w-full border-0 border-t-[1.5px] border-dashed border-ink/15" />
      <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[13px]">
        {names.map((name, index) => (
          <Stepper
            key={index}
            name={name}
            value={shown[index]}
            canLess={press(index, -1) !== null}
            canMore={press(index, 1) !== null}
            onLess={() => change(press(index, -1))}
            onMore={() => change(press(index, 1))}
          />
        ))}
      </div>
    </>
  );
}

export type Dates = {
  start: string | null;
  end: string | null;
  /** Which of the two the next date sets. */
  choosing: "start" | "end";
  problem: string | null;
};

/**
 * A date picked on the calendar. The first day comes first; an end before
 * the start is refused by the same rule as the trip's facts (end ≥ start).
 */
export function pickDate(dates: Dates, date: string): Dates {
  if (dates.choosing === "start" || !dates.start) {
    return {
      start: date,
      end: dates.end && dates.end >= date ? dates.end : null,
      choosing: "end",
      problem: null,
    };
  }
  if (date < dates.start) return { ...dates, problem: DATES_ORDER_MESSAGE };
  return { ...dates, end: date, problem: null };
}

/** The days of a month ("2027-04"), with the Mondays-first blanks before day 1. */
export function monthDays(month: string): (string | null)[] {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return [
    ...Array<null>((first + 6) % 7).fill(null),
    ...Array.from(
      { length },
      (_, day) => `${month}-${String(day + 1).padStart(2, "0")}`,
    ),
  ];
}

const shiftMonth = (month: string, by: number) =>
  addDays(`${month}-15`, by * 30).slice(0, 7);
const long = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/**
 * The dates as an answer to "When are you going?": words the rule-based
 * reader takes, so the answer reads the same with the model off.
 */
export function datesAnswer(start: string, end: string): string {
  const words = { day: "numeric", month: "long", year: "numeric" } as const;
  return `${long(start, words)} to ${long(end, words)}`;
}

/** The trip's first and last day, set on a small calendar. */
export function DatesSlip({
  month,
  busy,
  onConfirm,
}: {
  /** The month it opens on ("2027-04"), worked out on the server so both renders agree. */
  month: string;
  busy: boolean;
  onConfirm: (start: string, end: string) => void;
}) {
  const [dates, setDates] = useState<Dates>({
    start: null,
    end: null,
    choosing: "start",
    problem: null,
  });
  const { start, end } = dates;
  return (
    <Slip>
      <DatesControl month={month} dates={dates} onDates={setDates} />
      <div>
        <button
          type="button"
          className={button}
          disabled={busy || !start || !end}
          onClick={() => start && end && onConfirm(start, end)}
        >
          Confirm
        </button>
      </div>
    </Slip>
  );
}

/** The small calendar, on the answer slip and in the trip facts drawer (F2). */
export function DatesControl({
  month: first,
  dates,
  onDates: setDates,
  nights = null,
  saysRange = true,
}: {
  month: string;
  dates: Dates;
  onDates: (dates: Dates) => void;
  /** The nights slept, where they are more than between the dates. */
  nights?: number | null;
  /** False where the range already stands above: then it is only read out. */
  saysRange?: boolean;
}) {
  const [month, setMonth] = useState(first);
  const { start, end } = dates;
  const ends = [
    ["start", "First day", start],
    ["end", "Last day", end],
  ] as const;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {ends.map(([which, label, value]) => (
          <button
            key={which}
            type="button"
            aria-pressed={dates.choosing === which}
            disabled={which === "end" && !start}
            onClick={() => setDates({ ...dates, choosing: which })}
            className={`${chip} gap-2`}
          >
            {label}
            <span className="font-mono text-[13px]">
              {value ? shortDayLabel(value) : "—"}
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          className="grid size-9 place-items-center rounded-full text-[19px] hover:bg-ink/6 pointer-coarse:size-11"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <p aria-live="polite" className="font-serif text-[19px]">
          {long(`${month}-01`, { month: "long", year: "numeric" })}
        </p>
        <button
          type="button"
          aria-label="Next month"
          className="grid size-9 place-items-center rounded-full text-[19px] hover:bg-ink/6 pointer-coarse:size-11"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((day) => (
          <span
            key={day}
            aria-hidden
            className="pb-1 font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
          >
            {day}
          </span>
        ))}
        {monthDays(month).map((date, index) => {
          if (!date) return <span key={`blank-${index}`} />;
          const chosen = date === start || date === end;
          const inside = start && end && date > start && date < end;
          return (
            <span
              key={date}
              className={`grid h-9 place-items-center pointer-coarse:h-10 ${inside || (chosen && end && start !== end) ? "bg-terracotta/12" : ""} ${date === start && end && end !== start ? "rounded-l-full" : ""} ${date === end && start !== end ? "rounded-r-full" : ""}`}
            >
              <button
                type="button"
                aria-pressed={chosen}
                aria-label={long(date, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
                onClick={() => setDates(pickDate(dates, date))}
                className="grid size-8 place-items-center rounded-full pointer-coarse:h-10 pointer-coarse:w-full pointer-coarse:max-w-10 font-mono text-[13px] tabular-nums transition-colors duration-150 ease-settle hover:bg-ink/8 aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-paper"
              >
                {Number(date.slice(8))}
              </button>
            </span>
          );
        })}
      </div>
      <p
        role="status"
        className={!saysRange && start && end ? "sr-only" : "text-[13px]"}
      >
        {start && end
          ? `${shortDayLabel(start)} to ${shortDayLabel(end)} · ${nightWords(nights ?? nightsBetween(start, end))}`
          : start
            ? "Now the last day."
            : "Pick the first day."}
      </p>
      <p role="alert" className="font-sans text-[15px] text-stamp">
        {dates.problem}
      </p>
    </>
  );
}
