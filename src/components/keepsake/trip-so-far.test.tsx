import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

import { TripSoFar } from "./trip-so-far";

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
