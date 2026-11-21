import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { QUESTIONS } from "@/features/conversation/script";
import { intentOfTap } from "@/features/conversation/turn";
import type { City } from "@/features/places/contracts";
import { DATES_ORDER_MESSAGE } from "@/features/trips/contracts";

import {
  datesAnswer,
  DatesSlip,
  monthDays,
  moveLine,
  NightsSlip,
  pickDate,
  shareNights,
  Stepper,
  stepNights,
} from "./answer-slip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const city = (name: string): City => ({
  name,
  region: null,
  country: "Portugal",
  latitude: null,
  longitude: null,
  timeZone: "Europe/Lisbon",
});

describe("the nights strip (2B)", () => {
  it("shares the trip's nights out, keeping nights already set when they add up", () => {
    expect(shareNights([null, null], 6)).toEqual([3, 3]);
    expect(shareNights([4, 2], 6)).toEqual([4, 2]);
    // Set nights that no longer add up to the trip are shared out afresh.
    expect(shareNights([4, 1], 6)).toEqual([3, 3]);
    expect(shareNights([null, null, null], 7)).toEqual([3, 2, 2]);
    // Every city keeps a night, so fewer nights than cities cannot be shared.
    expect(shareNights([null, null, null], 2)).toBeNull();
  });

  it("moves a night between cities with a stepper, never changing the total or dropping a city below one night", () => {
    expect(stepNights([4, 2], 0, 1)).toEqual([5, 1]);
    expect(stepNights([4, 2], 0, -1)).toEqual([3, 3]);
    expect(stepNights([5, 1], 0, 1)).toBeNull();
    expect(stepNights([1, 5], 0, -1)).toBeNull();
    // The last city gives its night back to the one before it.
    expect(stepNights([3, 3], 1, -1)).toEqual([4, 2]);
    // A night comes from the nearest city after with one to spare, then before.
    expect(stepNights([2, 2, 1], 1, 1)).toEqual([1, 3, 1]);
    expect(stepNights([2, 1, 3], 0, 1)).toEqual([3, 1, 2]);
    for (const [nights, at, by] of [
      [[3, 2, 2], 2, 1],
      [[3, 2, 2], 0, -1],
      [[6, 1], 1, 1],
    ] as const) {
      const next = stepNights([...nights], at, by);
      if (next) {
        expect(sum(next)).toBe(sum([...nights]));
        expect(Math.min(...next)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("moves a line by dragging or by the arrow keys, changing only the two cities beside it", () => {
    expect(moveLine([4, 2], 0, 5)).toEqual([5, 1]);
    expect(moveLine([4, 2], 0, 9)).toEqual([5, 1]);
    expect(moveLine([4, 2], 0, 0)).toEqual([1, 5]);
    expect(moveLine([2, 2, 3], 1, 3)).toEqual([2, 1, 4]);
  });

  it("names each stepper's buttons and says each city's count to a screen reader", () => {
    const html = renderToStaticMarkup(
      <Stepper
        name="Lisbon"
        value={1}
        canLess={false}
        canMore
        onLess={vi.fn()}
        onMore={vi.fn()}
      />,
    );
    expect(html).toMatch(
      /<button[^>]*aria-label="One night fewer in Lisbon"[^>]*disabled=""/,
    );
    expect(html).toContain('aria-label="One night more in Lisbon"');
    expect(html).not.toMatch(
      /aria-label="One night more in Lisbon"[^>]*disabled/,
    );
    expect(html).toMatch(
      /aria-live="polite"[^>]*>1<span class="sr-only"> night in Lisbon/,
    );
  });

  it("draws the strip with a line to drag, a stepper per city, and the day each city is reached", () => {
    const html = renderToStaticMarkup(
      <NightsSlip
        tripId="trip-1"
        revision={3}
        cities={[
          { city: city("Lisbon"), nights: null },
          { city: city("Porto"), nights: null },
        ]}
        total={6}
        startDate="2027-04-10"
      />,
    );
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-valuetext="Lisbon 3 nights, Porto 3 nights"');
    expect(html).toContain('aria-label="One night fewer in Porto"');
    expect(html).toContain("You reach Porto on Tue 13 Apr.");
    expect(html).toContain(">Confirm</button>");
    expect(html.match(/h-\[46px\]/g)).toHaveLength(6);
  });
});

describe("the calendar (2B)", () => {
  const none = {
    start: null,
    end: null,
    choosing: "start",
    problem: null,
  } as const;

  it("sets the first day, then the last", () => {
    const first = pickDate(none, "2027-04-10");
    expect(first).toEqual({
      start: "2027-04-10",
      end: null,
      choosing: "end",
      problem: null,
    });
    expect(pickDate(first, "2027-04-16")).toMatchObject({
      start: "2027-04-10",
      end: "2027-04-16",
      problem: null,
    });
  });

  it("refuses a last day before the first, by the rule the trip's facts keep", () => {
    const first = pickDate(none, "2027-04-10");
    expect(pickDate(first, "2027-04-09")).toEqual({
      ...first,
      problem: DATES_ORDER_MESSAGE,
    });
    // The store lets a trip end on the day it starts.
    expect(pickDate(first, "2027-04-10").end).toBe("2027-04-10");
  });

  it("keeps the last day when the first moves before it, and drops it when the first moves past it", () => {
    const both = { start: "2027-04-10", end: "2027-04-16", problem: null };
    expect(
      pickDate({ ...both, choosing: "start" }, "2027-04-12"),
    ).toMatchObject({ start: "2027-04-12", end: "2027-04-16" });
    expect(
      pickDate({ ...both, choosing: "start" }, "2027-04-20"),
    ).toMatchObject({ start: "2027-04-20", end: null, choosing: "end" });
  });

  it("lays out a month from Monday", () => {
    const april = monthDays("2027-04");
    // 1 April 2027 is a Thursday.
    expect(april.slice(0, 4)).toEqual([null, null, null, "2027-04-01"]);
    expect(april.filter(Boolean)).toHaveLength(30);
    expect(monthDays("2028-02").filter(Boolean)).toHaveLength(29);
  });

  it("answers the when question in words the rule-based reader takes, with the model off", () => {
    const said = datesAnswer("2027-04-10", "2027-04-16");
    expect(said).toBe("10 April 2027 to 16 April 2027");
    expect(said.length).toBeLessThanOrEqual(80);
    expect(intentOfTap(QUESTIONS.when, [said])).toEqual({
      type: "facts",
      startDate: "2027-04-10",
      endDate: "2027-04-16",
    });
    expect(
      intentOfTap(QUESTIONS.when, [datesAnswer("2027-12-30", "2028-01-02")]),
    ).toEqual({
      type: "facts",
      startDate: "2027-12-30",
      endDate: "2028-01-02",
    });
  });

  it("offers each day as a button named by its full date, and nothing to confirm until both days are set", () => {
    const html = renderToStaticMarkup(
      <DatesSlip busy={false} onConfirm={vi.fn()} />,
    );
    expect(html).toMatch(/aria-label="\w+day,? \d{1,2} \w+ \d{4}"/);
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain("First day");
    expect(html).toMatch(
      /<button[^>]*aria-pressed="false"[^>]*disabled=""[^>]*>Last day/,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirm<\/button>/);
  });
});
