import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  eyebrow,
  field,
  pageTitle,
  panel,
  stampLabel,
} from "@/components/keepsake/styles";
import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const token = (name: string) => {
  const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`missing token ${name}`);
  return match[1];
};

// [text colour, background colour]
const textPairs = [
  ["ink", "paper"],
  ["ink", "row"],
  ["ink", "card"],
  ["ink", "stamp-paper"],
  ["terracotta", "card"],
  ["terracotta", "stamp-paper"],
  ["terracotta-deep", "paper"],
  ["stamp", "paper"],
  ["terracotta", "paper"],
  ["muted", "paper"],
  ["muted", "card"],
  ["paper", "ink"],
  ["terracotta-light", "ink"],
] as const;

// The signed-in screens (.travel-paper) and the papers on them.
const travelPairs = [
  ["ink", "page"],
  ["page-muted", "page"],
  ["page-muted", "card"],
  ["page-muted", "tint"],
  ["muted", "page"],
  ["stamp", "page"],
  ["stamp", "card"],
  ["stamp", "postcard"],
  ["terracotta", "page"],
  ["terracotta-deep", "page"],
  ["ink", "kraft"],
  ["ink", "rose"],
  ["card", "navy"],
  ["card", "plum"],
  ["card", "forest"],
  ["card", "ochre"],
  ["card", "sea"],
] as const;

// Ink at an alpha, as it looks over a surface.
const inkOver = (alpha: number, surface: string) =>
  `#${[1, 3, 5]
    .map((at) => {
      const channel = (hex: string) => parseInt(hex.slice(at, at + 2), 16);
      const mixed =
        alpha * channel(token("ink")) + (1 - alpha) * channel(surface);
      return Math.round(mixed).toString(16).padStart(2, "0");
    })
    .join("")}`;

describe("keepsake tokens", () => {
  it.each(["#ffffff", "card", "paper", "page", "kraft", "rose"])(
    "a field's edge reaches 3:1 on %s (WCAG 1.4.11)",
    (name) => {
      const surface = name.startsWith("#") ? name : token(name);
      const alpha = Number(field.match(/ border-ink\/(\d+)/)?.[1]) / 100;
      expect(
        contrastRatio(inkOver(alpha, surface), surface),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(textPairs)("%s on %s meets WCAG AA", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(travelPairs)("%s on %s meets WCAG AA", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the signed-in look to its own scope, away from the landing page", () => {
    expect(css).toMatch(
      /\.travel-paper \.text-muted:not\(a, button\) \{\s*color: var\(--color-page-muted\);/,
    );
    const landing = readFileSync(
      new URL("./page.tsx", import.meta.url),
      "utf8",
    );
    expect(landing).not.toContain("travel-paper");
  });

  it("names the radius scale, and the styles use it", () => {
    for (const [name, px] of Object.entries({
      control: 10,
      photo: 2,
      paper: 6,
      card: 12,
      sheet: 16,
      panel: 28,
    }))
      expect(css).toContain(`--radius-${name}: ${px}px;`);
    expect(field).toContain("rounded-control");
    expect(panel).toContain("rounded-paper");
  });

  it("sets the serif by x-height, smaller in a headline, and the sans not at all", () => {
    const x = (name: string) =>
      Number(css.match(new RegExp(`--${name}-x: ([\\d.]+);`))?.[1]);
    const besley = 0.52;
    expect(x("serif") / besley).toBeCloseTo(0.91, 2);
    expect(x("headline") / x("serif")).toBeCloseTo(0.88, 2);
    for (const face of ["sans", "mono"])
      expect(css).toMatch(
        new RegExp(`@utility font-${face} \\{\\s*font-size-adjust: none;`),
      );
    expect(pageTitle).toContain("font-headline");
  });

  it("keeps mono capitals for printed objects, not the line above a headline", () => {
    expect(eyebrow).not.toMatch(/font-mono|uppercase|tracking-/);
    expect(stampLabel).toMatch(/font-mono .*uppercase/);
  });
});
