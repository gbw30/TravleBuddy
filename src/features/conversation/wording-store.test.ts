import { describe, expect, it } from "vitest";

import {
  readCardWordings,
  readWordings,
  recordWordings,
  type WordingRow,
} from "./wording-store";

type Row = WordingRow & { tripId: string; createdAt: Date };

/** A stand-in for the table: the unique key is trip, subject, facts key and who worded it. */
function fakeClient() {
  const rows: Row[] = [];
  const client = {
    // On a conflict, a settled answer replaces one kept to be tried again.
    $executeRaw: async (
      _sql: unknown,
      tripId: string,
      json: string,
      retried: string[],
    ) => {
      for (const row of JSON.parse(json) as WordingRow[]) {
        const held = rows.find(
          (r) =>
            r.tripId === tripId &&
            r.subject === row.subject &&
            r.factsKey === row.factsKey &&
            r.wordedBy === row.wordedBy,
        );
        if (!held)
          rows.push({ ...row, tripId, createdAt: new Date(rows.length) });
        else if (
          held.wordedBy === "template" &&
          held.fallback &&
          retried.includes(held.fallback) &&
          row.fallback &&
          !retried.includes(row.fallback)
        )
          Object.assign(held, {
            fallback: row.fallback,
            shown: row.shown,
            inputTokens: row.inputTokens ?? held.inputTokens,
            outputTokens: row.outputTokens ?? held.outputTokens,
          });
      }
    },
    wordingRecord: {
      findMany: async ({
        where,
      }: {
        where: {
          tripId: string;
          OR: { subject: { startsWith: string } }[];
        };
      }) =>
        rows
          .filter(
            (r) =>
              r.tripId === where.tripId &&
              where.OR.some(({ subject }) =>
                r.subject.startsWith(subject.startsWith),
              ),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    },
  };
  return { rows, client: client as never };
}

const row = (factsKey: string, shown: string): WordingRow => ({
  subject: "card:s1:p1",
  factsKey,
  sentences: [],
  shown,
  wordedBy: "template",
  fallback: "off",
});

describe("the wording record", () => {
  it("writes nothing for a repeat", async () => {
    const { rows, client } = fakeClient();
    await recordWordings(client, "t1", [row("k1", "A.")]);
    await recordWordings(client, "t1", [row("k1", "A.")]);
    expect(rows).toHaveLength(1);
  });

  it("makes a new row when a fact changes, and keeps the old one", async () => {
    const { client } = fakeClient();
    await recordWordings(client, "t1", [row("k1", "A.")]);
    await recordWordings(client, "t1", [row("k2", "B.")]);
    const read = await readWordings(client, "t1", ["card:s1:p1"]);
    expect(read.map((r) => r.shown)).toEqual(["B.", "A."]);
    expect(await readWordings(client, "t2", ["card:s1:p1"])).toEqual([]);
  });

  it("settles a row kept to be tried again, with the answer's tokens, and never unsettles one", async () => {
    const { rows, client } = fakeClient();
    await recordWordings(client, "t1", [row("k1", "A.")]);
    await recordWordings(client, "t1", [
      {
        ...row("k1", "A."),
        fallback: "claim",
        inputTokens: 400,
        outputTokens: 40,
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      fallback: "claim",
      inputTokens: 400,
      outputTokens: 40,
    });
    // A later read made with wording off, or one that timed out, leaves it settled.
    await recordWordings(client, "t1", [row("k1", "A.")]);
    await recordWordings(client, "t1", [
      { ...row("k1", "A."), fallback: "timeout" },
    ]);
    expect(rows[0].fallback).toBe("claim");
  });
});

describe("the recorded words of a place's card", () => {
  it("are asked for by trip and place, whatever slot the card stood in, the newest first", async () => {
    const asked: unknown[] = [];
    const found = [{ shown: "A.", sentences: [], createdAt: new Date(0) }];
    const client = {
      wordingRecord: {
        findMany: async (query: unknown) => {
          asked.push(query);
          return found;
        },
      },
    };
    expect(await readCardWordings(client as never, "t1", "p1")).toEqual(found);
    expect(asked).toEqual([
      {
        where: {
          tripId: "t1",
          subject: { startsWith: "card:", endsWith: ":p1" },
        },
        orderBy: { createdAt: "desc" },
        select: { shown: true, sentences: true, createdAt: true },
      },
    ]);
  });
});
