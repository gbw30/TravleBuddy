import { describe, expect, it } from "vitest";

import { landingAt } from "./pick-flight";

// Where a picked card comes down (TB-DSN-02). The window is 900 px high.
const row = (top: number) => ({ left: 862, top, width: 376, height: 82 });
const bar = { left: 0, top: 790, width: 390, height: 54 };
const hidden = { left: 0, top: 0, width: 0, height: 0 };
const at = (rowBox?: typeof bar, barBox?: typeof bar) =>
  landingAt(rowBox, barBox, 900);

describe("landingAt", () => {
  it("lands on the row when the window shows it", () => {
    expect(at(row(213), hidden)).toEqual({ left: 918, top: 233 });
  });

  it("lands at the window's edge, on the row's side, when the row is outside it", () => {
    // Seen on 2027-01-01 in all three browsers: a row 1,641 px down got no flight at all.
    expect(at(row(1641), hidden)).toEqual({ left: 918, top: 846 });
    expect(at(row(-400), hidden)).toEqual({ left: 918, top: 12 });
  });

  it("stays whole inside the window on a row that the edge cuts", () => {
    expect(at(row(890), hidden)?.top).toBe(846);
    expect(at(row(-70), hidden)?.top).toBe(12);
  });

  it("lands on the itinerary's bar when the itinerary is folded away", () => {
    expect(at(hidden, bar)).toEqual({ left: 56, top: 796 });
    // Unfolded, but scrolled past the row.
    expect(at(row(1200), bar)).toEqual({ left: 56, top: 796 });
  });

  it("has nowhere to land without a row or a bar", () => {
    expect(at(hidden, hidden)).toBeUndefined();
    expect(at()).toBeUndefined();
  });
});
