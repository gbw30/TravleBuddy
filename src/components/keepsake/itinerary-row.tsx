import type { ReactNode } from "react";

import { PostageStamp } from "./postage-stamp";

const look = {
  item: "rounded-photo border border-ink/10 bg-card",
  wander: "",
  open: "rounded-photo border-[1.5px] border-dashed border-ink/25 text-muted",
  active:
    "rounded-photo border-[1.5px] border-dashed border-terracotta bg-terracotta/5 text-terracotta",
};

// The same on a day's own sheet, which is paper already.
const spreadLook = {
  item: "",
  wander: "min-h-[34px] py-1 pl-0.5",
  open: "min-h-14 rounded-[4px] border-[1.5px] border-dashed border-ink/50 px-2.5 py-1.5",
};

export function ItineraryRow({
  time,
  title,
  variant,
  active = false,
  flag = null,
  spread = false,
  children,
}: {
  time: string;
  title: string;
  variant: "item" | "open" | "wander";
  active?: boolean;
  flag?: string | null;
  spread?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      data-qa="itinerary-row"
      data-variant={variant}
      className={`flex flex-wrap items-center gap-y-1 text-ink ${spread ? `gap-x-2.5 ${spreadLook[variant]}` : `gap-x-3 py-3 pr-4 pl-4 ${look[variant === "open" && active ? "active" : variant]}`}`}
    >
      <span
        className={`${spread ? "w-11" : "w-[3.1rem]"} shrink-0 font-mono text-[13px] font-medium tabular-nums`}
      >
        {time}
      </span>
      <span
        className={`min-w-0 flex-1 leading-snug [overflow-wrap:anywhere] ${spread ? (variant === "open" ? "font-sans text-[15px]" : "font-serif text-[15px] text-muted italic") : `font-serif text-[17px] ${variant === "wander" ? "text-ink/80 italic" : ""}`}`}
      >
        {variant === "open" && active && (
          <span
            aria-hidden
            className="mr-2.5 inline-block size-[7px] rounded-full bg-terracotta align-middle"
          />
        )}
        {title}
        {variant === "open" && (active ? ": choosing now" : ": open")}
      </span>
      {children}
      {flag && (
        <p className="basis-full font-sans text-[13px] font-medium text-stamp">
          Needs a look: {flag}
        </p>
      )}
    </div>
  );
}

/**
 * A place among the days of a finished plan: its kind on a stamp, then its
 * name, its note and what needs a look. Its controls end the row.
 */
export function PlaceRow({
  time,
  title,
  kind,
  note,
  flag,
  children,
}: {
  time: string;
  title: string;
  /** In words, as on the place's card. Null when it isn't known. */
  kind: string | null;
  note: string;
  flag: string | null;
  children: ReactNode;
}) {
  return (
    <div
      data-qa="itinerary-row"
      data-variant="item"
      className="flex min-h-14 flex-wrap items-center gap-x-2.5 py-1.5 pl-0.5 max-[701px]:items-start max-[701px]:pt-[9px] max-[341px]:gap-x-[7px]"
    >
      <span className="w-11 shrink-0 font-mono text-[13px] font-medium tabular-nums max-[701px]:pt-2.5 max-[341px]:w-9 max-[341px]:text-[12px]">
        {time}
      </span>
      <PostageStamp word={kind ?? "Place"} small className="shrink-0" />
      <span className="min-w-0 flex-1 basis-0 font-sans text-[13px] leading-[1.35] text-muted">
        <span className="block font-serif text-[17px] leading-[1.2] text-ink [overflow-wrap:anywhere]">
          {title}
        </span>
        <span className="block">{note}</span>
        {flag && (
          <span className="block font-medium text-stamp">
            <span className="sr-only">Needs a look: </span>
            {flag}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}
