import { appendMessages } from "@/features/conversation";
import {
  buildPlanView,
  displacedPicks,
  readPlanState,
  settle,
  shelveDisplaced,
  writePlanVersion,
  type Displaced,
  type PlanContext,
} from "@/features/itinerary";
import type { Pace } from "@/features/itinerary/contracts";
import type { PlaceDto } from "@/features/places/contracts";
import type { PlanningTransaction } from "@/features/planning";
import { findEditable, getTrip, saveTripFacts } from "@/features/trips";
import type {
  TripDetail,
  TripFacts,
  TripFactsInput,
} from "@/features/trips/contracts";
import { db } from "@/lib/db";
import { computed, fillAll, fixedSentence, type Sentence } from "@/lib/wording";

import { contextFor, startingState, tasteOf } from "./plan";
import type { DisplacedPick } from "./plan-snapshot";
import { runTripAction, type TripActionOutcome } from "./trip-action";

// Every save that changes a trip's facts or its pace (the trip facts drawer,
// the facts form under the plan, the brief, an answer in conversation) goes
// through here. Picks the change moves off their day go back to Saved for
// later (option A, developer 2026-11-20; same rule on every path, 2026-11-21).
// The drawer names them before it saves; the other paths right after.

/** What a save may change: facts, and the pace of the days. */
export type FactsChange = { facts?: TripFactsInput; pace?: Pace };

/** A pick the drawer showed would move, sent back with the save. */
export type Named = { slotId: string; placeId: string };

/** Two layouts read inside the transaction: more than the default five seconds. */
export const LAYOUT_TIME = { maxWait: 10_000, timeout: 20_000 };

/** Asked of a drawer save whose picks to move are no longer the ones it named. */
export const CHECK_AGAIN =
  "Your days changed while the trip facts were open. Check what this changes again, then save.";

const LAYOUT_KEYS = ["startDate", "endDate", "lengthNights", "cities"] as const;

const layoutOf = (facts: TripFacts) =>
  JSON.stringify([
    facts.startDate,
    facts.endDate,
    facts.lengthNights,
    facts.cities.map(({ city, nights }) => [city.name, city.country, nights]),
  ]);

export type Planned = {
  change: FactsChange;
  /** No plan version yet: nothing is chosen. */
  fresh: boolean;
  state: Awaited<ReturnType<typeof readPlanState>>["state"];
  next: Awaited<ReturnType<typeof readPlanState>>["state"];
  nextContext: PlanContext;
  facts: TripFacts;
  displaced: Displaced[];
};

/**
 * The plan as it is, and as the change would lay it out, with the picks it
 * displaces. Null when the change cannot move a day (no dates, length,
 * cities or pace), or there is no plan yet and the pace stays. Reads only.
 */
export async function planChange(
  client: PlanningTransaction,
  userId: string,
  trip: TripDetail,
  change: FactsChange,
): Promise<Planned | null> {
  const moves =
    change.pace !== undefined ||
    LAYOUT_KEYS.some((key) => change.facts?.[key] !== undefined);
  if (!moves) return null;
  const saved = await readPlanState(client, trip.id);
  if (saved.fresh && change.pace === undefined) return null;
  const taste = await tasteOf(userId, trip.id);
  const state = startingState(saved, trip, taste);
  const context = await contextFor(trip, state, userId, [], taste);
  const facts: TripFacts = { ...trip.facts, ...change.facts };
  const next = { ...state, pace: change.pace ?? state.pace };
  const nextContext = { ...context, facts };
  const displaced = displacedPicks(
    buildPlanView(state, context),
    buildPlanView(next, nextContext),
  );
  return {
    change,
    fresh: saved.fresh,
    state,
    next,
    nextContext,
    facts,
    displaced,
  };
}

/** The picks a change would move off their day, named, for the drawer to show before it saves. */
export async function previewFactsChange(
  userId: string,
  tripId: string,
  change: FactsChange,
): Promise<DisplacedPick[] | null> {
  const trip = await getTrip(userId, tripId);
  if (!trip) return null;
  const planned = await planChange(db, userId, trip, change);
  return (planned?.displaced ?? []).map((item) => ({
    ...item,
    name: nameOf(planned!.nextContext.places, item),
  }));
}

/** Whether the save would move other picks than the ones the drawer named (finding 1). */
export function namedDiffers(planned: Planned | null, named: Named[]) {
  const key = (item: Named) => `${item.slotId}|${item.placeId}`;
  const moving = new Set((planned?.displaced ?? []).map(key));
  const shown = new Set(named.map(key));
  return (
    moving.size !== shown.size || [...moving].some((item) => !shown.has(item))
  );
}

const list = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

const nameOf = (places: Record<string, PlaceDto>, item: Displaced) =>
  places[item.placeId]?.name ?? "A place";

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
 * What happened to each displaced pick, in fixed words that are exactly true
 * (finding 4): it went back to Saved for later, or, chosen on another day
 * too, it stays there.
 */
function fates(planned: Planned): Sentence[] {
  const { displaced, nextContext } = planned;
  const shelved = displaced.filter((item) => item.stays === null);
  const names = [
    ...new Set(shelved.map((item) => nameOf(nextContext.places, item))),
  ];
  return [
    ...(names.length > 0
      ? [
          fixedSentence(
            "facts-shelved",
            "{places} went back to Saved for later.",
            [
              computed("places", list(names), "picks-displaced", {
                slots: shelved.map((item) => item.slotId).join(","),
              }),
            ],
          ),
        ]
      : []),
    ...displaced.flatMap((item) =>
      item.stays === null
        ? []
        : [
            fixedSentence(
              "facts-kept",
              "{place} came off day {from} and stays chosen for day {day}.",
              [
                computed(
                  "place",
                  nameOf(nextContext.places, item),
                  "picks-displaced",
                  { slot: item.slotId },
                ),
                computed("from", String(item.day), "picks-displaced"),
                computed("day", String(item.stays), "picks-displaced"),
              ],
            ),
          ],
    ),
  ];
}

/**
 * The plan's side of a save, inside its transaction, after the facts are
 * written. The displaced picks go back to Saved for later and the pace
 * changes, in one plan version that keeps the facts the save replaced, so
 * one Undo puts the facts and the picks back together (finding 8). Written
 * whenever the days can have moved, so Undo never skips a facts save; not
 * while there is no plan. Returns what happened to each displaced pick.
 */
export async function settleFactsChange(
  tx: PlanningTransaction,
  trip: TripDetail,
  planned: Planned,
): Promise<Sentence[]> {
  const { change, fresh, state, next, nextContext, facts, displaced } = planned;
  const paced = next.pace !== state.pace;
  const laidOut = !fresh && layoutOf(trip.facts) !== layoutOf(facts);
  if (displaced.length === 0 && !paced && !laidOut) return [];
  const keys = Object.keys(change.facts ?? {}) as (keyof TripFacts)[];
  const restores = Object.fromEntries(
    keys.map((key) => [key, trip.facts[key]]),
  );
  const shelved = shelveDisplaced(next, displaced);
  await writePlanVersion(
    tx,
    trip.id,
    settle(shelved, buildPlanView(shelved, nextContext)),
    displaced.length > 0
      ? "Moved picks the new facts took off their day to Saved for later"
      : keys.length > 0
        ? "Changed the trip facts"
        : `Set the pace to ${next.pace}`,
    keys.length > 0 ? restores : undefined,
  );
  return fates(planned);
}

/** The drawer's first line: what the save changed, only facts whose value differs. */
export function changedSentence(
  trip: TripDetail,
  change: FactsChange,
  planned: Planned | null,
): Sentence[] {
  const what = changedWords(
    trip.facts,
    { ...trip.facts, ...change.facts },
    {
      before: planned?.state.pace ?? "balanced",
      after: planned?.next.pace ?? "balanced",
    },
  );
  return what.length > 0
    ? [
        fixedSentence(
          "facts-changed",
          "You changed {what}. I kept everything else you told me.",
          [computed("what", list(what), "facts-changed")],
        ),
      ]
    : [];
}

/**
 * Says a save's fixed lines in guided planning, as one agent message, and
 * returns them as text for the screen that saved (the brief, the form) in
 * either way of planning. Asks nothing.
 */
export async function tellFactsChange(
  tx: PlanningTransaction,
  trip: TripDetail,
  sentences: Sentence[],
): Promise<string | null> {
  if (sentences.length === 0) return null;
  const text = fillAll(sentences);
  if (trip.planningMode === "GUIDED") {
    await appendMessages(tx, trip.id, [
      {
        from: "agent",
        body: { kind: "text", text },
        sentences,
        // All fixed: never sent to the model (wordMessage's own record).
        wording: { fallback: "fixed" },
      },
    ]);
  }
  return text;
}

/**
 * The facts form under the plan (PATCH, action `facts`): saves the facts,
 * then moves and names the picks they displace, in one action.
 */
export async function saveFacts(input: {
  userId: string;
  tripId: string;
  control: { operationId: string; expectedRevision: number };
  facts: TripFactsInput;
}): Promise<TripActionOutcome<{ saved: true; moved: string | null }>> {
  const { userId, tripId, facts } = input;
  const trip = await getTrip(userId, tripId);
  return runTripAction({
    userId,
    tripId,
    kind: "trip_facts_save",
    control: input.control,
    request: { action: "facts", facts },
    transactionOptions: LAYOUT_TIME,
    apply: async (tx) => {
      const refused = await findEditable(tx, userId, tripId);
      if (refused) return refused;
      if (!trip) return "not_found";
      const planned = await planChange(tx, userId, trip, { facts });
      const saved = await saveTripFacts(tx, userId, tripId, facts);
      if (typeof saved === "string") return saved;
      const said = planned ? await settleFactsChange(tx, trip, planned) : [];
      return { saved: true, moved: await tellFactsChange(tx, trip, said) };
    },
  });
}
