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
  await client.wordingRecord.createMany({
    data: rows.map((row) => ({
      ...row,
      tripId,
      sentences: row.sentences as unknown as Prisma.InputJsonValue,
    })),
    skipDuplicates: true,
  });
  // The key holds one template row, so a settled answer (a failed check, a
  // reply that could not be used) replaces one kept only to be tried again.
  // Otherwise it is lost, and every read pays the model for it again.
  for (const row of rows) {
    if (
      row.wordedBy !== "template" ||
      !row.fallback ||
      RETRIED.includes(row.fallback)
    )
      continue;
    await client.wordingRecord.updateMany({
      where: {
        tripId,
        subject: row.subject,
        factsKey: row.factsKey,
        wordedBy: "template",
        fallback: { in: RETRIED },
      },
      data: {
        fallback: row.fallback,
        shown: row.shown,
        inputTokens: row.inputTokens ?? undefined,
        outputTokens: row.outputTokens ?? undefined,
      },
    });
  }
}

/** What was recorded for these subjects, the newest first. */
export async function readWordings(
  client: Client,
  tripId: string,
  subjects: string[],
): Promise<(WordingRow & { createdAt: Date })[]> {
  if (subjects.length === 0) return [];
  const rows = await client.wordingRecord.findMany({
    where: { tripId, subject: { in: subjects } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    ...row,
    sentences: row.sentences as unknown as Sentence[],
    wordedBy: row.wordedBy === "model" ? "model" : "template",
  }));
}
