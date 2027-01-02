import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CommitmentInput } from "@/features/trips/contracts";

const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  updateCommitment: vi.fn(),
  findCities: vi.fn(),
  /** What the ledger answers a repeat with, without applying it again. */
  firstAnswer: null as object | null,
}));
vi.mock("@/features/trips", async (actual) => ({
  ...(await actual<typeof import("@/features/trips")>()),
  getTrip: mocks.getTrip,
  updateCommitment: mocks.updateCommitment,
}));
vi.mock("@/features/places", () => ({ findCities: mocks.findCities }));
vi.mock("./trip-action", () => {
  class Refusal {
    constructor(readonly message: string) {}
  }
  return {
    Refusal,
    runTripAction: async (input: { apply: (tx: unknown) => unknown }) => {
      if (mocks.firstAnswer) return mocks.firstAnswer;
      const data = await input.apply("tx");
      return data instanceof Refusal
        ? { status: "refused", message: data.message }
        : { status: "ok", data, revision: 2 };
    },
  };
});

import { updateTripCommitment } from "./update-commitment";

const rome = {
  name: "Rome",
  region: null,
  country: "Italy",
  latitude: 41.89,
  longitude: 12.48,
  timeZone: "Europe/Rome",
};
const flight = {
  id: "f1",
  kind: "TRANSPORT",
  title: "Flight · London (LHR) → Rome",
  date: "2027-06-18",
  startTime: "10:00",
  endDate: "2027-06-18",
  endTime: "13:30",
  reference: null,
  note: null,
  located: null,
  transport: {
    mode: "FLIGHT",
    origin: "London (LHR)",
    destination: "Rome",
    // The lookup failed when the trip was started.
    originZone: null,
    destinationZone: "Europe/Rome",
  },
};
const input = (kind: CommitmentInput["kind"]): CommitmentInput => ({
  kind,
  title: "Flight · London (LHR) → Rome",
  date: "2027-06-18",
  startTime: "10:00",
  endDate: "2027-06-18",
  endTime: "13:30",
  timeShape: null,
  reference: "AB123",
  note: null,
  located: null,
  transportMode: kind === "TRANSPORT" ? "FLIGHT" : null,
});
const control = { operationId: "op-1", expectedRevision: 1 };

describe("saving a ticket again", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.firstAnswer = null;
    mocks.getTrip.mockResolvedValue({
      facts: { cities: [{ city: rome, nights: 4 }] },
      commitments: [flight],
    });
    mocks.findCities.mockResolvedValue({
      status: "ok",
      cities: [
        {
          ...rome,
          name: "London",
          country: "United Kingdom",
          timeZone: "Europe/London",
        },
      ],
    });
    mocks.updateCommitment.mockResolvedValue({ commitments: [], clashes: [] });
  });

  it("looks up an end whose zone is still unknown, and saves the zone it finds", async () => {
    await updateTripCommitment("u1", "t1", "f1", input("TRANSPORT"), control);
    expect(mocks.findCities.mock.calls.map(([text]) => text)).toEqual([
      "London",
    ]);
    expect(mocks.updateCommitment).toHaveBeenCalledWith(
      "tx",
      "u1",
      "t1",
      "f1",
      input("TRANSPORT"),
      { originTimeZone: "Europe/London", destinationTimeZone: null },
    );
  });

  it("refuses a ticket that lands before it leaves by the clocks of both places, and saves one that lands after", async () => {
    mocks.getTrip.mockResolvedValue({
      facts: { cities: [{ city: rome, nights: 4 }] },
      commitments: [
        {
          ...flight,
          transport: { ...flight.transport, originZone: "Asia/Tokyo" },
        },
      ],
    });
    mocks.findCities.mockResolvedValue({ status: "ok", cities: [] });
    const lands = (endDate: string, endTime: string) => ({
      ...input("TRANSPORT"),
      date: "2027-06-18",
      startTime: "10:00",
      endDate,
      endTime,
    });
    // Tokyo 10:00 is 03:00 in Rome: Rome 02:00 the same date is before it left.
    const early = await updateTripCommitment(
      "u1",
      "t1",
      "f1",
      lands("2027-06-18", "02:00"),
      control,
    );
    expect(early).toMatchObject({ status: "refused" });
    expect(mocks.updateCommitment).not.toHaveBeenCalled();
    // The same clock a day earlier would be before it too; 04:00 is an hour after.
    const late = await updateTripCommitment(
      "u1",
      "t1",
      "f1",
      lands("2027-06-18", "04:00"),
      control,
    );
    expect(late).toMatchObject({ status: "ok" });
  });

  it("gives a repeat its first answer, even when the clocks would refuse it now", async () => {
    mocks.firstAnswer = { status: "ok", data: {}, revision: 2 };
    // London 10:00 is 11:00 in Rome.
    const { answer } = await change({ endTime: "10:30" });
    expect(answer).toBe(mocks.firstAnswer);
    mocks.firstAnswer = null;
    expect((await change({ endTime: "10:30" })).answer).toMatchObject({
      status: "refused",
    });
  });

  it("saves no zone for a trip city, and measures by the city's own, not by one saved before", async () => {
    const portland = { ...rome, name: "Portland", country: "United States" };
    mocks.getTrip.mockResolvedValue({
      facts: {
        cities: [
          { city: { ...portland, timeZone: "America/Los_Angeles" }, nights: 4 },
        ],
      },
      commitments: [
        {
          ...flight,
          transport: {
            ...flight.transport,
            originZone: "Europe/London",
            destination: "Portland",
            // Saved while the trip's Portland was the one in Maine.
            destinationZone: "America/New_York",
          },
        },
      ],
    });
    // London 10:00 is 05:00 in Maine and 02:00 in Oregon.
    const { answer, zones } = await change({ endTime: "04:00" });
    expect(answer).toMatchObject({ status: "ok" });
    expect(zones).toEqual({
      originTimeZone: "Europe/London",
      destinationTimeZone: null,
    });
  });

  it("looks nothing up for anything but a ticket", async () => {
    await updateTripCommitment("u1", "t1", "f1", input("RESERVATION"), control);
    expect(mocks.findCities).not.toHaveBeenCalled();
    expect(mocks.updateCommitment.mock.calls[0][5]).toBeUndefined();
  });

  const change = async (over: Partial<CommitmentInput>) => {
    const answer = await updateTripCommitment(
      "u1",
      "t1",
      "f1",
      { ...input("TRANSPORT"), ...over },
      control,
    );
    const [, , , , saved, zones] = mocks.updateCommitment.mock.calls[0] ?? [];
    return { answer, saved, zones };
  };
  const paris = { ...rome, name: "Paris", timeZone: "Europe/Paris" };

  it("gives a changed end its own zone and makes the made title again", async () => {
    mocks.findCities.mockImplementation(async (name: string) => ({
      status: "ok",
      cities: name === "Paris" ? [paris] : [],
    }));
    const { saved, zones } = await change({
      origin: "London (LHR)",
      destination: "Paris (CDG)",
    });
    expect(zones).toEqual({
      originTimeZone: null,
      destinationTimeZone: "Europe/Paris",
    });
    expect(saved).toMatchObject({
      title: "Flight · London (LHR) → Paris (CDG)",
      destination: "Paris (CDG)",
    });
  });

  it("leaves the zone of a changed end unknown when its lookup fails, and still saves", async () => {
    mocks.findCities.mockResolvedValue({ status: "unavailable" });
    const { answer, zones } = await change({
      origin: "London (LHR)",
      destination: "Paris",
    });
    expect(answer).toMatchObject({ status: "ok" });
    expect(zones).toEqual({ originTimeZone: null, destinationTimeZone: null });
  });

  it("keeps the traveller's own title when the ends change", async () => {
    const { saved } = await change({
      title: "Off to France",
      origin: "London (LHR)",
      destination: "Paris",
    });
    expect(saved.title).toBe("Off to France");
  });

  it("looks nothing up when the ends are cleared, and measures nothing", async () => {
    const { answer, saved, zones } = await change({
      origin: null,
      destination: null,
      endTime: "01:00",
    });
    expect(answer).toMatchObject({ status: "ok" });
    expect(mocks.findCities).not.toHaveBeenCalled();
    expect(saved).toMatchObject({
      title: "Flight",
      origin: null,
      destination: null,
    });
    expect(zones).toBeUndefined();
  });

  it("measures by the clocks of the new ends, also for a ticket that had none", async () => {
    mocks.getTrip.mockResolvedValue({
      facts: {
        cities: [
          { city: rome, nights: 4 },
          { city: { ...rome, name: "Tokyo", timeZone: "Asia/Tokyo" } },
        ],
      },
      commitments: [{ ...flight, transport: null }],
    });
    // Rome 10:00 is 17:00 in Tokyo.
    const ends = { origin: "Rome", destination: "Tokyo" };
    expect((await change({ ...ends, endTime: "16:00" })).answer).toMatchObject({
      status: "refused",
    });
    expect((await change({ ...ends, endTime: "18:00" })).answer).toMatchObject({
      status: "ok",
    });
  });
});
