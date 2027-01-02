import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

import { TripKeepsake } from "./trip-keepsake";

const nothing: TripFacts = {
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
const stay = (name: string, nights: number | null = null) => ({
  city: {
    name,
    region: null,
    country: "Somewhere",
    latitude: 0,
    longitude: 0,
    timeZone: "UTC",
  },
  nights,
});
const show = (facts: Partial<TripFacts>) =>
  renderToStaticMarkup(
    <TripKeepsake tripId="trip-1" facts={{ ...nothing, ...facts }} />,
  );

describe("the trip's keepsake beside the form", () => {
  it("is a blank postcard while nothing is entered", () => {
    const html = show({ adults: NaN, children: 0, endDate: "2027-06-09" });
    expect(html).toContain("starts here.");
    expect(html).toContain("PLACE STAMP HERE");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("<img");
  });

  it("shows the photo, its readable credit, the dates, the city and who", () => {
    const html = show({
      cities: [stay("Lisbon", 1)],
      startDate: "2027-06-05",
      endDate: "2027-06-09",
      adults: 2,
      children: 1,
    });
    expect(html).toContain("alfama-tram.jpg");
    expect(html).toContain("5–9 JUN 2027");
    expect(html).toContain(">Lisbon, 1 night<");
    expect(html).toContain(">2 adults, 1 child<");
    expect(html).not.toContain("PLACE STAMP HERE");
    // The credit follows the hidden cover's wrapper, outside it.
    expect(html).toMatch(/<img[^>]*\/><\/div><p[^>]*>Photo: <a /);
    expect(html).toContain('<div aria-hidden="true"><img');
  });

  it("names a city without a photo and gives no credit", () => {
    const html = show({ cities: [stay("Ghent", NaN)] });
    expect(html).toContain('data-qa="suitcase"');
    expect(html).toContain(">Ghent</p>");
    expect(html).not.toContain("Photo:");
    expect(html).toContain("PLACE STAMP HERE");
  });

  it("writes four cities and counts the rest", () => {
    const html = show({
      cities: ["Rome", "Pisa", "Turin", "Milan", "Bari", "Lecce"].map((name) =>
        stay(name, 2),
      ),
    });
    expect(html).toContain(">Milan, 2 nights<");
    expect(html).toContain(">and 2 more<");
    expect(html).not.toContain("Bari");
  });

  it("leaves out dates that are half typed or end too early", () => {
    for (const startDate of ["0202-06-05", "20270-06-05", "2027-13-01"]) {
      const html = show({ startDate, endDate: "2027-06-09", adults: 1 });
      expect(html).toContain("PLACE STAMP HERE");
      expect(html).not.toContain('role="img"');
    }
    for (const endDate of ["2027-06-01", "20270-06-09"]) {
      expect(show({ startDate: "2027-06-05", endDate })).toContain(
        ">FROM 5 JUN 2027<",
      );
    }
  });

  it("stamps a rough length and month, and keeps the invitation", () => {
    const html = show({ lengthNights: 7, timeOfYear: 6 });
    expect(html).toContain(">ABOUT 7 NIGHTS · JUN<");
    expect(html).toContain("starts here.");
    expect(show({ lengthNights: 1, timeOfYear: 13 })).toContain(
      ">ABOUT 1 NIGHT<",
    );
    expect(show({ lengthNights: -2, timeOfYear: 6 })).toContain(">JUN<");
  });
});
