import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { TripFacts } from "@/features/trips/contracts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

import {
  DisplacedList,
  displacedWords,
  draftChange,
  DrawerFoot,
  keptWords,
  layoutChange,
  newDraft,
  nightsAt,
  type Draft,
  TripFactsDrawer,
} from "./trip-facts-drawer";

const withDates = (
  draft: Draft,
  dates: NonNullable<Draft["dates"]>,
): Draft => ({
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
  it("opens with nothing set, shows the trip as it is and sends nothing", () => {
    const draft = newDraft();
    expect(nightsAt(facts, draft)).toEqual({
      nights: [4, 2],
      fits: true,
      send: false,
    });
    expect(draftChange(facts, "balanced", draft)).toEqual({
      facts: {},
      pace: null,
      ready: true,
    });
  });

  it("sends only the facts whose value changed, never one set back to what it was", () => {
    const draft = {
      ...newDraft(),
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

  it("sends exactly what was edited when the stored nights do not add up to the dates, or some are unset (finding 3)", () => {
    const adults = { ...newDraft(), edits: { adults: 3 } };
    // Seven nights by the dates, six by the nights.
    const short = { ...facts, endDate: "2027-04-17" };
    expect(draftChange(short, null, adults).facts).toEqual({ adults: 3 });
    expect(nightsAt(short, adults).nights).toEqual([4, 2]);
    const unset = {
      ...short,
      cities: [facts.cities[0], { ...facts.cities[1], nights: null }],
    };
    expect(draftChange(unset, null, adults).facts).toEqual({ adults: 3 });
    // Shown as the dates would share them, and not sent.
    expect(nightsAt(unset, adults)).toEqual({
      nights: [4, 3],
      fits: true,
      send: false,
    });
  });

  it("sends only the traveller's edits against the trip as it is now, after it changed elsewhere (finding 2)", () => {
    const draft = { ...newDraft(), edits: { adults: 3 } };
    // Another tab moved the trip a day and gave Porto a night more.
    const now: TripFacts = {
      ...facts,
      startDate: "2027-04-11",
      endDate: "2027-04-18",
      cities: [facts.cities[0], { ...facts.cities[1], nights: 3 }],
    };
    expect(draftChange(now, null, draft).facts).toEqual({ adults: 3 });
  });

  it("sends every city with its nights when the nights moved by hand", () => {
    const draft = { ...newDraft(), nights: [3, 3] };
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
    const longer = withDates(newDraft(), {
      start: "2027-04-10",
      end: "2027-04-17",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(facts, longer)).toEqual({
      nights: [4, 3],
      fits: true,
      send: true,
    });
    expect(draftChange(facts, null, longer).facts).toMatchObject({
      startDate: "2027-04-10",
      endDate: "2027-04-17",
      cities: [{ nights: 4 }, { nights: 3 }],
    });
    const half = withDates(newDraft(), {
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
    const passing = withDates(newDraft(), {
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
    const short = withDates(newDraft(), {
      start: "2027-04-10",
      end: "2027-04-11",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(facts, short).fits).toBe(false);
    expect(draftChange(facts, null, short).ready).toBe(false);
  });

  it("leaves one city's nights to the dates when it has none of its own", () => {
    const one = { ...facts, cities: [{ city: city("Lisbon"), nights: null }] };
    const draft = withDates(newDraft(), {
      start: "2027-04-10",
      end: "2027-04-13",
      choosing: "end",
      problem: null,
    });
    expect(nightsAt(one, draft).nights).toBeNull();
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
        picked
        month="2027-04"
      />,
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(">Trip facts</button>");
    expect(html).toMatch(
      /<dialog[^>]*aria-labelledby="trip-facts-title"[^>]*><\/dialog>/,
    );
  });

  it("names a place a change displaces without saying who chose it (#106, 3)", () => {
    const item = {
      slotId: "d2-morning",
      placeId: "p1",
      name: "Castle",
      day: 2,
      date: "2027-04-11",
      reason: "The trip now ends before day 2.",
      stays: null,
    };
    expect(displacedWords(item)).toMatch(
      /^Castle, on [^,]+, goes back to Saved for later\. The trip now ends before day 2\.$/,
    );
    expect(displacedWords({ ...item, date: null, stays: 1 })).toBe(
      "Castle, on day 2, comes off that day and stays chosen for day 1. The trip now ends before day 2.",
    );
    expect(displacedWords(item)).not.toMatch(/\b(you|your|pick)\b/i);
  });

  it("scrolls a long list of picks in a region of its own, with Save outside it", () => {
    const displaced = Array.from({ length: 35 }, (_, at) => ({
      slotId: `slot-${at}`,
      placeId: `p-${at}`,
      name: `Place ${at}`,
      day: 2,
      date: "2027-04-11",
      reason: "The trip now ends before day 2.",
      stays: null,
    }));
    const html = renderToStaticMarkup(
      <DrawerFoot
        changes={<DisplacedList displaced={displaced} />}
        saving={false}
        blocked={false}
        problem={null}
        onCancel={() => {}}
      />,
    );
    const region = html.match(
      /<div role="group" aria-label="What this changes" tabindex="0" class="[^"]*overflow-y-auto[^"]*"><ul[^>]*>(.*?)<\/ul><\/div>/,
    )!;
    expect(region[1]!.match(/<li>/g)).toHaveLength(35);
    expect(region[1]).not.toContain("Save changes");
    expect(html.indexOf("Save changes")).toBeGreaterThan(
      region.index! + region[0].length,
    );
  });

  it("says no pick keeps its day when the trip has none", () => {
    expect(keptWords(false, false)).toBe("Your days stay as they are.");
    expect(keptWords(false, true)).toBe("The days fall on the new dates.");
    expect(keptWords(true, false)).toBe("Every pick keeps its day.");
    expect(keptWords(true, true)).toBe(
      "Every pick keeps its day of the trip. The days fall on the new dates.",
    );
  });
});
