import {
  placeWordFor,
  repeatedDates,
  SLOT_WORDS,
  type PlanDay,
  type PlanEntry,
  type PlanView,
  type PickPreview,
  type TravelLeg,
} from "@/features/itinerary/contracts";
import { kindLabel, walkWords } from "@/features/places/contracts";
import { windowWords } from "@/features/trips/contracts";
import { limitWords, type CardDto } from "@/features/recommendations/contracts";

import type { ReactNode } from "react";

import { AssumedCityLine, useMovedRow } from "./assumed-city";
import { BackADay, EarlierClock } from "./back-a-day";
import { DayStamp } from "./day-stamp";
import { dayLabel, longDayLabel, shortDayLabel, weekdayName } from "./format";
import { DaySheet } from "./day-sheet";
import { ItineraryRow, PlaceRow } from "./itinerary-row";
import { MoveMenu } from "./move-menu";
import { RowTools } from "./row-tools";
import { field, quiet } from "./styles";
import { TicketStub } from "./ticket-stub";
import { WindowRow } from "./window-row";

export const slotWord = SLOT_WORDS;
const meansWord = { walk: "Walk", transit: "Transit", drive: "Drive" };
const meansPhrase = {
  walk: "on foot",
  transit: "by public transport",
  drive: "by car",
};
const kindWord = {
  TRANSPORT: "Transport",
  STAY: "Stay",
  RESERVATION: "Reservation",
  MUST_SEE: "Must-see",
  OTHER: "Already decided",
};

/**
 * The dotted line of travel between two rows: the time by the traveller's
 * means, then the walk when the hop is short, then the directions. One line.
 * An estimate, and said as one.
 */
function TravelLine({
  leg,
  spread,
  className = "",
}: {
  leg: TravelLeg;
  spread: boolean;
  className?: string;
}) {
  return (
    <p
      className={`${className} relative font-sans text-[13px] text-muted before:absolute before:inset-y-0 ${spread ? "py-0.5 pl-[6.6rem] before:left-[4.6rem]" : "py-2 pl-[5.6rem] before:left-[2.45rem]"} before:border-l-[1.5px] before:border-dotted before:border-ink/25`}
    >
      about {leg.minutes} min {meansPhrase[leg.means]}
      {leg.walk && `, or ${walkWords(leg.walk)} on foot`}
      {leg.directions && (
        <>
          {", "}
          <a
            href={leg.directions}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Directions, opens in a new tab"
            className="font-medium text-ink underline decoration-ink/25 decoration-[1.5px] underline-offset-4 transition-colors duration-150 ease-settle hover:text-terracotta hover:decoration-terracotta"
          >
            Directions
          </a>
        </>
      )}
    </p>
  );
}

/** The row of something already decided. */
function DecidedRow({
  commitmentId,
  date = null,
  assumed = false,
  className,
  children,
}: {
  commitmentId: string;
  /** The day it is on. Null where it has none. */
  date?: string | null;
  /** Its city is the plan's own guess. */
  assumed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const row = useMovedRow(commitmentId, date, assumed);
  return (
    <li ref={row} className={className}>
      {children}
    </li>
  );
}

type SlotEntry = Extract<PlanEntry, { type: "open" | "place" }>;
const isSlot = (entry: PlanEntry): entry is SlotEntry =>
  entry.type === "open" || entry.type === "place";

/** "Day 2, 09:30 Morning", with the city where the date comes twice. */
export function slotLabel(
  day: number,
  entry: SlotEntry,
  city: string | null = null,
): string {
  return `Day ${day}, ${city ? `${city}, ` : ""}${entry.start} ${slotWord[entry.kind]}`;
}

/** The city of a day whose date comes twice in the plan, to tell the two apart. */
export function cityOfTwin(view: PlanView, day: PlanDay): string | null {
  return repeatedDates(view.days).includes(day.date) ? day.city : null;
}

/** Every slot a place could go into, for the "move to" and "place in" menus. */
export function slotOptions(view: PlanView, except?: string) {
  return view.days.flatMap((day) =>
    day.entries
      .filter(isSlot)
      .filter((entry) => entry.slotId !== except)
      .map((entry) => ({
        value: entry.slotId,
        label: slotLabel(day.day, entry, cityOfTwin(view, day)),
      })),
  );
}

/**
 * The day the traveller is on (3A): the day of the slot being filled, or the
 * first day with an open slot. With every slot filled, the first day.
 */
export function currentDay(
  view: PlanView,
  focusSlotId: string | null,
): number | null {
  const day =
    view.days.find((day) =>
      day.entries.some(
        (entry) => isSlot(entry) && entry.slotId === focusSlotId,
      ),
    ) ??
    view.days.find((day) =>
      day.entries.some((entry) => entry.type === "open"),
    ) ??
    view.days[0];
  return day?.day ?? null;
}

type Dot = "filled" | "open" | "active" | "ticket";

/** A folded day in one line: a dot per slot in order, and a bar per ticket. */
export function dayDots(day: PlanDay, focusSlotId: string | null): Dot[] {
  return day.entries.flatMap((entry): Dot[] =>
    entry.type === "place"
      ? ["filled"]
      : entry.type === "open"
        ? [entry.slotId === focusSlotId ? "active" : "open"]
        : entry.type === "commitment" && entry.commitmentKind === "TRANSPORT"
          ? ["ticket"]
          : [],
  );
}

const dotLook: Record<Dot, string> = {
  filled: "size-2 rounded-full bg-ink",
  open: "size-2 rounded-full shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.3)]",
  active: "size-2 rounded-full bg-terracotta",
  ticket:
    "h-2 w-[13px] rounded-photo shadow-[inset_0_0_0_1.5px_var(--color-terracotta)]",
};

const hours = (minutes: number) =>
  minutes < 90
    ? `${minutes} min`
    : `${Math.round((minutes / 60) * 2) / 2} h`.replace(".5", "½");

/** A length that is known, or a stretch of free time, to the minute: "1 h 15 min". */
const span = (minutes: number) =>
  [
    minutes >= 60 && `${Math.floor(minutes / 60)} h`,
    minutes % 60 > 0 && `${minutes % 60} min`,
  ]
    .filter(Boolean)
    .join(" ");

/**
 * What picking a card means for its day, as its preview in the slot says
 * it (M2): when it ends, the free time before the next thing decided, and
 * the way there. Only what is known is said.
 */
export function previewNote(
  kind: SlotEntry["kind"],
  preview: PickPreview,
  from: string | null,
): string {
  const until = `${slotWord[kind]} until ${preview.end}`;
  const free = preview.free
    ? `, then ${span(preview.free.minutes)} free before ${preview.free.before}`
    : "";
  const leg = preview.travel
    ? ` About ${preview.travel.minutes} min ${meansPhrase[preview.travel.means]}${from ? ` from ${from}` : ""}.`
    : "";
  return `${until}${free}.${leg}`;
}

/** The note with the day and the start before it, for where the itinerary isn't in sight. */
export const dayNote = (
  day: number,
  kind: SlotEntry["kind"],
  preview: PickPreview,
  from: string | null,
): string =>
  `Day ${day}, ${preview.start}. ${previewNote(kind, preview, from)}`;

/** "19:00" and 75 minutes give "20:15". A day's clock stops at 23:59, as the plan's own does. */
function clockAfter(start: string, minutes: number): string {
  const [hour, minute] = start.split(":").map(Number);
  const end = Math.min(hour * 60 + minute + minutes, 23 * 60 + 59);
  return [Math.floor(end / 60), end % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

/** Where the way to row `at` starts: the stop before it, or the stay. Null when it has no name here. */
function stopBefore(
  entries: PlanDay["entries"],
  at: number,
  chosen: Record<string, CardDto>,
): string | null {
  const before = entries
    .slice(0, at)
    .findLast(
      ({ type }) =>
        type !== "open" && type !== "wander" && type !== "allowance",
    );
  if (!before || before.type === "breakfast-at-stay") return "where you stay";
  if (before.type === "place") return chosen[before.placeId]?.name ?? null;
  return before.type === "commitment"
    ? (before.window?.name ?? before.title)
    : null;
}

/** Where a place sits in the plan, one sentence group for each slot that holds it (TB-CRD-04). */
export function inDay(
  view: PlanView,
  chosen: Record<string, CardDto>,
  placeId: string,
): string | null {
  const notes = view.days.flatMap(({ day, entries }) =>
    entries.flatMap((entry, at) => {
      if (entry.type !== "place" || entry.placeId !== placeId) return [];
      const from = stopBefore(entries, at, chosen);
      const preview = {
        start: entry.start,
        end: clockAfter(entry.start, entry.minutes),
        free: null,
        travel: from ? entry.travelIn : null,
      };
      return [dayNote(day, entry.kind, preview, from)];
    }),
  );
  return notes.join(" ") || null;
}

// An allowance is a planner's round figure, so a whole hour reads "1 h", not "60 min".
const allowed = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} h` : hours(minutes);

/**
 * The live itinerary (PRD 9.1): one section per day, with scheduled places,
 * travel between them, time to wander, booked items as ticket stubs, open
 * slots and travel between cities.
 */
export function PlanItinerary({
  view,
  chosen,
  focusSlotId,
  preview = null,
  landed = null,
  readOnly,
  spread = false,
  onFocus,
  onMove,
  onRemove,
  onLook,
  onMinutes,
  onTransfer,
}: {
  view: PlanView;
  chosen: Record<string, CardDto>;
  focusSlotId: string | null;
  /** A card pointed at or focused, shown in its slot before it is picked (M2). */
  preview?: {
    slotId: string;
    name: string;
    start: string;
    note: string;
  } | null;
  /** The slot a pick has just landed in: its row fills and is stamped (M1, M2). */
  landed?: { slotId: string } | null;
  readOnly: boolean;
  /** A finished plan: every day open on a sheet of its own. */
  spread?: boolean;
  onFocus: (slotId: string) => void;
  onMove: (fromSlotId: string, toSlotId: string) => void;
  onRemove: (slotId: string) => void;
  onLook: (placeId: string) => void;
  onMinutes: (slotId: string, minutes: number | null) => void;
  onTransfer: (day: number, start: string) => void;
}) {
  const current = currentDay(view, focusSlotId);
  const cities = new Set(
    view.days.flatMap((day) => day.entries.map((entry) => entry.city)),
  );
  // A row's distance to the one above; a day's own sheet sets them closer.
  const apart = spread ? "" : "mt-2.5 first:mt-0";
  return (
    <div data-qa="live-itinerary" className="space-y-4">
      {view.unplaced.length > 0 && (
        <div className="rounded-photo border-[1.5px] border-dashed border-stamp/50 px-4 py-3">
          <p className="font-sans text-[13px] font-medium text-stamp">
            Still to fit in
          </p>
          <ul className="mt-1 space-y-1 text-[15px]">
            {view.unplaced.map((item) => (
              <DecidedRow
                key={item.commitmentId}
                commitmentId={item.commitmentId}
              >
                <span className="[overflow-wrap:anywhere]">{item.title}</span>
                <span className="block font-sans text-[13px] text-muted">
                  {item.reason}
                </span>
              </DecidedRow>
            ))}
          </ul>
        </div>
      )}
      <div
        className={
          spread
            ? "grid gap-3.5 min-[701px]:grid-cols-2 min-[701px]:gap-5 lg:grid-cols-1 xl:grid-cols-2"
            : "divide-y divide-ink/12"
        }
      >
        {view.days.map((day, at) => {
          // `travel`: the way to a row and the area it is in, which a day's own sheet folds away.
          const row = (entry: PlanEntry, index: number, travel: boolean) => {
            if (entry.type === "commitment") {
              return (
                <DecidedRow
                  key={`c-${entry.commitmentId}`}
                  commitmentId={entry.commitmentId}
                  date={day.date}
                  assumed={entry.assumed !== undefined}
                  className={
                    spread ? "my-2" : entry.travelIn ? "" : "mt-2.5 first:mt-0"
                  }
                >
                  {travel && entry.travelIn && (
                    <TravelLine leg={entry.travelIn} spread={spread} />
                  )}
                  {entry.window ? (
                    <WindowRow
                      time={entry.start ?? "—"}
                      window={entry.window}
                      {...windowWords(
                        {
                          kind: entry.commitmentKind,
                          title: entry.window.name,
                        },
                        entry.window,
                      )}
                    />
                  ) : (
                    <TicketStub
                      small={spread}
                      reservation={entry.commitmentKind === "RESERVATION"}
                      time={entry.start ?? "—"}
                      title={entry.title}
                      note={
                        entry.ticket && entry.start
                          ? [
                              `Leaves ${entry.start} ${entry.ticket.from} time`,
                              entry.ticket.arrives &&
                                `arrives ${entry.ticket.arrivesOn ? `${shortDayLabel(entry.ticket.arrivesOn)} ` : ""}${entry.ticket.arrives} ${entry.ticket.to} time`,
                              entry.minutes
                                ? span(entry.minutes)
                                : "length unknown",
                            ]
                              .filter(Boolean)
                              .join(", ")
                          : [
                              kindWord[entry.commitmentKind],
                              entry.start
                                ? entry.minutes
                                  ? span(entry.minutes)
                                  : null
                                : "time to be set, I plan around it",
                            ]
                              .filter(Boolean)
                              .join(", ")
                      }
                    />
                  )}
                  {entry.assumed && (
                    <AssumedCityLine
                      {...entry.assumed}
                      commitmentId={entry.commitmentId}
                      ticket={entry.commitmentKind === "TRANSPORT"}
                      readOnly={readOnly}
                    />
                  )}
                  {entry.backADay && (
                    <BackADay
                      {...entry.backADay}
                      again={view.days
                        .slice(at + 1)
                        .map(({ date }) => date)
                        .filter(
                          (date) =>
                            date <= entry.backADay!.left &&
                            view.days
                              .slice(0, at + 1)
                              .some((lived) => lived.date === date),
                        )}
                    />
                  )}
                  {entry.ticket &&
                    !entry.ticket.arrivesOn &&
                    entry.ticket.arrives &&
                    entry.start &&
                    entry.ticket.arrives < entry.start && (
                      <EarlierClock lands={entry.ticket.arrives} />
                    )}
                </DecidedRow>
              );
            }
            if (entry.type === "transfer") {
              return (
                <li key={`t-${index}`} className={apart}>
                  <ItineraryRow
                    time={entry.start}
                    title={`Travel from ${entry.from} to ${entry.to}, about ${hours(entry.minutes)}, assumed, not booked${entry.arriveLocal ? `. You arrive about ${entry.arriveLocal}, ${entry.to} time` : ""}`}
                    variant="wander"
                    spread={spread}
                  >
                    {!readOnly && (
                      <form
                        className="flex basis-full flex-wrap items-center gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const start = String(
                            new FormData(event.currentTarget).get("start"),
                          );
                          if (start) onTransfer(day.day, start);
                        }}
                      >
                        <label className="font-sans text-[13px] text-muted">
                          Leave at{" "}
                          <input
                            name="start"
                            type="time"
                            defaultValue={entry.start}
                            className={`${field} ml-1`}
                          />
                        </label>
                        <button type="submit" className={quiet}>
                          Set
                        </button>
                      </form>
                    )}
                  </ItineraryRow>
                </li>
              );
            }
            if (entry.type === "breakfast-at-stay") {
              return (
                <li key={`b-${index}`} className={apart}>
                  <ItineraryRow
                    time={entry.start}
                    title="Breakfast where you stay"
                    variant="wander"
                    spread={spread}
                  />
                </li>
              );
            }
            if (entry.type === "allowance") {
              const place = placeWordFor(entry.mode);
              const long = allowed(entry.minutes);
              return (
                <li key={`a-${index}`} className={apart}>
                  <ItineraryRow
                    time={entry.start}
                    title={
                      place === null
                        ? entry.way === "from"
                          ? `After you arrive, about ${long} allowed`
                          : `Before you leave, ${long} allowed, from ${entry.start}`
                        : entry.way === "from"
                          ? `From the ${place}, about ${long} allowed`
                          : `To the ${place} and check-in, ${long} allowed, from ${entry.start}`
                    }
                    variant="wander"
                    spread={spread}
                  >
                    <p className="basis-full font-sans text-[13px] leading-6 text-muted">
                      {place === null
                        ? "Check the transfer time for this journey"
                        : `Check the transfer time for your ${place}`}
                    </p>
                  </ItineraryRow>
                </li>
              );
            }
            if (entry.type === "return") {
              return (
                <li key={`r-${index}`} className={apart}>
                  <ItineraryRow
                    time={entry.start}
                    title={`Back to ${entry.stay}, ${meansWord[entry.travel.means]}, about ${entry.travel.minutes} min (estimate)`}
                    variant="wander"
                    spread={spread}
                  />
                </li>
              );
            }
            if (entry.type === "wander") {
              return (
                <li key={`w-${index}`} className={apart}>
                  <ItineraryRow
                    time={entry.start}
                    title={`Time to wander${travel && entry.area ? ` around ${entry.area}` : ""}, ${hours(entry.minutes)}`}
                    variant="wander"
                    spread={spread}
                  />
                </li>
              );
            }

            const active = focusSlotId === entry.slotId;
            const justLanded =
              entry.type === "place" && landed?.slotId === entry.slotId;
            const card =
              entry.type === "place" ? chosen[entry.placeId] : undefined;
            const note =
              entry.type === "place"
                ? `${card ? `${kindLabel(card.kind)}, ` : ""}${hours(entry.minutes)}${entry.minutesEstimated ? " (estimate)" : ""}`
                : "";
            // How it stands against the traveller's rules comes last; Details says why.
            const flag =
              entry.type === "place"
                ? [
                    ...entry.flags.flatMap(({ message, fix }) => [
                      message,
                      fix,
                    ]),
                    limitWords(card),
                  ]
                    .filter(Boolean)
                    .join(" ") || null
                : null;
            const tools = entry.type === "place" && (
              <RowTools name={card?.name ?? "this place"}>
                <button
                  type="button"
                  className={quiet}
                  aria-label={`Details for ${card?.name}`}
                  onClick={() => onLook(entry.placeId)}
                >
                  Details
                </button>
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      className={quiet}
                      aria-label={`Swap ${card?.name}`}
                      aria-pressed={active}
                      onClick={() => onFocus(entry.slotId)}
                    >
                      {active ? "Choosing a swap" : "Swap"}
                    </button>
                    <MoveMenu
                      label={`Move ${card?.name} to…`}
                      placeholder="Move to…"
                      action="Move"
                      actionLabel={`Move ${card?.name} to the chosen slot`}
                      options={slotOptions(view, entry.slotId)}
                      onChoose={(to) => onMove(entry.slotId, to)}
                    />
                    <MoveMenu
                      label={`Visit length for ${card?.name}`}
                      placeholder="Length…"
                      action="Set"
                      actionLabel={`Set the visit length for ${card?.name}`}
                      options={[
                        { value: "0", label: "Usual length" },
                        ...[30, 45, 60, 90, 120, 180, 240].map((m) => ({
                          value: String(m),
                          label: hours(m),
                        })),
                      ]}
                      onChoose={(value) =>
                        onMinutes(
                          entry.slotId,
                          value === "0" ? null : Number(value),
                        )
                      }
                    />
                    <button
                      type="button"
                      className={quiet}
                      aria-label={`Remove ${card?.name}`}
                      onClick={() => onRemove(entry.slotId)}
                    >
                      Remove
                    </button>
                  </>
                )}
              </RowTools>
            );
            return (
              <li
                key={entry.slotId}
                data-slot={entry.slotId}
                data-entry={entry.type}
                className={`relative ${
                  spread
                    ? entry.type === "open"
                      ? "my-2"
                      : travel && entry.type === "place" && entry.travelIn
                        ? ""
                        : "border-ink/10 [[data-entry=place]+&]:border-t"
                    : entry.type === "place" && entry.travelIn
                      ? ""
                      : "mt-2.5 first:mt-0"
                } ${justLanded ? "pick-landed" : ""}`}
                draggable={entry.type === "place" && !readOnly}
                onDragStart={(event) =>
                  event.dataTransfer.setData("text/plain", entry.slotId)
                }
                onDragOver={(event) => !readOnly && event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = event.dataTransfer.getData("text/plain");
                  if (from && from !== entry.slotId) {
                    onMove(from, entry.slotId);
                  }
                }}
              >
                {travel && entry.type === "place" && entry.travelIn && (
                  <TravelLine
                    leg={entry.travelIn}
                    spread={spread}
                    className={justLanded ? "leg-unfold" : ""}
                  />
                )}
                {justLanded && (
                  <span
                    aria-hidden
                    data-qa="picked-stamp"
                    className="pick-stamp"
                  >
                    Picked
                    <br />
                    {shortDayLabel(day.date)}
                    <br />
                    {entry.start}
                  </span>
                )}
                {preview?.slotId === entry.slotId ? (
                  <div
                    data-qa="pick-preview"
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-photo border-[1.5px] border-dashed border-terracotta bg-terracotta/5 py-3 pr-4 pl-4 text-terracotta-deep"
                  >
                    <span className="w-[3.1rem] shrink-0 font-mono text-[13px] font-medium tabular-nums">
                      {preview.start}
                    </span>
                    <span className="min-w-0 flex-1 font-serif text-[17px] leading-snug italic [overflow-wrap:anywhere]">
                      {preview.name}
                    </span>
                    <span className="rounded-full border border-terracotta/30 px-2 py-px font-mono text-[11px] font-medium tracking-[0.14em] uppercase">
                      Preview
                    </span>
                    <span className="basis-full pl-[calc(3.1rem+12px)] font-sans text-[13px]">
                      {preview.note}
                    </span>
                  </div>
                ) : entry.type === "place" ? (
                  spread ? (
                    <PlaceRow
                      time={entry.start}
                      title={card?.name ?? "A place"}
                      kind={card ? kindLabel(card.kind) : null}
                      note={note}
                      flag={flag}
                    >
                      {tools}
                    </PlaceRow>
                  ) : (
                    <ItineraryRow
                      time={entry.start}
                      title={card?.name ?? "A place"}
                      variant="item"
                      flag={flag}
                    >
                      {tools}
                      <span className="basis-full pl-[calc(3.1rem+12px)] font-sans text-[13px] text-muted">
                        {note}
                      </span>
                    </ItineraryRow>
                  )
                ) : (
                  <ItineraryRow
                    time={entry.start}
                    title={slotWord[entry.kind]}
                    variant="open"
                    spread={spread}
                    active={active}
                  >
                    {!active && !readOnly && (
                      <button
                        type="button"
                        className={quiet}
                        aria-label={`Choose ${slotLabel(day.day, entry)}`}
                        onClick={() => onFocus(entry.slotId)}
                      >
                        Choose
                      </button>
                    )}
                  </ItineraryRow>
                )}
              </li>
            );
          };
          const twin = cityOfTwin(view, day);
          const label = `Day ${day.day}, ${dayLabel(day.date)}${twin ? `, ${twin}` : ""}`;
          const again = view.days
            .slice(0, at)
            .some(({ date }) => date === day.date) && (
            <>
              {" "}
              <span className="inline-block font-sans text-[13px] font-normal tracking-normal text-terracotta-deep">
                second {weekdayName(day.date)}
              </span>
            </>
          );
          const rows = (travel: boolean) => (
            <>
              {day.aboard ? (
                <p className="py-1 pl-0.5 font-serif text-[15px] leading-snug text-muted italic [overflow-wrap:anywhere]">
                  {`On the way${day.aboard.to ? ` to ${day.aboard.to}` : ""}, ${day.aboard.flight ? "landing" : "arriving"} ${longDayLabel(day.aboard.lands)}`}
                </p>
              ) : (
                <DayRows
                  day={day}
                  row={(entry, index) => row(entry, index, travel)}
                />
              )}
              {day.stayNote && (
                <p className="mt-3 font-sans text-[13px] leading-6 text-muted">
                  {day.stayNote}
                </p>
              )}
              {day.returnNote && (
                <p className="mt-3 font-sans text-[13px] leading-6 text-muted">
                  {day.returnNote}
                </p>
              )}
            </>
          );
          if (spread) {
            const here = new Set(day.entries.map((entry) => entry.city));
            return (
              <DaySheet
                key={day.day}
                day={day}
                label={label}
                // A day that changes city names both above their own rows.
                city={
                  twin ?? (cities.size > 1 && here.size < 2 ? day.city : null)
                }
                again={again}
                hasTravel={day.entries.some(
                  (entry) =>
                    ("travelIn" in entry && Boolean(entry.travelIn)) ||
                    (entry.type === "wander" && Boolean(entry.area)),
                )}
              >
                {rows}
              </DaySheet>
            );
          }
          const dots = dayDots(day, focusSlotId);
          const open = dots.filter((dot) => dot === "open" || dot === "active");
          // The day being chosen is open, and so is a day a pick is landing in.
          const unfolded =
            day.day === current ||
            day.entries.some(
              (entry) => isSlot(entry) && entry.slotId === landed?.slotId,
            );
          return (
            <section key={day.day} aria-label={label}>
              {/* Every other day folds to one line; its rows stay in the page. */}
              <details open={unfolded} className="group/day">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <h3 className="min-w-0 flex-1 font-sans text-[15px] font-semibold [font-size-adjust:none]">
                    Day {day.day}{" "}
                    <span className="ml-1.5 font-normal text-muted max-[701px]:ml-0 max-[701px]:block max-[701px]:text-[13px]">
                      {longDayLabel(day.date)}
                      {twin && `, ${twin}`}
                    </span>
                    {again}
                  </h3>
                  <span
                    aria-hidden
                    className="flex flex-wrap items-center justify-end gap-1 group-open/day:hidden"
                  >
                    {dots.map((dot, index) => (
                      <i key={index} className={`block ${dotLook[dot]}`} />
                    ))}
                  </span>
                  <span className="min-w-[52px] text-right font-sans text-[13px] group-open/day:hidden">
                    {open.length > 0
                      ? `${open.length} open`
                      : dots.includes("filled")
                        ? "all chosen"
                        : ""}
                  </span>
                  <span className="hidden group-open/day:inline-block">
                    <DayStamp city={day.city} day={day.day} />
                  </span>
                  <span
                    aria-hidden
                    className="font-sans text-[15px] text-muted group-open/day:rotate-90 motion-safe:transition-transform motion-safe:duration-200"
                  >
                    ›
                  </span>
                </summary>
                <div className="pt-1.5 pb-5">{rows(true)}</div>
              </details>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Whether a row belongs to the journey between cities, not to either city. */
const isJourney = (entry: PlanEntry) =>
  entry.type === "allowance" ||
  entry.type === "transfer" ||
  (entry.type === "commitment" && entry.commitmentKind === "TRANSPORT");

/**
 * A day's rows. On a day that changes city they sit in one group per city,
 * with the tickets and the time allowed around them between the groups
 * (TB-ITN-25). Any other day is one plain list.
 */
function DayRows({
  day,
  row,
}: {
  day: PlanDay;
  row: (entry: PlanEntry, index: number) => ReactNode;
}) {
  if (new Set(day.entries.map((entry) => entry.city)).size < 2) {
    return <ol>{day.entries.map(row)}</ol>;
  }
  const blocks: { journey: boolean; city: string; at: number[] }[] = [];
  day.entries.forEach((entry, index) => {
    const journey = isJourney(entry);
    const last = blocks.at(-1);
    if (
      last &&
      last.journey === journey &&
      (journey || last.city === entry.city)
    ) {
      last.at.push(index);
    } else {
      blocks.push({ journey, city: entry.city, at: [index] });
    }
  });
  return (
    <div className="space-y-3.5">
      {blocks.map((block) => {
        const rows = (
          <ol>{block.at.map((index) => row(day.entries[index], index))}</ol>
        );
        if (!block.journey) {
          return (
            <div
              key={block.at[0]}
              data-qa="city-group"
              className="ml-0.5 border-l-[3px] border-terracotta pl-3"
            >
              <h4 className="mb-2 font-serif text-[19px] leading-tight tracking-serif">
                {block.city}
              </h4>
              {rows}
            </div>
          );
        }
        const from = day.entries[block.at[0]].city;
        const to = day.entries[block.at[block.at.length - 1]].city;
        return (
          <div
            key={block.at[0]}
            data-qa="journey-strip"
            className="ml-0.5 rounded-photo bg-tint p-3"
          >
            {from !== to && (
              <p className="mb-2.5 flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.12em] text-terracotta-deep uppercase">
                {from}
                <i
                  aria-hidden
                  className="flex-1 border-t-[1.5px] border-dashed border-terracotta opacity-60"
                />
                {to}
              </p>
            )}
            {rows}
          </div>
        );
      })}
    </div>
  );
}
