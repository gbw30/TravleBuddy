import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  dateRange,
  nightsBetween,
  tripMonth,
} from "@/components/keepsake/format";
import { PlanStateButton } from "@/components/keepsake/plan-state-button";
import { cardTitle, eyebrow, quiet } from "@/components/keepsake/styles";
import { TripCardActions } from "@/components/keepsake/trip-card-actions";
import { TripCommitments } from "@/components/keepsake/trip-commitments";
import { TripConversation } from "@/components/keepsake/trip-conversation";
import { TripFactsDrawer } from "@/components/keepsake/trip-facts-drawer";
import { TripMoreMenu } from "@/components/keepsake/trip-more-menu";
import { TripSoFar, tripName } from "@/components/keepsake/trip-so-far";
import { TripWorkspace } from "@/components/keepsake/trip-workspace";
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

  const nights =
    facts.startDate && facts.endDate
      ? nightsBetween(facts.startDate, facts.endDate)
      : facts.lengthNights;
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

  return (
    // On a phone the itinerary bar is fixed at the foot; with the layout's
    // own padding the page ends above it.
    <main className="pt-6 pb-6 md:pt-8 lg:pb-0">
      {/* The trip's name is small: the question below is the headline (1B). */}
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:gap-x-8">
        <h1 className={`${cardTitle} [overflow-wrap:anywhere]`}>{name}</h1>
        <div className="flex items-center gap-2 md:row-span-2">
          {!trip.archived && (
            <TripFactsDrawer
              tripId={trip.id}
              revision={trip.revision}
              facts={facts}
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
                  finished={trip.state !== "planning"}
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
        <p className={`${eyebrow} col-span-2 md:col-span-1`}>
          {trip.archived ? "Archived" : stateLabel[trip.state]} ·{" "}
          {dateRange(trip.startDate, trip.endDate)}
          {nights ? ` · ${nights} ${nights === 1 ? "night" : "nights"}` : ""}
        </p>
      </header>
      {trip.archived && (
        <p className="mt-4 max-w-[36rem] text-[15px] text-ink/80">
          This trip is archived. Restore it to change anything.
        </p>
      )}
      {trip.archived && (
        <div className="mt-6 max-w-[640px]">
          <TripSoFar facts={facts} commitments={commitments} asking={null} />
        </div>
      )}

      {plan ? (
        <div className="mt-5">
          {/* The workspace stays in place when the trip changes and reads the
              plan again itself. A day named in conversation moves it to that
              slot; the conversation inside it is never remounted mid-turn. */}
          <TripWorkspace
            key={trip.id}
            slot={focus}
            tripId={trip.id}
            revision={trip.revision}
            initial={plan}
            readOnly={trip.archived}
            ask={ask}
            tripSoFar={
              <TripSoFar
                facts={facts}
                commitments={commitments}
                asking={conversation?.waiting?.topic ?? null}
              />
            }
            // Plan blockers wait until the conversation has nothing left to ask.
            asking={Boolean(conversation?.waiting)}
          />
        </div>
      ) : (
        ask && <div className="mt-10">{ask}</div>
      )}

      <div className="mt-10 max-w-[640px]">
        <TripCommitments
          key={`${trip.id}-${trip.archived}`}
          tripId={trip.id}
          revision={trip.revision}
          initial={{ commitments, clashes }}
          cities={positionedCities(facts.cities)}
          readOnly={trip.archived}
          headingClass={cardTitle}
        />
      </div>
    </main>
  );
}
