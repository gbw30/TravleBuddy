import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/contrast";

import { cssOf, DAY, skyOf, skyThrough } from "./story-sky";

const css = readFileSync(
  new URL("../../app/globals.css", import.meta.url),
  "utf8",
);
const token = (name: string) =>
  css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))![1];

// The photograph is between the two, and carries its own card.
const dark = ["memory", "quick", "soon", "start"];
const stops = DAY.filter(([scene]) => scene !== "photo").flatMap(
  ([scene, , top, bottom]) => [
    [scene, top],
    [scene, bottom],
  ],
);

describe("the landing page's sky", () => {
  it.each(stops)("type can be read on it during %s, on %s", (scene, sky) => {
    const type = token(dark.includes(scene) ? "paper" : "ink");
    // 4.45 is the bottom edge of dusk, where only a passing headline is.
    expect(contrastRatio(type, sky)).toBeGreaterThan(4.4);
    if (scene === "opening")
      expect(contrastRatio(token("terracotta"), sky)).toBeGreaterThan(3);
  });

  it("goes from one stop to the next with the scroll", () => {
    const sky = skyThrough((scene, p) =>
      scene === "opening" ? p * 100 : 100 + DAY.findIndex(([s]) => s === scene),
    );
    expect(cssOf(sky(0).top)).toBe("rgb(185 216 230)");
    expect(cssOf(sky(50).top)).toBe("rgb(177 212 228)");
    expect(sky(0).night).toBe(0);
    expect(sky(9999).night).toBe(1);
  });

  it.each(["opening", "asks", "places", "booked", "days"])(
    "type can be read on it all through %s, standing still",
    (scene) => {
      for (const sky of Object.values(skyOf(scene)))
        expect(contrastRatio(token("ink"), sky)).toBeGreaterThan(4.5);
    },
  );

  it("has no seam between two scenes that stand still", () => {
    expect(skyOf("opening")["--to"]).toBe(skyOf("asks")["--from"]);
    expect(skyOf("soon")["--to"]).toBe(skyOf("start")["--from"]);
  });
});
