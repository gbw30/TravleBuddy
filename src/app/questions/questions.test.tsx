import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  usesSamplePlaces: vi.fn(() => true),
  areSignUpsOpen: vi.fn(() => true),
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/env", () => ({ areSignUpsOpen: mocks.areSignUpsOpen }));
vi.mock("@/features/places", () => ({
  usesSamplePlaces: mocks.usesSamplePlaces,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/questions" }));

import QuestionsPage from "./page";
import { questionsFor } from "./questions";

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const show = async () => words(renderToStaticMarkup(await QuestionsPage()));

beforeEach(() => {
  mocks.auth.mockResolvedValue(null);
  mocks.usesSamplePlaces.mockReturnValue(true);
  mocks.areSignUpsOpen.mockReturnValue(true);
});

describe("questions and answers (TB-ACC-04)", () => {
  it("opens for a visitor and for a traveller, each with their own way back", async () => {
    expect(await show()).toContain("Sign in");
    mocks.auth.mockResolvedValue({ user: { id: "user-1" } });
    const html = renderToStaticMarkup(await QuestionsPage());
    expect(html).toContain('href="/home"');
    expect(html).not.toContain('href="/login"');
  });

  it("says what a choice is, as the product description does (PRD 12.4)", async () => {
    const html = renderToStaticMarkup(await QuestionsPage());
    expect(html).toContain('id="my-choice"');
    expect(words(html)).toContain(
      "A place you found or entered yourself, or a suggestion you picked. A place that a Quick plan chose is not your choice, even after you move it",
    );
    expect(readFileSync("docs/prd.md", "utf8")).toContain(
      "A choice is a place the traveller found or entered, or a suggestion they picked. A place a Quick plan chose is not one, even after the traveller moves it.",
    );
  });

  it("says that the places are samples only while they are", async () => {
    expect(await show()).toContain("Not yet. For now they are samples");
    mocks.usesSamplePlaces.mockReturnValue(false);
    const real = await show();
    expect(real).not.toContain("samples");
    expect(real).toContain("They come from a place-data provider");
  });

  it("says why no account can be made only while that is so", async () => {
    expect(await show()).not.toContain("isn’t open yet");
    mocks.areSignUpsOpen.mockReturnValue(false);
    expect(await show()).toContain("TravleBuddy isn’t open yet.");
  });

  it("rests every answer on requirements that exist and are met", () => {
    const evidence = readFileSync(
      "docs/quality/requirements-evidence.md",
      "utf8",
    );
    for (const samplePlaces of [true, false]) {
      const all = questionsFor({ signUpsOpen: false, samplePlaces }).flatMap(
        ({ questions }) => questions,
      );
      expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
      for (const { id, requirements } of all) {
        expect(requirements, id).not.toHaveLength(0);
        for (const requirement of requirements) {
          expect(evidence, `${id}: ${requirement}`).toMatch(
            new RegExp(`\\| ${requirement} +\\| (Met|Built)`),
          );
        }
      }
    }
  });
});
