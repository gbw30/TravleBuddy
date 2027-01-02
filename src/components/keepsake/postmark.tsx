import type { CSSProperties } from "react";

import { dayAndMonth } from "./format";
import styles from "./papers.module.css";

/** The length of a text's longest word, by which paper sets its type. */
export const longestWord = (text: string) =>
  Math.max(1, ...text.split(/\s+/).map((word) => word.length));
/** A short middle line, such as a day, stays on one line; a long city may take two. */
const sized = (text: string, whole = false) =>
  ({
    "--longest": whole && text.length <= 12 ? text.length : longestWord(text),
  }) as CSSProperties;

type PostmarkProps = {
  /** Three lines: the middle one is the large one. */
  lines: [string, string, string];
  /** What a screen reader says; "" where the words beside it say the same. */
  spoken: string;
  /** Pressed over a postage stamp, without paper of its own. */
  pressed?: boolean;
  /** Places it. Its width is --d (104px). */
  className?: string;
};

/** A postmark: a city and its day, or a city that was visited. */
export function Postmark({
  lines: [top, middle, low],
  spoken,
  pressed = false,
  className = "",
}: PostmarkProps) {
  return (
    <span
      role={spoken ? "img" : undefined}
      aria-label={spoken || undefined}
      aria-hidden={!spoken || undefined}
      className={`${styles.postmark} ${pressed ? styles.pressed : ""} ${className}`}
    >
      <span style={sized(top)}>{top}</span>
      <b style={sized(middle, true)}>{middle}</b>
      <span style={sized(low)}>{low}</span>
    </span>
  );
}

/** The lines of a postmark for a day in a city: "Tokyo", "10 May", "2027". */
export function dayLines(city: string, date: string): PostmarkProps["lines"] {
  return [city, dayAndMonth(date), date.slice(0, 4)];
}
