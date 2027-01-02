import { getTrip, titleForRoute, updateCommitment } from "@/features/trips";
import {
  LANDS_BEFORE_LEAVING,
  type CommitmentDto,
  type CommitmentInput,
  type TicketMode,
} from "@/features/trips/contracts";

import { landsBeforeLeaving, routeZones } from "./ticket-zones";
import { Refusal, runTripAction } from "./trip-action";

/** A ticket's route once the change is saved: what was sent, or else what it had. */
function routeAfter(
  commitment: CommitmentInput,
  before: CommitmentDto["transport"],
) {
  const { origin, destination } = commitment;
  if (origin === undefined) return before;
  return origin && destination ? { origin, destination } : null;
}

/**
 * Replaces a fixed commitment's details. For a ticket, an end that changed, or
 * whose zone is still unknown (its lookup failed, or found no single answer),
 * is looked up first, outside the change's transaction. A title made from the
 * ticket's route is made again when the route changes or goes.
 */
export async function updateTripCommitment(
  userId: string,
  tripId: string,
  commitmentId: string,
  commitment: CommitmentInput,
  control: { operationId: string; expectedRevision: number },
) {
  const trip =
    commitment.kind === "TRANSPORT" ? await getTrip(userId, tripId) : null;
  const before =
    trip?.commitments.find((c) => c.id === commitmentId)?.transport ?? null;
  const after = trip && routeAfter(commitment, before);

  // A changed end never keeps the zone of the one before it.
  const zones =
    trip && after
      ? await routeZones(
          trip.facts.cities.map(({ city }) => city),
          after,
          {
            originTimeZone:
              before?.origin === after.origin ? before.originZone : null,
            destinationTimeZone:
              before?.destination === after.destination
                ? before.destinationZone
                : null,
          },
        )
      : undefined;
  const title = before
    ? titleForRoute(
        commitment.title,
        { ...before, mode: before.mode as TicketMode },
        // The schema gives every ticket a type (TB-FIX-08).
        commitment.transportMode!,
        after,
      )
    : commitment.title;
  return runTripAction({
    userId,
    tripId,
    kind: "commitment_update",
    control,
    request: { commitmentId, commitment },
    // Refused in here, so a repeat of a saved change still gets its first answer.
    apply: async (tx) =>
      zones && landsBeforeLeaving(commitment, zones.clocks)
        ? new Refusal(LANDS_BEFORE_LEAVING)
        : updateCommitment(
            tx,
            userId,
            tripId,
            commitmentId,
            { ...commitment, title },
            zones?.saved,
          ),
  });
}
