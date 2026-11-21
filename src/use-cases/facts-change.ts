import { appendMessages } from "@/features/conversation";
import {
  buildPlanView,
  displacedPicks,
  readPlanState,
  settle,
  shelveDisplaced,
  writePlanVersion,
} from "@/features/itinerary";
import type { Pace } from "@/features/itinerary/contracts";
import type { PlanningTransaction } from "@/features/planning";
import { getTrip } from "@/features/trips";
import type {
  TripDetail,
  TripFacts,
  TripFactsInput,
} from "@/features/trips/contracts";
import { db } from "@/lib/db";
import { computed, fillAll, fixedSentence } from "@/lib/wording";

import { contextFor, startingState, tasteOf } from "./plan";
import type { DisplacedPick } from "./plan-snapshot";

// The trip facts drawer (F2) changes facts and the pace together. Picks the
// change moves off their day go back to Saved for later (option A, developer
// 2026-11-20); the drawer names them before it saves, from the same layout.

/** What the drawer may change: facts, and the pace of the days. */
export type FactsChange = { facts?: TripFactsInput; pace?: Pace };

/** The plan as it is, and as the change would lay it out, with the picks it displaces. Reads only. */
export async function planChange(
  client: PlanningTransaction,
  userId: string,
  trip: TripDetail,
  change: FactsChange,
) {
  const [saved, taste] = await Promise.all([
    readPlanState(client, trip.id),
    tasteOf(userId, trip.id),
  ]);
  const state = startingState(saved, trip, taste);
  const context = await contextFor(trip, state, userId, [], taste);
  const facts: TripFacts = { ...trip.facts, ...change.facts };
  const next = { ...state, pace: change.pace ?? state.pace };
  const nextContext = { ...context, facts };
  const displaced = displacedPicks(
    buildPlanView(state, context),
    buildPlanView(next, nextContext),
  );
  return { state, next, nextContext, facts, displaced };
}

/** The picks a change would move off their day, named, for the drawer to show before it saves. */
export async function previewFactsChange(
  userId: string,
  tripId: string,
  change: FactsChange,
): Promise<DisplacedPick[] | null> {
  const trip = await getTrip(userId, tripId);
  if (!trip) return null;
  const { displaced, nextContext } = await planChange(db, userId, trip, change);
  return displaced.map((item) => ({
    ...item,
    name: nextContext.places[item.placeId]?.name ?? "A place",
  }));
}

const list = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** What a save changed, as a sentence names it: only facts whose stored value differs. */
export function changedWords(
  before: TripFacts,
  after: TripFacts,
  pace: { before: Pace; after: Pace },
): string[] {
  const differs = (...keys: (keyof TripFacts)[]) =>
    keys.some((key) => before[key] !== after[key]);
  const names = (facts: TripFacts) =>
    facts.cities.map(({ city }) => `${city.name}|${city.country}`).join(";");
  const nights = (facts: TripFacts) =>
    facts.cities.map((entry) => entry.nights).join(";");
  return [
    names(before) !== names(after) && "the cities",
    names(before) === names(after) &&
      nights(before) !== nights(after) &&
      (after.cities.length > 1 ? "the nights in each city" : "the nights"),
    differs("startDate", "endDate", "lengthNights", "timeOfYear") &&
      "the dates",
    differs("datesFirmness") && "how firm the dates are",
    differs("adults", "children") && "who is travelling",
    differs("budgetAmount", "budgetCurrency", "budgetBasis") && "the budget",
    differs("budgetFirmness") && "how firm the budget is",
    pace.before !== pace.after && "the pace",
    differs("purpose") && "what the trip is for",
  ].filter((words): words is string => Boolean(words));
}

/**
 * The rest of a drawer save, inside its transaction (F2): the displaced picks
 * go back to Saved for later and the pace changes, in one plan version, so
 * Undo is one step. In guided planning the conversation then says what
 * changed, in fixed words, and asks nothing.
 */
export async function settleFactsChange(
  tx: PlanningTransaction,
  trip: TripDetail,
  planned: Awaited<ReturnType<typeof planChange>>,
): Promise<void> {
  const { state, next, nextContext, facts, displaced } = planned;
  if (displaced.length > 0 || next.pace !== state.pace) {
    const shelved = shelveDisplaced(next, displaced);
    await writePlanVersion(
      tx,
      trip.id,
      settle(shelved, buildPlanView(shelved, nextContext)),
      displaced.length > 0
        ? "Moved picks the new facts took off their day to Saved for later"
        : `Set the pace to ${next.pace}`,
    );
  }

  const what = changedWords(trip.facts, facts, {
    before: state.pace,
    after: next.pace,
  });
  if (trip.planningMode !== "GUIDED" || what.length === 0) return;
  const sentences = [
    fixedSentence(
      "facts-drawer-changed",
      "You changed {what}. I kept everything else you told me.",
      [computed("what", list(what), "facts-changed")],
    ),
  ];
  const names = [
    ...new Set(
      displaced.map((item) => nextContext.places[item.placeId]?.name ?? ""),
    ),
  ].filter(Boolean);
  if (names.length > 0) {
    sentences.push(
      fixedSentence(
        "facts-drawer-shelved",
        "{places} went back to Saved for later.",
        [
          computed("places", list(names), "picks-displaced", {
            slots: displaced.map((item) => item.slotId).join(","),
          }),
        ],
      ),
    );
  }
  await appendMessages(tx, trip.id, [
    {
      from: "agent",
      body: { kind: "text", text: fillAll(sentences) },
      sentences,
      wording: { fallback: "off" },
    },
  ]);
}
