import type { CSSProperties, ReactNode } from "react";

import papers from "./papers.module.css";
import { longestWord } from "./postmark";

const stocks = {
  kraft: "",
  rose: "[--stock:var(--color-rose)]",
  card: "[--stock:var(--color-card)]",
};
const sizes = {
  plain: "",
  large: papers.large,
  slim: papers.slim,
  fact: papers.fact,
  trip: papers.trip,
};
const shells = [
  "",
  "[--shell:var(--color-plum)] [--stock:var(--color-rose)]",
  "[--shell:var(--color-forest)] [--stock:var(--color-card)]",
];

/** A luggage tag on its string: a city with its dates, or a fact the traveller told us. */
export function LuggageTag({
  title,
  children,
  stock = "kraft",
  size = "plain",
  blank = false,
  heading: Title = "p",
  className = "",
}: {
  title: string;
  /** The lines under the title. */
  children?: ReactNode;
  stock?: keyof typeof stocks;
  size?: keyof typeof sizes;
  /** Nothing known yet: the title stands over an empty line. */
  blank?: boolean;
  /** A heading where the tag opens an entry of its own. */
  heading?: "p" | "h3";
  /** Places and tilts it. The length of its string is --string. */
  className?: string;
}) {
  return (
    <div
      data-qa="luggage-tag"
      className={`${papers.tag} ${sizes[size]} ${stocks[stock]} ${blank ? papers.blank : ""} ${className}`}
    >
      <div className={papers.tagPaper}>
        <div className={papers.tagWords}>
          <Title
            className={papers.tagTitle}
            style={{ "--longest": longestWord(title) } as CSSProperties}
          >
            {title}
          </Title>
          {children}
        </div>
      </div>
    </div>
  );
}

/** A city the traveller has added, as a tag lying on its side, with its controls. */
export function LyingTag({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div data-qa="luggage-tag" className={papers.lying}>
      <span className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
        <span className="block font-serif text-[24px] leading-[1.1]">
          {title}
        </span>
        {note && (
          <span className="block font-sans text-sm text-muted">{note}</span>
        )}
      </span>
      {children}
    </div>
  );
}

/**
 * The cover of a trip there is no photo for: a suitcase with the city on its
 * tag. Hidden from screen readers: the trip's name beside it says the same.
 * `pick` only varies the colour between trips.
 */
export function Suitcase({
  name,
  pick,
  small = false,
  className = "",
}: {
  name: string;
  pick: number;
  /** A thumbnail has no room for a readable name, so its tag stays empty. */
  small?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-qa="suitcase"
      className={`${papers.suitcase} w-full ${shells[pick % shells.length]} ${className}`}
    >
      <i className={papers.handle} />
      <LuggageTag title={small ? "" : name} />
    </span>
  );
}
