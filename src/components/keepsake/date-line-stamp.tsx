"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * A small postmark beside a count of nights that is higher than the dates say
 * (TB-ITN-26): a flight back over the date line repeats one. Pressed, it opens
 * a slip that says why. The slip lies over the page, so nothing moves, and
 * hangs from the nearest positioned parent, which places it by `slip`.
 */
export function DateLineStamp({
  why,
  more,
  extra,
  slip = "left-0",
}: {
  why: string;
  more: string;
  /** How many nights more. */
  extra: number;
  slip?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only the slip: in the trip facts the same key closes the drawer.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  return (
    <span ref={root} data-qa="date-line-stamp" className="contents">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={`${id}-words`}
        aria-label={`+${extra}, why there ${extra === 1 ? "is a night" : `are ${extra} nights`} more than the dates count`}
        onClick={() => setOpen((value) => !value)}
        // The ring is small; a finger gets 44 px around it.
        className="relative inline-grid size-7 shrink-0 -rotate-[11deg] place-items-center rounded-full border-[1.5px] border-stamp bg-card font-mono text-[11px] leading-none font-medium text-stamp outline-offset-2 transition-colors duration-150 ease-settle before:absolute before:inset-[2px] before:rounded-full before:border before:border-stamp/60 after:absolute after:-inset-2 after:rounded-full hover:bg-stamp-paper"
      >
        +{extra}
      </button>
      <span
        id={id}
        hidden={!open}
        className={`absolute top-full z-20 mt-2 w-64 max-w-[max(12rem,min(100%,calc(100vw-3rem)))] rounded-[4px] bg-stamp-paper px-3.5 pt-3 pb-1.5 text-left font-sans text-[13px] leading-[1.45] font-normal text-ink shadow-lift ${slip}`}
      >
        <span id={`${id}-words`} className="block text-pretty">
          {why} {more}
        </span>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
          className="inline-flex min-h-8 min-w-6 items-center font-medium underline decoration-ink/25 decoration-[1.5px] underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          Close
          <span className="sr-only"> the note about the nights</span>
        </button>
      </span>
    </span>
  );
}
