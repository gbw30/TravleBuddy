import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { QUESTIONS } from "@/features/conversation/script";
import { intentOfTap } from "@/features/conversation/turn";
import { DATES_ORDER_MESSAGE } from "@/features/trips/contracts";

import { tripMonth } from "./format";
import {
  datesAnswer,
  DatesSlip,
  fitNights,
  monthDays,
  moveLine,
  NightsSlip,
  nightsSlipKey,
  pickDate,
  Stepper,
  stepNights,
} from "./answer-slip";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("the nights strip (2B)", () => {
  it("fits the nights to a new length of trip: the first cities keep theirs, the last take the change", () => {
    expect(fitNights([4, 2], 7)).toEqual([4, 3]);
    expect(fitNights([4, 2], 5)).toEqual([4, 1]);
    expect(fitNights([4, 2], 3)).toEqual([2, 1]);
    expect(fitNights([2, 2, 2], 4)).toEqual([2, 1, 1]);
    expect(fitNights([4, 2], 6)).toEqual([4, 2]);
    expect(fitNights([4, 2], 1)).toBeNull();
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
    // At its limit the button stays in the Tab order, so focus is not lost.
    expect(html).toMatch(
      /<button[^>]*aria-label="One night fewer in Lisbon" aria-disabled="true"/,
    );
    expect(html).toMatch(
      /aria-label="One night more in Lisbon" aria-disabled="false"/,
    );
    expect(html).not.toMatch(/disabled=""/);
    // A press at the limit does nothing; the other button still steps.
    const onLess = vi.fn();
    const onMore = vi.fn();
    const tree = Stepper({
      name: "Lisbon",
      value: 1,
      canLess: false,
      canMore: true,
      onLess,
      onMore,
    });
    const [less, , more] = tree.props.children[1].props.children;
    less.props.onClick();
    more.props.onClick();
    expect(onLess).not.toHaveBeenCalled();
    expect(onMore).toHaveBeenCalledOnce();
    expect(html).toMatch(
      /aria-live="polite"[^>]*>1<span class="sr-only"> night in Lisbon/,
    );
  });

  it("draws the strip with a line to drag, a stepper per city, and the day each city is reached", () => {
    const html = renderToStaticMarkup(
      <NightsSlip
        cities={[
          { name: "Lisbon", nights: null },
          { name: "Porto", nights: null },
        ]}
        total={6}
        startDate="2027-04-10"
        busy={false}
        onConfirm={vi.fn()}
      />,
    );
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-valuetext="Lisbon 3 nights, Porto 3 nights"');
    expect(html).toContain('aria-label="One night fewer in Porto"');
    expect(html).toContain("You reach Porto on Tue 13 Apr.");
    expect(html).toContain(">Confirm</button>");
    expect(html.match(/h-\[46px\]/g)).toHaveLength(6);
    // Nights a city already has are kept; only the rest is shared.
    const kept = renderToStaticMarkup(
      <NightsSlip
        cities={[
          { name: "Lisbon", nights: 5 },
          { name: "Porto", nights: null },
          { name: "Faro", nights: null },
        ]}
        total={9}
        startDate={null}
        busy={false}
        onConfirm={vi.fn()}
      />,
    );
    expect(kept).toContain('aria-valuetext="Lisbon 5 nights, Porto 2 nights"');
  });

  it("keeps a long trip's gaps between nights narrow enough to fit a 320 px screen", () => {
    for (const total of [6, 31, 90, 365]) {
      const html = renderToStaticMarkup(
        <NightsSlip
          cities={[
            { name: "Lisbon", nights: null },
            { name: "Porto", nights: null },
          ]}
          total={total}
          startDate={null}
          busy={false}
          onConfirm={vi.fn()}
        />,
      );
      const gap = Number(html.match(/gap:(\d+)px/)?.[1]);
      // A phone's slip is about 250 px wide inside; the gaps take at most 120.
      expect((total - 1) * gap).toBeLessThanOrEqual(120);
    }
  });

  it("is drawn afresh when the trip's total, cities or set nights change while the question waits", () => {
    const share = {
      cities: [
        { name: "Lisbon", nights: null },
        { name: "Porto", nights: null },
      ],
      total: 6,
      startDate: "2027-04-10",
    };
    const key = nightsSlipKey(share);
    // The same share, read again by a page refresh, keeps the strip as it is.
    expect(nightsSlipKey({ ...share, cities: [...share.cities] })).toBe(key);
    expect(nightsSlipKey({ ...share, startDate: "2027-04-11" })).toBe(key);
    // A new total, one city fewer, another city, or a city's nights set in
    // the facts form each give a new strip, opened from the new share.
    for (const changed of [
      { ...share, total: 7 },
      { ...share, cities: share.cities.slice(0, 1) },
      { ...share, cities: [share.cities[0], { name: "Faro", nights: null }] },
      { ...share, cities: [{ name: "Lisbon", nights: 4 }, share.cities[1]] },
    ]) {
      expect(nightsSlipKey(changed)).not.toBe(key);
    }
  });

  it("is the tap answer to the nights question, read by the same rule as typing", () => {
    const question = {
      ...QUESTIONS.nights,
      share: {
        cities: [
          { name: "Lisbon", nights: null },
          { name: "Porto", nights: null },
        ],
        total: 6,
        startDate: null,
      },
    };
    // The values the slip sends on Confirm: one per city.
    expect(intentOfTap(question, ["4 in Lisbon", "2 in Porto"])).toEqual({
      type: "facts",
      nights: [
        { city: "Lisbon", nights: 4 },
        { city: "Porto", nights: 2 },
      ],
    });
  });
});

describe("the calendar (2B)", () => {
  it("opens on the trip's month: its first day, else its first ticket, else its rough month, else today", () => {
    expect(tripMonth("2027-04-10", "2027-03-01", 6, "2026-11-21")).toBe(
      "2027-04",
    );
    expect(tripMonth(null, "2027-03-01", 6, "2026-11-21")).toBe("2027-03");
    // A rough month is the next one to come.
    expect(tripMonth(null, null, 6, "2026-11-21")).toBe("2027-06");
    expect(tripMonth(null, null, 12, "2026-11-21")).toBe("2026-12");
    expect(tripMonth(null, null, 11, "2026-11-21")).toBe("2026-11");
    expect(tripMonth(null, null, null, "2026-11-21")).toBe("2026-11");
  });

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
      <DatesSlip month="2027-04" busy={false} onConfirm={vi.fn()} />,
    );
    // It opens on the month it is given: the same on the server and in the browser.
    expect(html).toContain("April 2027");
    expect(html).toMatch(/aria-label="Thursday,? 1 April 2027"/);
    expect(html).toMatch(/aria-label="\w+day,? \d{1,2} \w+ \d{4}"/);
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain("First day");
    expect(html).toMatch(
      /<button[^>]*aria-pressed="false"[^>]*disabled=""[^>]*>Last day/,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirm<\/button>/);
  });
});
