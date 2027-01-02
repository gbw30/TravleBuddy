import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPlan: vi.fn(),
  loadConversation: vi.fn(),
  planningMode: "QUICK",
  cities: [] as object[],
  archived: false,
  facts: {} as object,
  commitments: [] as object[],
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
    archived: mocks.archived,
    state: "planning",
    planningMode: mocks.planningMode,
    startDate: null,
    endDate: null,
    clashes: [],
    commitments: mocks.commitments,
    facts: {
      cities: mocks.cities,
      startDate: null,
      endDate: null,
      lengthNights: null,
      timeOfYear: null,
      adults: null,
      budgetAmount: null,
      purpose: null,
      ...mocks.facts,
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

  it("opens at a slot of a date lived twice, whose id is the longest there is", async () => {
    mocks.loadPlan.mockClear();
    mocks.loadPlan.mockResolvedValue(null);
    await TripPage({
      params: Promise.resolve({ tripId: "trip-1" }),
      searchParams: Promise.resolve({ slot: "d400-rafternoon-2" }),
    });
    expect(mocks.loadPlan.mock.calls[0][2]).toBe("d400-rafternoon-2");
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

describe("the top of the trip page", () => {
  const page = async (city?: string) => {
    mocks.planningMode = "QUICK";
    mocks.archived = true;
    mocks.cities = city
      ? [{ city: { name: city, timeZone: "Europe/Ljubljana" }, nights: null }]
      : [];
    mocks.loadPlan.mockReset();
    mocks.loadPlan.mockResolvedValue(null);
    return renderToStaticMarkup(
      await TripPage({
        params: Promise.resolve({ tripId: "trip-1" }),
        searchParams: Promise.resolve({}),
      }),
    );
  };

  it("names the trip over a credited photograph, its facts in words", async () => {
    const html = await page();
    expect(html).toContain('data-qa="trip-photo"');
    expect(html).toContain(">Archived, dates to be set</p>");
    expect(html).toContain("This trip is archived.");
    // Its way back stands on the page, not only in the menu (the menu says "Restore").
    expect(html).toContain(">Restore this trip</button>");
    expect(html).toMatch(/Photo: <a href="https:\/\/commons/);
    // No city yet hangs a blank tag.
    expect(html).toMatch(/data-qa="luggage-tag".*>Where to\?<\/p>/);
  });

  it("hangs the city on a tag only where the photograph is not of it", async () => {
    expect(await page("Ljubljana")).toMatch(
      /data-qa="luggage-tag".*>Ljubljana<\/p><\/div>/,
    );
    expect(await page("Tokyo")).not.toContain('data-qa="luggage-tag"');
  });

  it("counts a night that a flight back over the date line repeats, with a stamp that says why", async () => {
    const city = (name: string, timeZone: string) => ({
      name,
      country: name,
      timeZone,
      latitude: null,
      longitude: null,
    });
    const flight = (endDate: string) => ({
      id: "flight",
      kind: "TRANSPORT",
      title: "Flight · Auckland → Honolulu",
      date: "2027-03-03",
      startTime: "10:00",
      endDate,
      endTime: "20:00",
      transport: null,
    });
    const header = async (endDate: string) => {
      mocks.facts = {
        cities: [
          { city: city("Auckland", "Pacific/Auckland"), nights: 2 },
          { city: city("Honolulu", "Pacific/Honolulu"), nights: 3 },
        ],
        startDate: "2027-03-01",
        endDate: "2027-03-06",
      };
      mocks.commitments = [flight(endDate)];
      return (await page("Auckland")).split("</header>")[0];
    };
    const back = await header("2027-03-02");
    expect(back).toContain(", 6 nights</p>");
    expect(back).toMatch(
      /data-qa="date-line-stamp".*You fly back over the date line, so 2 and 3 March come twice\. That is one night more than the calendar shows\./,
    );
    // The same trip with a flight that lands on the day it leaves.
    const plain = await header("2027-03-03");
    expect(plain).toContain(", 5 nights</p>");
    expect(plain).not.toContain("date-line-stamp");
    mocks.facts = {};
    mocks.commitments = [];
  });
});
