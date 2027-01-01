import {
  bindPlanningMutationControl,
  executePlanningMutation,
  finalizePlanningMutationTx,
  PlanningMutationConflictError,
  StalePlanningRevisionError,
  type PlanningMutationKind,
  type PlanningTransaction,
} from "@/features/planning";
import type { Refused } from "@/features/trips";

// One change to an existing trip. It spans two services: the Trips service
// makes the change and the Conversation service's ledger records it, in one
// transaction (ADR-008 rule 3). Shared transactions are listed in
// docs/architecture/service-borders.md.

export type TripActionOutcome<T> =
  | { status: "ok"; data: T; revision: number }
  | { status: Refused | "stale" | "conflict" | "too_many" }
  | { status: "refused"; message: string };

/**
 * A change the plan's rules do not allow, such as a move onto a booked item.
 * Nothing is saved, and the message is shown to the traveller (TB-ITN-10).
 */
export class Refusal {
  constructor(readonly message: string) {}
}

type Applied<T> = T | Refused | "too_many" | Refusal;

/**
 * Time for a change that lays the plan out twice, or that first waits for
 * another change to the same trip to be saved.
 */
const CHANGE_TIME = { maxWait: 10_000, timeout: 20_000 };

/**
 * Runs `apply` once per operation id, with the trip's row locked. A repeat
 * returns the first result, a different request under the same id is a
 * conflict, and a request made against an older revision is stale (TB-SYS-05
 * to TB-SYS-07).
 */
export async function runTripAction<T extends object>(input: {
  userId: string;
  tripId: string;
  kind: PlanningMutationKind;
  control: { operationId: string; expectedRevision: number };
  /** The validated request, without the control fields. It identifies a repeat. */
  request: unknown;
  apply: (tx: PlanningTransaction) => Promise<Applied<T>>;
  /**
   * Refuses a trip that is archived or not the traveller's before `apply`, as
   * findEditable does, from the ledger's own read of it. The trip is locked
   * from then on, so it cannot be archived meanwhile.
   */
  editable?: boolean;
  /** Other trips of the traveller `apply` may write to. They are locked with this one. */
  alsoChanges?: string[];
  /** Another time limit than CHANGE_TIME. */
  transactionOptions?: { maxWait?: number; timeout?: number };
}): Promise<TripActionOutcome<T>> {
  const control = bindPlanningMutationControl(
    input.control,
    input.kind,
    input.request,
  );

  try {
    const outcome = await executePlanningMutation<
      TripActionOutcome<T> | { status: "archived" }
    >({
      userId: input.userId,
      tripId: input.tripId,
      control,
      alsoChanges: input.alsoChanges,
      transactionOptions: input.transactionOptions ?? CHANGE_TIME,
      transaction: async (tx, trip) => {
        if (input.editable && !trip) return { status: "not_found" };
        if (input.editable && trip?.status === "ARCHIVED") {
          return { status: "archived" };
        }
        const applied = await input.apply(tx);
        if (typeof applied === "string" || applied instanceof Refusal) {
          // The finalizer proves the revision of a change it records. This
          // answer, and what was saved with it, hold for that revision only.
          // The ledger leaves that to us for an archived trip.
          if (
            trip &&
            trip.planningRevision !== input.control.expectedRevision
          ) {
            throw new StalePlanningRevisionError();
          }
          return typeof applied === "string"
            ? { status: applied }
            : { status: "refused", message: applied.message };
        }
        return finalizePlanningMutationTx(tx, {
          userId: input.userId,
          tripId: input.tripId,
          kind: input.kind,
          control,
          result: { status: "ok" as const, data: applied },
        });
      },
    });
    return outcome as TripActionOutcome<T>;
  } catch (error) {
    if (error instanceof StalePlanningRevisionError) return { status: "stale" };
    if (error instanceof PlanningMutationConflictError) {
      return { status: "conflict" };
    }
    throw error;
  }
}
