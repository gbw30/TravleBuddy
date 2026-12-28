import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import HomePage from "./page";

const mocks = vi.hoisted(() => ({ listTrips: vi.fn(), getTrip: vi.fn() }));
vi.mock("@/features/trips", () => mocks);
vi.mock("@/lib/authorization", () => ({ requireUser: async () => "user" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const trip = (id: string, cities: string[]) => ({
  id,
  title: "New trip",
  revision: 1,
  archived: false,
  state: "planning",
  cities,
  startDate: null,
  endDate: null,
  missingFacts: ["when", "who"],
  commitmentCount: 0,
});

describe("Home wording", () => {
  it("speaks of an unnamed trip and names a card after its city", async () => {
    mocks.listTrips.mockResolvedValue([trip("a", []), trip("b", ["Lisbon"])]);
    const html = renderToStaticMarkup(await HomePage());

    expect(html).toContain(
      "Your next trip is waiting on <em>two answers.</em>",
    );
    expect(html).toContain("Start another trip");
    expect(html).toMatch(/href="\/trips\/b">Lisbon<\/a>/);
    // The title stays the rename field's value only; no visible "New trip".
    expect(html).not.toMatch(/>New trip[.<]/);
  });
});

describe("Home grouping", () => {
  it("shows four cards, rows for the rest and folds untouched drafts", async () => {
    mocks.listTrips.mockResolvedValue([
      ...["a", "b", "c", "d", "e", "f"].map((id) => trip(id, ["Lisbon"])),
      // Answered in part: not an untouched draft, so it keeps a row.
      trip("z", []),
      ...["x", "y"].map((id) => ({
        ...trip(id, []),
        missingFacts: ["where", "when", "who", "budget"],
      })),
    ]);
    const html = renderToStaticMarkup(await HomePage());
    const [cards, all] = html.split('id="all-trips-heading"');

    expect(cards).toContain('href="/trips/e"');
    expect(cards).not.toContain('href="/trips/f"');
    expect(all).toContain('href="/trips/f"');
    expect(all).toContain('More<span class="sr-only"> for Lisbon</span>');
    expect(all).toContain('href="/trips/z">Unnamed trip</a>');
    expect(all).toContain("2 drafts not started");
    expect(all).toContain('href="/trips/y">Draft 2</a>');
    expect(html).toMatch(
      /Photos: <a [^>]*>Sonse<\/a>, <a [^>]*>CC BY 2\.0<\/a><\/p>/,
    );
  });
});
