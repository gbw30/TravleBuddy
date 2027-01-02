"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { cityLabel } from "@/features/places/contracts";
import type { Firmness, TripFacts } from "@/features/trips/contracts";
import { CURRENCIES } from "@/lib/currency";
import type { BriefProblem } from "@/use-cases/brief-view";

import { CityPicker } from "./city-picker";
import { LyingTag } from "./luggage-tag";
import {
  field,
  fieldControl,
  fieldLabel,
  openSheet,
  panel,
  quiet,
} from "./styles";
import { cityNights, nightWords } from "./trip-papers";

// The fields for a trip's facts (PRD 7.2), shared by the trip facts drawer on the
// trip page and the steps of the trip brief.

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const whole = (value: string) =>
  value === "" ? null : Number.parseInt(value, 10);

type Fields = {
  facts: TripFacts;
  set: (change: Partial<TripFacts>) => void;
};

/** The field a problem of step 1 is about, by its `data-field`. */
export function problemField(
  problem: BriefProblem["field"],
  facts: TripFacts,
): string {
  if (problem === "cities") return "city";
  if (problem === "nights") {
    return `nights-${facts.cities.findIndex((entry) => entry.nights === null)}`;
  }
  if (problem === "who") return "adults";
  // With a first day, the end is missing or too early.
  if (facts.startDate) return "last-day";
  if (facts.lengthNights) return "month";
  return facts.timeOfYear ? "length" : "first-day";
}

/** What is wrong in a group of fields, and the `data-field` it is about. */
export type ShownProblem = { text: string; at: string };

/** Names a field, and ties the group's message to the one it is about. */
const marks =
  (problem: ShownProblem | undefined, messageId: string) => (name: string) => ({
    "data-field": name,
    "aria-describedby": problem?.at === name ? messageId : undefined,
  });

/**
 * A question or a fact on its own sheet: paper when it is answered, dashed
 * while it is open. Both have the same border, so nothing moves in between.
 */
export function Sheet({
  answered,
  className,
  children,
}: {
  answered: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`${answered ? `${panel} border-[1.5px] border-transparent` : openSheet} ${className}`}
    >
      {children}
    </div>
  );
}

/** A native select in the field style, with a chevron that is drawn, not typed. */
export function Select(props: ComponentProps<"select">) {
  return (
    <span className="relative mt-1 block">
      <select
        {...props}
        className={`${field} block w-full appearance-none pr-9`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3.5 size-2 -translate-y-[70%] rotate-45 border-r-[1.5px] border-b-[1.5px] border-ink/70"
      />
    </span>
  );
}

/** What is wrong with the fields above it, said as soon as it is (TB-QPL-05). */
export function Problem({ id, text }: { id?: string; text?: string }) {
  return (
    <p
      id={id}
      aria-live="polite"
      className="mt-2 font-sans text-[13px] font-semibold text-stamp empty:hidden"
    >
      {text}
    </p>
  );
}

export function FirmnessChoice({
  name,
  value,
  words,
  onChange,
}: {
  name: string;
  value: Firmness | null;
  words: Record<Firmness, string>;
  onChange: (value: Firmness) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-sans text-[15px]">
      {(Object.keys(words) as Firmness[]).map((option) => (
        <label
          key={option}
          className="inline-flex min-h-8 items-center gap-2 pointer-coarse:min-h-11"
        >
          <input
            type="radio"
            name={name}
            checked={value === option}
            onChange={() => onChange(option)}
            className="accent-(--color-ink)"
          />
          {words[option]}
        </label>
      ))}
    </div>
  );
}

/** The cities in order, with the nights in each. */
export function WhereFields({
  facts,
  set,
  problem,
}: Fields & { problem?: ShownProblem }) {
  const messageId = useId();
  const mark = marks(problem, messageId);
  const setCities = (cities: TripFacts["cities"]) => set({ cities });
  const alone = facts.cities.length === 1;
  const stay = alone ? cityNights(facts)[0] : null;
  // One city has every night of the trip: once the dates or the length say
  // how many, there is nothing to enter.
  const counted =
    alone && Boolean((facts.startDate && facts.endDate) || facts.lengthNights);
  function moveCity(index: number, by: -1 | 1) {
    const cities = [...facts.cities];
    [cities[index], cities[index + by]] = [cities[index + by], cities[index]];
    setCities(cities);
  }

  return (
    <>
      {facts.cities.length > 0 && (
        <ol className="space-y-2">
          {facts.cities.map(({ city, nights }, index) => (
            <li key={`${cityLabel(city)}-${index}`} className="max-w-[440px]">
              <LyingTag
                title={city.name}
                note={[city.region, city.country, stay && nightWords(stay)]
                  .filter(Boolean)
                  .join(", ")}
              >
                <span className="flex flex-wrap items-end gap-x-4 gap-y-1">
                  {!counted && (
                    <label className={`${fieldLabel} w-20`}>
                      Nights
                      <input
                        {...mark(`nights-${index}`)}
                        type="number"
                        min={1}
                        max={90}
                        value={nights ?? ""}
                        onChange={(event) =>
                          setCities(
                            facts.cities.map((entry, at) =>
                              at === index
                                ? {
                                    ...entry,
                                    nights: whole(event.target.value),
                                  }
                                : entry,
                            ),
                          )
                        }
                        className={fieldControl}
                      />
                    </label>
                  )}
                  {!alone && (
                    <>
                      <button
                        type="button"
                        className={quiet}
                        disabled={index === 0}
                        aria-label={`Earlier: move ${city.name}`}
                        onClick={() => moveCity(index, -1)}
                      >
                        Earlier
                      </button>
                      <button
                        type="button"
                        className={quiet}
                        disabled={index === facts.cities.length - 1}
                        aria-label={`Later: move ${city.name}`}
                        onClick={() => moveCity(index, 1)}
                      >
                        Later
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={quiet}
                    onClick={() =>
                      setCities(facts.cities.filter((_, at) => at !== index))
                    }
                  >
                    Remove
                    <span className="sr-only"> {city.name}</span>
                  </button>
                </span>
              </LyingTag>
            </li>
          ))}
        </ol>
      )}
      <Problem id={messageId} text={problem?.text} />
      {facts.cities.length < 12 && (
        <div className={facts.cities.length > 0 ? "mt-4" : undefined}>
          <CityPicker
            label={facts.cities.length > 0 ? "Add another city" : undefined}
            inputProps={mark("city")}
            onPick={(city) =>
              setCities([...facts.cities, { city, nights: null }])
            }
          />
        </div>
      )}
    </>
  );
}

/** The dates, or a length and a rough time of year. */
export function WhenFields({
  facts,
  set,
  problem,
}: Fields & { problem?: ShownProblem }) {
  const messageId = useId();
  const mark = marks(problem, messageId);
  const rough = (
    <div className="mt-2 grid gap-3 sm:grid-cols-2">
      <label className={fieldLabel}>
        About how many nights
        <input
          type="number"
          min={1}
          max={365}
          {...mark("length")}
          value={facts.lengthNights ?? ""}
          onChange={(event) => set({ lengthNights: whole(event.target.value) })}
          className={fieldControl}
        />
      </label>
      <label className={fieldLabel}>
        Around which month
        <Select
          {...mark("month")}
          value={facts.timeOfYear ?? ""}
          onChange={(event) => set({ timeOfYear: whole(event.target.value) })}
        >
          <option value="">Not sure yet</option>
          {months.map((month, index) => (
            <option key={month} value={index + 1}>
              {month}
            </option>
          ))}
        </Select>
      </label>
    </div>
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldLabel}>
          First day
          <input
            type="date"
            {...mark("first-day")}
            value={facts.startDate ?? ""}
            onChange={(event) => set({ startDate: event.target.value || null })}
            className={fieldControl}
          />
        </label>
        <label className={fieldLabel}>
          Last day
          <input
            type="date"
            {...mark("last-day")}
            value={facts.endDate ?? ""}
            min={facts.startDate ?? undefined}
            onChange={(event) => set({ endDate: event.target.value || null })}
            className={fieldControl}
          />
        </label>
      </div>
      {/* With both dates there is no problem these could be asked for. */}
      {facts.startDate && facts.endDate ? (
        <details className="mt-2.5">
          <summary
            className={`${quiet} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
          >
            The dates aren’t fixed yet
          </summary>
          <p className="mt-2 text-[15px] text-muted">
            I go by the two dates until you clear them.
          </p>
          {rough}
        </details>
      ) : (
        <>
          <p className="mt-4 text-[15px] text-muted">
            No dates yet? A length and a rough time of year is enough to start.
          </p>
          {rough}
        </>
      )}
      <Problem id={messageId} text={problem?.text} />
    </>
  );
}

export function WhoFields({
  facts,
  set,
  problem,
}: Fields & { problem?: ShownProblem }) {
  const messageId = useId();
  const mark = marks(problem, messageId);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldLabel}>
          Adults
          <input
            type="number"
            min={1}
            max={20}
            {...mark("adults")}
            value={facts.adults ?? ""}
            onChange={(event) => set({ adults: whole(event.target.value) })}
            className={fieldControl}
          />
        </label>
        <label className={fieldLabel}>
          Children
          <input
            type="number"
            min={0}
            max={20}
            value={facts.children ?? ""}
            onChange={(event) => set({ children: whole(event.target.value) })}
            className={fieldControl}
          />
        </label>
      </div>
      <Problem id={messageId} text={problem?.text} />
    </>
  );
}

/** An amount, its currency, and whether it is for the trip or a day. */
export function BudgetFields({ facts, set }: Fields) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={fieldLabel}>
        Amount
        <input
          type="number"
          min={1}
          step="any"
          value={facts.budgetAmount ?? ""}
          onChange={(event) =>
            set({
              budgetAmount:
                event.target.value === "" ? null : Number(event.target.value),
            })
          }
          className={fieldControl}
        />
      </label>
      <label className={fieldLabel}>
        Currency
        <Select
          value={facts.budgetCurrency ?? ""}
          onChange={(event) =>
            set({
              budgetCurrency:
                (event.target.value as TripFacts["budgetCurrency"]) || null,
            })
          }
        >
          <option value="">Choose</option>
          {CURRENCIES.map((currency) => (
            <option key={currency}>{currency}</option>
          ))}
        </Select>
      </label>
      <label className={fieldLabel}>
        That is
        <Select
          value={facts.budgetBasis ?? ""}
          onChange={(event) =>
            set({
              budgetBasis:
                (event.target.value as TripFacts["budgetBasis"]) || null,
            })
          }
        >
          <option value="">Choose</option>
          <option value="TRIP">for the whole trip</option>
          <option value="DAY">a day</option>
        </Select>
      </label>
    </div>
  );
}

export const PURPOSES = [
  "Holiday",
  "Honeymoon",
  "Family visit",
  "Celebration",
  "Work",
];

export function PurposeField({ facts, set }: Fields) {
  // Its own list: the trip facts drawer and the brief can share a page.
  const list = useId();
  return (
    <>
      <label className={fieldLabel}>
        What is the trip for?
        <input
          list={list}
          maxLength={120}
          value={facts.purpose ?? ""}
          onChange={(event) => set({ purpose: event.target.value || null })}
          className={fieldControl}
        />
      </label>
      <datalist id={list}>
        {PURPOSES.map((purpose) => (
          <option key={purpose} value={purpose} />
        ))}
      </datalist>
    </>
  );
}
