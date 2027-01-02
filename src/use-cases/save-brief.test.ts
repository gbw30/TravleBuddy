import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TripDetail } from "@/features/trips/contracts";

// The stores, the plan and the ledger are stand-ins. The brief itself is real.
const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  findEditable: vi.fn(),
  saveTripFacts: vi.fn(),
  readProfile: vi.fn(),
  readTripTaste: vi.fn(),
  readTripSaid: vi.fn(),
  saveTripAnswer: vi.fn(),
  saveTripSaid: vi.fn(),
  runTripAction: vi.fn(),
  planChange: vi.fn(),
  settleFactsChange: vi.fn(),
  tellFactsChange: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { name: "db" } }));
vi.mock("@/features/trips", () => ({
  getTrip: mocks.getTrip,
  findEditable: mocks.findEditable,
  saveTripFacts: mocks.saveTripFacts,
}));
vi.mock("@/features/memory", async (actual) => ({
  ...(await actual<typeof import("@/features/memory")>()),
  readProfile: mocks.readProfile,
  readTripTaste: mocks.readTripTaste,
  readTripSaid: mocks.readTripSaid,
  saveTripAnswer: mocks.saveTripAnswer,
  saveTripSaid: mocks.saveTripSaid,
}));
vi.mock("./facts-change", async (actual) => ({
  ...(await actual<typeof import("./facts-change")>()),
  planChange: mocks.planChange,
  settleFactsChange: mocks.settleFactsChange,
  tellFactsChange: mocks.tellFactsChange,
}));
vi.mock("./trip-action", async (actual) => ({
  ...(await actual<typeof import("./trip-action")>()),
  runTripAction: mocks.runTripAction,
}));

import { loadBrief, saveBrief } from "./save-brief";

const trip = {
  id: "trip-1",
  revision: 4,
  title: "Tokyo in May",
  facts: {
    cities: [],
    startDate: null,
    endDate: null,
    lengthNights: null,
    timeOfYear: null,
    datesFirmness: null,
    adults: null,
    children: null,
    budgetAmount: null,
    budgetCurrency: null,
    budgetBasis: null,
    budgetFirmness: null,
    purpose: null,
  },
  commitments: [],
  clashes: [],
} as unknown as TripDetail;
const control = { operationId: "op-1", expectedRevision: 4 };
const tx = { name: "tx" };
/** Runs a save and returns what its action applied inside the ledger. */
const save = async (part: Parameters<typeof saveBrief>[0]["save"]) => {
  await saveBrief({ userId: "user-1", tripId: "trip-1", control, save: part });
  const action = mocks.runTripAction.mock.calls.at(-1)![0];
  return { action, applied: await action.apply(tx) };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTrip.mockResolvedValue(trip);
  mocks.findEditable.mockResolvedValue(null);
  mocks.saveTripFacts.mockResolvedValue({ saved: true });
  mocks.readProfile.mockResolvedValue({ entries: [] });
  mocks.readTripTaste.mockResolvedValue({});
  mocks.readTripSaid.mockResolvedValue(null);
  mocks.planChange.mockResolvedValue(null);
  mocks.settleFactsChange.mockResolvedValue([]);
  mocks.tellFactsChange.mockResolvedValue(null);
});

describe("reading a trip's brief", () => {
  it("is nothing for a trip that is not the traveller's", async () => {
    mocks.getTrip.mockResolvedValue(null);
    expect(await loadBrief("user-1", "trip-9")).toBeNull();
    expect(mocks.readProfile).not.toHaveBeenCalled();
  });

  it("puts the trip, the profile, this trip's answers and the box together", async () => {
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          topic: "pace",
          value: "relaxed",
          sureness: "think",
          source: {
            type: "trip",
            tripId: "t0",
            tripTitle: "Lisbon, April 2027",
          },
        },
      ],
    });
    mocks.readTripTaste.mockResolvedValue({
      interests: { values: ["views"], source: "told" },
    });
    mocks.readTripSaid.mockResolvedValue("views and markets");

    const brief = await loadBrief("user-1", "trip-1");

    expect(mocks.getTrip).toHaveBeenCalledWith("user-1", "trip-1");
    expect(mocks.readProfile).toHaveBeenCalledWith({ name: "db" }, "user-1");
    expect(brief?.style[0]).toMatchObject({
      topic: "pace",
      values: ["relaxed"],
      from: "profile",
      source: "from your trip “Lisbon, April 2027”",
    });
    expect(brief?.style[2]).toMatchObject({ values: ["views"], from: "trip" });
    expect(
      brief?.said?.understood.map((item) => [item.value, item.inUse]),
    ).toEqual([
      ["views", true],
      ["markets", false],
    ]);
  });
});

describe("saving a step of the brief", () => {
  it("is one replay-safe action that identifies itself by what it carries", async () => {
    const part = {
      facts: { adults: 2 },
      style: { pace: ["relaxed"] },
      said: "Quiet",
    };
    const { action, applied } = await save(part);
    expect(action).toMatchObject({
      userId: "user-1",
      tripId: "trip-1",
      kind: "brief_save",
      control,
      request: part,
    });
    expect(applied).toEqual({ saved: true, moved: null });
  });

  it("saves facts, each style answer and the box inside that action", async () => {
    await save({
      facts: { adults: 2 },
      style: { interests: ["museums", "views"], atmosphere: ["quiet"] },
      said: "We walk a lot",
    });
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(tx, "user-1", "trip-1", {
      adults: 2,
    });
    expect(mocks.saveTripAnswer.mock.calls).toEqual([
      [
        tx,
        "trip-1",
        "interests",
        { values: ["museums", "views"], source: "told" },
        "brief",
      ],
      [
        tx,
        "trip-1",
        "atmosphere",
        { values: ["quiet"], source: "told" },
        "brief",
      ],
    ]);
    expect(mocks.saveTripSaid).toHaveBeenCalledWith(
      tx,
      "trip-1",
      "We walk a lot",
    );
  });

  it("changes only what the save names", async () => {
    await save({ style: { stay: ["hotel"] } });
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(mocks.saveTripSaid).not.toHaveBeenCalled();
    expect(mocks.planChange).toHaveBeenLastCalledWith(tx, "user-1", trip, {
      facts: undefined,
      pace: undefined,
    });
    await save({ said: null });
    expect(mocks.saveTripSaid).toHaveBeenCalledWith(tx, "trip-1", null);
  });

  it("takes this trip's own answer away when a topic is emptied", async () => {
    await save({ style: { pace: [] } });
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(
      tx,
      "trip-1",
      "pace",
      null,
      "brief",
    );
  });

  it("has the plan follow the pace the trip now goes by", async () => {
    const paced = () => mocks.planChange.mock.calls.at(-1)![3].pace;
    // The answer just saved.
    mocks.readTripTaste.mockResolvedValue({
      pace: { values: ["packed"], source: "told" },
    });
    await save({ style: { pace: ["packed"] } });
    expect(mocks.readProfile).toHaveBeenCalledWith(tx, "user-1");
    expect(paced()).toBe("packed");

    // Taken away again: the remembered pace applies.
    mocks.readTripTaste.mockResolvedValue({});
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          topic: "pace",
          value: "relaxed",
          sureness: "always",
          source: { type: "told" },
        },
      ],
    });
    await save({ style: { pace: [] } });
    expect(paced()).toBe("relaxed");

    // Nothing answered and nothing remembered: the plan keeps its pace.
    mocks.readProfile.mockResolvedValue({ entries: [] });
    await save({ style: { pace: [] } });
    expect(paced()).toBeUndefined();
  });

  it("writes nothing to a trip that cannot be changed", async () => {
    mocks.findEditable.mockResolvedValue("archived");
    const { applied } = await save({
      facts: { adults: 2 },
      style: { pace: ["packed"] },
    });
    expect(applied).toBe("archived");
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
  });

  it("keeps nothing of a save whose facts are refused (TB-SYS-06)", async () => {
    mocks.saveTripFacts.mockResolvedValue("bad_dates");
    const { applied } = await save({
      facts: { endDate: "2027-01-01" },
      style: { pace: ["packed"] },
      said: "somewhere green",
    });
    expect(applied).toBe("bad_dates");
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
    expect(mocks.saveTripSaid).not.toHaveBeenCalled();
    expect(mocks.settleFactsChange).not.toHaveBeenCalled();
  });

  it("from the trip facts drawer, lays the plan out before anything is written and settles it after, in the same action (F2)", async () => {
    const planned = {
      displaced: [{ slotId: "d4-dinner", placeId: "l1" }],
      state: { pace: "balanced" },
      next: { pace: "relaxed" },
    };
    mocks.planChange.mockResolvedValue(planned);
    const calls: string[] = [];
    mocks.saveTripAnswer.mockImplementation(async () => calls.push("taste"));
    mocks.saveTripFacts.mockImplementation(async () => {
      calls.push("facts");
      return { saved: true };
    });
    mocks.settleFactsChange.mockImplementation(async () => {
      calls.push("settle");
      return [];
    });
    const part = {
      facts: { adults: 3 },
      style: { pace: ["relaxed"] },
      named: [{ slotId: "d4-dinner", placeId: "l1" }],
    };
    const { action, applied } = await save(part);
    expect(applied).toEqual({ saved: true, moved: null });
    expect(action.transactionOptions).toEqual({
      maxWait: 10_000,
      timeout: 20_000,
    });
    // Laid out once, before anything is saved, with the pace the drawer chose.
    expect(mocks.planChange).toHaveBeenCalledTimes(1);
    expect(mocks.planChange).toHaveBeenCalledWith(tx, "user-1", trip, {
      facts: { adults: 3 },
      pace: "relaxed",
    });
    expect(mocks.settleFactsChange).toHaveBeenCalledWith(tx, trip, planned);
    expect(calls).toEqual(["facts", "taste", "settle"]);
  });

  it("refuses a drawer save that would move other picks than it named, before writing anything (finding 1)", async () => {
    mocks.planChange.mockResolvedValue({
      displaced: [
        { slotId: "d4-dinner", placeId: "l1" },
        { slotId: "d5-morning", placeId: "l2" },
      ],
    });
    const named = [{ slotId: "d4-dinner", placeId: "l1" }];
    const { applied } = await save({ facts: { adults: 3 }, named });
    expect(applied).toMatchObject({
      message: expect.stringMatching(/Check what this changes again/),
    });
    // The same slot holding another place is another pick.
    mocks.planChange.mockResolvedValue({
      displaced: [{ slotId: "d4-dinner", placeId: "l9" }],
    });
    expect((await save({ named })).applied).toMatchObject({
      message: expect.stringMatching(/again/),
    });
    // Named none and none moves: saved.
    mocks.planChange.mockResolvedValue(null);
    expect((await save({ facts: { adults: 3 }, named: [] })).applied).toEqual({
      saved: true,
      moved: null,
    });
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
    expect(mocks.saveTripFacts).toHaveBeenCalledTimes(1);
    expect(mocks.settleFactsChange).not.toHaveBeenCalled();
  });

  it("from the brief page, moves the picks the facts displace and names them after the save", async () => {
    const planned = { displaced: [{ slotId: "d4-dinner", placeId: "l1" }] };
    mocks.planChange.mockResolvedValue(planned);
    const said = [{ text: "x" }];
    mocks.settleFactsChange.mockResolvedValue(said);
    mocks.tellFactsChange.mockResolvedValue(
      "Mosteiro dos Jerónimos went back to Saved for later.",
    );
    const facts = { startDate: "2027-04-11", endDate: "2027-04-17" };
    const { applied } = await save({ facts });
    expect(mocks.planChange).toHaveBeenCalledWith(tx, "user-1", trip, {
      facts,
      pace: undefined,
    });
    expect(mocks.tellFactsChange).toHaveBeenCalledWith(tx, trip, said);
    expect(applied).toEqual({
      saved: true,
      moved: "Mosteiro dos Jerónimos went back to Saved for later.",
    });
  });
});
