import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPlan: vi.fn(),
  loadConversation: vi.fn(),
  planningMode: "QUICK",
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("@/lib/authorization", () => ({ requireUser: async () => "user-1" }));
vi.mock("@/features/trips", () => ({
  todayIn: () => "2027-01-01",
  getTrip: async () => ({
    id: "trip-1",
    revision: 1,
    title: "Kyoto",
    archived: false,
    state: "planning",
    planningMode: mocks.planningMode,
    startDate: null,
    endDate: null,
    clashes: [],
    commitments: [],
    facts: {
      cities: [],
      startDate: null,
      endDate: null,
      lengthNights: null,
      timeOfYear: null,
    },
  }),
}));
vi.mock("@/use-cases/plan", () => ({ loadPlan: mocks.loadPlan }));
vi.mock("@/use-cases/conversation", () => ({
  loadConversation: mocks.loadConversation,
}));

import TripPage from "./page";

describe("the trip page", () => {
  it("reads the plan without the place provider and without the AI model", async () => {
    mocks.loadPlan.mockResolvedValue(null);
    await TripPage({
      params: Promise.resolve({ tripId: "trip-1" }),
      searchParams: Promise.resolve({}),
    });
    // The workspace asks for places and worded reasons once it is on screen.
    expect(mocks.loadPlan).toHaveBeenCalledWith(
      "user-1",
      "trip-1",
      undefined,
      false,
      false,
      expect.objectContaining({ trip: expect.any(Object) }),
    );
  });

  it("reads the conversation again when the plan has just made a proposal, so it is in the thread", async () => {
    mocks.planningMode = "GUIDED";
    const open = () =>
      TripPage({
        params: Promise.resolve({ tripId: "trip-1" }),
        searchParams: Promise.resolve({}),
      });
    mocks.loadConversation.mockResolvedValue(null);
    mocks.loadPlan.mockResolvedValue(null);
    await open();
    expect(mocks.loadConversation).toHaveBeenCalledTimes(1);

    mocks.loadConversation.mockClear();
    mocks.loadPlan.mockImplementation(async (...args) => {
      // The first read of the thread is over before the proposal is written.
      await new Promise((done) => setTimeout(done));
      expect(mocks.loadConversation).toHaveBeenCalledTimes(1);
      args[5].onProposal();
      return null;
    });
    await open();
    expect(mocks.loadConversation).toHaveBeenCalledTimes(2);
  });
});
