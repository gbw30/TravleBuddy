import type { Prisma } from "@/generated/prisma/client";
import type { Sentence } from "@/lib/wording";

type Client = Prisma.TransactionClient;

// The words shown to a traveller, with the sentences and facts they were made
// from. A repeat of the same words writes nothing; a changed fact is a new
// row, and the old one stays.

export type WordingRow = {
  subject: string;
  factsKey: string;
  sentences: Sentence[];
  shown: string;
  wordedBy: "template" | "model";
  fallback?: string | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
};

/** Fallbacks that mean "try again on the next read"; any other is a settled answer. */
export const RETRIED = ["off", "cap", "timeout", "error"];

export async function recordWordings(
  client: Client,
  tripId: string,
  rows: WordingRow[],
): Promise<void> {
  if (rows.length === 0) return;
  // The key holds one template row, so a settled answer (a failed check, a
  // reply that could not be used) replaces one kept only to be tried again.
  // Otherwise it is lost, and every read pays the model for it again.
  await client.$executeRaw`INSERT INTO "wording_records" AS w ("trip_id", "created_at", "subject", "facts_key", "sentences", "shown", "worded_by", "fallback", "model", "input_tokens", "output_tokens")
SELECT ${tripId}, now() AT TIME ZONE 'UTC', r.* FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
  AS r("subject" text, "factsKey" text, "sentences" jsonb, "shown" text, "wordedBy" text, "fallback" text, "model" text, "inputTokens" int, "outputTokens" int)
ON CONFLICT ("trip_id", "subject", "facts_key", "worded_by") DO UPDATE SET
  "fallback" = EXCLUDED."fallback", "shown" = EXCLUDED."shown",
  "input_tokens" = coalesce(EXCLUDED."input_tokens", w."input_tokens"),
  "output_tokens" = coalesce(EXCLUDED."output_tokens", w."output_tokens")
WHERE w."worded_by" = 'template' AND w."fallback" = ANY(${RETRIED}) AND EXCLUDED."fallback" <> ALL(${RETRIED})`;
}

/** What a wording record says was shown for its facts, without what it was made from. */
export type ShownWording = Pick<
  WordingRow,
  "subject" | "factsKey" | "shown" | "fallback"
> & { wordedBy: string };

/** What was recorded for the subjects that start so, the newest first. */
export async function readWordings(
  client: Client,
  tripId: string,
  subjects: string[],
): Promise<ShownWording[]> {
  if (subjects.length === 0) return [];
  return client.wordingRecord.findMany({
    where: {
      tripId,
      OR: subjects.map((startsWith) => ({ subject: { startsWith } })),
    },
    orderBy: { createdAt: "desc" },
    select: {
      subject: true,
      factsKey: true,
      shown: true,
      wordedBy: true,
      fallback: true,
    },
  });
}

/** The words once shown on a place's card, with the sentences they were made from. */
export type CardWording = {
  shown: string;
  sentences: Sentence[];
  createdAt: Date;
};

/** What was recorded for a place's card in a trip, whatever slot it stood in, the newest first. */
export async function readCardWordings(
  client: Client,
  tripId: string,
  placeId: string,
): Promise<CardWording[]> {
  const rows = await client.wordingRecord.findMany({
    // "card:<slotId>:<placeId>"
    where: {
      tripId,
      subject: { startsWith: "card:", endsWith: `:${placeId}` },
    },
    orderBy: { createdAt: "desc" },
    select: { shown: true, sentences: true, createdAt: true },
  });
  // Written only by recordWordings, from sentences.
  return rows.map((row) => ({
    ...row,
    sentences: row.sentences as unknown as Sentence[],
  }));
}
