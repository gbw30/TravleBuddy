import { nightsOf } from "@/features/itinerary/contracts";
import type { CommitmentDto, TripFacts } from "@/features/trips/contracts";

import { dateRange, longDayLabel, nightsBetween } from "./format";
import { LuggageTag } from "./luggage-tag";
import { openPaper, quiet } from "./styles";
import { inWords, TicketStub } from "./ticket-stub";

// The brief's draft is half-typed: a count is NaN or negative for a moment, and a
// year such as 0202 or 20270 (which Intl throws on) passes through a date input.
const entered = (n: number | null): n is number =>
  Number.isInteger(n) && n! > 0;
const usable = (date: string | null): date is string =>
  /^2\d{3}-\d{2}-\d{2}$/.test(date ?? "") && !Number.isNaN(Date.parse(date!));
const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const list = (items: string[]) => new Intl.ListFormat("en-GB").format(items);

/** "3 nights" */
export const nightWords = (nights: number) => count(nights, "night");

/**
 * The nights slept in each city, as far as they are known. A trip to one city
 * spends all its nights there, whatever that city says of its own. Without the
 * trip's commitments a flight back over the date line can't be counted.
 */
export function cityNights(
  facts: TripFacts,
  commitments: CommitmentDto[] = [],
): (number | null)[] {
  const slept = nightsOf(facts, commitments);
  if (slept.twice.length > 0) return slept.cities;
  const { cities, startDate, endDate, lengthNights } = facts;
  const own = cities.map(({ nights }) => (entered(nights) ? nights : null));
  if (cities.length !== 1) return own;
  if (usable(startDate) && usable(endDate)) {
    const nights = nightsBetween(startDate, endDate);
    return [nights > 0 ? nights : null];
  }
  return [entered(lengthNights) ? lengthNights : own[0]!];
}

/** When the trip is: its dates, or else the rough length and month. Null when neither is known. */
export function whenWords(
  facts: TripFacts,
  commitments: CommitmentDto[] = [],
): string | null {
  const { startDate: start, endDate: end, timeOfYear } = facts;
  const slept = nightsOf(facts, commitments);
  const length = entered(facts.lengthNights)
    ? facts.lengthNights
    : facts.cities.length === 1
      ? cityNights(facts)[0]!
      : null;
  if (usable(start)) {
    const last = usable(end) && end >= start ? end : null;
    const nights =
      slept.twice.length > 0
        ? slept.total
        : last
          ? nightsBetween(start, last)
          : length;
    return [dateRange(start, last), nights && nightWords(nights)]
      .filter(Boolean)
      .join(", ");
  }
  const month =
    entered(timeOfYear) && timeOfYear <= 12
      ? new Intl.DateTimeFormat("en-GB", {
          month: "long",
          timeZone: "UTC",
        }).format(Date.UTC(2000, timeOfYear - 1))
      : null;
  if (length) return `${nightWords(length)}${month ? ` in ${month}` : ""}`;
  return month && `In ${month}`;
}

/** "2 adults and 1 child", or null while that isn't known. */
export function whoWords({ adults, children }: TripFacts): string | null {
  const who = [
    entered(adults) && count(adults, "adult"),
    entered(children) && count(children, "child", "children"),
  ].filter((part) => part !== false);
  return who.length > 0 ? list(who) : null;
}

const BASIS_WORDS = { DAY: "a day", TRIP: "for the trip" } as const;

/** "300,000 JPY for the trip", or null without an amount. */
export const budgetWords = (facts: TripFacts): string | null =>
  facts.budgetAmount === null
    ? null
    : [
        facts.budgetAmount.toLocaleString("en-GB"),
        facts.budgetCurrency,
        facts.budgetBasis && BASIS_WORDS[facts.budgetBasis],
      ]
        .filter(Boolean)
        .join(" ");

/**
 * All that is known of an archived trip, in sentences: it has no Trip facts to
 * open. Its dates stand under its name.
 */
export function factSentences(
  facts: TripFacts,
  pace: string | null,
  commitments: CommitmentDto[] = [],
): string {
  const nights = cityNights(facts, commitments);
  const stays = facts.cities.map(({ city }, at) =>
    [city.name, nights[at] && nightWords(nights[at])].filter(Boolean).join(" "),
  );
  const who = whoWords(facts);
  const budget = budgetWords(facts);
  const open = openFacts(facts);
  return [
    stays.length > 0 && list(stays),
    !facts.startDate && whenWords(facts),
    who && `For ${who}`,
    budget && `Budget: ${budget}`,
    facts.purpose && `What it is for: ${facts.purpose}`,
    pace && `Pace: ${pace}`,
    open.length > 0 && `Left open: ${open.join(", ")}`,
  ]
    .filter(Boolean)
    .map((words) => `${words}.`)
    .join(" ");
}

/** What the traveller hasn't said yet, as the words of "Still open: …". */
export function openFacts(facts: TripFacts): string[] {
  return [
    facts.cities.length === 0 && "where to",
    // A length alone doesn't say when.
    !usable(facts.startDate) && !entered(facts.timeOfYear) && "when",
    !entered(facts.adults) && "who",
    !entered(Math.ceil(facts.budgetAmount ?? 0)) && "budget",
    !facts.purpose && "what the trip is for",
  ].filter((part) => part !== false);
}

/** What is still open, in a dashed box: nothing there yet, and nothing wrong with that. */
export function StillOpen({ facts }: { facts: string[] }) {
  return (
    facts.length > 0 && (
      <p className={`${openPaper} text-pretty`}>
        Still open: {facts.join(", ")}.
      </p>
    )
  );
}

const SHOWN_CITIES = 3;
const SHOWN_BOOKINGS = 5;

/**
 * The trip so far, as papers beside the brief: the city on a tag that hangs
 * from the photograph above, what is decided as tickets, and what is open
 * in dashes. With `onEdit` they are the review's first two parts, and each leads
 * to its step.
 */
export function TripPapers({
  facts,
  commitments,
  tickets = commitments,
  onEdit,
  className = "",
}: {
  facts: TripFacts;
  /** Left out where the same tickets already stand in the form. */
  commitments?: CommitmentDto[];
  /** What the nights are counted with, also where no ticket is shown. */
  tickets?: CommitmentDto[];
  /** Opens a step of the brief, counted from 0. */
  onEdit?: (step: 0 | 1) => void;
  className?: string;
}) {
  const names = facts.cities.map(({ city }) => city.name);
  const when = whenWords(facts, tickets);
  const who = whoWords(facts);
  const blank = names.length === 0;
  const title = blank
    ? "Where to?"
    : names.length > SHOWN_CITIES
      ? `${names[0]} and ${names.length - 1} more`
      : list(names);
  const nights = cityNights(facts, tickets);
  // One city: its nights stand with the dates.
  const stays =
    names.length > SHOWN_CITIES || (names.length > 1 && nights.some(Boolean))
      ? list(
          names.map((name, at) =>
            nights[at] ? `${name} ${nightWords(nights[at])}` : name,
          ),
        )
      : null;
  const edit = (step: 0 | 1, what: string) =>
    onEdit && (
      <p>
        <button type="button" className={quiet} onClick={() => onEdit(step)}>
          Edit<span className="sr-only"> {what}</span>
        </button>
      </p>
    );
  // Those with a day and a time first, in their order.
  const booked = [...(commitments ?? [])].sort((a, b) =>
    `${a.date ?? "9"}${a.startTime ?? "9"}`.localeCompare(
      `${b.date ?? "9"}${b.startTime ?? "9"}`,
    ),
  );
  const more = booked.length - SHOWN_BOOKINGS;

  return (
    <aside
      data-qa="trip-papers"
      aria-label="The trip so far"
      className={`grid content-start gap-3.5 lg:gap-[22px] ${className}`}
    >
      {/* Cut at its top edge, so the string starts where the photograph ends. */}
      <div className="lg:pt-[46px] lg:[clip-path:inset(0_-60px_-60px)]">
        <LuggageTag
          title={title}
          size="trip"
          blank={blank}
          className="lg:mx-auto lg:-rotate-2"
        >
          <p>{when ?? (blank ? "No city or dates yet" : "No dates yet")}</p>
          {stays && <p>{stays}</p>}
          {who && <p>{who}</p>}
          {edit(0, "Where and when")}
        </LuggageTag>
      </div>
      {commitments && (
        <div className="grid gap-3.5">
          {booked.slice(0, SHOWN_BOOKINGS).map((item) => {
            const note = [
              item.kind === "RESERVATION" && "Reservation",
              item.date ? longDayLabel(item.date, true) : "Date to be set",
              item.kind === "TRANSPORT" &&
                item.endTime &&
                `arrives ${item.endTime}`,
            ]
              .filter(Boolean)
              .join(", ");
            // A time that is only a window, or none at all, is no ticket.
            return item.startTime && !item.timeShape ? (
              <TicketStub
                key={item.id}
                time={item.startTime}
                title={item.title}
                note={note}
                reservation={item.kind === "RESERVATION"}
              />
            ) : (
              <div key={item.id} className={openPaper}>
                <span className="block [overflow-wrap:anywhere]">
                  {inWords(item.title)}
                </span>
                <span className="block text-[13px] text-muted">{note}</span>
              </div>
            );
          })}
          {more > 0 && (
            <p className="text-[15px]">And {more} more, already decided.</p>
          )}
          {booked.length === 0 && (
            <p className={openPaper}>Nothing is booked yet.</p>
          )}
          {edit(1, "Already decided")}
        </div>
      )}
      {!onEdit && <StillOpen facts={openFacts(facts)} />}
    </aside>
  );
}
