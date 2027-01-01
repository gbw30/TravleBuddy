import type { Prisma } from "@/generated/prisma/client";
import {
  advanceTripRevision,
  lockTripForAction,
  tripForAction,
} from "@/features/trips";
import { db } from "@/lib/db";
import type {
  PlanningMutationControl,
  PlanningMutationKind,
  PlanningMutationReplay,
} from "./types";

export type PlanningTransaction = Prisma.TransactionClient;
type LedgerTrip = Awaited<ReturnType<typeof tripForAction>>;

const mutationResultVersion = 1;
const maxMutationResultBytes = 64 * 1024;

export class PlanningMutationConflictError extends Error {
  readonly code = "operation_id_conflict";

  constructor() {
    super("Operation ID was already used for a different planning mutation.");
    this.name = "PlanningMutationConflictError";
  }
}

export class StalePlanningRevisionError extends Error {
  constructor() {
    super("Planning revision is stale.");
    this.name = "StalePlanningRevisionError";
  }
}

function isUniqueConstraintError(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002",
  );
}

function jsonResult<T>(result: T): Prisma.InputJsonValue {
  const serialized = JSON.stringify(result);

  if (Buffer.byteLength(serialized, "utf8") > maxMutationResultBytes) {
    throw new Error(
      "Planning mutation result exceeds the 64 KiB ledger limit.",
    );
  }

  return JSON.parse(serialized) as Prisma.InputJsonValue;
}

function assertReplayMatches(
  replay: {
    kind: string;
    requestFingerprint: string | null;
  },
  control: PlanningMutationControl,
) {
  const mutationKind = control.mutationKind;
  const requestFingerprint = control.requestFingerprint;

  // Preserve replay compatibility for non-route legacy callers that have not
  // opted into a bound mutation control.
  if (!mutationKind && !requestFingerprint) return;

  if (
    !mutationKind ||
    !requestFingerprint ||
    replay.kind !== mutationKind ||
    replay.requestFingerprint !== requestFingerprint
  ) {
    throw new PlanningMutationConflictError();
  }
}

export async function getPlanningMutationReplayTx<T = never>(
  tx: PlanningTransaction,
  tripId: string,
  control?: PlanningMutationControl,
): Promise<T | null> {
  const operationId = control?.operationId?.trim();

  if (!operationId) return null;

  const replay = await tx.planningMutation.findUnique({
    where: {
      tripId_operationId: {
        tripId,
        operationId,
      },
    },
    select: {
      kind: true,
      requestFingerprint: true,
      result: true,
    },
  });

  if (!replay) return null;

  assertReplayMatches(replay, control ?? {});
  return replay.result as T;
}

export async function finalizePlanningMutationTx<T extends object>(
  tx: PlanningTransaction,
  input: {
    userId: string;
    tripId: string;
    kind: PlanningMutationKind;
    control?: PlanningMutationControl;
    result: T;
  },
): Promise<T & { revision: number }> {
  const expectedRevision = input.control?.expectedRevision;
  const operationId = input.control?.operationId?.trim();
  const mutationKind = input.control?.mutationKind;
  const requestFingerprint = input.control?.requestFingerprint;

  if (
    (mutationKind || requestFingerprint) &&
    (mutationKind !== input.kind ||
      !requestFingerprint ||
      !/^[a-f0-9]{64}$/.test(requestFingerprint))
  ) {
    throw new PlanningMutationConflictError();
  }

  const revision = await advanceTripRevision(
    tx,
    input.userId,
    input.tripId,
    expectedRevision,
  );

  if (revision === null) {
    throw new StalePlanningRevisionError();
  }

  const result = {
    ...input.result,
    revision,
  };

  if (operationId) {
    await tx.planningMutation.create({
      data: {
        tripId: input.tripId,
        operationId,
        kind: input.kind,
        requestFingerprint: requestFingerprint ?? null,
        requestedRevision: expectedRevision ?? null,
        resultingRevision: revision,
        resultVersion: mutationResultVersion,
        result: jsonResult(result),
      },
    });
  }

  return result;
}

async function loadReplayForOwner<T>(
  userId: string,
  tripId: string,
  control: PlanningMutationControl,
) {
  const operationId = control.operationId?.trim();

  if (!operationId) return null;

  return db.$transaction(async (tx) => {
    const trip = await tripForAction(tx, userId, tripId);

    if (!trip) return null;
    if (trip.status === "ARCHIVED") return { status: "archived" } as T;

    const replay: PlanningMutationReplay | null =
      await tx.planningMutation.findUnique({
        where: {
          tripId_operationId: {
            tripId,
            operationId,
          },
        },
        select: {
          kind: true,
          requestFingerprint: true,
          result: true,
          resultingRevision: true,
        },
      });

    if (!replay) return null;

    assertReplayMatches(replay, control);
    return replay.result as T;
  });
}

/**
 * The trip a change is for, locked, and the first result when a bound request
 * is a repeat. The result is read beside the start of the transaction, which
 * saves a round trip: one that is there never changes. One that is saved after
 * that read has moved the revision, so this request is found stale, and the
 * result is then read again (executePlanningMutation).
 */
async function checkRequest<T>(
  tx: PlanningTransaction,
  input: {
    userId: string;
    tripId: string;
    alsoChanges?: string[];
    control?: PlanningMutationControl;
  },
  replaying: Promise<T | null> | null,
): Promise<{ trip: LedgerTrip; replay: T | null }> {
  const trip = await lockTripForAction(
    tx,
    input.userId,
    input.tripId,
    input.alsoChanges,
  );

  // Preserve each domain service's established not-found/archived
  // result without exposing replay data across the ownership boundary.
  if (!replaying || !trip || trip.status === "ARCHIVED") {
    return { trip, replay: null };
  }

  const replay = await replaying;

  if (!replay && trip.planningRevision !== input.control?.expectedRevision) {
    throw new StalePlanningRevisionError();
  }

  return { trip, replay };
}

/**
 * How many changes may be open at once: fewer than the pool has connections
 * (10). An open change holds one and also reads on others. When such changes
 * hold them all, each waits for a connection that none of them gives back.
 */
const maxOpenChanges = 5;
// Counted once for the process, as the pool is (src/lib/db.ts): each route may
// load its own copy of this module.
const changes = ((
  globalThis as unknown as {
    openChanges?: { open: number; queue: (() => void)[] };
  }
).openChanges ??= { open: 0, queue: [] });

async function oneOfFew<T>(change: () => Promise<T>): Promise<T> {
  if (changes.open < maxOpenChanges) changes.open += 1;
  else await new Promise<void>((resolve) => changes.queue.push(resolve));
  try {
    return await change();
  } finally {
    // The place goes to the next in line, or back.
    const next = changes.queue.shift();
    if (next) next();
    else changes.open -= 1;
  }
}

/**
 * Runs one change to a trip. The trip's row is locked before `transaction` is
 * called, so a change that reaches it has the trip to itself until it is saved.
 */
export async function executePlanningMutation<T>(input: {
  userId: string;
  tripId: string;
  /** Other trips of the traveller the change may write to, locked with this one. */
  alsoChanges?: string[];
  control?: PlanningMutationControl;
  transactionOptions?: {
    maxWait?: number;
    timeout?: number;
  };
  /** `trip` is null when it is not the traveller's. */
  transaction: (tx: PlanningTransaction, trip: LedgerTrip) => Promise<T>;
}): Promise<T> {
  try {
    const control = input.control;
    const hasBoundRequest =
      control?.expectedRevision !== undefined &&
      Boolean(control.operationId && control.mutationKind) &&
      Boolean(control.requestFingerprint);
    const replaying = hasBoundRequest
      ? getPlanningMutationReplayTx<T>(db, input.tripId, control)
      : null;
    // Its answer, a conflict included, is only for the trip's owner.
    replaying?.catch(() => undefined);

    return await oneOfFew(() =>
      db.$transaction(async (tx) => {
        const { trip, replay } = await checkRequest(tx, input, replaying);

        return replay ?? input.transaction(tx, trip);
      }, input.transactionOptions),
    );
  } catch (error) {
    const operationId = input.control?.operationId?.trim();

    if (operationId && isUniqueConstraintError(error)) {
      const replay = await loadReplayForOwner<T>(
        input.userId,
        input.tripId,
        input.control ?? {},
      );

      if (replay) return replay;
    }

    if (error instanceof StalePlanningRevisionError) {
      if (operationId) {
        const replay = await loadReplayForOwner<T>(
          input.userId,
          input.tripId,
          input.control ?? {},
        );

        if (replay) return replay;
      }
    }

    throw error;
  }
}
