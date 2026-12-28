"use client";

import { useEffect, useRef, useState } from "react";

import styles from "./story.module.css";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const HALF_TURN = 65;

type Flap = {
  top: Text;
  bottom: Text;
  fold: Text;
  drop: Text;
  now: string;
  want: string;
  spins: number;
  turning: boolean;
};

/** Turns a flap over, through a letter or two on the way, to the one it wants. */
function turn(flap: Flap) {
  if (flap.turning || flap.now === flap.want) return;
  const next =
    flap.spins-- > 0
      ? LETTERS[Math.floor(Math.random() * LETTERS.length)]
      : flap.want;
  flap.turning = true;
  flap.fold.data = flap.now;
  flap.top.data = flap.drop.data = next;
  const half = (text: Text) => text.parentElement!.parentElement!;
  // The old upper half falls away, then the new lower half drops into place.
  half(flap.fold).animate(
    [
      { visibility: "visible", transform: "rotateX(0)" },
      { visibility: "visible", transform: "rotateX(-90deg)" },
    ],
    { duration: HALF_TURN, easing: "ease-in" },
  );
  half(flap.drop).animate(
    [
      { visibility: "visible", transform: "rotateX(90deg)" },
      { visibility: "visible", transform: "rotateX(0)" },
    ],
    { duration: HALF_TURN, delay: HALF_TURN, easing: "ease-out" },
  ).onfinish = () => {
    flap.now = flap.bottom.data = next;
    flap.turning = false;
    turn(flap);
  };
}

/**
 * One line of a split-flap board. React draws its first text; from then on the
 * flaps own their letters and turn over to each new text.
 */
export function SplitFlap({ text, length }: { text: string; length: number }) {
  const line = useRef<HTMLSpanElement>(null);
  const flaps = useRef<Flap[]>([]);
  const [first] = useState(() => text.toUpperCase().padEnd(length));

  useEffect(() => {
    if (!flaps.current.length)
      flaps.current = [...line.current!.children].map((cell, i) => {
        const [top, bottom, fold, drop] = [...cell.querySelectorAll("b")].map(
          (letter) => letter.firstChild as Text,
        );
        const now = first[i];
        return {
          top,
          bottom,
          fold,
          drop,
          now,
          want: now,
          spins: 0,
          turning: false,
        };
      });

    const still = matchMedia("(prefers-reduced-motion: reduce), print").matches;
    if (still)
      for (const half of line.current!.getAnimations({ subtree: true }))
        half.cancel();
    const letters = text.toUpperCase().padEnd(length);
    const timers = flaps.current.map((flap, i) => {
      flap.want = letters[i];
      if (still) {
        flap.now = flap.top.data = flap.bottom.data = flap.want;
        flap.turning = false;
        return 0;
      }
      flap.spins = flap.want === " " ? 0 : 2;
      return window.setTimeout(turn, i * 45, flap);
    });
    return () => timers.forEach(clearTimeout);
  }, [text, length, first]);

  return (
    <span ref={line} aria-hidden="true" className={styles.flaps}>
      {[...first].map((letter, i) => (
        <span key={i} className={styles.flap}>
          {[styles.top, styles.bottom, styles.fold, styles.drop].map((half) => (
            <i key={half} className={half}>
              <b>{letter}</b>
            </i>
          ))}
        </span>
      ))}
    </span>
  );
}
