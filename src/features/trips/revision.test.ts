import { expect, it, vi } from "vitest";

import { lockTripForAction } from "./revision";

it("locks the traveller's own trips in the order of their ids, and answers the one asked for", async () => {
  const trip = { id: "b", status: "PLANNING", planningRevision: 3 };
  const $queryRaw = vi.fn().mockResolvedValue([{ ...trip, id: "a" }, trip]);
  expect(
    await lockTripForAction({ $queryRaw } as never, "user-1", "b", ["a"]),
  ).toEqual(trip);
  const sql = $queryRaw.mock.calls[0][0].join("?").replace(/\s+/g, " ");
  expect(sql).toContain('"user_id" = ?');
  // One order for everyone, or two changes of the same trips wait for each
  // other. Not FOR UPDATE: that would also stop rows that only point at the
  // trip, such as the cards a page records while it is read.
  expect(sql).toMatch(/ORDER BY "id" FOR NO KEY UPDATE$/);

  // Another's trip, or one deleted while this waited for it.
  $queryRaw.mockResolvedValue([{ ...trip, id: "a" }]);
  expect(
    await lockTripForAction({ $queryRaw } as never, "user-1", "b", ["a"]),
  ).toBeNull();
});
