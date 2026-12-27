"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * A place's changes behind one small button at the end of its row, so the row
 * stays compact and a press on its middle grabs it to drag (TB-ITN-09). The
 * controls stay in the page while closed, hidden, as a folded day's rows do.
 */
export function RowTools({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Options for ${name}`}
        onClick={() => setOpen((value) => !value)}
        className="grid size-8 shrink-0 place-items-center rounded-full pointer-coarse:size-11 text-ink transition-colors duration-150 ease-settle hover:bg-ink/8 aria-expanded:bg-ink/8"
      >
        <svg aria-hidden width="16" height="4" viewBox="0 0 16 4">
          <circle cx="2" cy="2" r="1.6" fill="currentColor" />
          <circle cx="8" cy="2" r="1.6" fill="currentColor" />
          <circle cx="14" cy="2" r="1.6" fill="currentColor" />
        </svg>
      </button>
      <span
        id={id}
        hidden={!open}
        // After the note and any flag, under the whole row.
        className="order-1 flex basis-full flex-wrap items-center gap-x-3 gap-y-1 pointer-coarse:gap-y-0 pl-[calc(3.1rem+12px)]"
      >
        {children}
      </span>
    </>
  );
}
