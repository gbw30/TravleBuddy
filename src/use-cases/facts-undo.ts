import { z } from "zod";

import type { Pace } from "@/features/itinerary/contracts";
import {
  tripFactsSchema,
  type TripFacts,
  type TripFactsInput,
} from "@/features/trips/contracts";

// What a facts save replaced, and what Undo may put back (finding 8). Kept
// apart from facts-change.ts, which imports ./plan, so ./plan can use it.

export const list = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** What a save changed, as a sentence names it: only facts whose stored value differs. */
export function changedWords(
  before: TripFacts,
  after: TripFacts,
  pace?: { before: Pace; after: Pace },
): string[] {
  const differs = (...keys: (keyof TripFacts)[]) =>
    keys.some((key) => before[key] !== after[key]);
  const names = (facts: TripFacts) =>
    facts.cities.map(({ city }) => `${city.name}|${city.country}`).join(";");
  const nights = (facts: TripFacts) =>
    facts.cities.map((entry) => entry.nights).join(";");
  return [
    names(before) !== names(after) && "the cities",
    names(before) === names(after) &&
      nights(before) !== nights(after) &&
      (after.cities.length > 1 ? "the nights in each city" : "the nights"),
    differs("startDate", "endDate", "lengthNights", "timeOfYear") &&
      "the dates",
    differs("datesFirmness") && "how firm the dates are",
    differs("adults", "children") && "who is travelling",
    differs("budgetAmount", "budgetCurrency", "budgetBasis") && "the budget",
    differs("budgetFirmness") && "how firm the budget is",
    pace !== undefined && pace.before !== pace.after && "the pace",
    differs("purpose") && "what the trip is for",
  ].filter((words): words is string => Boolean(words));
}

/** The facts a save changed: their values before it, and the values it wrote. */
export type Restores = { before: TripFactsInput; after: TripFactsInput };

export const restoresSchema = z
  .object({ before: tripFactsSchema, after: tripFactsSchema })
  .refine(
    ({ before, after }) =>
      Object.keys(before).sort().join() === Object.keys(after).sort().join(),
  );

// The facts changedWords names as one, put back together or not at all, so
// Undo never leaves half of them (a start date without its end date).
const GROUPS: (keyof TripFacts)[][] = [
  ["cities"],
  ["startDate", "endDate", "lengthNights", "timeOfYear"],
  ["datesFirmness"],
  ["adults", "children"],
  ["budgetAmount", "budgetCurrency", "budgetBasis"],
  ["budgetFirmness"],
  ["purpose"],
];

// A city read back may carry more than was sent: compare what the plan uses.
const citiesOf = (cities: TripFacts["cities"] | undefined) =>
  JSON.stringify(
    cities?.map(({ city, nights }) => [city.name, city.country, nights]),
  );

const same = (key: keyof TripFacts, a: TripFactsInput, b: TripFactsInput) =>
  key === "cities" ? citiesOf(a.cities) === citiesOf(b.cities) : a[key] === b[key];

const only = (facts: TripFactsInput, keys: (keyof TripFacts)[]) =>
  Object.fromEntries(keys.map((key) => [key, facts[key]])) as TripFactsInput;

/** What to keep for Undo: only the facts the save changes. None when it changes none. */
export function restoresOf(
  before: TripFacts,
  after: TripFacts,
  keys: (keyof TripFacts)[],
): Restores | undefined {
  const changed = keys.filter((key) => !same(key, before, after));
  if (changed.length === 0) return undefined;
  return { before: only(before, changed), after: only(after, changed) };
}

/**
 * The facts Undo puts back, and what it says. A fact the traveller changed
 * again since the save (a form save writes no plan version) is never put
 * back: it stays, with the rest of its group, and the summary says so.
 */
export function undoFacts(
  current: TripFacts,
  restores: Restores,
): { facts: TripFactsInput; summary: string } {
  const saved = Object.keys(restores.after) as (keyof TripFacts)[];
  const back: (keyof TripFacts)[] = [];
  const kept: (keyof TripFacts)[] = [];
  for (const group of GROUPS) {
    const keys = group.filter((key) => saved.includes(key));
    const since = keys.some((key) => !same(key, current, restores.after));
    (since ? kept : back).push(...keys);
  }
  const facts = only(restores.before, back);
  const putBack = changedWords(current, { ...current, ...facts });
  const stays = changedWords(
    { ...current, ...only(restores.after, kept) },
    { ...current, ...only(restores.before, kept) },
  );
  const them = stays.length > 1 ? "them" : "it";
  const keptWords = `kept ${list(stays)} as you changed ${them} since`;
  const summary =
    putBack.length > 0
      ? `Undid the last change and put back ${list(putBack)}${stays.length > 0 ? `, but ${keptWords}` : ""}`
      : stays.length > 0
        ? `Undid the last change but ${keptWords}`
        : "Undid the last change";
  return { facts, summary };
}
