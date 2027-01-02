import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  eyebrow,
  field,
  navLink,
  pageTitle,
  panel,
  quiet,
  skyBar,
  stampLabel,
} from "@/components/keepsake/styles";
import { DAY } from "@/components/landing/story-sky";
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
  // The sky at its full strength, as on the cards; a page's own is paler.
  ["ink", "sky"],
  ["page-muted", "sky"],
  ["stamp", "sky"],
  ["terracotta-deep", "sky"],
  ["page-muted", "kraft"],
  ["card", "green"],
  ["card", "teal"],
  ["card", "terracotta"],
  ["ink", "kraft"],
  ["ink", "rose"],
  ["card", "navy"],
  ["card", "plum"],
  ["card", "ochre"],
] as const;

// A colour at an alpha, as it looks over a surface.
const over = (name: string, alpha: number, surface: string) =>
  `#${[1, 3, 5]
    .map((at) => {
      const channel = (hex: string) => parseInt(hex.slice(at, at + 2), 16);
      const mixed =
        alpha * channel(token(name)) + (1 - alpha) * channel(surface);
      return Math.round(mixed).toString(16).padStart(2, "0");
    })
    .join("")}`;

describe("keepsake tokens", () => {
  it.each(["#ffffff", "card", "paper", "page", "sky", "kraft", "rose"])(
    "a field's edge reaches 3:1 on %s (WCAG 1.4.11)",
    (name) => {
      const surface = name.startsWith("#") ? name : token(name);
      const alpha = Number(field.match(/ border-ink\/(\d+)/)?.[1]) / 100;
      expect(
        contrastRatio(over("ink", alpha, surface), surface),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(textPairs)("%s on %s meets WCAG AA", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(travelPairs)("%s on %s meets WCAG AA", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the header's links and the focus ring clear on the sky", () => {
    const alpha = Number(navLink.match(/ text-ink\/(\d+)/)?.[1]) / 100;
    expect(
      contrastRatio(over("ink", alpha, token("sky")), token("sky")),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(token("terracotta"), token("sky")),
    ).toBeGreaterThanOrEqual(3);
  });

  it("turns a link under the pointer to the deeper terracotta, which is clear on the sky", () => {
    expect(quiet).toContain("hover:text-terracotta ");
    expect(css).toMatch(
      /\.travel-paper \.hover\\:text-terracotta:hover:not\(:disabled\) \{\s*color: var\(--color-terracotta-deep\);/,
    );
  });

  it("keeps the quietest text clear on the horizon at a page's foot", () => {
    const share = Number(
      css.match(/var\(--color-horizon\) (\d+)%, transparent/)?.[1],
    );
    const foot = over("horizon", share / 100, token("page"));
    for (const text of ["page-muted", "muted", "terracotta"])
      expect(contrastRatio(token(text), foot)).toBeGreaterThanOrEqual(4.5);
  });

  it("shares the landing page's colours: its sky, its tickets and its stamps", () => {
    expect([token("sky"), token("horizon")]).toEqual(DAY[0].slice(2, 4));
    const story = readFileSync(
      new URL("../components/landing/story.module.css", import.meta.url),
      "utf8",
    );
    for (const name of ["navy", "plum", "green", "teal"])
      expect(story).toContain(`--${name}: var(--color-${name});`);
  });

  it("gives the browser's own bar the colour at the top of a page's sky", () => {
    const share = Number(
      css.match(/var\(--color-sky\) (\d+)%, transparent\),/)?.[1],
    );
    expect(skyBar.themeColor).toBe(over("sky", share / 100, token("page")));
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
