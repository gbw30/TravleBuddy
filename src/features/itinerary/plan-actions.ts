import { dayIds, daysBetween } from "./calendar";
import {
  SLOT_WORDS,
  slotWords,
  type PlanAction,
  type PlanState,
  type PlanView,
} from "./contracts";
import { buildPlanView, readSlotId, type PlanContext } from "./day-plan";

// What each action does to the traveller's choices. Pure. An action changes
// only what it concerns (TB-ITN-15); the plan is laid out again afterwards.

/** An action the plan does not allow, with the reason to show (TB-ITN-10). */
export type Refused = { refused: string };
export type Applied = { state: PlanState; summary: string };

/** The actions that change the traveller's choices. */
export type Change = Exclude<PlanAction, { type: "undo" | "others" }>;

function slotIn(view: PlanView, slotId: string) {
  for (const day of view.days) {
    for (const entry of day.entries) {
      if ("slotId" in entry && entry.slotId === slotId) {
        return { day: day.day, entry };
      }
    }
  }
  return null;
}

const without = <T>(record: Record<string, T>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
const NOT_FREE =
  "That slot holds something already decided. Change it under Already decided.";
const NO_SLOT = "That slot is not in the plan any more.";

/**
 * Keeps a place in one slot only, once it is put in `slotId`. The one
 * exception is breakfast, which may be chosen again on another day
 * (TB-ITN-21): into a breakfast slot, copies in other days' breakfast slots
 * stay; into any other slot, every other copy goes.
 */
function oneCopy(
  picks: PlanState["picks"],
  view: PlanView,
  slotId: string,
  placeId: string,
): PlanState["picks"] {
  const kindOf = (id: string) => {
    const held = slotIn(view, id)?.entry;
    return held && held.type !== "commitment" ? held.kind : null;
  };
  const breakfast = kindOf(slotId) === "breakfast";
  return Object.fromEntries(
    Object.entries(picks).filter(
      ([id, pick]) =>
        id === slotId ||
        pick.placeId !== placeId ||
        (breakfast && kindOf(id) === "breakfast"),
    ),
  );
}

/**
 * Applies one action to the choices, given the plan as it is laid out now.
 * A move that breaks a rule is still applied: the traveller is in control,
 * and the new layout carries the flag. Only a move onto something already
 * decided is refused.
 */
export function applyPlanAction(
  state: PlanState,
  view: PlanView,
  action: Change,
): Applied | Refused {
  switch (action.type) {
    case "pick": {
      const target = slotIn(view, action.slotId);
      if (!target) return { refused: NO_SLOT };
      if (target.entry.type === "commitment") return { refused: NOT_FREE };

      const picks = oneCopy(state.picks, view, action.slotId, action.placeId);
      const replaced = state.picks[action.slotId];
      const shelf = state.shelf.filter((s) => s.placeId !== action.placeId);
      // The place it replaces is kept on the shelf, never dropped.
      if (replaced && replaced.placeId !== action.placeId) {
        shelf.push({
          placeId: replaced.placeId,
          reason: `Swapped out of day ${target.day}.`,
        });
      }
      // The slots it leaves open again are named (a breakfast café chosen
      // for lunch leaves its breakfasts).
      const reopened = Object.keys(state.picks).flatMap((id) => {
        const left = id !== action.slotId && !(id in picks) && slotIn(view, id);
        return left && left.entry.type !== "commitment"
          ? [`${slotWords(left.entry.kind)} on day ${left.day}`]
          : [];
      });
      const named =
        reopened.length > 1
          ? `${reopened.slice(0, -1).join(", ")} and ${reopened.at(-1)}`
          : reopened[0];
      return {
        state: {
          ...state,
          picks: {
            ...picks,
            [action.slotId]: { placeId: action.placeId, minutes: null },
          },
          shelf,
        },
        summary:
          `Picked a place for day ${target.day}` +
          (named
            ? `. ${named[0].toUpperCase()}${named.slice(1)} ${reopened.length > 1 ? "are" : "is"} open again`
            : ""),
      };
    }

    case "save": {
      const held =
        state.shelf.some((s) => s.placeId === action.placeId) ||
        Object.values(state.picks).some((p) => p.placeId === action.placeId);
      return {
        state: held
          ? state
          : {
              ...state,
              shelf: [
                ...state.shelf,
                { placeId: action.placeId, reason: null },
              ],
            },
        summary: "Saved a place for later",
      };
    }

    case "unshelve":
      return {
        state: {
          ...state,
          shelf: state.shelf.filter((s) => s.placeId !== action.placeId),
        },
        summary: "Took a place off the shelf",
      };

    case "move": {
      const moving = state.picks[action.fromSlotId];
      const target = slotIn(view, action.toSlotId);
      if (!moving) return { refused: "There is nothing in that slot to move." };
      if (!target) return { refused: NO_SLOT };
      if (target.entry.type === "commitment") return { refused: NOT_FREE };
      if (action.fromSlotId === action.toSlotId) {
        return { state, summary: "Left the plan as it was" };
      }
      // Moving onto another pick trades places with it.
      const other = state.picks[action.toSlotId];
      let picks = { ...without(state.picks, action.fromSlotId) };
      picks[action.toSlotId] = moving;
      picks = oneCopy(picks, view, action.toSlotId, moving.placeId);
      if (other) {
        picks[action.fromSlotId] = other;
        picks = oneCopy(picks, view, action.fromSlotId, other.placeId);
      }
      return {
        state: { ...state, picks },
        summary: `Moved a place to day ${target.day}`,
      };
    }

    case "remove":
      if (!state.picks[action.slotId]) {
        return { refused: "There is nothing in that slot to remove." };
      }
      return {
        state: { ...state, picks: without(state.picks, action.slotId) },
        summary: "Removed a place",
      };

    case "minutes": {
      const pick = state.picks[action.slotId];
      if (!pick) return { refused: "There is nothing in that slot." };
      return {
        state: {
          ...state,
          picks: {
            ...state.picks,
            [action.slotId]: { ...pick, minutes: action.minutes },
          },
        },
        summary: "Changed a visit length",
      };
    }

    case "pace":
      return {
        state: { ...state, pace: action.pace },
        summary: `Set the pace to ${action.pace}`,
      };

    case "transfer": {
      // Kept under the id of its day, which no ticket changes.
      const at = view.days.findIndex((day) => day.day === action.day);
      return {
        state: {
          ...state,
          transferTimes: {
            ...state.transferTimes,
            [dayIds(view.days)[at] ?? String(action.day)]: action.start,
          },
        },
        summary: `Moved the transfer on day ${action.day}`,
      };
    }
  }
}

/**
 * After a change, picks whose slot is gone from the new layout are moved to
 * the shelf with the reason, so the saved choices match what is shown (PRD 9.6).
 */
export function settle(state: PlanState, view: PlanView): PlanState {
  const live = new Set(
    view.days.flatMap((day) =>
      day.entries.flatMap((entry) =>
        entry.type === "place" ? [entry.slotId] : [],
      ),
    ),
  );
  if (view.blockers.length > 0) return state;
  return {
    ...state,
    picks: Object.fromEntries(
      Object.entries(state.picks).filter(([id]) => live.has(id)),
    ),
    shelf: view.shelf,
  };
}

/** The choices without a place that no longer exists: its slots reopen, and it leaves the shelf. */
export function forgetPlace(state: PlanState, placeId: string): PlanState {
  return {
    ...state,
    picks: Object.fromEntries(
      Object.entries(state.picks).filter(
        ([, pick]) => pick.placeId !== placeId,
      ),
    ),
    shelf: state.shelf.filter((item) => item.placeId !== placeId),
  };
}

/** Whether the choices hold the place in a slot or on the shelf. */
export function holdsPlace(state: PlanState, placeId: string): boolean {
  return (
    Object.values(state.picks).some((pick) => pick.placeId === placeId) ||
    state.shelf.some((item) => item.placeId === placeId)
  );
}

/** A text in at most `max` characters: a longer one ends in "…", and never in half a character pair. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  // A high surrogate left at the end has lost its other half.
  return `${/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut}…`;
}

/** What a reason on the shelf may hold (planStateSchema). */
const REASON_MAX = 200;
const nowBooked = (part: string, title: string) => {
  const words = (shown: string) => `${part} is now your booking “${shown}”.`;
  return words(clip(title, REASON_MAX - words("").length));
};

/** A pick that a change to the trip's facts or pace takes off its day, and why. */
export type Displaced = {
  slotId: string;
  placeId: string;
  day: number;
  /** The day's date before the change. Null when no day was laid out then. */
  date: string | null;
  reason: string;
  /**
   * The day the same place stays chosen on, when another of its picks is left
   * (a breakfast place). It then stays there and does not go back to Saved
   * for later (shelveDisplaced).
   */
  stays: number | null;
};

/**
 * The picks a change to the trip's facts or pace takes out of the plan (F2,
 * option A): a pick whose slot is gone, or taken by a booking, and a pick
 * whose slot is now in another city that is not the place's own. Only what
 * the change moves: a place the traveller had already put in another city
 * stays where it is. When the plan could not be laid out before the change
 * (a city without nights), the stored picks stand in for its days, and every
 * pick now in another city is named (fix round 2, B).
 */
export function displacedPicks(
  state: PlanState,
  context: PlanContext,
  next: PlanState,
  nextContext: PlanContext,
): Displaced[] {
  const before = buildPlanView(state, context);
  const after = buildPlanView(next, nextContext);
  if (after.blockers.length > 0) return [];
  // By the date, not the place in the list: a date can be lived twice.
  const lastDate = daysBetween(after.days[0].date, after.days.at(-1)!.date) + 1;
  const laid = after.days.flatMap((day) =>
    day.entries.map((entry) => ({ day: day.day, entry })),
  );
  const later = new Map(
    laid.flatMap(({ entry }) =>
      entry.type === "place" ? [[entry.slotId, entry] as const] : [],
    ),
  );
  // A booking with no time of its own holds a slot (day-plan's `held`).
  const booked = new Map(
    laid.flatMap(({ entry }) =>
      entry.type === "commitment" && entry.slotId
        ? [[entry.slotId, entry.title] as const]
        : [],
    ),
  );
  const was =
    before.blockers.length === 0
      ? before.days.flatMap((day) =>
          day.entries.flatMap((entry) =>
            entry.type === "place"
              ? [{ ...entry, day: day.day, date: day.date as string | null }]
              : [],
          ),
        )
      : Object.entries(state.picks).flatMap(([slotId, { placeId }]) => {
          // A place no longer known is not laid out.
          const slot = readSlotId(slotId);
          return slot && context.places[placeId]
            ? [{ slotId, placeId, ...slot, cityKey: null, date: null }]
            : [];
        });
  const moved = was.flatMap((entry) => {
    const now = later.get(entry.slotId);
    const part = `Day ${entry.day}'s ${SLOT_WORDS[entry.kind].toLowerCase()}`;
    const booking = booked.get(entry.slotId);
    let reason: string;
    if (!now) {
      reason =
        (readSlotId(entry.slotId)?.day ?? 0) > lastDate
          ? `The trip now ends before day ${entry.day}.`
          : booking
            ? nowBooked(part, booking)
            : `${part} is no longer in the plan.`;
    } else if (
      now.cityKey !== entry.cityKey &&
      now.flags.some((flag) => flag.rule === "city")
    ) {
      reason = `${part} is now in ${now.city}.`;
    } else {
      return [];
    }
    const { slotId, placeId, day, date } = entry;
    return [{ slotId, placeId, day, date, reason }];
  });
  const gone = new Set(moved.map((item) => item.slotId));
  return moved.map((item) => ({
    ...item,
    stays:
      laid.find(
        ({ entry }) =>
          entry.type === "place" &&
          entry.placeId === item.placeId &&
          !gone.has(entry.slotId),
      )?.day ?? null,
  }));
}

/** The choices with the displaced picks taken out and put back on the shelf, each with its reason. */
export function shelveDisplaced(
  state: PlanState,
  displaced: Displaced[],
): PlanState {
  const gone = new Set(displaced.map((item) => item.slotId));
  const next: PlanState = {
    ...state,
    picks: Object.fromEntries(
      Object.entries(state.picks).filter(([id]) => !gone.has(id)),
    ),
    shelf: [...state.shelf],
  };
  for (const item of displaced) {
    // A breakfast place chosen on another day too stays there, off the shelf.
    if (!holdsPlace(next, item.placeId)) {
      next.shelf.push({ placeId: item.placeId, reason: item.reason });
    }
  }
  return next;
}
