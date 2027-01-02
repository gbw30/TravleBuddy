import { beforeEach, describe, expect, it, vi } from "vitest";

import { commitmentInputSchema } from "@/features/trips/contracts";

const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  addCommitment: vi.fn(),
  findCities: vi.fn(),
  runTripAction: vi.fn(),
  inTransaction: false,
}));
vi.mock("@/features/trips", async (actual) => ({
  ...(await actual<typeof import("@/features/trips")>()),
  getTrip: mocks.getTrip,
  addCommitment: mocks.addCommitment,
}));
vi.mock("@/features/places", () => ({ findCities: mocks.findCities }));
vi.mock("./trip-action", () => ({
  Refusal: class {
    constructor(readonly message: string) {}
  },
  runTripAction: mocks.runTripAction,
}));

import { addTripCommitment } from "./add-commitment";

const tokyo = { name: "Tokyo", country: "Japan", timeZone: "Asia/Tokyo" };
const london = {
  name: "London",
  country: "United Kingdom",
  timeZone: "Europe/London",
};
const ticket = (over: object = {}) =>
  commitmentInputSchema.parse({
    kind: "TRANSPORT",
    title: "ANA to Japan",
    transportMode: "FLIGHT",
    date: "2027-05-09",
    startTime: "19:00",
    endDate: "2027-05-10",
    endTime: "16:00",
    origin: "London (LHR)",
    destination: "Tokyo (HND)",
    ...over,
  });
const control = { operationId: "op-1", expectedRevision: 1 };
const add = (input = ticket()) => addTripCommitment("u1", "t1", input, control);
// Tokyo is a trip city: its zone is read from the trip, never saved.
const zones = { originTimeZone: "Europe/London", destinationTimeZone: null };

describe("adding a ticket to a trip that exists", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.inTransaction = false;
    mocks.getTrip.mockResolvedValue({
      facts: { cities: [{ city: tokyo, nights: 4 }] },
      commitments: [],
    });
    mocks.findCities.mockImplementation(async () => {
      expect(mocks.inTransaction).toBe(false);
      return { status: "ok", cities: [london] };
    });
    mocks.addCommitment.mockResolvedValue({ commitments: [], clashes: [] });
    mocks.runTripAction.mockImplementation(async ({ apply }) => {
      mocks.inTransaction = true;
      const answer = await apply("tx");
      mocks.inTransaction = false;
      return answer;
    });
  });

  it("finds the zone of each end before the change begins, a trip city first", async () => {
    await add();
    expect(mocks.findCities.mock.calls.map(([text]) => text)).toEqual([
      "London",
    ]);
    expect(mocks.addCommitment.mock.calls).toEqual([
      ["tx", "u1", "t1", ticket(), zones],
    ]);
  });

  it("saves the ticket with an unknown zone when the lookup fails", async () => {
    mocks.findCities.mockResolvedValue({ status: "unavailable" });
    await add();
    expect(mocks.addCommitment.mock.calls[0][4]).toEqual({
      ...zones,
      originTimeZone: null,
    });
  });

  it("gives both lookups one short deadline", async () => {
    const started = Date.now();
    await add(ticket({ destination: "Osaka" }));
    const [first, second] = mocks.findCities.mock.calls.map(([, by]) => by);
    expect(mocks.findCities).toHaveBeenCalledTimes(2);
    expect(first).toBe(second);
    expect(first).toBeGreaterThan(started);
    expect(first).toBeLessThanOrEqual(Date.now() + 5_000);
  });

  it("refuses a landing before the departure by the clocks of both places", async () => {
    // London 19:00 is 03:00 the next day in Tokyo.
    const answer = await add(ticket({ endTime: "02:30" }));
    expect(answer).toMatchObject({
      message: expect.stringContaining("lands before it leaves"),
    });
    expect(mocks.addCommitment).not.toHaveBeenCalled();
    await add(ticket({ endTime: "03:30" }));
    expect(mocks.addCommitment).toHaveBeenCalledTimes(1);
  });

  it("gives a repeat its first answer, even when a zone found since would refuse it", async () => {
    const first = { status: "ok", data: {}, revision: 2 };
    // The ledger answers a repeat without applying it again.
    mocks.runTripAction.mockResolvedValue(first);
    expect(await add(ticket({ endTime: "02:30" }))).toBe(first);
    expect(mocks.runTripAction).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "commitment_add",
        control,
        request: ticket({ endTime: "02:30" }),
      }),
    );
    expect(mocks.addCommitment).not.toHaveBeenCalled();
  });

  it("looks nothing up without the two ends, nor for a trip that is not the traveller's", async () => {
    await add(ticket({ origin: undefined, destination: undefined }));
    expect(mocks.getTrip).not.toHaveBeenCalled();
    mocks.getTrip.mockResolvedValue(null);
    await add();
    expect(mocks.findCities).not.toHaveBeenCalled();
    expect(mocks.addCommitment).toHaveBeenCalledTimes(2);
  });
});
