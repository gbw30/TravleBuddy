import type { Prisma } from "@/generated/prisma/client";

import type { DiscardReason } from "./contracts";
import { buildSlot } from "./who-chose";

type Client = Prisma.TransactionClient;
type Action = "PRESENTED" | "PICKED" | "SAVED" | "DISCARDED";

// Every card shown, picked, saved or turned down stays on record for the
// trip (TB-CRD-12).

/**
 * Records that cards were shown for a slot. A card already shown there is not
 * recorded twice. Answers the places shown there for the first time. Stamped
 * by this server, as picks are, so the two can be put in order.
 */
export async function recordPresented(
  client: Client,
  tripId: string,
  slotId: string,
  placeIds: string[],
): Promise<string[]> {
  if (placeIds.length === 0) return [];
  const rows = await client.$queryRaw<
    { placeId: string }[]
  >`INSERT INTO "card_events" ("trip_id", "slot_id", "place_id", "action", "created_at")
SELECT ${tripId}, ${slotId}, shown."id", 'PRESENTED', ${new Date()}::timestamp FROM unnest(${placeIds}::text[]) AS shown("id")
WHERE NOT EXISTS (
  SELECT 1 FROM "card_events" e
  WHERE e."trip_id" = ${tripId} AND e."slot_id" = ${slotId} AND e."place_id" = shown."id" AND e."action" = 'PRESENTED'
)
RETURNING "place_id" AS "placeId"`;
  const fresh = new Set(rows.map((row) => row.placeId));
  return placeIds.filter((id) => fresh.has(id));
}

/** The places already shown for a slot. */
export async function readPresented(
  client: Client,
  tripId: string,
  slotId: string,
): Promise<string[]> {
  const seen = await client.cardEvent.findMany({
    where: { tripId, slotId, action: "PRESENTED" },
    select: { placeId: true },
  });
  return seen.map((event) => event.placeId);
}

/** One thing that happened to a card, and when. */
export type CardRecord = {
  placeId: string;
  slotId: string;
  action: Action;
  createdAt: Date;
};

/** What happened to the cards of these places on the trip, for `whoChose`. */
export async function readCardRecord(
  client: Client,
  tripId: string,
  placeIds: string[],
): Promise<CardRecord[]> {
  if (placeIds.length === 0) return [];
  return client.cardEvent.findMany({
    where: {
      tripId,
      action: { in: ["PRESENTED", "PICKED"] },
      placeId: { in: placeIds },
    },
    select: { placeId: true, slotId: true, action: true, createdAt: true },
  });
}

/**
 * Records what a build put where. The build's own progress forgets a place
 * once it is moved; this stays, so it is never taken for the traveller's
 * choice (TB-RSN-05). Every time counts: a build can follow an undo.
 */
export async function recordBuilt(
  client: Client,
  tripId: string,
  placed: { slotId: string; placeId: string }[],
): Promise<void> {
  if (placed.length === 0) return;
  await client.cardEvent.createMany({
    data: placed.map(({ slotId, placeId }) => ({
      tripId,
      slotId: buildSlot(slotId),
      placeId,
      action: "PRESENTED" as const,
    })),
  });
}

/** Records one thing the traveller did with a card. */
export async function recordCard(
  client: Client,
  tripId: string,
  slotId: string,
  placeId: string,
  action: Exclude<Action, "PRESENTED" | "DISCARDED">,
): Promise<void> {
  await client.cardEvent.create({ data: { tripId, slotId, placeId, action } });
}

/** Records cards turned down: one entry per place and reason, or one with no reason. */
export async function recordDiscards(
  client: Client,
  tripId: string,
  slotId: string,
  placeIds: string[],
  reasons: DiscardReason[],
  note: string | null,
): Promise<void> {
  const given: (DiscardReason | null)[] = reasons.length > 0 ? reasons : [null];
  await client.cardEvent.createMany({
    data: placeIds.flatMap((placeId) =>
      given.map((reason) => ({
        tripId,
        slotId,
        placeId,
        action: "DISCARDED" as const,
        reason,
        note,
      })),
    ),
  });
}

/** The cards turned down in a trip, with the reasons given. */
export async function readDiscards(
  client: Client,
  tripId: string,
): Promise<{ placeId: string; reason: string | null }[]> {
  return client.cardEvent.findMany({
    where: { tripId, action: "DISCARDED" },
    select: { placeId: true, reason: true },
    orderBy: { createdAt: "asc" },
  });
}
