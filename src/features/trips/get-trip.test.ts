import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ $queryRaw: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mocks }));

import { getTrip } from "./trip-store";

it("reads a trip's row as Postgres writes it in JSON: snake case, dates as text, decimals as numbers", async () => {
  mocks.$queryRaw.mockResolvedValue([
    {
      trip: {
        id: "t1",
        title: "Lisbon",
        status: "PLANNING",
        planning_revision: 3,
        planning_mode: "GUIDED",
        plan_finished_at: "2027-01-02T10:00:00.5",
        start_date: "2027-05-10T00:00:00",
        end_date: "2027-05-12T00:00:00",
        length_nights: null,
        time_of_year: null,
        dates_firmness: "FIXED",
        adults: 2,
        children: 0,
        budget_amount: 1234.5,
        budget_currency: "EUR",
        budget_basis: null,
        budget_firmness: null,
        purpose: null,
      },
      destinations: [
        {
          city: "Lisbon",
          region: null,
          country: "Portugal",
          latitude: 38.7223,
          longitude: -9.1393,
          time_zone: "Europe/Lisbon",
          nights: 2,
        },
      ],
      commitments: [
        {
          id: "c1",
          kind: "STAY",
          title: "Hotel",
          date: "2027-05-10",
          start_time: "15:00",
          end_date: "2027-05-12",
          located_ref: "way/1",
          located_address: "Rua 1",
          latitude: 38.7,
          longitude: -9.1,
        },
      ],
    },
  ]);
  const trip = await getTrip("u1", "t1", new Date("2027-02-01T00:00:00Z"));
  expect(trip).toMatchObject({
    revision: 3,
    planningMode: "GUIDED",
    state: "upcoming",
    startDate: "2027-05-10",
    endDate: "2027-05-12",
    commitmentCount: 1,
    facts: {
      budgetAmount: 1234.5,
      datesFirmness: "FIXED",
      cities: [
        { city: { latitude: 38.7223, timeZone: "Europe/Lisbon" }, nights: 2 },
      ],
    },
    commitments: [
      {
        date: "2027-05-10",
        startTime: "15:00",
        endDate: "2027-05-12",
        located: { ref: "way/1", latitude: 38.7 },
      },
    ],
  });
  // The query names the trip and its owner, and no row is no trip.
  expect(mocks.$queryRaw.mock.calls[0].slice(1)).toEqual(["t1", "u1"]);
  mocks.$queryRaw.mockResolvedValue([]);
  expect(await getTrip("u2", "t1")).toBeNull();
});
