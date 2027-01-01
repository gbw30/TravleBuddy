import { readPlanState } from "@/features/itinerary";
import {
  learnedEntries,
  readForgotten,
  readProfile,
  readTripDifference,
  readTripTaste,
  replaceLearned,
  type TripEvidence,
} from "@/features/memory";
import {
  TASTE_TOPICS,
  type TasteTopic,
  type TripTaste,
} from "@/features/memory/contracts";
import { getPlaces } from "@/features/places";
import type { PlaceKind } from "@/features/places/contracts";
import {
  INTEREST_KINDS,
  readCardRecord,
  readDiscards,
  whoChose,
  type WhoChose,
} from "@/features/recommendations";
import { listFinishedTrips } from "@/features/trips";
import { db } from "@/lib/db";

// What finished trips teach the personal profile (PRD 12.4). It spans four
// services: Trips says which plans are finished, Memory holds what was said
// and the profile, Itinerary the places chosen, Recommendations what was
// turned down. The rules that decide what is learned are Memory's and pure.

/** Answers that say "no preference": nothing to learn from them. */
const NO_PREFERENCE = new Set(["neither", "either", "none"]);
/** Places of one interest in a plan before the trip counts as showing it. */
const PICKS_TO_SHOW = 2;
/**
 * Who chose a place, where that shows the traveller's taste: picking a
 * suggestion is a choice too. A place a build chose shows nothing, also after
 * the traveller moved it, and neither does one the record is unsure of.
 */
const SHOWS_TASTE: ReadonlySet<WhoChose> = new Set(["traveller", "suggested"]);
/** Cards turned down as too touristy or too busy before a trip shows a taste for quiet: more than one set of three. */
const DISCARDS_TO_SHOW = 4;

/**
 * What one trip showed about the traveller's taste: what they said, the
 * kinds of place they chose, and what they turned down.
 */
export function tripShows(
  taste: TripTaste,
  pickedKinds: PlaceKind[],
  discardReasons: (string | null)[],
): TripEvidence["shown"] {
  const shown = new Map<string, { topic: TasteTopic; value: string }>();
  const add = (topic: TasteTopic, value: string) =>
    shown.set(`${topic}\n${value}`, { topic, value });

  for (const topic of TASTE_TOPICS) {
    // Dietary rules are hard limits: offered for the profile when given,
    // never learned from behaviour.
    if (topic === "food") continue;
    const answer = taste[topic];
    if (answer?.source !== "told") continue;
    for (const value of answer.values) {
      if (!NO_PREFERENCE.has(value)) add(topic, value);
    }
  }
  for (const [interest, kinds] of Object.entries(INTEREST_KINDS)) {
    const picked = pickedKinds.filter((kind) => kinds.includes(kind)).length;
    if (picked >= PICKS_TO_SHOW) add("interests", interest);
  }
  const crowded = discardReasons.filter(
    (reason) => reason === "too_touristy" || reason === "too_busy",
  ).length;
  if (crowded >= DISCARDS_TO_SHOW) add("atmosphere", "quiet");
  return [...shown.values()];
}

/**
 * The evidence of the traveller's finished trips. A trip finished before the
 * profile was last reset is left out, so a reset profile is not learned back
 * from the same past (TB-MEM-12).
 */
export async function gatherEvidence(userId: string): Promise<TripEvidence[]> {
  const [trips, profile] = await Promise.all([
    listFinishedTrips(userId),
    readProfile(db, userId),
  ]);
  const counted = trips.filter(
    (trip) => !profile.learnAfter || trip.finishedAt > profile.learnAfter,
  );
  return Promise.all(
    counted.map(async (trip) => {
      const [taste, difference, plan, discards] = await Promise.all([
        readTripTaste(db, trip.id),
        readTripDifference(db, trip.id),
        readPlanState(db, trip.id),
        readDiscards(db, trip.id),
      ]);
      const picks = Object.entries(plan.state.picks).map(
        ([slotId, { placeId }]) => ({ slotId, placeId }),
      );
      const built = plan.build?.built ?? null;
      const inPlan = [...new Set(picks.map(({ placeId }) => placeId))];
      const [places, record] = await Promise.all([
        getPlaces(inPlan, userId),
        readCardRecord(db, trip.id, [
          ...new Set([...inPlan, ...Object.values(built ?? {})]),
        ]),
      ]);
      // A place counts once, and if it was chosen for any slot it stands in.
      const chosen = places.filter((place) => {
        const standsIn = picks
          .filter(({ placeId }) => placeId === place.id)
          .map(({ slotId }) => slotId);
        return standsIn.some((slotId) =>
          SHOWS_TASTE.has(
            whoChose(
              {
                slotId,
                placeId: place.id,
                own: place.origin === "USER",
                standsIn,
              },
              built,
              record,
            ),
          ),
        );
      });
      return {
        tripId: trip.id,
        tripTitle: trip.title,
        finishedAt: trip.finishedAt,
        // A trip marked as different teaches nothing through behaviour (TB-MEM-09).
        different: difference.differs === true,
        shown: tripShows(
          taste,
          chosen.map((place) => place.kind),
          discards.map((discard) => discard.reason),
        ),
      };
    }),
  );
}

/** The trips that showed one value, for forgetting a learned entry with all its evidence. */
export async function tripsThatShowed(
  userId: string,
  topic: string,
  value: string,
): Promise<string[]> {
  return (await gatherEvidence(userId))
    .filter((trip) =>
      trip.shown.some((item) => item.topic === topic && item.value === value),
    )
    .map((trip) => trip.tripId);
}

/**
 * Brings the learned part of the profile up to date with the traveller's
 * finished trips. Called when a plan is marked finished or reopened, and
 * when a trip is deleted. Answers whether the profile changed.
 */
export async function learnFromTrips(userId: string): Promise<boolean> {
  const evidence = await gatherEvidence(userId);
  return db.$transaction(async (tx) => {
    const [profile, forgotten] = await Promise.all([
      readProfile(tx, userId),
      readForgotten(tx, userId),
    ]);
    return replaceLearned(
      tx,
      userId,
      learnedEntries(profile.entries, evidence, forgotten),
    );
  });
}

/**
 * `learnFromTrips` for use after a change the traveller made: a failure to
 * learn is logged and must not undo or fail that change.
 */
export async function learnQuietly(userId: string): Promise<void> {
  try {
    await learnFromTrips(userId);
  } catch (error) {
    console.error("Learning from finished trips failed", error);
  }
}
