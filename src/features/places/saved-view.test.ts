import { describe, expect, it } from "vitest";

import {
  EVERY_SAVED_PLACE,
  savedView,
  settledChoice,
  toggledFilter,
  type SavedChoice,
  type SavedPlace,
} from "./saved-view";

const shelf: SavedPlace[] = [
  { name: "Café Central", kind: "cafe", shelfReason: null },
  { name: "Đà Nẵng Museum", kind: "museum", shelfReason: "No room left" },
  { name: "Notre-Dame", kind: "sight", shelfReason: null, own: true },
  { name: "Musée d'Orsay", kind: "museum", shelfReason: null },
  { name: "Secret spot" },
];

const choose = (over: Partial<SavedChoice>): SavedChoice => ({
  ...EVERY_SAVED_PLACE,
  ...over,
});
const names = (places: SavedPlace[], over: Partial<SavedChoice> = {}) =>
  savedView(places, choose(over)).shown.map((place) => place.name);

describe("savedView", () => {
  it("lists the latest saved first and leaves the list as it was", () => {
    const places = [...shelf];
    expect(names(places)).toEqual(shelf.map((place) => place.name).reverse());
    expect(names(places, { tab: "museum" })).toEqual([
      "Musée d'Orsay",
      "Đà Nẵng Museum",
    ]);
    expect(places).toEqual(shelf);
  });

  it("has a tab for all and each kind present, in the product's order", () => {
    expect(savedView(shelf, EVERY_SAVED_PLACE).tabs).toEqual([
      "all",
      "sight",
      "museum",
      "cafe",
    ]);
  });

  it("has tabs from two kinds, not one", () => {
    const museum: SavedPlace = { name: "Louvre", kind: "museum" };
    const plain: SavedPlace = { name: "Secret spot" };
    expect(savedView([museum, plain], EVERY_SAVED_PLACE).tabs).toEqual([]);
    expect(
      savedView(
        [museum, { name: "Jardin du Luxembourg", kind: "park" }],
        EVERY_SAVED_PLACE,
      ).tabs,
    ).toEqual(["all", "museum", "park"]);
  });

  it("has search and filters from four places, not three", () => {
    const three = savedView(shelf.slice(0, 3), EVERY_SAVED_PLACE);
    expect(three.hasTools).toBe(false);
    expect(three.filters).toEqual([]);
    const four = savedView(shelf.slice(0, 4), EVERY_SAVED_PLACE);
    expect(four.hasTools).toBe(true);
    expect(four.filters).toEqual(["saved", "taken-out", "added"]);
  });

  it("finds names whatever the capitals, accents and punctuation", () => {
    expect(names(shelf, { query: "cafe" })).toEqual(["Café Central"]);
    expect(names(shelf, { query: "da nang" })).toEqual(["Đà Nẵng Museum"]);
    expect(names(shelf, { query: "NOTRE DAME" })).toEqual(["Notre-Dame"]);
    expect(names(shelf, { query: "d’orsay" })).toEqual(["Musée d'Orsay"]);
    expect(names(shelf, { query: "dorsay" })).toEqual(["Musée d'Orsay"]);
    expect(names(shelf, { query: "orsay" })).toEqual(["Musée d'Orsay"]);
  });

  it("finds letters that don't decompose", () => {
    const places: SavedPlace[] = [
      { name: "Nørrebro" },
      { name: "Łazienki Park" },
      { name: "Schloß Schönbrunn" },
      { name: "Ærøskøbing" },
      { name: "Sacré-Cœur" },
      { name: "Topkapı" },
    ];
    for (const [query, name] of [
      ["norrebro", "Nørrebro"],
      ["lazienki", "Łazienki Park"],
      ["schloss", "Schloß Schönbrunn"],
      ["aeroskobing", "Ærøskøbing"],
      ["coeur", "Sacré-Cœur"],
      ["topkapi", "Topkapı"],
    ]) {
      expect(names(places, { query })).toEqual([name]);
    }
  });

  it("wants every word, in any order, also as part of a word", () => {
    expect(names(shelf, { query: "mus nang" })).toEqual(["Đà Nẵng Museum"]);
    expect(names(shelf, { query: "central louvre" })).toEqual([]);
  });

  it("matches everything for a query without letters or digits", () => {
    expect(names(shelf, { query: " - ! " })).toHaveLength(shelf.length);
  });

  it("filters by how a place got there; unknown matches neither", () => {
    expect(names(shelf, { filters: ["saved"] })).toEqual([
      "Musée d'Orsay",
      "Notre-Dame",
      "Café Central",
    ]);
    expect(names(shelf, { filters: ["taken-out"] })).toEqual([
      "Đà Nẵng Museum",
    ]);
    expect(names(shelf, { filters: ["saved", "added"] })).toEqual([
      "Notre-Dame",
    ]);
  });

  it("does not offer a filter that every place in the tab matches, or none", () => {
    expect(savedView(shelf, choose({ tab: "cafe" })).filters).toEqual([]);
    expect(savedView(shelf, choose({ tab: "museum" })).filters).toEqual([
      "saved",
      "taken-out",
    ]);
  });

  it("keeps offering a chosen filter", () => {
    const view = savedView(
      shelf,
      choose({ tab: "cafe", filters: ["saved", "added"] }),
    );
    expect(view.filters).toEqual(["saved", "added"]);
    expect(view.shown).toEqual([]);
  });

  it("counts matches in the whole list, whatever the tab", () => {
    const view = savedView(shelf, choose({ tab: "cafe", query: "mus" }));
    expect(view.shown).toEqual([]);
    expect(view.matchesInAll).toBe(2);
  });

  it("does not let a stale choice hide anything", () => {
    expect(
      names(shelf.slice(0, 3), {
        tab: "park",
        query: "zzz",
        filters: ["added"],
      }),
    ).toHaveLength(3);
  });
});

describe("settledChoice", () => {
  it("returns the same object when nothing changes", () => {
    const choice = choose({
      tab: "museum",
      query: "orsay",
      filters: ["saved"],
    });
    expect(settledChoice(shelf, choice)).toBe(choice);
    expect(settledChoice([], EVERY_SAVED_PLACE)).toBe(EVERY_SAVED_PLACE);
  });

  it("goes back to all when the tab has emptied", () => {
    expect(settledChoice(shelf, choose({ tab: "park", query: "a" }))).toEqual(
      choose({ query: "a" }),
    );
  });

  it("drops search and filters under four places", () => {
    const choice = choose({
      tab: "museum",
      query: "orsay",
      filters: ["saved"],
    });
    expect(settledChoice(shelf.slice(0, 3), choice)).toEqual(
      choose({ tab: "museum" }),
    );
  });
});

describe("toggledFilter", () => {
  it("turns a filter on and off in a new array", () => {
    const none: SavedChoice["filters"] = [];
    expect(toggledFilter(none, "added")).toEqual(["added"]);
    expect(none).toEqual([]);
    expect(toggledFilter(["added"], "added")).toEqual([]);
  });

  it("keeps saved and taken-out apart", () => {
    expect(toggledFilter(["saved", "added"], "taken-out")).toEqual([
      "added",
      "taken-out",
    ]);
    expect(toggledFilter(["taken-out"], "saved")).toEqual(["saved"]);
  });
});
