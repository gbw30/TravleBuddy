import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EVERY_SAVED_PLACE,
  type PlaceKind,
  type SavedChoice,
} from "@/features/places/contracts";

import { Shelf, ShelfView, tabAfterKey, type ShelfPlace } from "./shelf";

const place = (
  name: string,
  kind: PlaceKind,
  over: Partial<ShelfPlace> = {},
): ShelfPlace => ({
  id: name,
  name,
  essentials: kind,
  summary: "",
  reason: "",
  address: "",
  hours: null,
  priceLevel: null,
  rating: null,
  photo: null,
  photoCredit: null,
  links: null,
  hoursDoubt: null,
  kind,
  shelfReason: null,
  ...over,
});
// Oldest saved first, as the plan keeps them.
const four = [
  place("Nezu Museum", "museum"),
  place("Café Kitsuné", "cafe", { shelfReason: "Swapped out of day 2." }),
  place("Mori Art Museum", "museum"),
  place("Yanaka Ginza", "market", { own: true }),
];

const props = (places: ShelfPlace[], choice: Partial<SavedChoice> = {}) => ({
  places,
  showPhoto: false,
  openSlots: [{ value: "d1-lunch", label: "Day 1 lunch" }],
  onPlace: vi.fn(),
  onLook: vi.fn(),
  choice: { ...EVERY_SAVED_PLACE, ...choice },
  onChoice: vi.fn(),
});
const html = (places: ShelfPlace[], choice: Partial<SavedChoice> = {}) =>
  renderToStaticMarkup(<ShelfView {...props(places, choice)} />);
const names = (markup: string) =>
  [...markup.matchAll(/aria-label="Place ([^"]+) in…"/g)].map((m) => m[1]);
const tabs = (markup: string) =>
  [...markup.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);

type Node = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
/** Every element ShelfView returns, to press its controls without a browser. */
function elements(node: unknown): Node[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Node;
  return [element, ...elements(element.props.children)];
}
const control = (tree: unknown, key: string, value: unknown) =>
  elements(tree).find((element) => element.props[key] === value)!.props as {
    onClick: () => void;
    onKeyDown: (event: object) => void;
    onChange: (event: object) => void;
    onChoose: (slotId: string) => void;
  };

afterEach(() => vi.unstubAllGlobals());

describe("the shelf's tabs (TB-ITN-28)", () => {
  it("has All and one tab per kind on the list, each listing the latest saved first", () => {
    const all = html(four);
    expect(tabs(all)).toEqual(["All", "Museum", "Market", "Cafe"]);
    expect(names(all)).toEqual([
      "Yanaka Ginza",
      "Mori Art Museum",
      "Café Kitsuné",
      "Nezu Museum",
    ]);
    expect(names(html(four, { tab: "museum" }))).toEqual([
      "Mori Art Museum",
      "Nezu Museum",
    ]);
  });

  it("are real tabs: one is selected and in the tab order, and it names the panel", () => {
    const markup = html(four, { tab: "museum" });
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(markup.match(/role="tab"[^>]*tabindex="0"/gi)).toHaveLength(1);
    expect(markup).toMatch(
      /id="shelf-panel" role="tabpanel" aria-labelledby="shelf-tab-museum"/,
    );
  });

  it("move with the arrow, Home and End keys, round both ends", () => {
    const list = ["all", "museum", "cafe"] as const;
    const after = (key: string, at: (typeof list)[number]) =>
      tabAfterKey(key, [...list], at);
    expect(after("ArrowRight", "all")).toBe("museum");
    expect(after("ArrowRight", "cafe")).toBe("all");
    expect(after("ArrowLeft", "all")).toBe("cafe");
    expect(after("Home", "cafe")).toBe("all");
    expect(after("End", "all")).toBe("cafe");
    expect(after("Enter", "all")).toBeNull();
  });

  it("an arrow key selects the tab and focuses it; Alt and an arrow is left to the browser", () => {
    const focus = vi.fn();
    const getElementById = vi.fn(() => ({ focus }));
    vi.stubGlobal("document", { getElementById });
    const given = props(four);
    const tab = control(ShelfView(given), "id", "shelf-tab-all");
    const preventDefault = vi.fn();

    tab.onKeyDown({ key: "ArrowRight", altKey: true, preventDefault });
    expect(given.onChoice).not.toHaveBeenCalled();

    tab.onKeyDown({ key: "ArrowRight", preventDefault });
    expect(given.onChoice).toHaveBeenCalledWith({
      ...EVERY_SAVED_PLACE,
      tab: "museum",
    });
    expect(getElementById).toHaveBeenCalledWith("shelf-tab-museum");
    expect(focus).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("looking closer and placing work in a kind's tab", () => {
    const given = props(four, { tab: "cafe" });
    const tree = ShelfView(given);
    control(tree, "children", "Café Kitsuné").onClick();
    expect(given.onLook).toHaveBeenCalledWith("Café Kitsuné");
    control(tree, "label", "Place Café Kitsuné in…").onChoose("d1-lunch");
    expect(given.onPlace).toHaveBeenCalledWith("Café Kitsuné", "d1-lunch");
  });
});

describe("a short shelf", () => {
  it("has no search or filters below four places, and no tabs for one kind", () => {
    const three = html(four.slice(0, 3));
    expect(three).not.toContain('type="search"');
    expect(three).not.toContain("Taken out of the plan");
    expect(tabs(three)).toEqual(["All", "Museum", "Cafe"]);

    const museums = html([four[0], four[2]]);
    expect(tabs(museums)).toEqual([]);
    expect(museums).not.toContain('role="tabpanel"');
    expect(museums).not.toContain('role="status"');
  });

  it("says which rule a place to eat is not confirmed for (TB-MEM-05)", () => {
    const soba = place("Soba House", "restaurant");
    expect(
      html([{ ...soba, unconfirmed: ["vegan", "shellfish allergy"] }]),
    ).toContain(
      "Not confirmed for vegan and shellfish allergy. Check with the venue.",
    );
    expect(html([soba])).not.toContain("Not confirmed");
    expect(
      html([
        {
          ...soba,
          origin: "SAMPLE",
          saysNo: ["vegetarian", "vegan"],
          unconfirmed: ["shellfish allergy"],
        },
      ]),
    ).toContain(
      "The sample data says it has no vegetarian or vegan options. Not confirmed for shellfish allergy. Check with the venue.",
    );
  });

  it("keeps its sentence when nothing is saved", () => {
    expect(
      renderToStaticMarkup(
        <Shelf
          places={[]}
          showPhoto={false}
          openSlots={[]}
          onPlace={() => {}}
          onLook={() => {}}
        />,
      ),
    ).toContain("Nothing saved yet. Use Save for later on any card.");
  });
});

describe("the shelf's search and filters", () => {
  it("finds a place by name without its accent, and says how many to a screen reader", () => {
    const markup = html(four, { query: "cafe kitsune" });
    expect(names(markup)).toEqual(["Café Kitsuné"]);
    expect(markup).toContain('<p role="status" class="sr-only">1 place</p>');
  });

  it("narrows by where a place came from", () => {
    expect(html(four, { filters: ["taken-out"] })).toMatch(
      /aria-pressed="true"[^>]*>Taken out of the plan</,
    );
    expect(names(html(four, { filters: ["taken-out"] }))).toEqual([
      "Café Kitsuné",
    ]);
    expect(names(html(four, { filters: ["added"] }))).toEqual(["Yanaka Ginza"]);
  });

  it("passes on what is typed and pressed, keeping the tab", () => {
    const given = props(four, { tab: "museum" });
    control(ShelfView(given), "type", "search").onChange({
      target: { value: "mori" },
    });
    expect(given.onChoice).toHaveBeenCalledWith({
      tab: "museum",
      query: "mori",
      filters: [],
    });

    const all = props(four);
    control(ShelfView(all), "children", "Added by you").onClick();
    expect(all.onChoice).toHaveBeenCalledWith({
      ...EVERY_SAVED_PLACE,
      filters: ["added"],
    });
  });

  it("says when nothing matches, shows the matches under All, and clears", () => {
    const focus = vi.fn();
    vi.stubGlobal("document", { getElementById: () => ({ focus }) });
    expect(html(four, { query: "Louvre" })).toContain(
      "No saved place matches.",
    );
    expect(html(four, { query: "Louvre" })).not.toContain("under All");

    const given = props(four, { tab: "museum", query: "ginza" });
    expect(renderToStaticMarkup(<ShelfView {...given} />)).toContain(
      "No match under Museum.",
    );
    const tree = ShelfView(given);
    control(tree, "children", "Show 1 under All").onClick();
    expect(given.onChoice).toHaveBeenLastCalledWith({
      tab: "all",
      query: "ginza",
      filters: [],
    });
    control(tree, "children", "Clear search and filters").onClick();
    expect(given.onChoice).toHaveBeenLastCalledWith({
      tab: "museum",
      query: "",
      filters: [],
    });
    // Both buttons go away, so the keyboard is moved to the list.
    expect(focus).toHaveBeenCalledTimes(2);
  });
});
