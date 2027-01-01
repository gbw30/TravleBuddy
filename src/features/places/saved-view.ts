// What the shelf of saved places shows: its tabs, search and filters
// (TB-ITN-28). Pure: safe to import in the browser. Nothing here changes what
// is saved.
import { PLACE_KINDS, type PlaceKind } from "./kinds";

export type SavedPlace = {
  name: string;
  /** Missing: listed under "all" only. */
  kind?: PlaceKind;
  /**
   * Null: the traveller saved it. A string: the plan put it there. Undefined:
   * unknown, so neither filter matches.
   */
  shelfReason?: string | null;
  /** The traveller added the place by hand. */
  own?: boolean;
};
export type SavedTab = PlaceKind | "all";
export type SavedFilter = "saved" | "taken-out" | "added";
export type SavedChoice = {
  tab: SavedTab;
  query: string;
  filters: SavedFilter[];
};

export const EVERY_SAVED_PLACE: SavedChoice = {
  tab: "all",
  query: "",
  filters: [],
};

const matchesFilter: Record<SavedFilter, (place: SavedPlace) => boolean> = {
  saved: (place) => place.shelfReason === null,
  "taken-out": (place) => typeof place.shelfReason === "string",
  added: (place) => place.own === true,
};
const FILTERS: SavedFilter[] = ["saved", "taken-out", "added"];

/** A shorter list is read at a glance and needs no search or filters. */
const TOOLS_FROM = 4;

/** The tabs offered: none unless at least two kinds are on the shelf. */
function tabsOf(places: SavedPlace[]): SavedTab[] {
  const kinds = PLACE_KINDS.filter((kind) =>
    places.some((place) => place.kind === kind),
  );
  return kinds.length < 2 ? [] : ["all", ...kinds];
}

// Letters that stay whole when normalized, so they are spelled out by hand.
const plainLetters: Record<string, string> = {
  đ: "d",
  ø: "o",
  ł: "l",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ı: "i",
};

/** A name or query without capitals, accents or punctuation. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[đøłßæœı]/g, (letter) => plainLetters[letter])
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The choice without what no longer applies; the same object when all of it does. */
export function settledChoice(
  places: SavedPlace[],
  choice: SavedChoice,
): SavedChoice {
  const tab =
    choice.tab === "all" || tabsOf(places).includes(choice.tab)
      ? choice.tab
      : "all";
  const noTools = places.length < TOOLS_FROM;
  const query = noTools ? "" : choice.query;
  const filters = noTools && choice.filters.length > 0 ? [] : choice.filters;
  return tab === choice.tab &&
    query === choice.query &&
    filters === choice.filters
    ? choice
    : { tab, query, filters };
}

/** "saved" and "taken-out" exclude each other. */
export function toggledFilter(
  filters: SavedFilter[],
  filter: SavedFilter,
): SavedFilter[] {
  if (filters.includes(filter)) {
    return filters.filter((other) => other !== filter);
  }
  const opposite = { saved: "taken-out", "taken-out": "saved", added: null }[
    filter
  ];
  return [...filters.filter((other) => other !== opposite), filter];
}

/** `places` arrives oldest saved first; what is shown is latest first. */
export function savedView<T extends SavedPlace>(
  places: T[],
  choice: SavedChoice,
): {
  tabs: SavedTab[];
  hasTools: boolean;
  filters: SavedFilter[];
  shown: T[];
  matchesInAll: number;
} {
  const { tab, query, filters } = settledChoice(places, choice);
  const hasTools = places.length >= TOOLS_FROM;
  const inTab = (place: T) => tab === "all" || place.kind === tab;
  const current = places.filter(inTab);
  const words = plain(query).split(" ");
  const matches = places.filter((place) => {
    // Typed with a gap or without one: "d’Orsay" is found by orsay and by dorsay.
    const name = `${plain(place.name)} ${plain(place.name.replace(/['’]/g, ""))}`;
    return (
      words.every((word) => name.includes(word)) &&
      filters.every((filter) => matchesFilter[filter](place))
    );
  });
  return {
    tabs: tabsOf(places),
    hasTools,
    // A filter that would keep all or nothing is not worth offering.
    filters: FILTERS.filter((filter) => {
      if (filters.includes(filter)) return true;
      const count = current.filter(matchesFilter[filter]).length;
      return hasTools && count > 0 && count < current.length;
    }),
    shown: matches.filter(inTab).reverse(),
    matchesInAll: matches.length,
  };
}
