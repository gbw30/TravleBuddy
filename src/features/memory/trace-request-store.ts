import type { Prisma } from "@/generated/prisma/client";

import {
  TRACE_ABOUT,
  TRACE_KEPT_DAYS,
  TRACE_OPEN_MAX,
  type TraceAbout,
  type TraceRequestInput,
} from "./contracts";

type Client = Prisma.TransactionClient;

// Travellers asking where a fact about a place comes from (TB-TRU-08). The
// developer answers by email, with `npm run trace:requests`.

const select = {
  id: true,
  tripId: true,
  userId: true,
  placeId: true,
  placeName: true,
  about: true,
  note: true,
  createdAt: true,
} satisfies Prisma.TraceRequestSelect;

type Row = Prisma.TraceRequestGetPayload<{ select: typeof select }>;
export type TraceRequest = Omit<Row, "about"> & { about: TraceAbout };

const toRequest = (row: Row): TraceRequest => ({
  ...row,
  about: TRACE_ABOUT.find((about) => about === row.about) ?? "other",
});

/**
 * Saves a request, unless the same one is open already: the same trip, place, kind
 * and note. A new note is a new question. Refused while the account has
 * TRACE_OPEN_MAX open; a repeat of an open one still counts as saved.
 * Runs in a transaction: the lock on the trip's row makes two identical
 * requests at once wait for each other, so the second finds the first.
 */
export async function saveTraceRequest(
  tx: Client,
  request: TraceRequestInput & { userId: string; placeName: string },
): Promise<"saved" | "refused"> {
  const { tripId, userId, placeId, about, note } = request;
  // A request hangs from the trip's profile. An empty row reads as no row.
  await tx.tripProfile.createMany({ data: [{ tripId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT 1 FROM "trip_profiles" WHERE "trip_id" = ${tripId} FOR UPDATE`;
  const open = await tx.traceRequest.findFirst({
    where: { tripId, placeId, about, note, answeredAt: null },
    select: { id: true },
  });
  if (open) return "saved";
  // The lock is the trip's: requests at the same instant on two trips could
  // make one too many. Accepted.
  const waiting = await tx.traceRequest.count({
    where: { userId, answeredAt: null },
  });
  if (waiting >= TRACE_OPEN_MAX) return "refused";
  await tx.traceRequest.create({ data: request });
  return "saved";
}

/** The requests nobody has answered yet, the oldest first. */
export async function listOpenTraceRequests(
  client: Client,
): Promise<TraceRequest[]> {
  const rows = await client.traceRequest.findMany({
    where: { answeredAt: null },
    orderBy: { createdAt: "asc" },
    select,
  });
  return rows.map(toRequest);
}

/** Marks an open request answered. False when no open request has that id. */
export async function answerTraceRequest(
  client: Client,
  id: string,
  now: Date,
): Promise<boolean> {
  const { count } = await client.traceRequest.updateMany({
    where: { id, answeredAt: null },
    data: { answeredAt: now },
  });
  return count === 1;
}

/** Deletes the requests answered more than TRACE_KEPT_DAYS ago, and answers them (TB-TRU-10). */
export async function deleteOldTraceRequests(
  client: Client,
  now: Date,
): Promise<TraceRequest[]> {
  const before = new Date(now.getTime() - TRACE_KEPT_DAYS * 86_400_000);
  const rows = await client.traceRequest.findMany({
    where: { answeredAt: { lt: before } },
    orderBy: { createdAt: "asc" },
    select,
  });
  await client.traceRequest.deleteMany({
    where: { id: { in: rows.map((row) => row.id) } },
  });
  return rows.map(toRequest);
}
