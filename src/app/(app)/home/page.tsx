import type { Metadata } from "next";
import Link from "next/link";

import { CityCover, coverFor } from "@/components/keepsake/city-cover";
import { Stamp } from "@/components/keepsake/day-stamp";
import { dateRange, dayLabel } from "@/components/keepsake/format";
import { PhotoCredits } from "@/components/keepsake/photo-credit";
import {
  buttonLarge,
  cardTitle,
  eyebrow,
  pageTitle,
  quiet,
  quietLarge,
  sectionTitle,
} from "@/components/keepsake/styles";
import { TicketStub } from "@/components/keepsake/ticket-stub";
import { TripCardActions } from "@/components/keepsake/trip-card-actions";
import { getTrip, listTrips } from "@/features/trips";
import {
  NEW_TRIP_TITLE,
  type MissingFact,
  type TripSummary,
} from "@/features/trips/contracts";
import { requireUser } from "@/lib/authorization";

export const metadata: Metadata = { title: "Home" };

const stateLabel = { planning: "Planning", upcoming: "Upcoming", past: "Past" };
const factWord: Record<MissingFact, string> = {
  where: "where you are going",
  when: "when",
  who: "who is travelling",
  budget: "the budget",
};
const numberWord = ["no", "one", "two", "three", "four"];
const list = new Intl.ListFormat("en", { type: "conjunction" });

const placeOf = (trip: TripSummary) => trip.cities[0] ?? trip.title;
/** The default title is not a name: a known city says more. */
const nameOf = (trip: TripSummary) =>
  trip.title === NEW_TRIP_TITLE
    ? (trip.cities[0] ?? "Unnamed trip")
    : trip.title;

/** The headline's closing words, by how far along the trip is; the second part is the accent. */
function headline(trip: TripSummary): [lead: string, accent: string] {
  if (trip.state === "upcoming") return ["is", "coming up."];
  if (trip.state === "past") return ["is one", "to remember."];
  const open = trip.missingFacts.length;
  if (open === 0) return ["has its facts", "in place."];
  return [
    "is waiting on",
    `${numberWord[open]} ${open === 1 ? "answer" : "answers"}.`,
  ];
}

/** Started and dropped: nothing in it tells it apart from a fresh one. */
const isDraft = (trip: TripSummary) =>
  trip.title === NEW_TRIP_TITLE &&
  trip.cities.length === 0 &&
  trip.startDate === null &&
  trip.commitmentCount === 0 &&
  trip.missingFacts.length === 4;

function Cover({
  trip,
  name = nameOf(trip),
  label = placeOf(trip),
  ...rest
}: {
  trip: TripSummary;
  name?: string;
  label?: string;
  small?: boolean;
  ring?: boolean;
  className: string;
}) {
  return (
    <CityCover
      city={trip.cities[0]}
      tripId={trip.id}
      dates={dateRange(trip.startDate, trip.endDate)}
      name={name}
      label={label}
      {...rest}
    />
  );
}

function State({ trip }: { trip: TripSummary }) {
  return (
    <span
      className={
        trip.state === "upcoming" ? "font-semibold text-terracotta" : ""
      }
    >
      {stateLabel[trip.state]}
    </span>
  );
}

const titleLink =
  "underline decoration-ink/25 underline-offset-4 transition-colors duration-150 ease-settle hover:decoration-ink/60";

export default async function HomePage() {
  const userId = await requireUser();
  const trips = await listTrips(userId);
  const active = trips.filter((trip) => !trip.archived);
  const archived = trips.filter((trip) => trip.archived);
  const current =
    active.find((trip) => trip.state === "planning") ?? active[0] ?? null;

  if (!current) {
    return (
      <main>
        <section className="py-16 md:py-24">
          <p className={eyebrow}>Welcome</p>
          <h1 className={`mt-4 max-w-[13ch] ${pageTitle}`}>
            Where to <em>first?</em>
          </h1>
          <p className="mt-5 max-w-[30rem] text-lg text-ink/80 md:text-xl">
            You have no trips yet. Start one with the tickets you already hold,
            or with nothing booked at all.
          </p>
          <Link href="/trips/new" className={`${buttonLarge} mt-8`}>
            New trip
          </Link>
        </section>
        <ArchivedTrips trips={archived} />
      </main>
    );
  }

  const others = active.filter((trip) => trip !== current);
  const drafts = others.filter(isDraft);
  const started = others.filter((trip) => !isDraft(trip));
  const cards = started.slice(0, 4);
  const rows = started.slice(4);
  const credits = [current, ...started].flatMap(
    (trip) => coverFor(trip.cities[0], trip.id)?.photo ?? [],
  );
  // The trip in front also shows its first booked ticket.
  const detail = await getTrip(userId, current.id);
  const ticket = detail?.commitments.find((c) => c.date && c.startTime);
  const booked =
    current.commitmentCount === 0
      ? "Nothing is booked yet."
      : current.commitmentCount === 1
        ? "One thing is already decided."
        : `${current.commitmentCount} things are already decided.`;

  // No city and no name of its own: speak of it, don't quote the default.
  const unnamed =
    current.cities.length === 0 && current.title === NEW_TRIP_TITLE;
  const subject = unnamed ? "Your next trip" : placeOf(current);
  const [lead, accent] = headline(current);

  return (
    <main>
      <section className="grid items-center gap-10 py-12 md:grid-cols-[minmax(0,1fr)_min(42vw,520px)] md:gap-14 md:py-20">
        <div className="min-w-0">
          <p className={`${eyebrow} text-balance`}>
            Welcome back · {stateLabel[current.state]} ·{" "}
            {dateRange(current.startDate, current.endDate)}
          </p>
          <h1 className="mt-4 text-[46px] leading-headline tracking-headline text-balance [overflow-wrap:anywhere] md:text-[76px]">
            {subject} {lead} <em>{accent}</em>
          </h1>
          <p className="mt-5 max-w-[30rem] text-lg text-pretty text-ink/80 md:text-xl">
            {current.title !== NEW_TRIP_TITLE &&
              current.title !== subject &&
              `${current.title}. `}
            {booked}
            {current.state === "planning" &&
              current.missingFacts.length > 0 &&
              ` Still to settle: ${list.format(current.missingFacts.map((fact) => factWord[fact]))}.`}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <Link href={`/trips/${current.id}`} className={buttonLarge}>
              {current.state === "planning" ? "Continue planning" : "Open trip"}
            </Link>
            <Link href="/trips/new" className={quietLarge}>
              Start another trip
            </Link>
          </div>
          <TripCardActions trip={current} name={nameOf(current)} />
        </div>
        {/* Keepsakes from the trip in front, laid out like things on a table. */}
        <div className="relative h-[300px] md:h-[430px]">
          <div className="absolute top-2 left-0 w-[76%] -rotate-3 rounded-[4px] bg-card p-2.5 shadow-print md:left-5">
            <Cover
              trip={current}
              name={subject}
              label={unnamed ? "Next trip" : placeOf(current)}
              className="aspect-[4/3.2]"
            />
          </div>
          {ticket && (
            <div className="absolute bottom-0 left-0 w-[86%] -rotate-[1.5deg] shadow-print md:w-[370px]">
              <TicketStub
                time={ticket.startTime!}
                title={ticket.title}
                note={dayLabel(ticket.date!)}
              />
            </div>
          )}
        </div>
      </section>

      {cards.length > 0 && (
        <section
          aria-labelledby="trips-heading"
          className="border-t border-ink/12 pt-12"
        >
          <h2 id="trips-heading" className={sectionTitle}>
            Your other trips
          </h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {/* The title link is stretched over each card, so the picture opens the trip. */}
            {cards.map((trip) => (
              <li
                key={trip.id}
                className="relative min-w-0 transition-[scale] duration-150 ease-settle [&:has(h3_a:active)]:scale-[0.99] motion-reduce:[&:has(h3_a:active)]:scale-100"
              >
                <div className="relative">
                  <Cover
                    trip={trip}
                    // The visited stamp takes the postmark's corner.
                    ring={trip.state !== "past"}
                    className="aspect-[4/3] rounded-md"
                  />
                  {trip.state === "past" && (
                    <span className="absolute right-3 bottom-4">
                      <Stamp
                        label={`${placeOf(trip).toUpperCase()} · ${trip.endDate?.slice(0, 4) ?? ""}`}
                        spoken={`Visited: ${nameOf(trip)}`}
                        solid
                      />
                    </span>
                  )}
                </div>
                <p className={`${eyebrow} mt-4`}>
                  <State trip={trip} /> ·{" "}
                  {dateRange(trip.startDate, trip.endDate)}
                </p>
                <h3 className={`mt-1.5 ${cardTitle} [overflow-wrap:anywhere]`}>
                  <Link
                    href={`/trips/${trip.id}`}
                    className={`${titleLink} after:absolute after:inset-0`}
                  >
                    {nameOf(trip)}
                  </Link>
                </h3>
                {/* Above the stretched link, so these stay their own targets. */}
                <TripCardActions
                  trip={trip}
                  name={nameOf(trip)}
                  className="relative z-10 mt-2"
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {credits.length > 0 && (
        <p className="mt-4 font-sans text-[12.5px] text-muted">
          Photos: <PhotoCredits photos={credits} />
        </p>
      )}

      {(rows.length > 0 || drafts.length > 0) && (
        <section aria-labelledby="all-trips-heading" className="mt-12">
          <h2 id="all-trips-heading" className={sectionTitle}>
            More trips{" "}
            <span className="font-sans text-[15px] tracking-normal text-muted">
              {rows.length + drafts.length}
            </span>
          </h2>
          <ul className="mt-4 divide-y divide-ink/12 border-y border-ink/12 empty:hidden">
            {rows.map((trip) => (
              <li
                key={trip.id}
                className="flex flex-wrap items-center gap-x-4 py-3"
              >
                <span aria-hidden className="block h-12 w-16 shrink-0">
                  <Cover trip={trip} small className="h-full" />
                </span>
                <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
                  <h3 className="min-w-0 font-serif text-[21px] leading-tight [overflow-wrap:anywhere] sm:flex-1">
                    <Link
                      href={`/trips/${trip.id}`}
                      className={`${titleLink} pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center`}
                    >
                      {nameOf(trip)}
                    </Link>
                  </h3>
                  <p className="font-sans text-[13px] text-ink/80 sm:w-56">
                    {dateRange(trip.startDate, trip.endDate)}
                  </p>
                  <p className="font-sans text-[13px] text-muted sm:w-24">
                    <State trip={trip} />
                  </p>
                </div>
                <details className="open:basis-full">
                  <summary className={`${quiet} cursor-pointer`}>
                    More<span className="sr-only"> for {nameOf(trip)}</span>
                  </summary>
                  <TripCardActions trip={trip} name={nameOf(trip)} />
                </details>
              </li>
            ))}
          </ul>
          {drafts.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer py-1 font-sans text-[15px] font-medium pointer-coarse:py-3">
                {drafts.length === 1 ? "1 draft" : `${drafts.length} drafts`}{" "}
                not started
              </summary>
              <ul className="mt-2">
                {drafts.map((trip, index) => (
                  <li
                    key={trip.id}
                    className="flex flex-wrap items-center gap-x-6"
                  >
                    {/* Every draft has the default title, so a number tells them apart. */}
                    <Link href={`/trips/${trip.id}`} className={quiet}>
                      Draft {index + 1}
                    </Link>
                    <TripCardActions
                      trip={trip}
                      name={`Draft ${index + 1}`}
                      className=""
                    />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <ArchivedTrips trips={archived} />
    </main>
  );
}

function ArchivedTrips({ trips }: { trips: TripSummary[] }) {
  if (trips.length === 0) return null;
  return (
    <details className="mt-16 border-t border-ink/12 pt-6">
      <summary className="cursor-pointer py-1 font-sans text-[15px] font-medium pointer-coarse:py-3">
        Archived trips ({trips.length})
      </summary>
      <ul className="mt-4 grid gap-6 md:grid-cols-2">
        {trips.map((trip) => (
          <li key={trip.id} className="min-w-0">
            <p className={eyebrow}>{dateRange(trip.startDate, trip.endDate)}</p>
            <p className="mt-1 font-serif text-[21px] [overflow-wrap:anywhere]">
              {nameOf(trip)}
            </p>
            <TripCardActions trip={trip} name={nameOf(trip)} />
          </li>
        ))}
      </ul>
    </details>
  );
}
