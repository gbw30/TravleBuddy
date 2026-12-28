import { StalePlanningRevisionError } from "@/features/planning";
import type { Prisma } from "@/generated/prisma/client";

import {
  buildProgressSchema,
  emptyPlanState,
  planStateSchema,
  type BuildProgress,
  type PlanState,
} from "./contracts";

type Client = Prisma.TransactionClient;

// Plan versions are append-only: a change adds a version and moves the
// plan's pointer; undo moves the pointer back to the parent (ADR-001). Each
// is one statement, because every statement is a round trip.

const toBuild = (saved: unknown): BuildProgress | null => {
  const parsed = buildProgressSchema.safeParse(saved);
  return parsed.success ? parsed.data : null;
};

/** The traveller's choices now in force. A trip with no plan yet has none. */
export async function readPlanState(
  client: Client,
  tripId: string,
): Promise<{
  state: PlanState;
  canUndo: boolean;
  fresh: boolean;
  /** The trip facts undoing this version puts back, unchecked: Trips' schema reads them. */
  restores: unknown;
  /** As `readBuild` answers it. */
  build: BuildProgress | null;
}> {
  // The plan and the version it points at: `id` is null before the first one.
  const [version] = await client.$queryRaw<
    {
      build: unknown;
      id: string | null;
      parentVersionId: string | null;
      state: unknown;
      restores: unknown;
    }[]
  >`SELECT p."build", v."id", v."parent_version_id" AS "parentVersionId", v."state", v."restores"
FROM "plans" p LEFT JOIN "plan_versions" v ON v."id" = p."active_version_id"
WHERE p."trip_id" = ${tripId}`;
  // A saved state that no longer fits the schema is not trusted.
  const parsed = planStateSchema.safeParse(version?.state);
  return {
    state: parsed.success ? parsed.data : emptyPlanState,
    canUndo: Boolean(version?.parentVersionId),
    // No version yet: nobody has chosen anything, the pace included.
    fresh: !version?.id,
    restores: version?.restores ?? null,
    build: toBuild(version?.build),
  };
}

/**
 * Saves the choices as a new version and makes it the one in force. A facts
 * save passes the facts it replaced, for Undo to put back with the picks.
 *
 * The parts of the statement do not see each other's rows, so the plan row
 * takes its pointer from what the insert returns. That row may not exist yet:
 * the version's foreign key to it is checked when the whole statement is done.
 * Of two changes at once the key on (trip, version) lets one add the next
 * version. The other waits for it, then adds nothing and is refused as stale,
 * as every change that adds a version also moves its trip's revision.
 */
export async function writePlanVersion(
  tx: Client,
  tripId: string,
  state: PlanState,
  summary: string,
  restores?: object,
): Promise<void> {
  const saved = JSON.stringify(planStateSchema.parse(state));
  const replaced = restores ? JSON.stringify(restores) : null;
  const written = await tx.$executeRaw`WITH "added" AS (
  INSERT INTO "plan_versions" ("trip_id", "version", "parent_version_id", "state", "summary", "restores", "created_at")
  SELECT ${tripId}::text,
    COALESCE((SELECT MAX("version") FROM "plan_versions" WHERE "trip_id" = ${tripId}), 0) + 1,
    (SELECT "active_version_id" FROM "plans" WHERE "trip_id" = ${tripId}),
    ${saved}::jsonb, ${summary.slice(0, 200)}::text, ${replaced}::jsonb, ${new Date()}::timestamp
  ON CONFLICT ("trip_id", "version") DO NOTHING
  RETURNING "trip_id", "id"
)
INSERT INTO "plans" ("trip_id", "active_version_id")
SELECT "trip_id", "id" FROM "added"
ON CONFLICT ("trip_id") DO UPDATE SET "active_version_id" = EXCLUDED."active_version_id"`;
  if (written !== 1) throw new StalePlanningRevisionError();
}

/** How far the trip's build has come, or null when none was started. */
export async function readBuild(
  client: Client,
  tripId: string,
): Promise<BuildProgress | null> {
  const plan = await client.plan.findUnique({
    where: { tripId },
    select: { build: true },
  });
  return toBuild(plan?.build);
}

export async function writeBuild(
  tx: Client,
  tripId: string,
  progress: BuildProgress,
): Promise<void> {
  const build = buildProgressSchema.parse(progress);
  await tx.plan.upsert({
    where: { tripId },
    create: { tripId, build },
    update: { build },
  });
}

/**
 * The slots whose place the build chose and the traveller has left there.
 * They are the agent's choices, not the traveller's. By slot: the same place
 * can be the build's on one day and the traveller's on another.
 */
export function builtSlots(
  progress: BuildProgress | null,
  state: PlanState,
): string[] {
  return Object.entries(progress?.built ?? {}).flatMap(([slot, placeId]) =>
    state.picks[slot]?.placeId === placeId ? [slot] : [],
  );
}

/** Returns the plan to the version before the last change. False when there is none. */
export async function undoPlan(tx: Client, tripId: string): Promise<boolean> {
  const moved =
    await tx.$executeRaw`UPDATE "plans" p SET "active_version_id" = v."parent_version_id"
FROM "plan_versions" v
WHERE p."trip_id" = ${tripId} AND v."id" = p."active_version_id" AND v."parent_version_id" IS NOT NULL`;
  return moved === 1;
}

/**
 * Copies one trip's plan into another as its first version (TB-SYS-14), the
 * groundwork for starting from a template. No screen uses it yet.
 */
export async function copyPlan(
  tx: Client,
  fromTripId: string,
  toTripId: string,
): Promise<void> {
  const { state } = await readPlanState(tx, fromTripId);
  await writePlanVersion(tx, toTripId, state, "Copied from another trip");
}
