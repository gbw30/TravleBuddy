import { describe, expect, it } from "vitest";

import type { PlaceDto } from "@/features/places/contracts";
import type { CommitmentDto } from "@/features/trips/contracts";

import {
  emptyPlanState,
  planStateSchema,
  type Pace,
  type PlanState,
} from "./contracts";
import { buildPlanView, pickPreview, type PlanContext } from "./day-plan";
import { displacedPicks, settle, shelveDisplaced } from "./plan-actions";

// Picks a change to the trip's facts or pace moves off their day go back to
// Saved for later (F2, option A, developer 2026-11-20).

const city = (name: string, latitude: number, longitude: number) => ({
  name,
  region: null,
  country: "Portugal",
  latitude,
  longitude,
  timeZone: "Europe/Lisbon",
});
const lisbon = city("Lisbon", 38.72, -9.14);
const porto = city("Porto", 41.15, -8.61);
const place = (id: string, cityKey: string): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name: id,
  kind: "museum",
  cityKey,
  latitude: null,
  longitude: null,
  address: null,
  openingHours: "Mo-Su 00:00-24:00",
  notable: true,
  serves: [],
  servesNot: [],
  originRef: null,
  tags: {},
  lastEditedAt: null,
  fetchedAt: null,
  hoursDoubt: null,
});
const places = Object.fromEntries(
  ["l1", "l2", "l3", "l4", "l5", "l6"]
    .map((id) => place(id, "lisbon|portugal"))
    .concat(["p1", "p2", "p3"].map((id) => place(id, "porto|portugal")))
    .map((item) => [item.id, item]),
);
// Sat 10 April 2027, six nights: day 5 moves on to Porto with Lisbon 4, Porto 2.
const context = (lisbonNights: number, portoNights: number): PlanContext => ({
  facts: {
    cities: [
      { city: lisbon, nights: lisbonNights },
      { city: porto, nights: portoNights },
    ],
    startDate: "2027-04-10",
    endDate: "2027-04-16",
    lengthNights: null,
    timeOfYear: null,
  },
  commitments: [],
  places,
});
const state = (picks: Record<string, string>, pace: Pace = "balanced") => ({
  ...emptyPlanState,
  pace,
  picks: Object.fromEntries(
    Object.entries(picks).map(([slot, placeId]) => [
      slot,
      { placeId, minutes: null },
    ]),
  ),
});
const displaced = (
  before: PlanState,
  from: PlanContext,
  after: PlanState,
  to: PlanContext,
) =>
  displacedPicks(before, from, after, to).map(({ slotId, reason }) => [
    slotId,
    reason,
  ]);

describe("the picks a change displaces", () => {
  it("names the picks whose part of a day moves to another city, or whose slot is gone, and only those", () => {
    // Lisbon 4 → 3: day 4 becomes the day the trip moves on to Porto.
    const picks = state({
      "d4-morning": "l1", // still in Lisbon
      "d4-lunch": "l2", // the travel day has no lunch
      "d4-dinner": "l3", // now in Porto
      "d5-morning": "l4", // now in Porto
      "d5-dinner": "p1", // in Porto before and after
      "d2-afternoon": "p2", // in another city by the traveller's choice
    });
    expect(displaced(picks, context(4, 2), picks, context(3, 3))).toEqual([
      ["d4-lunch", "Day 4's lunch is no longer in the plan."],
      ["d4-dinner", "Day 4's dinner is now in Porto."],
      ["d5-morning", "Day 5's morning is now in Porto."],
    ]);
  });

  it("leaves a place whose day moves into its own city", () => {
    const picks = state({ "d4-dinner": "p3" });
    expect(displaced(picks, context(4, 2), picks, context(3, 3))).toEqual([]);
  });

  it("says when the trip now ends before the pick's day", () => {
    const picks = state({ "d7-morning": "p1", "d6-morning": "p2" });
    expect(displaced(picks, context(4, 2), picks, context(4, 1))).toEqual([
      ["d7-morning", "The trip now ends before day 7."],
    ]);
  });

  it("names a pick in a slot a slower pace no longer has", () => {
    const one = context(4, 2);
    const packed = state(
      { "d2-morning-2": "l1", "d2-morning": "l2" },
      "packed",
    );
    expect(displaced(packed, one, { ...packed, pace: "relaxed" }, one)).toEqual(
      [["d2-morning-2", "Day 2's late morning is no longer in the plan."]],
    );
  });

  it("says a booking now takes the slot, when dates that move put one on the pick's day", () => {
    // A dinner booked for Sunday 11 April with no time holds day 2's dinner.
    // A day later, 11 April is day 1, and the booking takes day 1's dinner.
    const booking: CommitmentDto = {
      id: "den",
      kind: "RESERVATION",
      title: "Dinner at Den",
      date: "2027-04-11",
      startTime: null,
      endDate: null,
      endTime: null,
      reference: null,
      note: null,
      located: null,
      transport: null,
    };
    const from = { ...context(4, 2), commitments: [booking] };
    const to = {
      ...from,
      facts: { ...from.facts, startDate: "2027-04-11", endDate: "2027-04-17" },
    };
    const picks = state({ "d1-dinner": "l3", "d2-lunch": "l2" });
    expect(displaced(picks, from, picks, to)).toEqual([
      ["d1-dinner", "Day 1's dinner is now your booking “Dinner at Den”."],
    ]);
  });

  it("cuts a long booking title, so the reason fits the shelf (#119)", () => {
    const held = (title: string): CommitmentDto => ({
      id: title,
      kind: "MUST_SEE",
      title,
      date: "2027-04-11",
      startTime: null,
      endDate: null,
      endTime: null,
      reference: null,
      note: null,
      located: null,
      transport: null,
    });
    // One more letter in front moves the cut by one: it falls on a pair once.
    for (const title of [
      "a".repeat(160),
      "🍜".repeat(80),
      `a${"🍜".repeat(79)}b`,
    ]) {
      const from = {
        ...context(4, 2),
        commitments: [held("Morning"), held(title)],
      };
      const to = {
        ...from,
        facts: {
          ...from.facts,
          startDate: "2027-04-11",
          endDate: "2027-04-17",
        },
      };
      const picks = state({ "d1-afternoon": "l3" });
      const moved = displacedPicks(picks, from, picks, to);
      const saved = planStateSchema.safeParse(shelveDisplaced(picks, moved));
      expect(saved.error?.issues).toBeUndefined();
      expect(moved[0].reason).toMatch(
        /^Day 1's afternoon is now your booking “.+…”\.$/,
      );
      expect(moved[0].reason.isWellFormed()).toBe(true);
    }
  });

  it("says when a place stays chosen on another day, so it does not go back to Saved for later", () => {
    const one = { ...context(4, 2), breakfast: "suggest" as const };
    const picks = state({ "d7-breakfast": "c1", "d2-breakfast": "c1" });
    const cafe: PlaceDto = { ...places.l1, id: "c1", kind: "cafe" };
    const withCafe = (ctx: PlanContext) => ({
      ...ctx,
      places: { ...ctx.places, c1: cafe },
    });
    const short = withCafe({ ...context(4, 1), breakfast: "suggest" });
    const moved = displacedPicks(picks, withCafe(one), picks, short);
    expect(moved).toMatchObject([
      {
        slotId: "d7-breakfast",
        reason: "The trip now ends before day 7.",
        stays: 2,
      },
    ]);
  });

  it("names nothing when the change leaves the days as they were, or the days cannot be laid out", () => {
    const picks = state({ "d4-dinner": "l3", "d2-afternoon": "p2" });
    expect(displaced(picks, context(4, 2), picks, context(4, 2))).toEqual([]);
    const blocked = context(4, 2);
    blocked.facts = {
      ...blocked.facts,
      cities: [...blocked.facts.cities, { city: lisbon, nights: null }],
    };
    expect(displaced(picks, context(4, 2), picks, blocked)).toEqual([]);
  });

  it("names every pick a save moves when the plan could not be laid out before it (fix round 2, B)", () => {
    // Lisbon's nights unknown: no days. Lisbon 2, Porto 4 lays them out
    // again, with day 3 the day of the move.
    const blocked = context(4, 2);
    blocked.facts = {
      ...blocked.facts,
      cities: [
        { city: lisbon, nights: null },
        { city: porto, nights: 2 },
      ],
    };
    const to = context(2, 4);
    const picks = state({
      "d2-morning": "l1", // in Lisbon
      "d5-morning": "l2", // now in Porto
      "d5-dinner": "p1", // in Porto
      "d9-morning": "l3", // the trip ends before day 9
    });
    const moved = displacedPicks(picks, blocked, picks, to);
    const named = (
      slotId: string,
      placeId: string,
      day: number,
      reason: string,
    ) => ({ slotId, placeId, day, date: null, reason, stays: null });
    expect(moved).toEqual([
      named("d5-morning", "l2", 5, "Day 5's morning is now in Porto."),
      named("d9-morning", "l3", 9, "The trip now ends before day 9."),
    ]);

    // Saved: only the named picks leave, none silently, none left flagged.
    const shelved = shelveDisplaced(picks, moved);
    const settled = settle(shelved, buildPlanView(shelved, to));
    expect(Object.keys(settled.picks).sort()).toEqual([
      "d2-morning",
      "d5-dinner",
    ]);
    expect(settled.shelf).toEqual([
      { placeId: "l2", reason: "Day 5's morning is now in Porto." },
      { placeId: "l3", reason: "The trip now ends before day 9." },
    ]);
    const flagged = buildPlanView(settled, to).days.flatMap((day) =>
      day.entries.filter(
        (entry) =>
          entry.type === "place" &&
          entry.flags.some((flag) => flag.rule === "city"),
      ),
    );
    expect(flagged).toEqual([]);
  });
});

describe("putting displaced picks back on the shelf", () => {
  const item = (slotId: string, placeId: string, reason: string) => ({
    slotId,
    placeId,
    day: 4,
    date: "2027-04-13",
    reason,
    stays: null,
  });

  it("takes each out of its slot and shelves it with its reason, once", () => {
    const before = {
      ...state({ "d4-dinner": "l3", "d4-lunch": "l2", "d1-lunch": "l1" }),
      shelf: [{ placeId: "l2", reason: null }],
    };
    const after = shelveDisplaced(before, [
      item("d4-dinner", "l3", "Day 4's dinner is now in Porto."),
      item("d4-lunch", "l2", "Day 4's lunch is no longer in the plan."),
    ]);
    expect(Object.keys(after.picks)).toEqual(["d1-lunch"]);
    expect(after.shelf).toEqual([
      { placeId: "l2", reason: null },
      { placeId: "l3", reason: "Day 4's dinner is now in Porto." },
    ]);
  });

  it("keeps a breakfast place chosen on another day off the shelf", () => {
    const before = state({ "d4-breakfast": "c1", "d2-breakfast": "c1" });
    const after = shelveDisplaced(before, [
      item("d4-breakfast", "c1", "Day 4's breakfast is now in Porto."),
    ]);
    expect(after.picks).toEqual({
      "d2-breakfast": { placeId: "c1", minutes: null },
    });
    expect(after.shelf).toEqual([]);
  });
});

describe("what a pick means for its day (M2)", () => {
  it("says when the place ends and the free time before the journey that follows it", () => {
    // Day 5 of Lisbon 4, Porto 2: the morning, then the journey to Porto.
    const view = buildPlanView(state({ "d5-morning": "l1" }), context(4, 2));
    const transfer = view.days[4].entries.find(
      (entry) => entry.type === "transfer",
    );
    const preview = pickPreview(view, "d5-morning");
    expect(preview).toMatchObject({ start: "09:30", travel: null });
    expect(preview?.free?.before).toBe("the journey to Porto");
    const [h, m] = preview!.end.split(":").map(Number);
    expect(preview?.free?.minutes).toBe(
      Number(transfer!.start.slice(0, 2)) * 60 +
        Number(transfer!.start.slice(3)) -
        (h * 60 + m),
    );
  });

  it("counts no free time when the next row is another slot, and is nothing for a slot without the place", () => {
    const view = buildPlanView(state({ "d2-afternoon": "l1" }), context(4, 2));
    expect(pickPreview(view, "d2-afternoon")?.free).toBeNull();
    expect(pickPreview(view, "d2-morning")).toBeNull();
  });
});
