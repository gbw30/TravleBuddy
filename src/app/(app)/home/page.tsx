import type { Metadata } from "next";
import Link from "next/link";

import { CityCover, coverFor } from "@/components/keepsake/city-cover";
import { FirstTrip } from "@/components/keepsake/first-trip";
import {
  dateRange,
  longDayLabel,
  nightsBetween,
} from "@/components/keepsake/format";
import { LuggageTag } from "@/components/keepsake/luggage-tag";
import { PhotoCredits } from "@/components/keepsake/photo-credit";
import { dayLines, Postmark } from "@/components/keepsake/postmark";
import {
  buttonLarge,
  cardTitle,
  eyebrow,
  headlineCard,
  quiet,
  quietLarge,
  sectionTitle,
} from "@/components/keepsake/styles";
import { TicketStub } from "@/components/keepsake/ticket-stub";
import { TripCardActions } from "@/components/keepsake/trip-card-actions";
import { TripPhoto, tripPhoto } from "@/components/keepsake/trip-photo";
import { nightsOf } from "@/features/itinerary/contracts";
import { usesSamplePlaces } from "@/features/places";
import { getTrip, listTrips } from "@/features/trips";
import {
  NEW_TRIP_TITLE,
  type MissingFact,
  type TripDetail,
  type TripSummary,
  windowOf,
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

/** "10–13 May 2027", with the month in full. */
const datesOf = (trip: TripSummary) =>
  dateRange(trip.startDate, trip.endDate, "long");

/** The postmark of a trip that is over. */
const visited = (trip: TripSummary): [string, string, string] => [
  "Visited",
  placeOf(trip),
  (trip.endDate ?? trip.startDate ?? "").slice(0, 4),
];

/** Rename, archive and delete, folded away behind one word. */
function MoreActions({
  trip,
  className = "",
}: {
  trip: TripSummary;
  className?: string;
}) {
  return (
    <details className={className}>
      <summary className={`${quiet} cursor-pointer`}>
        More<span className="sr-only"> for {nameOf(trip)}</span>
      </summary>
      <TripCardActions trip={trip} name={nameOf(trip)} />
    </details>
  );
}

/** On the photograph when it is not of the trip's city: where to, and when. */
function CityTag({
  trip,
  detail,
}: {
  trip: TripSummary;
  /** The whole trip: its flights say how many nights there are. */
  detail: TripDetail | null;
}) {
  const [city, second, third] = trip.cities;
  const { startDate, endDate } = trip;
  const byDates =
    startDate && endDate ? nightsBetween(startDate, endDate) : null;
  // Nights slept: a flight back over the date line adds one to the dates.
  const nights =
    byDates && detail
      ? nightsOf(detail.facts, detail.commitments).total
      : byDates;
  // A trip that is over no longer asks where to.
  const blank = !city && trip.state === "planning";
  return (
    <LuggageTag
      title={blank ? "Where to?" : placeOf(trip)}
      size="large"
      blank={blank}
      className="absolute! top-14 right-[22px] rotate-3 [--string:260px] lg:top-[168px] lg:right-[max(60px,calc(50vw-540px))]"
    >
      {/* The dates are the whole trip's, so its other cities are named too. */}
      {second && (
        <p>
          {third
            ? `and ${trip.cities.length - 1} more cities`
            : `and ${second}`}
        </p>
      )}
      <p>
        {startDate
          ? datesOf(trip)
          : blank
            ? "No city or dates yet"
            : "No dates yet"}
      </p>
      {Boolean(nights) && (
        <p>
          {nights} {nights === 1 ? "night" : "nights"}
        </p>
      )}
    </LuggageTag>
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
        <FirstTrip
          hasArchived={archived.length > 0}
          samplePlaces={usesSamplePlaces()}
        />
        <ArchivedTrips trips={archived} />
      </main>
    );
  }

  const others = active.filter((trip) => trip !== current);
  const drafts = others.filter(isDraft);
  const started = others.filter((trip) => !isDraft(trip));
  const cards = started.slice(0, 4);
  const rows = started.slice(4);
  // The trip in front also shows its first booked ticket.
  const detail = await getTrip(userId, current.id);
  const ticket = detail?.commitments.find(
    // A window, such as a check-in after 15:00, is no ticket.
    (c) => c.date && c.startTime && !windowOf(c),
  );
  const { photo, ofCity } = tripPhoto(
    current.cities[0],
    current.id,
    detail?.commitments,
  );
  const credits = [
    photo.photo,
    ...started.flatMap(
      (trip) => coverFor(trip.cities[0], trip.id)?.photo ?? [],
    ),
  ];
  const booked =
    current.commitmentCount === 0
      ? current.state === "past"
        ? ""
        : "Nothing is booked yet."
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
      <TripPhoto photo={photo} className="mt-[22px] h-[300px] lg:h-[470px]">
        {!ofCity && <CityTag trip={current} detail={detail} />}
      </TripPhoto>
      <section
        className={`relative pb-[30px] lg:-mt-[232px] lg:pb-11 ${ofCity ? "-mt-[74px]" : "-mt-[46px]"}`}
      >
        <div
          className={`${headlineCard} px-[22px] pt-7 pb-[22px] md:px-12 md:pt-11 md:pb-9 lg:w-[min(660px,58%)]`}
        >
          {/* A day still to come is also in the line under the headline. */}
          {ofCity && current.startDate && (
            <Postmark
              lines={
                current.state === "past"
                  ? visited(current)
                  : dayLines(placeOf(current), current.startDate)
              }
              spoken={
                current.state === "past" ? `Visited: ${nameOf(current)}` : ""
              }
              className="absolute -top-16 right-[18px] [--d:92px] lg:-top-11 lg:-right-[34px] lg:[--d:104px]"
            />
          )}
          <h1 className="text-[46px] leading-headline tracking-headline text-balance [overflow-wrap:anywhere] md:text-[clamp(60px,5.3vw,76px)]">
            {subject} {lead} <em className="pen">{accent}</em>
          </h1>
          <p className="mt-8 max-w-[30rem] text-lg text-pretty text-ink/80 md:text-xl">
            {current.title !== NEW_TRIP_TITLE &&
              current.title !== subject &&
              `${current.title}. `}
            {/* A trip with only a month and a length still has its dates open. */}
            {current.startDate
              ? `${datesOf(current)}. `
              : !current.missingFacts.includes("when") && "Dates to be set. "}
            {booked}
            {current.state === "planning" &&
              current.missingFacts.length > 0 &&
              ` Still to settle: ${list.format(current.missingFacts.map((fact) => factWord[fact]))}.`}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href={`/trips/${current.id}`} className={buttonLarge}>
              {current.state === "planning" ? "Continue planning" : "Open trip"}
            </Link>
            <Link href="/trips/new" className={quietLarge}>
              Start another trip
            </Link>
            <MoreActions trip={current} className="open:basis-full" />
          </div>
        </div>
        {ticket && (
          <div className="mt-[22px] max-w-[430px] -rotate-[1.6deg] lg:absolute lg:right-0 lg:bottom-[58px] lg:mt-0 lg:w-[38%]">
            <TicketStub
              time={ticket.startTime!}
              title={ticket.title}
              note={longDayLabel(ticket.date!, true)}
              reservation={ticket.kind === "RESERVATION"}
            />
          </div>
        )}
      </section>

      {cards.length > 0 && (
        <section aria-labelledby="trips-heading" className="pt-5">
          <h2 id="trips-heading" className={sectionTitle}>
            Your other trips
          </h2>
          <ul className="mt-8 grid gap-x-[26px] gap-y-[22px] sm:grid-cols-2 lg:grid-cols-4">
            {/* Prints with a white edge. The title link is stretched over each, so the picture opens the trip. */}
            {cards.map((trip) => (
              <li
                key={trip.id}
                className="relative min-w-0 rounded-[3px] bg-card p-2.5 pb-3 shadow-[0_1px_2px_rgb(29_26_22/0.1),0_10px_24px_rgb(29_26_22/0.14)] transition-[scale] duration-150 ease-settle odd:-rotate-[0.9deg] even:rotate-[0.7deg] [&:has(h3_a:active)]:scale-[0.99] motion-reduce:[&:has(h3_a:active)]:scale-100"
              >
                <CityCover
                  city={trip.cities[0]}
                  tripId={trip.id}
                  className="aspect-[4/3]"
                />
                {trip.state === "past" && (
                  <Postmark
                    lines={visited(trip)}
                    spoken=""
                    className="absolute right-3.5 bottom-5 [--d:84px]"
                  />
                )}
                <div
                  className={`px-1.5 ${trip.state === "past" ? "pr-[104px]" : ""}`}
                >
                  <h3
                    className={`mt-2 sm:mt-4 ${cardTitle} [overflow-wrap:anywhere]`}
                  >
                    <Link
                      href={`/trips/${trip.id}`}
                      className={`${titleLink} pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center after:absolute after:inset-0`}
                    >
                      {nameOf(trip)}
                    </Link>
                  </h3>
                  <p className={`${eyebrow} sm:mt-1`}>
                    {stateLabel[trip.state]},{" "}
                    {trip.startDate ? datesOf(trip) : "dates to be set"}
                  </p>
                  {/* Above the stretched link, so these stay their own targets. */}
                  <MoreActions trip={trip} className="relative z-10 w-fit" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-[38px] font-sans text-[12.5px] text-muted">
        Photos: <PhotoCredits photos={credits} />
      </p>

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
                  <CityCover
                    city={trip.cities[0]}
                    tripId={trip.id}
                    small
                    className="h-full"
                  />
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
                    {stateLabel[trip.state]}
                  </p>
                </div>
                <MoreActions trip={trip} className="open:basis-full" />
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
