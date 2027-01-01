import { describe, expect, it } from "vitest";

import {
  readCardRecord,
  readDiscards,
  recordBuilt,
  readPresented,
  recordCard,
  recordDiscards,
  recordPresented,
} from "./card-store";

type Row = {
  tripId: string;
  slotId: string;
  placeId: string;
  action: string;
  reason?: string | null;
  note?: string | null;
};

/** A stand-in for the card_events table. */
function fakeClient() {
  const rows: Row[] = [];
  const client = {
    // Adds each place not yet shown for the slot, and answers those added.
    $queryRaw: async (
      _sql: unknown,
      tripId: string,
      slotId: string,
      _at: Date,
      placeIds: string[],
    ) => {
      const fresh = placeIds.filter(
        (placeId) =>
          !rows.some(
            (row) =>
              row.tripId === tripId &&
              row.slotId === slotId &&
              row.placeId === placeId &&
              row.action === "PRESENTED",
          ),
      );
      rows.push(
        ...fresh.map((placeId) => ({
          tripId,
          slotId,
          placeId,
          action: "PRESENTED",
        })),
      );
      return fresh.map((placeId) => ({ placeId }));
    },
    cardEvent: {
      findMany: async ({
        where,
      }: {
        where: {
          tripId: string;
          action?: string | { in: string[] };
          slotId?: string;
          placeId?: { in: string[] };
        };
      }) =>
        rows.filter(
          (row) =>
            row.tripId === where.tripId &&
            (!where.action ||
              (typeof where.action === "string"
                ? row.action === where.action
                : where.action.in.includes(row.action))) &&
            (!where.slotId || row.slotId === where.slotId) &&
            (!where.placeId || where.placeId.in.includes(row.placeId)),
        ),
      createMany: async ({ data }: { data: Row[] }) => void rows.push(...data),
      create: async ({ data }: { data: Row }) => void rows.push(data),
    },
  };
  return { client: client as never, rows };
}

describe("the record of cards", () => {
  it("records each card shown for a slot once", async () => {
    const { client, rows } = fakeClient();
    expect(
      await recordPresented(client, "trip-1", "d2-morning", ["a", "b", "c"]),
    ).toEqual(["a", "b", "c"]);
    // Only the card shown here for the first time is new.
    expect(
      await recordPresented(client, "trip-1", "d2-morning", ["b", "c", "d"]),
    ).toEqual(["d"]);
    expect(await recordPresented(client, "trip-1", "d2-morning", [])).toEqual(
      [],
    );

    expect(rows.map((row) => row.placeId)).toEqual(["a", "b", "c", "d"]);
    expect(rows.every((row) => row.action === "PRESENTED")).toBe(true);
    expect(await readPresented(client, "trip-1", "d2-morning")).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(await readPresented(client, "trip-1", "d3-morning")).toEqual([]);
  });

  it("records a card shown again for another slot", async () => {
    const { client, rows } = fakeClient();
    await recordPresented(client, "trip-1", "d2-morning", ["a"]);
    await recordPresented(client, "trip-1", "d3-morning", ["a"]);
    expect(rows).toHaveLength(2);
  });

  it("records a pick and a save", async () => {
    const { client, rows } = fakeClient();
    await recordCard(client, "trip-1", "d2-morning", "a", "PICKED");
    await recordCard(client, "trip-1", "shelf", "b", "SAVED");
    expect(rows.map((row) => [row.action, row.placeId, row.slotId])).toEqual([
      ["PICKED", "a", "d2-morning"],
      ["SAVED", "b", "shelf"],
    ]);
  });

  it("reads what happened to the places asked for, and asks nothing for none", async () => {
    const { client } = fakeClient();
    await recordPresented(client, "trip-1", "d2-morning", ["a", "b"]);
    await recordCard(client, "trip-1", "d2-morning", "a", "PICKED");
    await recordDiscards(client, "trip-1", "d2-morning", ["a"], [], null);
    await recordCard(client, "trip-2", "d2-morning", "a", "PICKED");
    expect(
      (await readCardRecord(client, "trip-1", ["a"])).map((row) => row.action),
    ).toEqual(["PRESENTED", "PICKED"]);
    expect(await readCardRecord(null as never, "trip-1", [])).toEqual([]);
  });

  it("records what a build placed, every time, apart from cards shown for the slot", async () => {
    const { client, rows } = fakeClient();
    const placed = [{ slotId: "d2-morning", placeId: "a" }];
    await recordBuilt(client, "trip-1", placed);
    await recordBuilt(client, "trip-1", placed);
    await recordBuilt(client, "trip-1", []);
    expect(rows.map((row) => [row.action, row.slotId, row.placeId])).toEqual([
      ["PRESENTED", "build:d2-morning", "a"],
      ["PRESENTED", "build:d2-morning", "a"],
    ]);
    expect(await readPresented(client, "trip-1", "d2-morning")).toEqual([]);
  });

  it("records a discard for each place and reason, or one with no reason", async () => {
    const { client, rows } = fakeClient();
    await recordDiscards(
      client,
      "trip-1",
      "d2-morning",
      ["a", "b"],
      ["too_far", "too_busy"],
      "Tired legs",
    );
    await recordDiscards(client, "trip-1", "d2-morning", ["c"], [], null);

    expect(rows.map((row) => [row.placeId, row.reason, row.note])).toEqual([
      ["a", "too_far", "Tired legs"],
      ["a", "too_busy", "Tired legs"],
      ["b", "too_far", "Tired legs"],
      ["b", "too_busy", "Tired legs"],
      ["c", null, null],
    ]);
    expect(await readDiscards(client, "trip-1")).toHaveLength(5);
    expect(await readDiscards(client, "trip-2")).toEqual([]);
  });
});
