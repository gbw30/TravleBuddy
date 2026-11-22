import { describe, expect, it } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

import { restoresOf, undoFacts } from "./facts-undo";

// Undo puts back only the facts still as the save left them (fix round 2, A).

const city = (name: string) => ({
  name,
  region: null,
  country: "Portugal",
  latitude: 38.72,
  longitude: -9.14,
  timeZone: "Europe/Lisbon",
});
const facts: TripFacts = {
  cities: [{ city: city("Lisbon"), nights: 4 }],
  startDate: "2027-04-10",
  endDate: "2027-04-14",
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: 2,
  children: null,
  budgetAmount: 150,
  budgetCurrency: "EUR",
  budgetBasis: "DAY",
  budgetFirmness: null,
  purpose: null,
};
const keys = Object.keys(facts) as (keyof TripFacts)[];

describe("what a facts save keeps for Undo", () => {
  it("keeps only the facts it changes, never one it sent unchanged", () => {
    const after = { ...facts, startDate: "2027-04-11", adults: 3 };
    expect(restoresOf(facts, after, keys)).toEqual({
      before: { startDate: "2027-04-10", adults: 2 },
      after: { startDate: "2027-04-11", adults: 3 },
    });
    expect(restoresOf(facts, { ...facts }, keys)).toBeUndefined();
  });
});

describe("what Undo puts back", () => {
  const after = {
    ...facts,
    cities: [{ city: city("Lisbon"), nights: 5 }],
    startDate: "2027-04-11",
    endDate: "2027-04-16",
    adults: 3,
  };
  const restores = restoresOf(facts, after, keys)!;

  it("puts back every fact the save changed while each is still as it left them", () => {
    // A city reads back with more than was sent; only what the plan uses counts.
    const read = {
      ...after,
      cities: [{ city: { ...city("Lisbon"), region: "Lisboa" }, nights: 5 }],
    };
    expect(undoFacts(read, restores)).toEqual({
      facts: {
        cities: facts.cities,
        startDate: "2027-04-10",
        endDate: "2027-04-14",
        adults: 2,
      },
      summary:
        "Undid the last change and put back the nights, the dates and who is travelling",
    });
  });

  it("keeps a fact changed again since, with the rest of its group, and says so", () => {
    // The end date changed again since: the start date stays with it.
    const since = { ...after, endDate: "2027-04-17", adults: 4 };
    expect(undoFacts(since, restores)).toEqual({
      facts: { cities: facts.cities },
      summary:
        "Undid the last change and put back the nights, but kept the dates and who is travelling as you changed them since",
    });
  });
});
