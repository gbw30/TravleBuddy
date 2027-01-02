import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CityCover, coverFor } from "./city-cover";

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

  it("loads a small file for a small picture", () => {
    const drawn = (small: boolean) =>
      renderToStaticMarkup(
        createElement(CityCover, { city: "Lisbon", tripId: "a", small }),
      );
    expect(drawn(true)).toContain('sizes="72px"');
    expect(drawn(false)).toContain("300px");
    for (const html of [drawn(true), drawn(false)])
      expect(html).toContain("/prototype/photos/alfama-tram-240.jpg 240w");
  });
});
