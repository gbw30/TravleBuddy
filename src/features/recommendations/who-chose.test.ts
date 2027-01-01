import { describe, expect, it } from "vitest";

import type { CardRecord } from "./card-store";
import { buildSlot, OWN_SEARCH, whoChose } from "./who-chose";

type Event = [CardRecord["action"], string];
/** What happened to place "a", a minute apart, in order. */
const record = (...events: Event[]): CardRecord[] =>
  events.map(([action, slotId], i) => ({
    placeId: "a",
    slotId,
    action,
    createdAt: new Date(Date.UTC(2027, 0, 1, 9, i)),
  }));
const found: Event = ["PRESENTED", OWN_SEARCH];
const shown = (slotId: string): Event => ["PRESENTED", slotId];
const picked = (slotId: string): Event => ["PICKED", slotId];
const placed = (slotId: string): Event => ["PRESENTED", buildSlot(slotId)];

const D1 = "d1-breakfast";
const D2 = "d2-breakfast";
const D3 = "d3-breakfast";
/** Who chose "a" in the first of the slots it stands in. */
const who = (
  events: Event[],
  {
    at = [D1],
    own = false,
    built = null as Record<string, string> | null,
  } = {},
) =>
  whoChose(
    { slotId: at[0], placeId: "a", own, standsIn: at },
    built,
    record(...events),
  );

describe("who chose a place", () => {
  it("tells a picked suggestion from the traveller's own find", () => {
    expect(who([shown(D1), picked(D1)])).toBe("suggested");
    expect(who([found, picked(D1)])).toBe("traveller");
    expect(who([found, picked(D1)], { own: true })).toBe("traveller");
  });

  it("goes by what came before the pick that put it in the slot (#106, 1)", () => {
    const both = [found, picked(D1), shown(D2), picked(D2)];
    expect(who(both, { at: [D1, D2] })).toBe("traveller");
    expect(who(both, { at: [D2, D1] })).toBe("suggested");
    // Found, picked and undone; proposed later for another day.
    expect(who(both, { at: [D2] })).toBe("suggested");
    // The same for a place added by hand.
    expect(who(both, { at: [D2], own: true })).toBe("suggested");
    // And for the same slot.
    expect(who([found, picked(D1), shown(D1), picked(D1)])).toBe("suggested");
  });

  it("stays true for a place saved first, and for one moved", () => {
    const saved: Event = ["SAVED", "shelf"];
    expect(who([found, saved, picked(D1)])).toBe("traveller");
    expect(who([shown(D2), saved, picked(D1)])).toBe("suggested");
    expect(who([found, picked(D1)], { at: [D3] })).toBe("traveller");
    expect(who([shown(D1), picked(D1)], { at: [D3] })).toBe("suggested");
    // The café stays on day 1; its day 2 was moved to day 3.
    expect(
      who([found, picked(D1), shown(D2), picked(D2)], { at: [D3, D1] }),
    ).toBe("suggested");
  });

  it("claims nothing for a move when two takes could have led to it", () => {
    expect(who([found, picked(D1), shown(D2), picked(D2)], { at: [D3] })).toBe(
      "unknown",
    );
    expect(who([found, picked(D1), placed(D2)], { at: [D3] })).toBe("unknown");
    // Here the build explains day 1, so day 3 can only be the find, moved.
    expect(who([found, picked(D1), placed(D1)], { at: [D3, D1] })).toBe(
      "traveller",
    );
  });

  it("claims the lesser when a place was both found and suggested before the pick", () => {
    expect(who([found, shown(D1), picked(D1)])).toBe("suggested");
  });

  it("gives the build the places it put there, and says when the traveller moved one", () => {
    const built = { [D1]: "a" };
    expect(who([placed(D1)], { built })).toBe("agent");
    expect(who([placed(D1)], { built, at: [D2] })).toBe("moved");
    // Off the shelf and into another slot.
    expect(who([placed(D1), picked(D2)], { built, at: [D2] })).toBe("moved");
    // Its card was picked for another day.
    const card = [placed(D1), shown(D2), picked(D2)];
    expect(who(card, { built, at: [D2, D1] })).toBe("suggested");
    expect(who(card, { built, at: [D1, D2] })).toBe("agent");
  });

  it("knows what a build placed after its progress forgot it (#106, 2)", () => {
    const built = { "d2-lunch": "b" };
    const other = {
      ...record(placed("d2-lunch"))[0],
      placeId: "b",
    };
    const now = (events: Event[], own = false) =>
      whoChose({ slotId: D2, placeId: "a", own, standsIn: [D2] }, built, [
        ...record(...events),
        other,
      ]);
    expect(now([placed(D1)])).toBe("moved");
    expect(now([found, placed(D1)], true)).toBe("moved");
    expect(now([placed(D1), found, picked(D2)])).toBe("unknown");
    expect(now([placed(D1), picked(D2)], true)).toBe("unknown");
    // A find the build never placed is still the traveller's.
    expect(now([found, picked(D2)])).toBe("traveller");
  });

  it("does not credit an undone build with a find, a card or a pick made since (#106, 4)", () => {
    const built = { [D1]: "a" };
    expect(who([placed(D1), found, picked(D2)], { built, at: [D2] })).toBe(
      "unknown",
    );
    expect(who([placed(D1), shown(D1), picked(D1)], { built })).toBe(
      "suggested",
    );
    // The other way round: the pick was undone, and the build came after.
    expect(who([shown(D1), picked(D1), placed(D1)], { built })).toBe("agent");
  });

  it("is careful with builds and finds from before they were recorded", () => {
    const built = { [D1]: "a" };
    expect(who([], { built })).toBe("agent");
    expect(who([], { built, at: [D2] })).toBe("moved");
    // Which came last is not known.
    expect(who([shown(D1), picked(D1)], { built })).toBe("unknown");
    expect(who([found, picked(D2)], { built, at: [D2] })).toBe("unknown");
    // Another place's old build may have placed this one too, and forgotten it.
    const old = { "d1-lunch": "b" };
    expect(who([found, picked(D1)], { built: old })).toBe("unknown");
    expect(who([picked(D1)], { built: old, own: true })).toBe("unknown");
    expect(who([shown(D1), picked(D1)], { built: old })).toBe("suggested");
    // Without any build, a place never shown can only be their own find.
    expect(who([picked(D1)])).toBe("traveller");
  });

  it("claims nothing without a record of a pick", () => {
    expect(who([])).toBe("unknown");
    expect(who([shown(D1)])).toBe("unknown");
    expect(
      whoChose(
        { slotId: D1, placeId: "b", own: false, standsIn: [D1] },
        null,
        record(shown(D1), picked(D1)),
      ),
    ).toBe("unknown");
  });
});
