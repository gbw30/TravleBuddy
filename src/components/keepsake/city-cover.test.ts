import { describe, expect, it } from "vitest";

import { coverFor } from "./city-cover";

describe("coverFor", () => {
  it("matches the city in any case and has none for other cities", () => {
    expect(coverFor("LISBON", "a")?.src).toContain("alfama-tram");
    expect(coverFor("kyoto", "a")?.src).toContain("fushimi-inari");
    expect(coverFor("Rome", "a")?.src).toContain("rome-saint-peter");
    expect(coverFor("Ghent", "a")).toBeNull();
    expect(coverFor(undefined, "a")).toBeNull();
  });

  it("keeps a Tokyo trip's picture and varies it between trips", () => {
    expect(coverFor("Tokyo", "trip-1")).toBe(coverFor("Tokyo", "trip-1"));
    const shown = new Set(
      ["a", "b", "c", "d", "e"].map((id) => coverFor("Tokyo", id)?.src),
    );
    expect(shown.size).toBe(5);
  });
});
