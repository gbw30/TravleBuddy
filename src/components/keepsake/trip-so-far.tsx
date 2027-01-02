import { Fragment, type ReactNode } from "react";

import {
  NEW_TRIP_TITLE,
  type CommitmentDto,
  type TripFacts,
} from "@/features/trips/contracts";

import { Stamp } from "./day-stamp";
import { dayLabel } from "./format";
import { headlineCard } from "./styles";
import { TicketStub } from "./ticket-stub";
import {
  budgetWords,
  cityNights,
  nightWords,
  openFacts,
  StillOpen,
  whenWords,
  whoWords,
} from "./trip-papers";

/** A trip still under the default name goes by its cities. */
export function tripName(title: string, cities: TripFacts["cities"]): string {
  if (title !== NEW_TRIP_TITLE || cities.length === 0) return title;
  const names = cities.map(({ city }) => city.name);
  // Worded as a trip started with its cities is named.
  return `Trip to ${new Intl.ListFormat("en-GB").format(names)}`;
}

/**
 * The card with the trip's name, lying over the photograph. It is never so
 * short that what follows runs up into the photograph. With a luggage tag hung
 * beside it, a narrow window makes it leave the tag room.
 */
export function NameCard({
  hung = false,
  mark,
  children,
}: {
  hung?: boolean;
  /** A postmark over the card's corner, where there is room beside it. */
  mark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`${headlineCard} -mt-[126px] px-[22px] pt-3.5 pb-[13px] max-[701px]:-mx-2.5 max-[701px]:-mt-[76px] max-[701px]:px-3 max-[701px]:pt-[5px] max-[701px]:pb-[9px] max-[341px]:pb-1.5 flex min-h-[84px] flex-col justify-center min-[701px]:min-h-[100px] ${hung ? "min-[701px]:max-w-[min(700px,calc(100%-240px))]" : "min-[701px]:max-w-[700px]"}`}
    >
      {children}
      {mark && (
        <div className="absolute -right-[78px] -bottom-10 hidden lg:block">
          {mark}
        </div>
      )}
    </div>
  );
}

/**
 * The right column before any day exists (1B): the tickets, the cities and
 * what is known so far. It becomes the itinerary once the days can be laid out.
 */
export function TripSoFar({
  facts,
  commitments,
  asking,
}: {
  facts: TripFacts;
  commitments: CommitmentDto[];
  /** The topic the agent is asking about now, if any. */
  asking: string | null;
}) {
  const tickets = commitments
    .filter((item) => item.kind === "TRANSPORT")
    .sort((a, b) =>
      `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`),
    );
  const nights = cityNights(facts, commitments);
  const rows: [string, string, string | null][] = [
    ["when", "When", whenWords(facts, commitments)],
    ["who", "Who", whoWords(facts)],
    ["budget", "Budget", budgetWords(facts)],
    ["purpose", "For", facts.purpose],
  ];

  const known = rows.filter(([topic, , value]) => value || topic === asking);
  // What the agent asks about now has a row of its own.
  const askingWords: Record<string, string> = {
    purpose: "what the trip is for",
  };
  const missing = openFacts(facts).filter(
    (fact) => fact !== (askingWords[asking ?? ""] ?? asking),
  );

  return (
    <div data-qa="trip-so-far" className="grid gap-4">
      {tickets.map((ticket) => (
        <TicketStub
          key={ticket.id}
          time={ticket.startTime ?? "—"}
          title={ticket.title}
          note={[
            ticket.date && dayLabel(ticket.date).slice(0, -5),
            ticket.endTime && `arrives ${ticket.endTime}`,
          ]
            .filter(Boolean)
            .join(", ")}
        />
      ))}
      {facts.cities.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-1 gap-y-3 font-mono text-[11px] font-medium tracking-[0.12em] text-muted uppercase">
          {facts.cities.map(({ city }, index) => (
            <Fragment key={index}>
              {index > 0 && (
                <i
                  aria-hidden
                  className="min-w-4 flex-1 border-t-[1.5px] border-dashed border-terracotta opacity-60"
                />
              )}
              <Stamp label={city.name.toUpperCase()} spoken={city.name} />
              <span>
                {nights[index] ? nightWords(nights[index]) : "nights open"}
              </span>
            </Fragment>
          ))}
        </p>
      )}
      {known.length > 0 && (
        <dl className="font-sans text-[15px]">
          {known.map(([topic, label, value]) => (
            <div
              key={topic}
              className="flex items-baseline gap-2.5 border-t border-ink/12 py-2"
            >
              <dt className="w-[70px] shrink-0 text-[13px] text-muted">
                {label}
              </dt>
              <dd className={value ? "" : "font-medium"}>
                {value ?? "Asking now"}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <StillOpen facts={missing} />
    </div>
  );
}
