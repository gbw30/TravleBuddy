import { describe, expect, it } from "vitest";

import { TRACE_OPEN_MAX, TRACE_TOO_MANY } from "./contracts";
import { fakeMemoryClient } from "./fake-memory-client";
import {
  answerTraceRequest,
  deleteOldTraceRequests,
  listOpenTraceRequests,
  saveTraceRequest,
} from "./trace-request-store";
import {
  readTripDifference,
  readTripSaid,
  readTripTaste,
} from "./trip-profile-store";

const now = new Date("2027-01-01T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const asked = {
  tripId: "t1",
  userId: "u1",
  placeId: "p1",
  placeName: "Senso-ji",
  about: "hours" as const,
  note: null,
};
const saved = (id: string, over: object) => ({ ...asked, id, ...over });

describe("saving a trace request", () => {
  it("makes the trip's profile row when it is missing, and that row says nothing", async () => {
    const { client, rows } = fakeMemoryClient();
    await saveTraceRequest(client, asked);
    expect(rows.traceRequests).toMatchObject([asked]);
    expect(rows.tripProfiles).toMatchObject([{ tripId: "t1" }]);
    // It reads exactly as no row does.
    expect(await readTripTaste(client, "t1")).toEqual({});
    expect(await readTripSaid(client, "t1")).toBeNull();
    expect(await readTripDifference(client, "t1")).toEqual(
      await readTripDifference(client, "no-row"),
    );
    expect(rows.history).toEqual([]);
  });

  it("leaves an existing profile row as it is", async () => {
    const { client, rows } = fakeMemoryClient();
    rows.tripProfiles.push({ tripId: "t1", said: "We walk a lot." });
    await saveTraceRequest(client, asked);
    expect(rows.tripProfiles).toEqual([
      { tripId: "t1", said: "We walk a lot." },
    ]);
  });

  it("adds no second one for the same question while one is open, and keeps a new note", async () => {
    const { client, rows } = fakeMemoryClient();
    await saveTraceRequest(client, asked);
    await saveTraceRequest(client, asked);
    expect(rows.traceRequests).toHaveLength(1);
    await saveTraceRequest(client, { ...asked, note: "On Mondays?" });
    await saveTraceRequest(client, { ...asked, note: "On Mondays?" });
    expect(rows.traceRequests.map((row) => row.note)).toEqual([
      null,
      "On Mondays?",
    ]);
    await saveTraceRequest(client, { ...asked, about: "food" });
    await saveTraceRequest(client, { ...asked, placeId: "p2" });
    await saveTraceRequest(client, { ...asked, tripId: "t2" });
    expect(rows.traceRequests).toHaveLength(5);
    // Once answered, the same question may be asked again.
    rows.traceRequests[0].answeredAt = now;
    await saveTraceRequest(client, asked);
    expect(rows.traceRequests).toHaveLength(6);
  });
});

describe("the most requests an account can have open (TB-TRU-08)", () => {
  // Five of the account's own, over two trips.
  const five = () => {
    const fake = fakeMemoryClient();
    fake.rows.traceRequests.push(
      ...["a", "b", "c", "d", "e"].map((id, index) =>
        saved(id, { tripId: index < 3 ? "t1" : "t2", placeId: id }),
      ),
    );
    return fake;
  };

  it("saves the fifth, and refuses the sixth over all trips without saving it", async () => {
    const { client, rows } = five();
    rows.traceRequests.pop();
    expect(await saveTraceRequest(client, asked)).toBe("saved");
    for (const tripId of ["t1", "t3"]) {
      expect(await saveTraceRequest(client, { ...asked, tripId })).toBe(
        tripId === "t1" ? "saved" : "refused",
      );
    }
    expect(
      await saveTraceRequest(client, { ...asked, note: "On Mondays?" }),
    ).toBe("refused");
    expect(rows.traceRequests).toHaveLength(5);
  });

  it("still answers a repeat of an open one as saved", async () => {
    const { client, rows } = five();
    const repeat = { ...asked, placeId: "a" };
    expect(await saveTraceRequest(client, repeat)).toBe("saved");
    expect(rows.traceRequests).toHaveLength(5);
  });

  it("frees a place when one is answered", async () => {
    const { client, rows } = five();
    rows.traceRequests[0].answeredAt = now;
    expect(await saveTraceRequest(client, asked)).toBe("saved");
    expect(rows.traceRequests).toHaveLength(6);
  });

  it("counts only the account's own", async () => {
    const { client, rows } = five();
    const other = { ...asked, userId: "u2", tripId: "t9" };
    expect(await saveTraceRequest(client, other)).toBe("saved");
    expect(rows.traceRequests).toHaveLength(6);
  });

  it("says the number in words", () => {
    expect(TRACE_OPEN_MAX).toBe(5);
    expect(TRACE_TOO_MANY).toBe(
      "Five of your questions are still waiting for an answer. You can ask another one when one of them has been answered.",
    );
  });
});

describe("answering trace requests", () => {
  it("lists the open ones, the oldest first", async () => {
    const { client, rows } = fakeMemoryClient();
    rows.traceRequests.push(
      saved("new", { createdAt: daysAgo(1) }),
      saved("old", { createdAt: daysAgo(40) }),
      saved("done", { createdAt: daysAgo(50), answeredAt: daysAgo(2) }),
    );
    const open = await listOpenTraceRequests(client);
    expect(open.map((request) => request.id)).toEqual(["old", "new"]);
  });

  it("marks an open one, and nothing for an id that is unknown or already answered", async () => {
    const { client, rows } = fakeMemoryClient();
    rows.traceRequests.push(
      saved("a", {}),
      saved("b", { answeredAt: daysAgo(3) }),
    );
    expect(await answerTraceRequest(client, "a", now)).toBe(true);
    expect(rows.traceRequests[0].answeredAt).toEqual(now);
    expect(await answerTraceRequest(client, "a", now)).toBe(false);
    expect(await answerTraceRequest(client, "b", now)).toBe(false);
    expect(await answerTraceRequest(client, "nobody", now)).toBe(false);
    expect(rows.traceRequests[1].answeredAt).toEqual(daysAgo(3));
  });

  it("deletes those answered more than 90 days ago and says which, never an open one", async () => {
    const { client, rows } = fakeMemoryClient();
    rows.traceRequests.push(
      saved("open", { createdAt: daysAgo(400) }),
      saved("kept", { answeredAt: daysAgo(90) }),
      saved("old", { answeredAt: daysAgo(91) }),
    );
    const gone = await deleteOldTraceRequests(client, now);
    expect(gone.map((request) => request.id)).toEqual(["old"]);
    expect(rows.traceRequests.map((row) => row.id)).toEqual(["open", "kept"]);
    expect(await deleteOldTraceRequests(client, now)).toEqual([]);
  });
});
