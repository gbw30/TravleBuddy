import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

import {
  draftChange,
  layoutChange,
  nightsAt,
  openDraft,
  type Draft,
  TripFactsDrawer,
} from "./trip-facts-drawer";

const withDates = (draft: Draft, dates: Draft["dates"]): Draft => ({
  ...draft,
  dates,
});

const city = (name: string) => ({
  name,
  region: null,
  country: "Portugal",
  latitude: 38.7,
  longitude: -9.1,
  timeZone: "Europe/Lisbon",
});
const facts: TripFacts = {
  cities: [
    { city: city("Lisbon"), nights: 4 },
    { city: city("Porto"), nights: 2 },
  ],
  startDate: "2027-04-10",
  endDate: "2027-04-16",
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

describe("the trip facts drawer (F2)", () => {
  it("opens on the trip's facts and sends nothing until something changes", () => {
    const draft = openDraft(facts, "balanced");
    expect(draft.nights).toEqual([4, 2]);
    expect(draft.dates).toMatchObject({
      start: "2027-04-10",
      end: "2027-04-16",
    });
    expect(draftChange(facts, "balanced", draft)).toEqual({
      facts: {},
      pace: null,
      ready: true,
    });
  });

  it("sends only the facts whose value changed, never one set back to what it was", () => {
    const draft = {
      ...openDraft(facts, "balanced"),
      edits: { adults: 3, budgetAmount: 150, purpose: "Holiday" },
      pace: "relaxed" as const,
    };
    const change = draftChange(facts, "balanced", draft);
    expect(change.facts).toEqual({ adults: 3, purpose: "Holiday" });
    expect(change.pace).toBe("relaxed");
    // Who and the purpose cannot move a day; the pace can.
    expect(layoutChange(change)).toEqual({ facts: {}, pace: "relaxed" });
    expect(
      layoutChange(
        draftChange(facts, "balanced", { ...draft, pace: "balanced" }),
      ),
    ).toBeNull();
  });

  it("sends every city with its nights when the nights moved", () => {
    const draft = {
      ...openDraft(facts, null),
      nights: [3, 3],
      nightsMoved: true,
    };
    const change = draftChange(facts, null, draft);
    expect(change.facts).toEqual({
      cities: [
        { city: city("Lisbon"), nights: 3 },
        { city: city("Porto"), nights: 3 },
      ],
    });
    expect(layoutChange(change)).toEqual({
      facts: { cities: change.facts.cities },
    });
  });

  it("sends both dates, with the nights fitted to the new length, and waits while the dates are half picked", () => {
    const longer = withDates(openDraft(facts, null), {
      start: "2027-04-10",
      end: "2027-04-17",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(longer)).toEqual({ nights: [4, 3], fits: true });
    expect(draftChange(facts, null, longer).facts).toMatchObject({
      startDate: "2027-04-10",
      endDate: "2027-04-17",
      cities: [{ nights: 4 }, { nights: 3 }],
    });
    const half = withDates(openDraft(facts, null), {
      start: "2027-04-20",
      end: null,
      choosing: "end",
      problem: null,
    });
    expect(draftChange(facts, null, half)).toMatchObject({
      facts: {},
      ready: false,
    });
  });

  it("keeps the nights when the dates only move, however the calendar gets there", () => {
    // 10–16 April moved to 12–18: the first click passes through 12–16.
    const opened = openDraft(facts, null);
    const passing = withDates(opened, {
      start: "2027-04-12",
      end: "2027-04-16",
      choosing: "end",
      problem: null,
    });
    const moved = withDates(passing, {
      start: "2027-04-12",
      end: "2027-04-18",
      choosing: "end",
      problem: null,
    });
    expect(draftChange(facts, null, moved).facts).toEqual({
      startDate: "2027-04-12",
      endDate: "2027-04-18",
    });
  });

  it("waits when the new dates leave fewer nights than cities", () => {
    const short = withDates(openDraft(facts, null), {
      start: "2027-04-10",
      end: "2027-04-11",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(short).fits).toBe(false);
    expect(draftChange(facts, null, short).ready).toBe(false);
  });

  it("leaves one city's nights to the dates when it has none of its own", () => {
    const one = { ...facts, cities: [{ city: city("Lisbon"), nights: null }] };
    const draft = withDates(openDraft(one, null), {
      start: "2027-04-10",
      end: "2027-04-13",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(draft).nights).toBeNull();
    expect(draftChange(one, null, draft).facts).toEqual({
      startDate: "2027-04-10",
      endDate: "2027-04-13",
    });
  });

  it("is one button beside the title until it is opened", () => {
    const html = renderToStaticMarkup(
      <TripFactsDrawer
        tripId="trip-1"
        revision={3}
        facts={facts}
        pace="balanced"
        month="2027-04"
      />,
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(">Trip facts</button>");
    expect(html).toMatch(
      /<dialog[^>]*aria-labelledby="trip-facts-title"[^>]*><\/dialog>/,
    );
  });
});
