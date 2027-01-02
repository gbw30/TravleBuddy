"use client";

import { useState, type ReactNode } from "react";

import type { PlanDay } from "@/features/itinerary/contracts";

import { longDayLabel } from "./format";
import { panel, quiet } from "./styles";

/**
 * A day of a finished plan, on a sheet of its own. It shows the way between
 * two places (TB-ITN-02), which one button hides.
 */
export function DaySheet({
  day,
  label,
  city,
  again,
  hasTravel,
  children,
}: {
  day: PlanDay;
  label: string;
  /** Said when the trip has more than one. */
  city: string | null;
  /** "second Tuesday", on a date lived again. */
  again: ReactNode;
  hasTravel: boolean;
  children: (travel: boolean) => ReactNode;
}) {
  const [travel, setTravel] = useState(true);
  return (
    <section
      aria-label={label}
      className={`${panel} flex min-w-0 flex-col px-4 pt-4 pb-2.5 max-[341px]:px-3`}
    >
      <h3 className="pl-0.5 font-serif text-[23px] leading-[1.1]">
        Day {day.day}{" "}
        <span className="ml-1 font-sans text-[15px] text-muted">
          {longDayLabel(day.date)}
          {city && `, ${city}`}
        </span>
        {again}
      </h3>
      <div className="mt-2.5 mb-1 flex-1">{children(travel)}</div>
      {hasTravel && (
        <button
          type="button"
          className={`${quiet} self-start`}
          onClick={() => setTravel((shown) => !shown)}
        >
          {travel ? "Hide" : "Show"} travel times and directions
          <span className="sr-only"> for day {day.day}</span>
        </button>
      )}
    </section>
  );
}
