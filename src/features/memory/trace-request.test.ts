import { describe, expect, it } from "vitest";

import {
  TRACE_ABOUT,
  TRACE_ABOUT_LABELS,
  TRACE_NOTE_MAX,
  traceRequestSchema,
} from "./contracts";

const asked = { tripId: "t1", placeId: "p1", about: "hours" };

describe("a trace request", () => {
  it("is a trip, a place, one of four kinds of fact and a short note", () => {
    expect(TRACE_ABOUT.map((about) => TRACE_ABOUT_LABELS[about])).toHaveLength(
      4,
    );
    expect(traceRequestSchema.parse({ ...asked, note: " Closed? " })).toEqual({
      ...asked,
      note: "Closed?",
    });
  });

  it("has no note when none is given, or only spaces", () => {
    for (const note of [undefined, null, "", "   "]) {
      expect(traceRequestSchema.parse({ ...asked, note }).note).toBeNull();
    }
  });

  it("refuses a kind it does not know, a note that is too long, and a missing trip or place", () => {
    for (const wrong of [
      { ...asked, about: "price" },
      { ...asked, note: "x".repeat(TRACE_NOTE_MAX + 1) },
      { ...asked, tripId: "" },
      { ...asked, placeId: undefined },
    ]) {
      expect(traceRequestSchema.safeParse(wrong).success).toBe(false);
    }
  });
});
