import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ownPhoto, TripPhoto, tripPhoto } from "./trip-photo";

const choose = (city?: string, titles: string[] = []) =>
  tripPhoto(
    city,
    "trip-1",
    titles.map((title) => ({ title })),
  );

describe("the photograph of a trip", () => {
  it("is the city's own, or else a picture of the journey and never of another city", () => {
    expect(choose(" TOKYO")).toMatchObject({
      ofCity: true,
      photo: { photo: "tokyo-shinjuku" },
    });
    for (const city of ["Ljubljana", undefined]) {
      const { ofCity, photo } = choose(city);
      expect(ofCity).toBe(false);
      expect(photo.photo).toMatch(/^journey-/);
    }
  });

  it("goes by how the traveller arrives, and otherwise stays the same for a trip", () => {
    expect(choose("Ghent", ["Flight · Oslo → Ghent"]).photo.photo).toBe(
      "journey-wing",
    );
    expect(choose("Ghent", ["Train · Paris → Ghent"]).photo.photo).toBe(
      "journey-rails",
    );
    expect(choose("Ghent")).toEqual(choose("Ghent"));
  });

  it("is on the profile a city the traveller has been to, if there is one", () => {
    const trip = (city: string, state = "planning", archived = false) => ({
      id: city,
      cities: [city],
      state,
      archived,
    });
    const shown = (...trips: ReturnType<typeof trip>[]) =>
      ownPhoto(trips, "user-1").city;
    expect(shown(trip("Tokyo"), trip("Lisbon", "past"))).toBe("Lisbon");
    expect(shown(trip("Lisbon", "past", true), trip("Tokyo"))).toBe("Tokyo");
    expect(shown(trip("Ghent", "past"), trip("Tokyo"))).toBe("Tokyo");
    expect(shown(trip("Ghent"))).toBeNull();
    expect(ownPhoto([], "user-1").photo.photo).toMatch(/^journey-/);
  });

  it("has a small file for phones and a wide one, and loads first", () => {
    const all = [
      ...["tokyo", "kyoto", "lisbon", "rome"].map((city) => choose(city)),
      choose("Ghent", ["Flight · Oslo → Ghent"]),
      choose("Ghent", ["Train · Paris → Ghent"]),
    ];
    for (const { photo } of all) {
      const html = renderToStaticMarkup(
        <TripPhoto photo={photo} className="h-10" />,
      );
      for (const size of ["small", "wide"]) {
        const file = `/prototype/photos/${photo.photo}-${size}.jpg`;
        expect(html).toContain(file);
        expect(existsSync(`public${file}`)).toBe(true);
      }
      expect(html).toContain('fetchPriority="high"');
      expect(html).not.toContain("lazy");
    }
  });
});
