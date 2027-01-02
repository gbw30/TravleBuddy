import type { CSSProperties } from "react";

import { kindLabel, PLACE_KINDS } from "@/features/places/contracts";

import papers from "./papers.module.css";
import { longestWord } from "./postmark";

// "Shrine" is no kind of its own: only the sample trip and its cards say that word alone.
type Kind = (typeof PLACE_KINDS)[number] | "shrine" | "other";

const teal = "var(--color-teal)";
const navy = "var(--color-navy)";
const terracotta = "var(--color-terracotta)";
const green = "var(--color-green)";
const ochre = "var(--color-ochre)";
const plum = "var(--color-plum)";

/** Each kind's ink and its picture, drawn in a 24 by 24 box. */
const stamps: Record<Kind, [ink: string, path: string]> = {
  sight: [
    teal,
    "M3 21.500V10a9 9 0 0 1 18 0v11.500h-5.500V11a3.500 3.500 0 0 0-7 0v10.500z",
  ],
  museum: [
    navy,
    "M12 2l10 5v2H2V7zM4 10h3v8H4zM10.500 10h3v8h-3zM17 10h3v8h-3zM2 19h20v2.500H2z",
  ],
  // A hanging lamp: lit in a church, a mosque and a temple alike.
  temple: [
    terracotta,
    "M12 .3a2.700 2.700 0 0 1 1.700 4.800l5.800 3.200V9.500h-15V8.300l5.800-3.200A2.700 2.700 0 0 1 12 .3zm0 1.500a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM5.500 10.500h13v9h-13zm7.100.6c-1.100.8-1.600 2.200-1.300 3.700-.6-.2-.9-.6-1-1.300-.8.600-1.300 1.400-1.300 2.500a3 3 0 0 0 6 0c0-2.300-2.100-3.100-2.400-4.900zM4 20.500h16v2.500H4z",
  ],
  shrine: [
    terracotta,
    "M1.500 3.500c7 1.700 14 1.700 21 0v3.200H20v3.300h-2V21.500h-3V13H9v8.500H6V10H4V6.700H1.500zM9 7v3h6V7z",
  ],
  viewpoint: [
    teal,
    "M1 20.500 9 7l4.500 7.300L16 11l7 9.500zM18 3a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z",
  ],
  park: [
    green,
    "M12 1.500c3 0 5 2.200 5 4.800 2.200.5 3.500 2.300 3.500 4.400 0 2.700-2.200 4.600-5 4.600h-2.300V22h-2.400v-6.700H8.500c-2.800 0-5-1.900-5-4.600 0-2.100 1.300-3.900 3.500-4.400 0-2.600 2-4.800 5-4.800z",
  ],
  activity: [
    green,
    "M12 1.500a7.500 7.500 0 0 1 7.500 7.500c0 3.600-3 6.300-4.700 8.500H9.200C7.500 15.300 4.500 12.600 4.500 9A7.500 7.500 0 0 1 12 1.500zM9.500 19h5v3.500h-5z",
  ],
  market: [
    ochre,
    "M3 3h18l1 6.500a2.500 2.500 0 0 1-4 1.600 2.600 2.600 0 0 1-4 0 2.600 2.600 0 0 1-4 0 2.600 2.600 0 0 1-4 0A2.500 2.500 0 0 1 2 9.500zM4 14h2v5h12v-5h2v8H4z",
  ],
  cafe: [
    ochre,
    "M3 8h14v2h1.500a3.500 3.500 0 0 1 0 7h-2.300A6 6 0 0 1 11 20.500H9a6 6 0 0 1-6-6zM17 12v3h1.500a1.500 1.500 0 0 0 0-3zM7 2h1.800v4H7zM11.200 2H13v4h-1.800z",
  ],
  bakery: [
    ochre,
    "M7 4h10a4.500 4.500 0 0 1 3 7.800V20H4v-8.200A4.500 4.500 0 0 1 7 4zM8 8.500v2h8v-2z",
  ],
  restaurant: [
    plum,
    "M5 2h1.500v6H8V2h1.500v6H11V2h1.500v7a3.300 3.300 0 0 1-2.500 3.200V22H7.500v-9.800A3.300 3.300 0 0 1 5 9zM15 2c3 0 4.500 3 4.500 7.500V14h-2v8H15z",
  ],
  bar: [
    plum,
    "M3 3h18l-7.500 9v7H17v2.500H7V19h3.500v-7zM8.300 5.500l1.700 2h4l1.700-2z",
  ],
  other: [
    teal,
    "M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z",
  ],
};

// The sample trip's places have words of their own in place of a kind.
const sampleWords: [RegExp, Kind][] = [
  [/vegan|cuisine|udon|food|lunch|macrobiotic/i, "restaurant"],
  [/museum/i, "museum"],
  [/^shrine$/i, "shrine"],
  [/shrine|temple/i, "temple"],
  [/garden|park/i, "park"],
  [/neighbourhood|walk/i, "sight"],
];
const kindOf = (word: string): Kind =>
  PLACE_KINDS.find((kind) => kindLabel(kind) === word) ??
  sampleWords.find(([words]) => words.test(word))?.[1] ??
  "other";

/** The kind of a place on a postage stamp. Hidden from screen readers: its caller says the kind. */
export function PostageStamp({
  word,
  small = false,
  className = "",
}: {
  /** As on the card: "Market", "Shrine or temple". */
  word: string;
  /** Its picture only, where the same stamp stands in full elsewhere. */
  small?: boolean;
  className?: string;
}) {
  const [ink, path] = stamps[kindOf(word)];
  return (
    <span
      aria-hidden
      className={`${papers.postage} ${small ? papers.postageSmall : ""} ${className}`}
      style={{ "--ink": ink, "--longest": longestWord(word) } as CSSProperties}
    >
      <span>
        <svg viewBox="0 0 24 24">
          <path fill="currentColor" fillRule="evenodd" d={path} />
        </svg>
        {!small && <b>{word}</b>}
      </span>
    </span>
  );
}
