import Link from "next/link";
import { notFound } from "next/navigation";

import {
  dateRange,
  nightsBetween,
  tripMonth,
} from "@/components/keepsake/format";
import { PlanStateButton } from "@/components/keepsake/plan-state-button";
import { eyebrow, quiet, sectionTitle } from "@/components/keepsake/styles";
import { TripCardActions } from "@/components/keepsake/trip-card-actions";
import { TripCommitments } from "@/components/keepsake/trip-commitments";
import { TripConversation } from "@/components/keepsake/trip-conversation";
import { TripFactsDrawer } from "@/components/keepsake/trip-facts-drawer";
import { TripFactsForm } from "@/components/keepsake/trip-facts-form";
import { TripSoFar } from "@/components/keepsake/trip-so-far";
import { TripWorkspace } from "@/components/keepsake/trip-workspace";
import { positionedCities } from "@/features/places/contracts";
import { getTrip, todayIn } from "@/features/trips";
import { requireUser } from "@/lib/authorization";
import { loadConversation } from "@/use-cases/conversation";
import { loadPlan } from "@/use-cases/plan";

const stateLabel = { planning: "Planning", upcoming: "Upcoming", past: "Past" };

const slotPattern = /^d\d{1,3}-[a-z0-9-]{4,12}$/;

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
  const trip = await getTrip(userId, tripId);
  if (!trip) notFound();

  const { facts, commitments, clashes, ...summary } = trip;
  // The page waits for neither the place provider nor the AI model; the
  // workspace asks for places, and worded reasons, once it is on screen.
  const plan = await loadPlan(userId, tripId, focus, false, false);
  // Read after the plan, so a proposal the plan has just made is in the thread.
  const conversation =
    trip.planningMode === "GUIDED"
      ? await loadConversation(userId, tripId)
      : null;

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
    <main className="pt-8 pb-6 md:pt-12 lg:pb-0">
      {/* The trip's name is small: the question below is the headline (1B). */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className={eyebrow}>
            {trip.archived ? "Archived" : stateLabel[trip.state]} ·{" "}
            {dateRange(trip.startDate, trip.endDate)}
            {nights ? ` · ${nights} ${nights === 1 ? "night" : "nights"}` : ""}
          </p>
          <h1 className="mt-2 font-serif text-[21px] leading-[1.15] font-normal tracking-[-0.01em] text-balance [overflow-wrap:anywhere] md:text-[26px]">
            {trip.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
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
          {!trip.archived && (
            <PlanStateButton
              tripId={trip.id}
              revision={trip.revision}
              finished={trip.state !== "planning"}
            />
          )}
          {!trip.archived && (
            <Link href={`/trips/${trip.id}/brief`} className={quiet}>
              Open the trip brief
            </Link>
          )}
          <TripCardActions trip={summary} afterDelete="/home" className="" />
        </div>
      </header>
      {(trip.archived || trip.planningMode === "QUICK") && (
        <p className="mt-4 max-w-[36rem] text-[15.5px] text-ink/80">
          {trip.archived
            ? "This trip is archived. Restore it to change anything."
            : "You asked me to build this one for you. Tell me the essentials in the trip brief. You can also choose each slot from three places yourself."}
        </p>
      )}

      {plan ? (
        <div className="mt-6 md:mt-8">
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

      <div className="mt-16 grid items-start gap-12 border-t border-ink/12 pt-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
        <section aria-labelledby="facts-heading" className="min-w-0">
          <h2 id="facts-heading" className={sectionTitle}>
            The <em>facts</em>
          </h2>
          <p className="mt-2.5 mb-6 text-[16.5px] text-muted">
            Fill in what you know. Anything left empty I will ask about later.
          </p>
          <TripFactsForm
            key={`${trip.id}-${trip.archived}`}
            tripId={trip.id}
            revision={trip.revision}
            initial={facts}
            readOnly={trip.archived}
          />
        </section>

        <aside className="min-w-0 rounded-2xl bg-tint/60 p-6 [--notch:#f1eadc]">
          <TripCommitments
            key={`${trip.id}-${trip.archived}`}
            tripId={trip.id}
            revision={trip.revision}
            initial={{ commitments, clashes }}
            cities={positionedCities(facts.cities)}
            readOnly={trip.archived}
          />
        </aside>
      </div>
    </main>
  );
}
