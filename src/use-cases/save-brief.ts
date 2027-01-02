import { PACES, type Pace } from "@/features/itinerary/contracts";
import {
  readProfile,
  readTripSaid,
  readTripTaste,
  saveTripAnswer,
  saveTripSaid,
  tasteInUse,
} from "@/features/memory";
import { TASTE_TOPICS } from "@/features/memory/contracts";
import { findEditable, getTrip, saveTripFacts } from "@/features/trips";
import { db } from "@/lib/db";

import { briefOf } from "./brief";
import type { BriefSave, BriefView } from "./brief-view";
import {
  changedSentence,
  CHECK_AGAIN,
  LAYOUT_TIME,
  namedDiffers,
  planChange,
  settleFactsChange,
  tellFactsChange,
  type Planned,
} from "./facts-change";
import { Refusal, runTripAction, type TripActionOutcome } from "./trip-action";

// Reading and saving the trip brief of Quick plan (PRD 11). The brief has no
// table of its own: a save writes the trip's facts (Trips) and its taste for
// this trip (Memory) in one action. It never touches the personal profile
// (TB-QPL-03).

/** The trip's brief as it stands, or null when the trip is not the traveller's. */
export async function loadBrief(
  userId: string,
  tripId: string,
): Promise<BriefView | null> {
  const trip = await getTrip(userId, tripId);
  if (!trip) return null;
  const [profile, tripTaste, said] = await Promise.all([
    readProfile(db, userId),
    readTripTaste(db, tripId),
    readTripSaid(db, tripId),
  ]);
  return briefOf(
    trip,
    tasteInUse(profile.entries, tripTaste),
    profile.entries,
    said,
  );
}

/** Saves one step of the brief as one replay-safe action (TB-QPL-04). */
export async function saveBrief(input: {
  userId: string;
  tripId: string;
  control: { operationId: string; expectedRevision: number };
  save: BriefSave;
}): Promise<TripActionOutcome<{ saved: true; moved: string | null }>> {
  const { userId, tripId, save } = input;
  const trip = await getTrip(userId, tripId);
  return runTripAction<{ saved: true; moved: string | null }>({
    userId,
    tripId,
    kind: "brief_save",
    control: input.control,
    request: save,
    // The plan is laid out twice inside the transaction.
    transactionOptions: LAYOUT_TIME,
    apply: async (tx) => {
      const refused = await findEditable(tx, userId, tripId);
      if (refused) return refused;
      if (!trip) return "not_found";
      // The trip facts drawer (F2) named the picks this change moves before
      // the save. A change that would now move others (a pick added since)
      // is refused before anything is written (finding 1).
      let planned: Planned | null | undefined;
      if (save.named) {
        planned = await planChange(tx, userId, trip, {
          facts: save.facts,
          pace: PACES.find((item) => item === save.style?.pace?.[0]),
        });
        if (namedDiffers(planned, save.named)) return new Refusal(CHECK_AGAIN);
      }
      // The facts before the rest: their refusal leaves nothing of this save
      // behind (TB-SYS-06). The plan is worked out from the trip read above.
      if (save.facts) {
        const saved = await saveTripFacts(tx, userId, tripId, save.facts);
        if (typeof saved === "string") return saved;
      }

      for (const topic of TASTE_TOPICS) {
        const values = save.style?.[topic];
        if (!values) continue;
        await saveTripAnswer(
          tx,
          tripId,
          topic,
          values.length > 0 ? { values, source: "told" } : null,
          "brief",
        );
      }
      if (planned === undefined) {
        // As in conversation, the plan follows the pace the trip now goes by:
        // the one just answered, or the remembered one when it was taken away.
        let pace: Pace | undefined;
        if (save.style?.pace) {
          const [profile, taste] = [
            await readProfile(tx, userId),
            await readTripTaste(tx, tripId),
          ];
          const inUse = tasteInUse(profile.entries, taste).pace?.values[0];
          pace = PACES.find((item) => item === inUse);
        }
        planned = await planChange(tx, userId, trip, {
          facts: save.facts,
          pace,
        });
      }
      if (save.said !== undefined) await saveTripSaid(tx, tripId, save.said);
      // The pace and the moved picks go into one plan version.
      const said = planned ? await settleFactsChange(tx, trip, planned) : [];
      // The drawer's line first says what changed; it named the picks before.
      const moved = await tellFactsChange(
        tx,
        trip,
        save.named ? [...changedSentence(trip, save, planned), ...said] : said,
      );
      return { saved: true, moved: save.named ? null : moved };
    },
  });
}
