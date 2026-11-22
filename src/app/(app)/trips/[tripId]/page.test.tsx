import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadPlan: vi.fn() }));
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
    planningMode: "QUICK",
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
vi.mock("@/use-cases/conversation", () => ({ loadConversation: vi.fn() }));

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
    );
  });
});
