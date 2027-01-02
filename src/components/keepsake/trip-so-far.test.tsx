import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

import { tripName, TripSoFar } from "./trip-so-far";

const facts: TripFacts = {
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
};
const budget = (edit: Partial<TripFacts>) =>
  renderToStaticMarkup(
    <TripSoFar facts={{ ...facts, ...edit }} commitments={[]} asking={null} />,
  ).match(/Budget<\/dt><dd[^>]*>([^<]*)<\/dd>/)?.[1];

describe("the trip so far", () => {
  it("says only the budget's words that are known", () => {
    expect(
      budget({ budgetAmount: 2000, budgetCurrency: "EUR", budgetBasis: "DAY" }),
    ).toBe("2,000 EUR a day");
    expect(
      budget({
        budgetAmount: 2000,
        budgetCurrency: "EUR",
        budgetBasis: "TRIP",
      }),
    ).toBe("2,000 EUR for the trip");
    expect(budget({ budgetAmount: 2000, budgetCurrency: "EUR" })).toBe(
      "2,000 EUR",
    );
    expect(budget({ budgetAmount: 2000, budgetBasis: "DAY" })).toBe(
      "2,000 a day",
    );
  });
});

describe("what is still open", () => {
  it("is one sentence, with no empty rows", () => {
    const html = renderToStaticMarkup(
      <TripSoFar facts={facts} commitments={[]} asking={null} />,
    );
    expect(html).not.toContain("<dl");
    expect(html).toContain(
      "Still open: where to, when, who, budget, what the trip is for.",
    );
  });

  it("keeps the row being asked about", () => {
    const html = renderToStaticMarkup(
      <TripSoFar facts={facts} commitments={[]} asking="who" />,
    );
    expect(html).toContain("Asking now");
    expect(html).toContain(
      "Still open: where to, when, budget, what the trip is for.",
    );
  });
});

describe("the trip's name on screen", () => {
  const cities = (...names: string[]) =>
    names.map((name) => ({ city: { name } })) as TripFacts["cities"];

  it("goes by the cities while the title is still the default", () => {
    expect(tripName("New trip", cities("Tokyo", "Kyoto"))).toBe(
      "Trip to Tokyo and Kyoto",
    );
    expect(tripName("New trip", [])).toBe("New trip");
    expect(tripName("Honeymoon", cities("Kyoto"))).toBe("Honeymoon");
  });
});

describe("the nights of a trip to one city", () => {
  it("are the trip's, where the city has none of its own", () => {
    const html = renderToStaticMarkup(
      <TripSoFar
        facts={{
          ...facts,
          startDate: "2027-05-10",
          endDate: "2027-05-13",
          cities: [
            { city: { name: "Tokyo" }, nights: null },
          ] as TripFacts["cities"],
        }}
        commitments={[]}
        asking={null}
      />,
    );
    expect(html).toContain("<span>3 nights</span>");
    expect(html).not.toContain("? nights");
  });
});
