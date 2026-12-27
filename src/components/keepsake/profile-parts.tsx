import { useRef, type CSSProperties, type ReactNode } from "react";

import { SURENESS_WORDS } from "@/features/memory/contracts";

import {
  button,
  buttonSecond,
  cardTitle,
  eyebrow,
  panel,
  quiet,
} from "./styles";

// The pieces of the profile page's look, shared by the prototype and the
// real profile.

// What is known about the traveller is one sheet of paper, its entries rows.
export const sheet = `${panel} divide-y divide-row-edge px-5 md:px-10`;
export const row = "py-5";
export const rows = "divide-y divide-row-edge border-t border-row-edge";
export const rise = (i: number) => ({ "--i": i }) as CSSProperties;

/** A group of entries on the sheet: its title, what it holds, and what that means. */
export function Section({
  id,
  label,
  note,
  title,
  children,
  ...rest
}: {
  id: string;
  label: string;
  note: string;
  title: string;
  children: ReactNode;
  "data-qa"?: string;
}) {
  return (
    <section aria-labelledby={id} className="py-8" {...rest}>
      <header className="mb-5">
        <h2 id={id} className={cardTitle}>
          {title}
        </h2>
        <p className={`mt-1 ${eyebrow}`}>{label}</p>
        <p className="mt-2 max-w-[34rem] text-[15px] text-muted">{note}</p>
      </header>
      {children}
    </section>
  );
}

const DOTS = { think: 1, usually: 2, always: 3 };

/** How sure the site is of an entry: one to three dots, and the word for it. */
export function Sure({ sureness }: { sureness: keyof typeof DOTS }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="flex gap-1">
        {[1, 2, 3].map((dot) => (
          <span
            key={dot}
            className={`size-2 rounded-full ${dot <= DOTS[sureness] ? "bg-ink" : "bg-tint"}`}
          />
        ))}
      </span>
      {SURENESS_WORDS[sureness]}
    </span>
  );
}

/** The quiet "Forget everything" button and the question it asks first. */
export function ForgetDialog({
  className,
  offered = true,
  busy = false,
  onForget,
}: {
  className: string;
  /** False when there is nothing to forget. */
  offered?: boolean;
  busy?: boolean;
  onForget: () => void | Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // The closing step of closer-look.tsx, so the card settles before it goes.
  function close() {
    const dialog = ref.current;
    if (!dialog || dialog.dataset.closing) return;
    dialog.dataset.closing = "true";
    setTimeout(() => {
      delete dialog.dataset.closing;
      dialog.close();
    }, 150);
  }
  return (
    <>
      {offered && (
        <button
          type="button"
          className={`${quiet} ${className}`}
          onClick={() => ref.current?.showModal()}
        >
          Forget everything and start again
        </button>
      )}
      <dialog
        ref={ref}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        aria-labelledby="forget-heading"
        className="closer-look m-auto w-[min(92vw,26rem)] rounded-sheet bg-card p-7 text-ink shadow-lift"
      >
        <h3 id="forget-heading" className={cardTitle}>
          Forget everything?
        </h3>
        <p className="mt-3 text-[15px] text-ink/80">
          Every rule, taste and note here will be removed, and your past trips
          will not teach me them again. This cannot be undone.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={async () => {
              await onForget();
              close();
            }}
          >
            Forget everything
          </button>
          <button type="button" className={buttonSecond} onClick={close}>
            Keep it
          </button>
        </div>
      </dialog>
    </>
  );
}
