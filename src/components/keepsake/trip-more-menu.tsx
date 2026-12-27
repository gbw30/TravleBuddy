"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { buttonSecond } from "./styles";

/**
 * Whether the menu may close. Its items stay in the page, hidden, but hiding a
 * confirm dialog or a half-typed rename would take it away mid-action.
 */
export function mayClose(
  by: "escape" | "outside",
  panel: Pick<Element, "querySelector"> | null,
) {
  // Escape is asked for, so only an open dialog, which takes it first, holds.
  const holds = by === "escape" ? "dialog[open]" : "dialog[open], input";
  return !panel?.querySelector(holds);
}

/** The trip's lesser actions behind one button beside its title. */
export function TripMoreMenu({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (root.current?.contains(event.target as Node)) return;
      if (mayClose("outside", panel.current)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        // Focus going nowhere (a removed button) is not leaving.
        if (!event.relatedTarget || root.current?.contains(event.relatedTarget))
          return;
        if (mayClose("outside", panel.current)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        if (!mayClose("escape", panel.current)) return;
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`More actions for ${name}`}
        onClick={() => setOpen((value) => !value)}
        className={`${buttonSecond} w-9 px-0! pointer-coarse:w-11`}
      >
        <svg aria-hidden width="16" height="4" viewBox="0 0 16 4">
          <circle cx="2" cy="2" r="1.6" fill="currentColor" />
          <circle cx="8" cy="2" r="1.6" fill="currentColor" />
          <circle cx="14" cy="2" r="1.6" fill="currentColor" />
        </svg>
      </button>
      <div
        ref={panel}
        id={id}
        hidden={!open}
        className="absolute top-full right-0 z-20 mt-2 w-[min(17rem,calc(100vw-2rem))] rounded-sheet bg-card px-4 py-3 shadow-lift transition-opacity duration-150 ease-settle motion-reduce:transition-none starting:opacity-0"
      >
        <div className="flex flex-col items-start gap-1">{children}</div>
      </div>
    </div>
  );
}
