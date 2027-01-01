import type { Prisma } from "@/generated/prisma/client";
import { buildTripOwnerWhere } from "@/lib/authorization-rules";

type Tx = Prisma.TransactionClient;

// The trip's side of the replay ledger (TB-SYS-05, TB-SYS-07). The ledger
// belongs to another service, so it reads and moves a trip's revision here.

/** A trip as an action on it needs it. Null when it is not the traveller's. */
export function tripForAction(tx: Tx, userId: string, tripId: string) {
  return tx.trip.findFirst({
    where: buildTripOwnerWhere(userId, tripId),
    select: { id: true, status: true, planningRevision: true },
  });
}

/**
 * The same trip, its row locked until the transaction ends. Every change to a
 * trip takes this lock before it reads or writes anything else, so two changes
 * at once go one after the other. A change that first wrote the plan, or the
 * commitments, would hold what a change of facts needs while it waits for the
 * row that one holds: a deadlock (issue 110).
 *
 * `others` are more trips of the traveller that the change may write to. They
 * are all locked here, in the order of their ids, for the same reason.
 *
 * NO KEY: rows that only point at the trip, such as the cards recorded while a
 * page is read, can still be added meanwhile.
 */
export async function lockTripForAction(
  tx: Tx,
  userId: string,
  tripId: string,
  others: string[] = [],
): Promise<Awaited<ReturnType<typeof tripForAction>>> {
  const rows = await tx.$queryRaw<
    NonNullable<Awaited<ReturnType<typeof tripForAction>>>[]
  >`SELECT "id", "status"::text AS "status", "planning_revision" AS "planningRevision"
FROM "trips" WHERE "id" = ANY(${[tripId, ...others]}::text[]) AND "user_id" = ${userId}
ORDER BY "id" FOR NO KEY UPDATE`;
  return rows.find((row) => row.id === tripId) ?? null;
}

/**
 * Moves a trip to its next revision, only while it is still at the expected
 * one. Null when the trip is not the traveller's or has moved on.
 */
export async function advanceTripRevision(
  tx: Tx,
  userId: string,
  tripId: string,
  expectedRevision: number | undefined,
): Promise<number | null> {
  const updated = await tx.trip.updateMany({
    where: {
      ...buildTripOwnerWhere(userId, tripId),
      ...(expectedRevision === undefined
        ? {}
        : { planningRevision: expectedRevision }),
    },
    data: {
      planningRevision: { increment: 1 },
      tripVersion: { increment: 1 },
    },
  });
  if (updated.count !== 1) return null;
  // The update matched this revision and added one: nothing to read back.
  if (expectedRevision !== undefined) return expectedRevision + 1;
  const trip = await tx.trip.findUniqueOrThrow({
    where: { id: tripId },
    select: { planningRevision: true },
  });
  return trip.planningRevision;
}
