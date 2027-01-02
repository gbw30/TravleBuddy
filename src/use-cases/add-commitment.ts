import { addCommitment, getTrip } from "@/features/trips";
import {
  LANDS_BEFORE_LEAVING,
  type CommitmentInput,
} from "@/features/trips/contracts";

import { landsBeforeLeaving, routeZones } from "./ticket-zones";
import { Refusal, runTripAction } from "./trip-action";

/**
 * Adds a fixed commitment. For a ticket that says where it leaves from and
 * where it goes, the time zone of each end is looked up first, outside the
 * change's transaction. A zone that cannot be found stays unknown.
 */
export async function addTripCommitment(
  userId: string,
  tripId: string,
  commitment: CommitmentInput,
  control: { operationId: string; expectedRevision: number },
) {
  const { origin, destination } = commitment;
  const route = origin && destination ? { origin, destination } : null;
  const trip = route && (await getTrip(userId, tripId));
  const zones = trip
    ? await routeZones(
        trip.facts.cities.map(({ city }) => city),
        route,
      )
    : undefined;
  return runTripAction({
    userId,
    tripId,
    kind: "commitment_add",
    control,
    request: commitment,
    // Refused in here, so a repeat of a saved ticket still gets its first answer.
    apply: async (tx) =>
      zones && landsBeforeLeaving(commitment, zones.clocks)
        ? new Refusal(LANDS_BEFORE_LEAVING)
        : addCommitment(tx, userId, tripId, commitment, zones?.saved),
  });
}
