import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { CityCorrections } from "@/components/keepsake/assumed-city";
import { DateLineStamp } from "@/components/keepsake/date-line-stamp";
import { dateRange, tripMonth } from "@/components/keepsake/format";
import { LuggageTag } from "@/components/keepsake/luggage-tag";
import { PhotoLine } from "@/components/keepsake/place-origins";
import { PlanStateButton } from "@/components/keepsake/plan-state-button";
import { buttonSecond, cardTitle, quiet } from "@/components/keepsake/styles";
import { TripCardActions } from "@/components/keepsake/trip-card-actions";
import { TripCommitments } from "@/components/keepsake/trip-commitments";
import { TripConversation } from "@/components/keepsake/trip-conversation";
import { TripFactsDrawer } from "@/components/keepsake/trip-facts-drawer";
import { TripMoreMenu } from "@/components/keepsake/trip-more-menu";
import { factSentences } from "@/components/keepsake/trip-papers";
import { TripPhoto, tripPhoto } from "@/components/keepsake/trip-photo";
import {
  NameCard,
  TripSoFar,
  tripName,
} from "@/components/keepsake/trip-so-far";
import { TripWorkspace } from "@/components/keepsake/trip-workspace";
import { extraNightWords, nightsOf } from "@/features/itinerary/contracts";
import { positionedCities } from "@/features/places/contracts";
import { getTrip, todayIn } from "@/features/trips";
import { requireUser } from "@/lib/authorization";
import { loadConversation } from "@/use-cases/conversation";
import { loadPlan } from "@/use-cases/plan";

const stateLabel = { planning: "Planning", upcoming: "Upcoming", past: "Past" };

const slotPattern = /^d\d{1,3}-[a-z0-9-]{4,12}$/;

// Read once for the tab title and the page.
const readTrip = cache(getTrip);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tripId: string }>;
}): Promise<Metadata> {
  const userId = await requireUser();
  const trip = await readTrip(userId, (await params).tripId);
  return trip ? { title: tripName(trip.title, trip.facts.cities) } : {};
}

export default async function TripPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ slot?: string | string[] }>;
}) {
  const userId = await requireUser();
  const { tripId } = await params;
  // The slot to show cards for: set when the traveller names a day in conversation.
  const { slot } = await searchParams;
  const focus =
    typeof slot === "string" && slotPattern.test(slot) ? slot : undefined;
  const trip = await readTrip(userId, tripId);
  if (!trip) notFound();

  const { facts, commitments, clashes, ...summary } = trip;
  // The page waits for neither the place provider nor the AI model; the
  // workspace asks for places, and worded reasons, once it is on screen.
  // Both are read after the trip: its revision never promises a change they
  // do not show.
  const made = { proposal: false };
  const [plan, thread] = await Promise.all([
    loadPlan(userId, tripId, focus, false, false, {
      trip,
      onProposal: () => {
        made.proposal = true;
      },
    }),
    trip.planningMode === "GUIDED"
      ? loadConversation(userId, tripId, trip)
      : null,
  ]);
  // Read again after the plan, so a proposal it has just made is in the thread.
  const conversation = made.proposal
    ? await loadConversation(userId, tripId, trip)
    : thread;

  const slept = nightsOf(facts, commitments);
  const nights = slept.total;
  const extraNight = extraNightWords(slept);
  const ticket = commitments
    .flatMap((item) =>
      item.kind === "TRANSPORT" && item.date ? [item.date] : [],
    )
    .sort()[0];
  const month = tripMonth(
    facts.startDate,
    ticket ?? null,
    facts.timeOfYear,
    todayIn(facts.cities[0]?.city.timeZone ?? null),
  );
  const name = tripName(trip.title, facts.cities);
  const ask = conversation && (
    <TripConversation
      key={trip.id}
      tripId={trip.id}
      revision={trip.revision}
      initial={conversation}
      readOnly={trip.archived}
      month={month}
    />
  );

  const city = facts.cities[0]?.city.name;
  const { photo, ofCity } = tripPhoto(city, trip.id, commitments);
  // No city yet hangs a blank tag. A photograph that is not of the city gets the city on a tag beside it.
  const hung = !city || !ofCity;
  // The trip's name is small: the question below is the headline (1B).
  // On a phone a long name takes the whole line, and the buttons go under it.
  const longName = name.length > 28;
  const header = (
    <header
      key="name"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 md:gap-x-8"
    >
      <h1
        className={`font-headline text-[26px] leading-[1.06] font-normal tracking-serif text-balance [overflow-wrap:anywhere] ${longName ? "max-[701px]:col-span-2 max-[701px]:text-[19px]" : "max-[701px]:text-[23px]"}`}
      >
        {name}
      </h1>
      <div
        className={`flex items-center gap-2 md:row-span-2 ${longName ? "max-[701px]:col-start-2 max-[701px]:row-start-2" : ""}`}
      >
        {!trip.archived && (
          <TripFactsDrawer
            tripId={trip.id}
            revision={trip.revision}
            facts={facts}
            commitments={commitments}
            pace={plan?.view.pace ?? null}
            picked={
              plan?.view.days.some((day) =>
                day.entries.some((entry) => entry.type === "place"),
              ) ?? false
            }
            month={month}
          />
        )}
        <TripMoreMenu name={name}>
          {!trip.archived && (
            <>
              <Link href={`/trips/${trip.id}/brief`} className={quiet}>
                Open the trip brief
              </Link>
              <PlanStateButton
                tripId={trip.id}
                revision={trip.revision}
                action={trip.state === "planning" ? "finish" : "reopen"}
              />
            </>
          )}
          <TripCardActions
            trip={summary}
            name={name}
            afterDelete="/home"
            className="[&>div]:flex-col [&>div]:items-start"
          />
        </TripMoreMenu>
      </div>
      <div
        className={`relative flex items-center gap-x-2 md:col-span-1 ${longName ? "col-span-2 max-[701px]:col-span-1" : "col-span-2"}`}
      >
        <p className="font-sans text-sm font-medium text-ink/85">
          {[
            trip.archived ? "Archived" : stateLabel[trip.state],
            trip.startDate
              ? dateRange(trip.startDate, trip.endDate)
              : "dates to be set",
            nights ? `${nights} ${nights === 1 ? "night" : "nights"}` : null,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {extraNight && <DateLineStamp {...extraNight} />}
      </div>
    </header>
  );
  // The one thing left to decide: the plan is finished, or the trip comes back.
  const decision = (trip.archived || trip.state === "planning") && (
    <PlanStateButton
      key="finish"
      tripId={trip.id}
      revision={trip.revision}
      action={trip.archived ? "restore" : "finish"}
      className={buttonSecond}
    />
  );
  const archived = trip.archived && (
    <>
      <p className="mt-4 max-w-[36rem] text-[15px] text-ink/80 min-[701px]:mt-10">
        This trip is archived. Restore it to change anything.
      </p>
      <div className="mt-3.5">{decision}</div>
      <div className="mt-6 max-w-[640px]">
        <TripSoFar facts={facts} commitments={commitments} asking={null} />
      </div>
    </>
  );

  const decided = (
    <TripCommitments
      key={`${trip.id}-${trip.archived}`}
      tripId={trip.id}
      revision={trip.revision}
      initial={{ commitments, clashes }}
      cities={positionedCities(facts.cities)}
      readOnly={trip.archived}
      headingClass={cardTitle}
    />
  );

  return (
    // On a phone the itinerary bar is fixed at the foot; with the layout's
    // own padding the page ends above it.
    <main className="pb-6 lg:pb-0">
      <TripPhoto
        photo={photo}
        shape="strip"
        className="mt-3.5 h-[138px] max-[701px]:mt-1 max-[701px]:h-28"
      >
        {hung && (
          <div className="absolute top-3.5 right-[max(44px,calc(50vw-560px))] rotate-3 max-[701px]:hidden">
            {/* The city alone: the dates beside it are the whole trip's. */}
            <LuggageTag
              title={city ?? "Where to?"}
              blank={!city}
              size="slim"
              className="[--string:60px]"
            >
              {!city && <p>No city yet</p>}
            </LuggageTag>
          </div>
        )}
      </TripPhoto>

      {plan ? (
        // The workspace stays in place when the trip changes and reads the
        // plan again itself. A day named in conversation moves it to that
        // slot; the conversation inside it is never remounted mid-turn.
        <CityCorrections tripId={trip.id} commitments={commitments}>
          <TripWorkspace
            key={trip.id}
            slot={focus}
            tripId={trip.id}
            revision={trip.revision}
            initial={plan}
            readOnly={trip.archived}
            name={header}
            hung={hung}
            photo={photo.photo}
            ask={ask}
            decided={decided}
            finish={decision}
            archivedNote={factSentences(facts, plan.view.pace, commitments)}
            tripSoFar={
              <TripSoFar
                facts={facts}
                commitments={commitments}
                asking={conversation?.waiting?.topic ?? null}
              />
            }
            // Plan blockers wait until the conversation has nothing left to ask.
            asking={Boolean(conversation?.waiting)}
          >
            {archived}
          </TripWorkspace>
        </CityCorrections>
      ) : (
        <>
          <NameCard hung={hung}>{header}</NameCard>
          {archived}
          {ask && <div className="mt-10">{ask}</div>}
          <div className="mt-6">
            <PhotoLine photo={photo.photo} />
          </div>
          <div className="mt-10 max-w-[640px] lg:max-w-none">{decided}</div>
        </>
      )}
    </main>
  );
}
