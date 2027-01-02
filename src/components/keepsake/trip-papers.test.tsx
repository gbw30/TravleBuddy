import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CommitmentDto, TripFacts } from "@/features/trips/contracts";

import {
  cityNights,
  factSentences,
  TripPapers,
  whenWords,
} from "./trip-papers";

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
const booking = (change: Partial<CommitmentDto>) =>
  ({
    id: change.title,
    kind: "RESERVATION",
    date: "2027-05-11",
    startTime: "19:00",
    endTime: null,
    timeShape: null,
    ...change,
  }) as CommitmentDto;
const show = (
  facts: Partial<TripFacts>,
  commitments?: CommitmentDto[],
  onEdit?: () => void,
) =>
  renderToStaticMarkup(
    <TripPapers
      facts={{ ...nothing, ...facts }}
      commitments={commitments}
      onEdit={onEdit}
    />,
  );

describe("the trip so far, as papers", () => {
  it("is a blank tag, with everything open, while nothing is entered", () => {
    const html = show({ adults: NaN, children: 0, endDate: "2027-06-09" }, []);
    expect(html).toContain("Where to?");
    expect(html).toContain("No city or dates yet");
    expect(html).toContain("Nothing is booked yet.");
    expect(html).toContain(
      "Still open: where to, when, who, budget, what the trip is for.",
    );
    expect(html).not.toContain(">Edit<");
  });

  it("puts the city, the dates and who on the tag, and the bookings on tickets", () => {
    const html = show(
      {
        cities: [stay("Lisbon")],
        startDate: "2027-06-05",
        endDate: "2027-06-09",
        adults: 2,
        children: 1,
      },
      [
        booking({ title: "Dinner at Den" }),
        booking({
          title: "Flight · Osaka → Tokyo",
          kind: "TRANSPORT",
          date: "2027-05-10",
          startTime: "07:10",
          endTime: "08:25",
        }),
      ],
    );
    expect(html).toContain("<p>5–9 Jun 2027, 4 nights</p>");
    expect(html).toContain("<p>2 adults and 1 child</p>");
    expect(html).toContain("Monday 10 May 2027, arrives 08:25");
    expect(html.indexOf("Flight, Osaka to Tokyo")).toBeLessThan(
      html.indexOf("Dinner at Den"),
    );
    expect(html).toContain("Still open: budget, what the trip is for.");
  });

  it("names every city with its nights, and counts bookings past five", () => {
    const names = ["Rome", "Pisa", "Turin", "Milan"];
    const html = show(
      { cities: names.map((name) => stay(name, 2)) },
      ["a", "b", "c", "d", "e", "f", "g"].map((title) => booking({ title })),
    );
    expect(html).toContain("Rome and 3 more");
    for (const name of names) expect(html).toContain(`${name} 2 nights`);
    expect(html).toContain("And 2 more, already decided.");
  });

  it("draws a booking without a set time as an open paper, not as a ticket", () => {
    const html = show({}, [
      booking({ title: "teamLab Planets", kind: "MUST_SEE", startTime: null }),
      booking({ title: "Hotel", kind: "STAY", timeShape: "AFTER" }),
    ]);
    expect(html).not.toContain('data-qa="ticket-stub"');
    expect(html).toContain("teamLab Planets");
  });

  it("leads to both steps on the review, where nothing is called open", () => {
    const html = show({ cities: [stay("Rome", 2)] }, [], () => {});
    expect(html).toContain('Edit<span class="sr-only"> Where and when</span>');
    expect(html).toContain('Edit<span class="sr-only"> Already decided</span>');
    expect(html).not.toContain("Still open");
  });
});

describe("when the trip is, in words", () => {
  const when = (facts: Partial<TripFacts>) =>
    whenWords({ ...nothing, ...facts });

  it("leaves out dates that are half typed or end too early", () => {
    for (const startDate of ["0202-06-05", "20270-06-05", "2027-13-01"]) {
      expect(when({ startDate, endDate: "2027-06-09" })).toBeNull();
    }
    for (const endDate of ["2027-06-01", "20270-06-09"]) {
      expect(when({ startDate: "2027-06-05", endDate })).toBe(
        "From 5 Jun 2027",
      );
    }
  });

  it("goes by a rough length and month without dates", () => {
    expect(when({ lengthNights: 7, timeOfYear: 6 })).toBe("7 nights in June");
    expect(when({ lengthNights: 1, timeOfYear: 13 })).toBe("1 night");
    expect(when({ timeOfYear: 6 })).toBe("In June");
  });
});

describe("an archived trip, in sentences", () => {
  it("says its stays, company, budget, purpose, pace and what is open", () => {
    const city = (name: string, nights: number) => ({
      city: { name } as TripFacts["cities"][number]["city"],
      nights,
    });
    expect(
      factSentences(
        {
          ...nothing,
          cities: [city("Tokyo", 1), city("Kyoto", 2)],
          timeOfYear: 5,
          adults: 2,
          budgetAmount: 300000,
          budgetCurrency: "JPY",
          budgetBasis: "TRIP",
        },
        "relaxed",
      ),
    ).toBe(
      "Tokyo 1 night and Kyoto 2 nights. In May. For 2 adults. Budget: 300,000 JPY for the trip. Pace: relaxed. Left open: what the trip is for.",
    );
  });
});

describe("the nights in each city", () => {
  it("are the trip's own in its one city, set or not", () => {
    const dates = { startDate: "2027-05-10", endDate: "2027-05-13" };
    for (const own of [null, 9]) {
      expect(
        cityNights({ ...nothing, ...dates, cities: [stay("Tokyo", own)] }),
      ).toEqual([3]);
    }
    expect(
      cityNights({
        ...nothing,
        ...dates,
        cities: [stay("Tokyo", 2), stay("Kyoto")],
      }),
    ).toEqual([2, null]);
  });
});
