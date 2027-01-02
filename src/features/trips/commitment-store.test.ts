import { describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";

import { addCommitment, updateCommitment } from "./commitment-store";
import { commitmentInputSchema } from "./contracts";

type Row = Record<string, unknown>;

// A one-row stand-in for the commitments table. As Prisma does, it leaves a
// column alone when its value is undefined.
function table(stored: Row | null) {
  const rows: Row[] = stored ? [stored] : [];
  const sent = (data: Row) =>
    Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
  const empty = {
    origin: null,
    destination: null,
    originTimeZone: null,
    destinationTimeZone: null,
    latitude: null,
    longitude: null,
  };
  const tx = {
    trip: { findFirst: async () => ({ status: "PLANNING" }) },
    tripDestination: { findMany: async () => [] },
    fixedCommitment: {
      count: async () => rows.length,
      findMany: async () => rows,
      create: async ({ data }: { data: Row }) => {
        rows.push({ id: "c1", ...empty, ...sent(data) });
      },
      updateMany: async ({ data }: { data: Row }) => {
        Object.assign(rows[0], sent(data));
        return { count: 1 };
      },
    },
  };
  return { rows, tx: tx as unknown as Prisma.TransactionClient };
}
const input = (over: object = {}) =>
  commitmentInputSchema.parse({
    kind: "TRANSPORT",
    title: "ANA to Japan",
    transportMode: "FLIGHT",
    ...over,
  });
const ends = { origin: "London (LHR)", destination: "Tokyo" };
const zones = {
  originTimeZone: "Europe/London",
  destinationTimeZone: "Asia/Tokyo",
};
const noRoute = {
  origin: null,
  destination: null,
  originTimeZone: null,
  destinationTimeZone: null,
};

describe("a ticket's route when it is added", () => {
  it("saves both ends with their zones, and answers the route", async () => {
    const { rows, tx } = table(null);
    const saved = await addCommitment(tx, "u", "t", input(ends), zones);
    expect(rows[0]).toMatchObject({ ...ends, ...zones });
    expect(saved).toMatchObject({
      commitments: [
        {
          transport: {
            mode: "FLIGHT",
            ...ends,
            originZone: "Europe/London",
            destinationZone: "Asia/Tokyo",
          },
        },
      ],
    });
  });

  it("saves a ticket without them as before, with no route", async () => {
    const { rows, tx } = table(null);
    const saved = await addCommitment(tx, "u", "t", input());
    expect(rows[0]).toMatchObject(noRoute);
    expect(saved).toMatchObject({ commitments: [{ transport: null }] });
  });
});

describe("a ticket's route when it is changed", () => {
  const change = async (over: object, found?: typeof zones) => {
    const { rows, tx } = table({ id: "c1", ...ends, ...zones });
    await updateCommitment(tx, "u", "t", "c1", input(over), found);
    return rows[0];
  };

  it("stays when the caller does not send the ends", async () => {
    expect(await change({ note: "Window seat" })).toMatchObject({
      note: "Window seat",
      ...ends,
      ...zones,
    });
  });

  it("goes, zones and all, when both are sent empty", async () => {
    expect(
      await change({ origin: "", destination: null }, zones),
    ).toMatchObject(noRoute);
  });

  it("never keeps the zone of an end that was replaced", async () => {
    expect(
      await change({ origin: "London (LHR)", destination: "Osaka" }),
    ).toMatchObject({
      destination: "Osaka",
      originTimeZone: null,
      destinationTimeZone: null,
    });
  });

  it("goes when the ticket becomes something else", async () => {
    expect(
      await change({ kind: "RESERVATION", transportMode: null }),
    ).toMatchObject(noRoute);
  });
});
