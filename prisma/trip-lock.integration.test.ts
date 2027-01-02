import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { lockTripForAction } from "@/features/trips";
import { db, disconnectDb } from "@/lib/db";

// Two changes of one trip at the same moment go one after the other
// (TB-SYS-07, issue 110). Only a real PostgreSQL can show that: the unit test
// beside the lock reads its SQL, and would pass if it locked nothing.
//
// It runs where DATABASE_TESTS=on: in the QA gate of a pull request, on that
// run's own PostgreSQL. It makes one user with two trips and deletes them.

const LIMITS = { timeout: 20_000, maxWait: 20_000 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a transaction holds the trip's row. Asks the database; waits for nothing. */
async function isLocked(tripId: string) {
  const free = await db.$queryRaw<unknown[]>`
    SELECT "id" FROM "trips" WHERE "id" = ${tripId}
    FOR NO KEY UPDATE SKIP LOCKED`;
  return free.length === 0;
}

describe.runIf(process.env.DATABASE_TESTS === "on")("the trip's lock", () => {
  const userId = randomUUID();
  let first: string;
  let second: string;

  beforeAll(async () => {
    await db.user.create({
      data: { id: userId, email: `trip-lock-${userId}@example.invalid` },
    });
    const trip = (title: string) =>
      db.trip.create({ data: { userId, title }, select: { id: true } });
    first = (await trip("Lock one")).id;
    second = (await trip("Lock two")).id;
  }, 30_000);

  afterAll(async () => {
    await db.user.delete({ where: { id: userId } });
    await disconnectDb();
  }, 30_000);

  /** A change that takes the lock and ends when it is told to. */
  function change(tripId: string, others: string[] = []) {
    let taken = () => {};
    let end = () => {};
    const held = new Promise<void>((resolve) => (taken = resolve));
    const told = new Promise<void>((resolve) => (end = resolve));
    const ended = db.$transaction(async (tx) => {
      await lockTripForAction(tx, userId, tripId, others);
      taken();
      await told;
    }, LIMITS);
    return { held, end, ended };
  }

  it("holds the trip until the change ends, and no other trip", async () => {
    const one = change(first);
    await one.held;
    expect(await isLocked(first)).toBe(true);
    expect(await isLocked(second)).toBe(false);
    one.end();
    await one.ended;
    expect(await isLocked(first)).toBe(false);
  }, 30_000);

  it("lets a row that only points at the trip be added meanwhile", async () => {
    const one = change(first);
    await one.held;
    const added = db.tripDestination
      .create({ data: { tripId: first, city: "Lisbon", country: "Portugal" } })
      .then(() => "added");
    const result = await Promise.race([added, wait(5_000)]);
    one.end();
    await Promise.all([one.ended, added]);
    expect(result).toBe("added");
  }, 30_000);

  it("takes two trips in the order of their ids, whichever is asked for", async () => {
    // In another order, two changes could each hold what the other waits for.
    const [low, high] = [first, second].sort();
    const one = change(high);
    await one.held;
    const other = change(high, [low]);
    let lowHeld = false;
    for (let tries = 0; tries < 20 && !lowHeld; tries++) {
      lowHeld = await isLocked(low);
      if (!lowHeld) await wait(250);
    }
    one.end();
    other.end();
    await Promise.all([one.ended, other.ended]);
    expect(lowHeld).toBe(true);
  }, 30_000);
});
