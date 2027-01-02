import {
  applyPlanAction,
  buildPlanView,
  inBuildOrder,
  readBuild,
  readPlanState,
  settle,
  writeBuild,
  writePlanVersion,
  type Change,
} from "@/features/itinerary";
import {
  isMeal,
  PACES,
  type BuildProgress,
  type PlanState,
} from "@/features/itinerary/contracts";
import {
  limitsInUse,
  readProfile,
  readTripTaste,
  tasteInUse,
  type TasteInUse,
} from "@/features/memory";
import { placesInHand } from "@/features/places";
import { cityKeyOf, type Deadline } from "@/features/places/contracts";
import { recordBuilt } from "@/features/recommendations";
import { getTrip } from "@/features/trips";
import type { TripDetail } from "@/features/trips/contracts";
import { db } from "@/lib/db";

import {
  breaksMore,
  cardsFor,
  contextFor,
  historyFor,
  isSlot,
  startingState,
} from "./plan";
import { Refusal, runTripAction, type TripActionOutcome } from "./trip-action";

// Building a trip for the traveller (PRD 11.3). One request builds one day:
// for each open slot it takes the best-ranked place that breaks no rule, by
// the same ranking and the same plan rules as a traveller's own pick
// (TB-QPL-09). No background worker is involved; the page asks for the next
// day until the build says it is done.

/** What one request built. */
export type BuildStep = {
  /** The day just built, from 1. */
  day: number;
  days: number;
  /** How many slots it filled on that day. */
  filled: number;
  done: boolean;
};

type Prepared = {
  /** Which step of the build this is, from 1, and the day it built. */
  step: number;
  day: number;
  days: number;
  /** The pace to set first, then the picks, in the order they were made. */
  changes: Change[];
  progress: BuildProgress;
  /** The choices with the day's picks in them. */
  state: PlanState;
  /** The taste the day was worked out with, so it is saved from the same layout. */
  taste: TasteInUse;
};

/** What a day is worked out from, apart from the trip and the saved places. */
const readForDay = (userId: string, tripId: string) =>
  Promise.all([
    readPlanState(db, tripId),
    readBuild(db, tripId),
    readProfile(db, userId),
    readTripTaste(db, tripId),
    historyFor(tripId, userId),
  ]);

/**
 * Works out one day outside the transaction, because it may ask the place
 * provider. The plan is laid out again after every pick, so the next slot
 * is chosen knowing where the traveller will be.
 */
async function prepareDay(
  trip: TripDetail,
  userId: string,
  start: boolean,
  [saved, before, profile, said, history]: Awaited<
    ReturnType<typeof readForDay>
  >,
  deadline: Deadline | undefined,
): Promise<Prepared | Refusal> {
  const taste = tasteInUse(profile.entries, said);
  const limits = limitsInUse(
    profile.entries,
    said.food?.source === "told" ? said.food.values : [],
  );

  let state = startingState(saved, trip, taste);
  // Once the deadline is near, a slot is filled from saved places, as when
  // the provider is unavailable, and the report says so (TB-TRU-06).
  const places = placesInHand(userId, deadline);
  // The city of a slot does not depend on the places chosen, so a layout
  // without them says which cities to read together with the plan's places.
  const bare = await contextFor(trip, state, userId, [], taste, {
    getPlaces: async () => [],
  });
  const { days: bareDays } = buildPlanView(state, bare);
  const ahead =
    start || !before
      ? bareDays[0]
      : inBuildOrder(bareDays, before)[before.nextDay - 1];
  const toFill = new Set(
    ahead?.entries
      .filter(isSlot)
      .flatMap((entry) => (state.picks[entry.slotId] ? [] : [entry.cityKey])),
  );
  let [context] = await Promise.all([
    contextFor(trip, state, userId, [], taste, places),
    ...trip.facts.cities.flatMap(({ city }) =>
      toFill.has(cityKeyOf(city)) ? [places.read(city)] : [],
    ),
  ]);
  let view = buildPlanView(state, context);
  const changes: Change[] = [];

  // A build starts from the pace the brief shows, a remembered one included.
  const pace = PACES.find((item) => item === taste.pace?.values[0]);
  if (start && pace && pace !== state.pace) {
    const paced = applyPlanAction(state, view, { type: "pace", pace });
    if (!("refused" in paced)) {
      state = paced.state;
      view = buildPlanView(state, context);
      changes.push({ type: "pace", pace });
    }
  }

  if (view.days.length === 0) {
    return new Refusal(
      "I need the first step of the brief before I can build the trip.",
    );
  }
  if (!start && (!before || before.nextDay > view.days.length)) {
    return new Refusal("No build is in progress.");
  }
  // Starting again keeps what an earlier build put in place and the
  // traveller left there; its notes on slots are made afresh.
  const progress: BuildProgress = {
    nextDay: start ? 1 : before!.nextDay,
    built: Object.fromEntries(
      Object.entries(before?.built ?? {}).filter(
        ([slot, placeId]) => state.picks[slot]?.placeId === placeId,
      ),
    ),
    close: start ? [] : before!.close,
    empty: start ? [] : before!.empty,
    unreachable: start ? false : before!.unreachable,
  };
  // A date lived twice over the date line is built after the others, so the
  // saved step stays the same day when such a ticket is added (#119).
  const step = progress.nextDay;
  const dayNumber = inBuildOrder(view.days, progress)[step - 1].day;
  const tried = new Set<string>();

  for (;;) {
    const day = view.days[dayNumber - 1];
    const open = day.entries
      .filter(isSlot)
      .filter((entry) => entry.type === "open" && !tried.has(entry.slotId));
    // Sights and activities first, then the meals near them (PRD 7.5).
    const entry = open.find((item) => !isMeal(item.kind)) ?? open[0];
    if (!entry) break;
    tried.add(entry.slotId);

    const found = await cardsFor(
      trip,
      view,
      context.places,
      userId,
      { day, entry },
      taste,
      limits,
      true,
      history,
      { state, context },
      null,
      places,
    );
    if (found?.gathered && found.gathered.status !== "ready") {
      progress.unreachable = true;
    }

    // The best-ranked place that leaves no rule broken.
    let placed = false;
    for (const card of found?.set.cards ?? []) {
      const pick: Change = {
        type: "pick",
        slotId: entry.slotId,
        placeId: card.placeId,
      };
      const applied = applyPlanAction(state, view, pick);
      if ("refused" in applied) continue;
      const withPlace = await contextFor(
        trip,
        applied.state,
        userId,
        [],
        taste,
        places,
      );
      const next = buildPlanView(applied.state, withPlace);
      if (breaksMore(next, view)) continue;
      state = applied.state;
      context = withPlace;
      view = next;
      changes.push(pick);
      progress.built[entry.slotId] = card.placeId;
      if (found?.set.close) progress.close.push(entry.slotId);
      placed = true;
      break;
    }
    if (!placed) progress.empty.push(entry.slotId);
  }

  progress.nextDay = step + 1;
  return {
    step,
    day: dayNumber,
    days: view.days.length,
    changes,
    progress,
    state,
    taste,
  };
}

/**
 * Builds the next day of the trip, or the first when `start` is set. A
 * repeat of the same request gets its first answer, so a day is never built
 * twice. Only open slots are filled: what the traveller chose and what is
 * already decided are never moved.
 */
export async function buildNextDay(input: {
  userId: string;
  tripId: string;
  control: { operationId: string; expectedRevision: number };
  start: boolean;
  /** When the step stops waiting for the place provider. */
  deadline?: Deadline;
}): Promise<TripActionOutcome<BuildStep>> {
  const { userId, tripId, start } = input;
  // Read together with the trip, and used only once the trip is known to be
  // the traveller's: any other trip is answered without waiting for it.
  const reading = readForDay(userId, tripId);
  reading.catch(() => {});
  const trip = await getTrip(userId, tripId);
  if (!trip) return { status: "not_found" };
  const prepared = trip.archived
    ? null
    : await prepareDay(trip, userId, start, await reading, input.deadline);

  return runTripAction<BuildStep>({
    userId,
    tripId,
    kind: "plan_build",
    control: input.control,
    request: { start },
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
    editable: true,
    apply: async (tx) => {
      if (!prepared) return "archived";
      if (prepared instanceof Refusal) return prepared;

      // The plan as it is now. A slot the traveller filled in the meantime
      // is left alone. The places are read again as well, since one may be
      // gone: those of the plan with the day in it, at the same time as the
      // plan. A plan that changed since may hold others, read after it.
      const places = placesInHand(userId);
      const [saved] = await Promise.all([
        readPlanState(tx, tripId),
        contextFor(trip, prepared.state, userId, [], prepared.taste, places),
      ]);
      let state = startingState(saved, trip, prepared.taste);
      const context = await contextFor(
        trip,
        state,
        userId,
        prepared.changes.flatMap((change) =>
          change.type === "pick" ? [change.placeId] : [],
        ),
        prepared.taste,
        places,
      );
      const built = { ...prepared.progress.built };
      const placed: { slotId: string; placeId: string }[] = [];
      let changed = false;
      for (const change of prepared.changes) {
        const view = buildPlanView(state, context);
        const stillOpen =
          change.type !== "pick" ||
          view.days
            .flatMap((day) => day.entries)
            .some(
              (entry) =>
                entry.type === "open" && entry.slotId === change.slotId,
            );
        const applied = stillOpen
          ? applyPlanAction(state, view, change)
          : { refused: "taken" };
        if ("refused" in applied) {
          if (change.type === "pick") delete built[change.slotId];
          continue;
        }
        state = applied.state;
        changed = true;
        if (change.type === "pick")
          placed.push({ slotId: change.slotId, placeId: change.placeId });
      }
      if (changed) {
        await writePlanVersion(
          tx,
          tripId,
          settle(state, buildPlanView(state, context)),
          `Built day ${prepared.day}`,
        );
      }
      await recordBuilt(tx, tripId, placed);
      await writeBuild(tx, tripId, { ...prepared.progress, built });
      return {
        day: prepared.day,
        days: prepared.days,
        filled: placed.length,
        done: prepared.step >= prepared.days,
      };
    },
  });
}
