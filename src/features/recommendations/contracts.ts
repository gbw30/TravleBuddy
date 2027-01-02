// What a card and a set of cards look like. Safe to import in the browser:
// this file must not import server code.
import {
  isMealKind,
  type Leg,
  type PlaceDto,
  type PlaceKind,
  type PlaceLinks,
} from "@/features/places/contracts";

/** The common reasons for turning a card down (PRD 8.3). */
export const DISCARD_REASONS = [
  { key: "too_expensive", label: "Too expensive" },
  { key: "too_far", label: "Too far" },
  { key: "not_my_taste", label: "Not my taste" },
  { key: "already_been", label: "Already been" },
  { key: "too_touristy", label: "Too touristy" },
  { key: "too_busy", label: "Too busy or loud" },
  { key: "wrong_time", label: "Wrong time of day" },
  { key: "other", label: "Something else" },
] as const;
export type DiscardReason = (typeof DISCARD_REASONS)[number]["key"];

/** The key for a reason given by its key or its label; null when it is neither. */
export function discardReason(text: string): DiscardReason | null {
  const found = DISCARD_REASONS.find(
    (reason) => reason.key === text || reason.label === text,
  );
  return found?.key ?? null;
}

/**
 * A place as a card shows it. Every fact comes from saved place data; a fact
 * the data lacks is null and shown as unknown (TB-TRU-02, TB-TRU-05).
 */
export type CardDto = {
  placeId: string;
  name: string;
  origin: PlaceDto["origin"];
  kind: PlaceDto["kind"];
  /** One line for the front: the kind, and the travel time when known. */
  essentials: string;
  summary: string;
  /** Why it suits this traveller and this slot, built from what ranked it. */
  reason: string;
  address: string | null;
  /** Opening hours as the provider wrote them. */
  hours: string | null;
  /** The standard visit length for its kind: an estimate. */
  visitMinutes: number;
  /** Estimated travel from the stop before it. Null when a position is unknown. */
  travel: Leg | null;
  /**
   * The traveller's hard limits the place's listing says nothing of, such as
   * "vegetarian" or "shellfish allergy" (TB-MEM-05). The card is marked, and
   * no card ever says a place is safe for an allergy. Absent or empty: none.
   */
  unconfirmed?: string[];
  /**
   * What its listing says it does not serve, as far as that rules it out: a
   * vegan reads "vegetarian" when that is the listing's no. Never an allergy:
   * no listing can tell. Such a place is not suggested, but it can be found
   * by name or picked before the rule was told.
   */
  saysNo?: string[];
  /**
   * What is known of the place against those limits, in a sentence. On a place
   * to eat the traveller found or chose; a suggestion has it in its reason.
   */
  ruleNote?: string;
  /** Where to check the place for oneself. Null for a sample place. */
  links: PlaceLinks | null;
  /** A quiet line under the hours when they may not be true. */
  hoursDoubt: string | null;
};

/** What marks a place to eat against the traveller's hard limits (TB-MEM-05). */
export type LimitMark = Pick<CardDto, "saysNo" | "unconfirmed"> & {
  origin?: CardDto["origin"];
};

const joined = (items: string[], word: "and" | "or") =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;

/** "no vegetarian or vegan options" */
export const noOptions = (rules: string[]) =>
  `no ${joined(rules, "or")} options`;

/** The mark in words, where its card has no room for more. Null without one. */
export function limitWords({
  origin,
  saysNo = [],
  unconfirmed = [],
}: LimitMark = {}): string | null {
  if (saysNo.length === 0 && unconfirmed.length === 0) return null;
  return [
    ...(saysNo.length > 0
      ? [
          `${origin === "SAMPLE" ? "The sample data" : "Its listing"} says it has ${noOptions(saysNo)}.`,
        ]
      : []),
    ...(unconfirmed.length > 0
      ? [`Not confirmed for ${joined(unconfirmed, "and")}.`]
      : []),
    "Check with the venue.",
  ].join(" ");
}

type Listing = Pick<PlaceDto, "origin" | "servesNot">;

/** The listing's own no that rules the diet out: no vegetarian food is no vegan food either. */
const noTo = (place: Listing, rule: string): string | undefined =>
  place.origin === "USER" // Added by hand: it has no listing.
    ? undefined
    : (rule === "vegan" ? [rule, "vegetarian"] : [rule]).find((diet) =>
        place.servesNot.includes(diet),
      );

/** The traveller's dietary rules that the place's listing conflicts with. */
export const deniedRules = (place: Listing, rules: string[]): string[] =>
  rules.filter((rule) => noTo(place, rule) !== undefined);

/** What the listing itself says no to, for those rules. Once each. */
export const saidNo = (place: Listing, rules: string[]): string[] => [
  ...new Set(rules.flatMap((rule) => noTo(place, rule) ?? [])),
];

/**
 * Somewhere the traveller may eat. Bars and markets are never suggested for a
 * meal, but the traveller can put one there.
 */
export const mayEatAt = (kind: PlaceKind) =>
  isMealKind(kind) || kind === "bar" || kind === "market";

/** Whether a place in the plan counts as one to eat at. A market does only where it stands for a meal. */
export const eatenAt = (kind: PlaceKind, atMeal: boolean) =>
  atMeal || (kind !== "market" && mayEatAt(kind));

/** The proposal for one slot. */
export type CardSet = {
  slotId: string;
  cards: CardDto[];
  /** Fewer than three places fit; the set is never padded (TB-CRD-01). */
  short: boolean;
  /** The second place ranks nearly as high as the first: a choice worth a look. */
  close: boolean;
};
