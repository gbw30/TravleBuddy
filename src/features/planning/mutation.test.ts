import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    // The lock on the trip's row, which answers the trip as it is then.
    $queryRaw: vi.fn(),
    trip: {
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
    },
    planningMutation: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  // The same tables, inside a transaction and outside one.
  return { tx, db: { ...tx, $transaction: vi.fn() } };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));

import {
  executePlanningMutation,
  finalizePlanningMutationTx,
  getPlanningMutationReplayTx,
  PlanningMutationConflictError,
  StalePlanningRevisionError,
} from "./mutation";

const locked = (over: object = {}) => ({
  id: "trip_1",
  status: "PLANNING",
  planningRevision: 3,
  ...over,
});

describe("planning mutation finalizer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.$transaction.mockImplementation((callback) => callback(mocks.tx));
    mocks.tx.trip.updateMany.mockResolvedValue({ count: 1 });
    mocks.tx.trip.findUniqueOrThrow.mockResolvedValue({ planningRevision: 4 });
    mocks.tx.trip.findFirst.mockResolvedValue(locked());
    mocks.tx.$queryRaw.mockResolvedValue([locked()]);
    mocks.tx.planningMutation.findUnique.mockResolvedValue(null);
    mocks.tx.planningMutation.create.mockResolvedValue({ id: "mutation_1" });
  });

  it("increments once and stores a versioned compact replay result", async () => {
    const result = await finalizePlanningMutationTx(mocks.tx as never, {
      userId: "user_1",
      tripId: "trip_1",
      kind: "plan_pick",
      control: { expectedRevision: 3, operationId: " operation_1 " },
      result: { status: "selected" as const },
    });

    expect(result).toEqual({ status: "selected", revision: 4 });
    expect(mocks.tx.trip.updateMany).toHaveBeenCalledOnce();
    expect(mocks.tx.trip.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: "trip_1",
        userId: "user_1",
        planningRevision: 3,
      }),
      data: {
        planningRevision: { increment: 1 },
        tripVersion: { increment: 1 },
      },
    });
    expect(mocks.tx.planningMutation.create).toHaveBeenCalledWith({
      data: {
        tripId: "trip_1",
        operationId: "operation_1",
        kind: "plan_pick",
        requestFingerprint: null,
        requestedRevision: 3,
        resultingRevision: 4,
        resultVersion: 1,
        result: { status: "selected", revision: 4 },
      },
    });
  });

  it("returns a sequential replay before evaluating an old revision", async () => {
    mocks.tx.planningMutation.findUnique.mockResolvedValue({
      kind: "plan_pick",
      requestFingerprint: "a".repeat(64),
      result: { status: "selected", revision: 2 },
    });

    const result = await mocks.db.$transaction(async (tx: typeof mocks.tx) => {
      const replay = await getPlanningMutationReplayTx<{
        status: string;
        revision: number;
      }>(tx as never, "trip_1", {
        expectedRevision: 1,
        operationId: "operation_1",
        mutationKind: "plan_pick",
        requestFingerprint: "a".repeat(64),
      });

      if (replay) return replay;

      return finalizePlanningMutationTx(tx as never, {
        userId: "user_1",
        tripId: "trip_1",
        kind: "plan_pick",
        result: { status: "selected" },
      });
    });

    expect(result).toEqual({ status: "selected", revision: 2 });
    expect(mocks.tx.trip.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a request made against an older revision, without running it", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([locked({ planningRevision: 8 })]);
    const domainWrite = vi.fn();
    const control = {
      expectedRevision: 7,
      operationId: "00000000-0000-4000-8000-000000000002",
      mutationKind: "plan_remove" as const,
      requestFingerprint: "b".repeat(64),
    };

    await expect(
      executePlanningMutation({
        userId: "user_1",
        tripId: "trip_1",
        control,
        transaction: async (tx) => {
          domainWrite();
          return finalizePlanningMutationTx(tx, {
            userId: "user_1",
            tripId: "trip_1",
            kind: "plan_remove",
            control,
            result: { status: "rejected" },
          });
        },
      }),
    ).rejects.toBeInstanceOf(StalePlanningRevisionError);

    expect(domainWrite).not.toHaveBeenCalled();
    expect(mocks.tx.trip.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.planningMutation.create).not.toHaveBeenCalled();
  });

  // Issue 110: a pick wrote the plan and then the trip's row, a save of dates
  // the other way round, and each waited for the row the other held.
  it("locks the trip's row before a change reads or writes anything", async () => {
    const order: string[] = [];
    mocks.tx.$queryRaw.mockImplementation(async (sql: string[]) => {
      order.push(/FOR NO KEY UPDATE/.test(sql.join("?")) ? "lock" : "read");
      return [locked()];
    });
    mocks.tx.trip.updateMany.mockImplementation(async () => {
      order.push("revision");
      return { count: 1 };
    });
    mocks.tx.planningMutation.create.mockImplementation(async () => {
      order.push("ledger");
    });
    const control = {
      expectedRevision: 3,
      operationId: "00000000-0000-4000-8000-000000000006",
      mutationKind: "plan_pick" as const,
      requestFingerprint: "d".repeat(64),
    };
    const transaction = vi.fn(async (tx, trip) => {
      order.push("change");
      expect(trip).toEqual(locked());
      return finalizePlanningMutationTx(tx, {
        userId: "user_1",
        tripId: "trip_1",
        kind: "plan_pick",
        control,
        result: {},
      });
    });
    await executePlanningMutation({
      userId: "user_1",
      tripId: "trip_1",
      alsoChanges: ["trip_0"],
      control,
      transaction,
    });
    expect(order).toEqual(["lock", "change", "revision", "ledger"]);
    // All the trips it changes, in the one statement.
    expect(mocks.tx.$queryRaw.mock.calls[0].slice(1)).toEqual([
      ["trip_1", "trip_0"],
      "user_1",
    ]);

    // A change without a bound request takes the lock as well.
    order.length = 0;
    await executePlanningMutation({
      userId: "user_1",
      tripId: "trip_1",
      transaction: async () => order.push("change"),
    });
    expect(order).toEqual(["lock", "change"]);
  });

  it("opens fewer changes at once than there are connections, and all get their turn", async () => {
    let open = 0;
    let most = 0;
    mocks.db.$transaction.mockImplementation(async (callback) => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 2));
      try {
        return await callback(mocks.tx);
      } finally {
        open -= 1;
      }
    });
    const change = (i: number) =>
      executePlanningMutation({
        userId: "user_1",
        tripId: "trip_1",
        transaction: async () => {
          // One that fails gives its place back too.
          if (i % 3 === 0) throw new Error("refused");
          return i;
        },
      }).catch(() => "failed");
    for (const round of [0, 1]) {
      const answers = await Promise.all(
        Array.from({ length: 24 }, (_, i) => change(i)),
      );
      expect(answers, `round ${round}`).toEqual(
        Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? "failed" : i)),
      );
    }
    expect(most).toBe(5);
  });

  it("rejects operation-id reuse with a different request binding", async () => {
    mocks.tx.planningMutation.findUnique.mockResolvedValue({
      kind: "plan_pick",
      requestFingerprint: "a".repeat(64),
      result: { status: "selected", revision: 4 },
    });
    const domainWrite = vi.fn();

    await expect(
      executePlanningMutation({
        userId: "user_1",
        tripId: "trip_1",
        control: {
          expectedRevision: 3,
          operationId: "00000000-0000-4000-8000-000000000003",
          mutationKind: "plan_remove",
          requestFingerprint: "b".repeat(64),
        },
        transaction: async () => {
          domainWrite();
          return { status: "rejected" as const };
        },
      }),
    ).rejects.toBeInstanceOf(PlanningMutationConflictError);

    expect(domainWrite).not.toHaveBeenCalled();
    expect(mocks.tx.trip.updateMany).not.toHaveBeenCalled();
  });

  it("keeps a reused operation id from anyone but the trip's owner", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([]);
    // Bound to another request: a conflict, but only for the owner to know.
    mocks.tx.planningMutation.findUnique.mockResolvedValue({
      kind: "plan_pick",
      requestFingerprint: "a".repeat(64),
      result: { status: "selected", revision: 4 },
    });
    const transaction = vi.fn(async () => ({ status: "not_found" }));

    const result = await executePlanningMutation({
      userId: "other_user",
      tripId: "trip_1",
      control: {
        expectedRevision: 3,
        operationId: "00000000-0000-4000-8000-000000000005",
        mutationKind: "plan_remove",
        requestFingerprint: "b".repeat(64),
      },
      transaction,
    });

    expect(result).toEqual({ status: "not_found" });
    expect(transaction).toHaveBeenCalledWith(mocks.tx, null);
  });

  it("recovers a committed replay after a concurrent operation-id collision", async () => {
    mocks.tx.planningMutation.create.mockRejectedValueOnce({ code: "P2002" });
    mocks.tx.planningMutation.findUnique.mockResolvedValueOnce({
      result: { status: "selected", revision: 4 },
      resultingRevision: 4,
    });
    const domainWrite = vi.fn();

    const result = await executePlanningMutation({
      userId: "user_1",
      tripId: "trip_1",
      control: { expectedRevision: 3, operationId: "operation_3" },
      transaction: async (tx) => {
        domainWrite();
        return finalizePlanningMutationTx(tx, {
          userId: "user_1",
          tripId: "trip_1",
          kind: "plan_pick",
          control: { expectedRevision: 3, operationId: "operation_3" },
          result: { status: "selected" },
        });
      },
    });

    expect(domainWrite).toHaveBeenCalledOnce();
    expect(result).toEqual({ status: "selected", revision: 4 });
    expect(mocks.tx.trip.findFirst).toHaveBeenCalledBefore(
      mocks.tx.planningMutation.findUnique,
    );
  });

  it("returns a committed identical replay when the revision race is lost", async () => {
    const control = {
      expectedRevision: 3,
      operationId: "00000000-0000-4000-8000-000000000004",
      mutationKind: "plan_pick" as const,
      requestFingerprint: "c".repeat(64),
    };
    // The same request went through while this one waited for the trip.
    mocks.tx.$queryRaw.mockResolvedValue([locked({ planningRevision: 4 })]);
    mocks.tx.planningMutation.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        kind: "plan_pick",
        requestFingerprint: "c".repeat(64),
        result: { status: "selected", revision: 4 },
        resultingRevision: 4,
      });

    const result = await executePlanningMutation({
      userId: "user_1",
      tripId: "trip_1",
      control,
      transaction: (tx) =>
        finalizePlanningMutationTx(tx, {
          userId: "user_1",
          tripId: "trip_1",
          kind: "plan_pick",
          control,
          result: { status: "selected" },
        }),
    });

    expect(result).toEqual({ status: "selected", revision: 4 });
  });

  it("does not expose a replay until trip ownership is verified", async () => {
    mocks.tx.planningMutation.create.mockRejectedValueOnce({ code: "P2002" });
    mocks.tx.trip.findFirst.mockResolvedValueOnce(null);

    await expect(
      executePlanningMutation({
        userId: "other_user",
        tripId: "trip_1",
        control: { operationId: "operation_4" },
        transaction: (tx) =>
          finalizePlanningMutationTx(tx, {
            userId: "other_user",
            tripId: "trip_1",
            kind: "plan_pick",
            control: { operationId: "operation_4" },
            result: { status: "selected" },
          }),
      }),
    ).rejects.toEqual({ code: "P2002" });

    expect(mocks.tx.planningMutation.findUnique).not.toHaveBeenCalled();
  });

  it("returns archived before loading a collision replay", async () => {
    mocks.tx.planningMutation.create.mockRejectedValueOnce({ code: "P2002" });
    mocks.tx.trip.findFirst.mockResolvedValueOnce({
      id: "trip_1",
      status: "ARCHIVED",
    });

    const result = await executePlanningMutation({
      userId: "user_1",
      tripId: "trip_1",
      control: { operationId: "operation_archived" },
      transaction: (tx) =>
        finalizePlanningMutationTx(tx, {
          userId: "user_1",
          tripId: "trip_1",
          kind: "plan_pick",
          control: { operationId: "operation_archived" },
          result: { status: "selected" },
        }),
    });

    expect(result).toEqual({ status: "archived" });
    expect(mocks.tx.planningMutation.findUnique).not.toHaveBeenCalled();
  });

  it("rejects ledger results larger than 64 KiB", async () => {
    await expect(
      finalizePlanningMutationTx(mocks.tx as never, {
        userId: "user_1",
        tripId: "trip_1",
        kind: "conversation_turn",
        control: { operationId: "operation_5" },
        result: { status: "saved", content: "x".repeat(70 * 1024) },
      }),
    ).rejects.toThrow("64 KiB ledger limit");

    expect(mocks.tx.planningMutation.create).not.toHaveBeenCalled();
  });
});
