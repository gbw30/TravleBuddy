import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import Landing from "./page";

vi.mock("@/lib/auth", () => ({ auth: async () => null }));

describe("landing page", () => {
  it("has one h1, a sign-in and a sample link, and a credit per photo", async () => {
    const html = renderToStaticMarkup(await Landing());

    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('href="/login"');
    expect(html).toContain("See a sample trip");

    // One photo can be offered in two sizes; it is credited once.
    const shown = new Set(
      [...html.matchAll(/\/prototype\/photos\/([a-z-]+?)(?:-\d+)?\.jpg/g)].map(
        ([, photo]) => photo,
      ),
    );
    const footer = html.slice(html.indexOf("<footer"));
    const credits = footer.match(/<li.*?<\/li>/g)!;
    expect(shown.size).toBeGreaterThan(4);
    expect(credits).toHaveLength(shown.size);
    // The licences ask for a link to the photo and to their own text.
    for (const credit of credits) {
      expect(credit).toContain(
        'href="https://commons.wikimedia.org/wiki/File:',
      );
      expect(credit).toContain('href="https://creativecommons.org/');
    }
  });

  // The scroll story only moves what the server sent: with no script, or with
  // reduced motion, every scene has to be there already.
  it("sends every scene finished", async () => {
    const html = renderToStaticMarkup(await Landing());
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

    for (const line of [
      "It asks first, one question at a time.",
      "How packed should the days be?",
      "Up to three places, each with its reason.",
      "Senso-ji Temple",
      "You asked for quiet places",
      "It plans around what you have booked.",
      "Flight NH 212 lands at Haneda",
      "The tea ceremony overlaps with your teamLab Planets ticket.",
      "Days you can follow.",
      "Breakfast where you stay",
      "Slow mornings or full days, the plan follows how you like to go.",
      "It remembers, and shows where from.",
      "Vegetarian",
      "In a hurry? It can build the whole trip.",
      "What I could not fit",
      "What it does not do yet.",
      "It has no map.",
      "It knows only a few cities so far",
      "Its place cards have no photos, prices or ratings.",
      "Start with the city you have in mind.",
    ])
      expect(text).toContain(line);
    // The split-flap board already shows the trip. It is read out by its label
    // alone: Firefox would add every letter that is drawn on it.
    expect(html).toMatch(/aria-label="The trip so far: Tokyo, [^"]*balanced/i);
    expect(html).toMatch(
      /<span aria-hidden="true"[^>]*><span[^>]*><i[^>]*><b>T<\/b>/,
    );
  });
});
