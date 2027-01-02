import type { ReactNode } from "react";

import { LuggageTag } from "./luggage-tag";

// The facts that hang from the profile's headline card, and which ones do
// (TB-DSN-01). Every other fact is a row on a sheet; none stands twice.

/** A tag has room for three facts of this length. */
const ROOM = 3;
const SHORT = 40;

type Fact = { id: string; label: string };
type Taste = Fact & { sureness: string; source: { type: string } };

/**
 * The ids that hang. Limits come first and are never split between tags and
 * rows: when one does not fit, they are all rows and nothing else hangs. A
 * guess never hangs.
 */
export function hangingIds(
  limits: Fact[],
  tastes: Taste[],
  notes: { id: string; text: string }[],
): Set<string> {
  if (
    limits.length > ROOM ||
    limits.some((limit) => limit.label.length > SHORT)
  ) {
    return new Set();
  }
  const certain = tastes.filter(
    (taste) =>
      taste.sureness !== "think" &&
      (taste.sureness === "always" || taste.source.type === "told") &&
      taste.label.length <= SHORT,
  );
  const short = notes.filter((note) => note.text.length <= SHORT);
  return new Set(
    [...limits, ...certain, ...short].slice(0, ROOM).map((fact) => fact.id),
  );
}

const stocks = ["kraft", "rose", "card"] as const;
// On a phone the tags lie flat, one under the other.
const tilts = [
  "min-[701px]:-rotate-[1.6deg]",
  "min-[701px]:translate-y-2.5 min-[701px]:rotate-[1.3deg]",
  "min-[701px]:-rotate-[1.6deg]",
];

/** Up to three tags in a row, each on its own string from the card above. */
export function FactTags({
  facts,
}: {
  facts: { id: string; title: string; body: ReactNode }[];
}) {
  return (
    <ul className="flex flex-col gap-3.5 pt-[22px] min-[701px]:flex-row min-[701px]:gap-[30px] min-[701px]:pt-11">
      {facts.map((fact, at) => (
        <li
          key={fact.id}
          className="min-w-0 min-[701px]:w-[calc((100%-60px)/3)]"
        >
          <LuggageTag
            size="fact"
            heading="h3"
            title={fact.title}
            stock={stocks[at]}
            className={`h-full ${tilts[at]}`}
          >
            {fact.body}
          </LuggageTag>
        </li>
      ))}
    </ul>
  );
}
