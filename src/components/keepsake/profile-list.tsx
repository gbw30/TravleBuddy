"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";

import {
  CURRENCIES,
  budgetStops,
  formatMoney,
  type Currency,
  type Rates,
} from "@/lib/currency";
import {
  confirm,
  guessTopic,
  habitText,
  moveHabit,
  sureness,
} from "@/features/prototype/profile";
import type {
  ProfileEntry,
  ProfileTopic,
} from "@/features/prototype/sample-home";

import { Stamp } from "./day-stamp";
import { ForgetDialog, rise, row, rows, Section, sheet } from "./profile-parts";
import {
  button,
  buttonLarge,
  buttonSecond,
  cardTitle,
  eyebrow,
  field,
  fieldLabel,
  fieldLarge,
  pageTitle,
  panel,
  quiet,
} from "./styles";

type Entry = ProfileEntry & { id: number };

const topicName: Partial<Record<ProfileTopic, string>> = {
  pace: "Pace",
  "day shape": "Start of the day",
  budget: "Daily budget",
};
function Sure({ entry }: { entry: Entry }) {
  const { dots, label } = sureness(entry);
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="flex gap-1">
        {[1, 2, 3].map((dot) => (
          <span
            key={dot}
            className={`size-2 rounded-full ${dot <= dots ? "bg-ink" : "bg-tint"}`}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

export function ProfileList({
  initial,
  rates,
}: {
  initial: ProfileEntry[];
  /** Today's exchange rates, or null when they could not be fetched. */
  rates: Rates | null;
}) {
  const [currency, setCurrency] = useState<Currency>("JPY");
  const [entries, setEntries] = useState<Entry[]>(() =>
    initial.map((entry, id) => ({ ...entry, id })),
  );
  const nextId = useRef(initial.length);
  const [editing, setEditing] = useState<number | null>(null);
  // Entries confirmed in this visit show a stamp.
  const [stamped, setStamped] = useState<number[]>([]);
  const [draft, setDraft] = useState("");

  const change = (id: number, update: (entry: Entry) => ProfileEntry) =>
    setEntries((list) =>
      list.map((entry) => (entry.id === id ? { ...update(entry), id } : entry)),
    );
  const remove = (id: number) =>
    setEntries((list) => list.filter((entry) => entry.id !== id));
  const say = (entry: Entry) => {
    change(entry.id, confirm);
    setStamped((list) => [...list, entry.id]);
  };

  function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    const hard = new FormData(event.currentTarget).get("hard");
    setEntries((list) => [
      ...list,
      {
        id: nextId.current++,
        topic: guessTopic(value),
        value,
        kind: hard ? "hard limit" : "taste",
        sureness: "always",
        source: "you told me",
      },
    ]);
    setDraft("");
    event.currentTarget.reset();
  }

  const rules = entries.filter((e) => e.kind === "hard limit");
  const habits = entries.filter((e) => e.kind === "taste" && e.scale);
  const tastes = entries.filter((e) => e.kind === "taste" && !e.scale);

  const actions = (entry: Entry, name: string) => (
    <span className="ml-auto flex gap-4">
      <button
        type="button"
        className={quiet}
        aria-label={`Change ${name}`}
        onClick={() => setEditing(entry.id)}
      >
        Change
      </button>
      <button
        type="button"
        className={quiet}
        aria-label={`Remove ${name}`}
        onClick={() => remove(entry.id)}
      >
        Remove
      </button>
    </span>
  );

  const editForm = (entry: Entry) => (
    <form
      className="flex min-w-0 flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const value = String(
          new FormData(event.currentTarget).get("value"),
        ).trim();
        if (value) change(entry.id, (e) => confirm({ ...e, value }));
        setEditing(null);
      }}
    >
      <input
        name="value"
        defaultValue={entry.value}
        aria-label={`Change ${entry.value}`}
        autoFocus
        className={`${fieldLarge} min-w-0 flex-1`}
      />
      <button type="submit" className={button}>
        Save
      </button>
    </form>
  );

  const ask = (entry: Entry, onNotQuite: () => void) => (
    <div className="flex flex-wrap items-center gap-2.5 rounded-control bg-terracotta/8 py-3 pr-3 pl-4 text-[13px]">
      <p className="flex-1 basis-40 leading-snug font-medium">
        Still a guess. Is this right?
        <span className="block font-normal text-muted first-letter:uppercase">
          {entry.source}
        </span>
      </p>
      <button
        type="button"
        className={button}
        aria-label={`Yes, ${entry.value} is right`}
        onClick={() => say(entry)}
      >
        Yes
      </button>
      <button
        type="button"
        className={buttonSecond}
        aria-label={`${entry.value} is not quite right`}
        onClick={onNotQuite}
      >
        Not quite
      </button>
    </div>
  );

  const confirmed = (entry: Entry) =>
    stamped.includes(entry.id) && (
      <span className="stamp-in mt-2 block">
        <Stamp label="CONFIRMED" spoken="Confirmed by you" />
      </span>
    );

  return (
    <div className="py-10 md:py-14">
      <header className="mx-auto max-w-[52rem]">
        <p className={`rise mb-4 ${eyebrow}`} style={rise(0)}>
          Learned from 2 trips
        </p>
        {/* Sample sentence: the real product writes this from the entries below. */}
        <h1 className={`rise ${pageTitle}`} style={rise(1)}>
          You travel <em>slowly,</em> start late, and never eat shellfish.
        </h1>
        <p
          className="rise mt-6 max-w-[34rem] text-[17px] text-ink/75"
          style={rise(2)}
        >
          This is my picture of you so far. I use it to make better first
          suggestions, and you can correct any of it. What you say about one
          trip always wins, and does not change this page.
        </p>
      </header>

      <div className="mx-auto mt-10 max-w-[52rem]">
        <div className={sheet}>
          {entries.length === 0 && (
            <p className="py-8 font-serif text-[19px] italic">
              Nothing yet. I will start fresh on your next trip.
            </p>
          )}

          {rules.length > 0 && (
            <Section
              id="rules-heading"
              title="Rules I never break"
              label={`${rules.length} rules · apply to every trip`}
              note="I will not suggest a place that breaks one of these, however well it fits otherwise."
            >
              <ul className={rows}>
                {rules.map((entry) => (
                  <li key={entry.id} className={row}>
                    {editing === entry.id ? (
                      editForm(entry)
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <h3 className="min-w-0 text-[19px] leading-snug [overflow-wrap:anywhere]">
                            {entry.value}
                          </h3>
                          <Stamp
                            label={
                              /^no\b/i.test(entry.value) ? "NEVER" : "ALWAYS"
                            }
                            spoken="A rule I never break"
                          />
                        </div>
                        {entry.detail && (
                          <p className="mt-1 text-[15px] text-ink/75">
                            {entry.detail}
                          </p>
                        )}
                        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
                          <span className="first-letter:uppercase">
                            {entry.source}
                          </span>
                          {actions(entry, entry.value)}
                        </p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {habits.length > 0 && (
            <Section
              id="habits-heading"
              title="How you like your days"
              label={`${habits.length} habits · drag to correct`}
              note="Habits, not rules. I lean this way unless a trip calls for something else."
            >
              <ul className={rows}>
                {habits.map((entry) => {
                  // Money is kept in yen and written in the traveller's currency.
                  const yen = entry.scale!.yen;
                  const scale = yen
                    ? {
                        ...entry.scale!,
                        stops: budgetStops(yen, currency, rates),
                      }
                    : entry.scale!;
                  const name = topicName[entry.topic] ?? entry.topic;
                  const guess = entry.sureness === "I think";
                  return (
                    <li key={entry.id} className={row}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className={eyebrow}>{name}</p>
                          <h3 className="text-[19px] leading-snug italic">
                            {habitText(scale)}
                          </h3>
                        </div>
                        {yen && (
                          <select
                            aria-label="Currency for your daily budget"
                            value={rates ? currency : "JPY"}
                            disabled={!rates}
                            onChange={(event) => {
                              const next = event.target.value as Currency;
                              setCurrency(next);
                              // The saved sentence follows the currency shown.
                              change(entry.id, (e) => ({
                                ...e,
                                value: habitText({
                                  ...scale,
                                  stops: budgetStops(yen, next, rates),
                                }),
                              }));
                            }}
                            className={`${field} shrink-0 cursor-pointer py-0 disabled:cursor-not-allowed disabled:opacity-50`}
                          >
                            {CURRENCIES.map((code) => (
                              <option key={code}>{code}</option>
                            ))}
                          </select>
                        )}
                      </div>
                      {confirmed(entry)}
                      <input
                        type="range"
                        id={`habit-${entry.id}`}
                        min={0}
                        max={scale.stops.length - 1}
                        step={1}
                        value={scale.index}
                        aria-label={name}
                        aria-valuetext={scale.stops[scale.index]}
                        onChange={(event) =>
                          change(entry.id, (e) => {
                            const index = Number(event.target.value);
                            const moved = moveHabit(e, index);
                            return yen
                              ? {
                                  ...moved,
                                  value: habitText({ ...scale, index }),
                                }
                              : moved;
                          })
                        }
                        className="keepsake-range mt-4 pointer-coarse:h-11!"
                        style={
                          {
                            "--fill": `${(scale.index / (scale.stops.length - 1)) * 100}%`,
                          } as CSSProperties
                        }
                      />
                      <p
                        aria-hidden
                        className="mt-1.5 flex justify-between gap-2 text-[13px] text-muted"
                      >
                        {scale.stops.map((stop, index) => (
                          <span
                            key={stop}
                            className={index === scale.index ? "text-ink" : ""}
                          >
                            {stop}
                          </span>
                        ))}
                      </p>
                      {yen && (
                        <p
                          aria-live="polite"
                          className="mt-3 text-[13px] leading-snug text-muted"
                        >
                          {!rates
                            ? "Exchange rates are unavailable right now, so amounts stay in yen."
                            : currency === "JPY"
                              ? "Choose a currency above to see this converted at today’s rate."
                              : `1 ${currency} = ${formatMoney(Number((1 / rates.perYen[currency]).toPrecision(3)), "JPY")} · European Central Bank rate of ${rateDay(rates.date)}. Amounts are rounded.`}
                        </p>
                      )}
                      <div className="mt-3">
                        {guess ? (
                          ask(entry, () =>
                            document
                              .getElementById(`habit-${entry.id}`)
                              ?.focus(),
                          )
                        ) : (
                          <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                            <Sure entry={entry} />
                            <span className="first-letter:uppercase">
                              · {entry.source}
                            </span>
                            <button
                              type="button"
                              className={`${quiet} ml-auto`}
                              aria-label={`Remove ${name}`}
                              onClick={() => remove(entry.id)}
                            >
                              Remove
                            </button>
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {tastes.length > 0 && (
            <Section
              id="tastes-heading"
              title="What you gravitate to"
              label={`${tastes.length} tastes`}
              note="The dots show how sure I am. Three dots means you told me yourself."
            >
              <ul className={rows}>
                {tastes.map((entry) => {
                  const guess = entry.sureness === "I think";
                  return (
                    <li key={entry.id} className={row}>
                      {editing === entry.id ? (
                        editForm(entry)
                      ) : (
                        <>
                          <h3 className="text-[19px] leading-snug [overflow-wrap:anywhere]">
                            {entry.value}
                          </h3>
                          <p className="mt-1 text-[13px] text-muted first-letter:uppercase">
                            {entry.source}
                          </p>
                        </>
                      )}
                      {confirmed(entry)}
                      <div className="mt-2">
                        {guess ? (
                          ask(entry, () => setEditing(entry.id))
                        ) : (
                          <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                            <Sure entry={entry} />
                            {actions(entry, entry.value)}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}
        </div>

        {/* Sample consequences: memory is only understandable if you can see what it did. */}
        <section
          aria-labelledby="shaped-heading"
          className="mt-7 grid gap-6 rounded-sheet bg-ink px-5 py-8 text-paper md:px-10"
        >
          <div>
            <h2 id="shaped-heading" className={`${cardTitle}`}>
              How this shaped Tokyo
            </h2>
            <p className="mt-2 text-[15px] text-paper/70">
              Every suggestion can be traced back to something on this page.
            </p>
            <Link
              href="/prototype/trip"
              className="mt-5 inline-flex min-h-8 items-center text-[15px] font-medium underline decoration-paper/40 pointer-coarse:min-h-11 decoration-[1.5px] underline-offset-4 transition-colors duration-150 hover:decoration-paper"
            >
              Open the Tokyo trip
            </Link>
          </div>
          <ul>
            {[
              ["Late starts, around ten", "Every day begins at 10:00"],
              ["Vegetarian food", "Every meal has vegetarian choices"],
              [
                "A relaxed pace",
                "One main sight each morning, then time to wander",
              ],
            ].map(([memory, effect]) => (
              <li
                key={memory}
                className="grid items-center gap-x-5 gap-y-2 border-b border-paper/15 py-[18px] first:pt-1 md:grid-cols-2"
              >
                <span className="font-serif text-[19px] leading-snug italic">
                  {memory}
                </span>
                <span className="text-[15px] text-paper/85">
                  <span className="mb-0.5 block text-[13px] text-paper/60">
                    So in Tokyo
                  </span>
                  {effect}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <form
          onSubmit={addEntry}
          aria-labelledby="tell-heading"
          className={`mt-7 grid gap-6 px-5 py-8 md:px-10 ${panel}`}
        >
          <div>
            <h2 id="tell-heading" className={cardTitle}>
              Tell me something new
            </h2>
            <p className="mt-2 text-[15px] text-muted">
              Say it however you like. I work out where it belongs and show you
              before I save it.
            </p>
          </div>
          <div>
            <label htmlFor="tell" className={fieldLabel}>
              What should I remember?
            </label>
            <textarea
              id="tell"
              name="value"
              required
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-describedby="tell-example"
              className={`${fieldLarge} mt-2 block w-full resize-none px-4 py-3 font-serif text-[19px] leading-snug italic`}
            />
            <p id="tell-example" className="mt-2.5 text-[13px] text-muted">
              For example: “I get tired of museums after two hours” or “I need a
              lift, I can’t do stairs”.
            </p>
            <p
              aria-live="polite"
              className="mt-3.5 inline-flex min-h-8 items-center rounded-full bg-tint px-3 text-[13px] text-ink/75 empty:hidden"
            >
              {draft.trim() && (
                <>
                  I would file this under&nbsp;
                  <b className="font-medium text-ink capitalize">
                    {guessTopic(draft)}
                  </b>
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
              <button type="submit" className={buttonLarge}>
                Remember this
              </button>
              <label className="flex cursor-pointer items-center gap-2.5 text-[15px] pointer-coarse:min-h-11">
                <input type="checkbox" name="hard" className="peer sr-only" />
                <span
                  aria-hidden
                  className="relative h-[22px] w-[38px] rounded-full bg-tint shadow-[inset_0_0_0_1px_rgb(29_26_22/0.5)] transition-colors duration-150 peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-terracotta after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-card after:shadow-print after:transition-transform after:duration-150 peer-checked:after:translate-x-4"
                />
                Make it a rule I never break
              </label>
            </div>
          </div>
        </form>

        <ForgetDialog className="mt-8" onForget={() => setEntries([])} />
      </div>
    </div>
  );
}

/** "2026-11-13" as "13 Nov 2026", the same on the server and in the browser. */
function rateDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(day.getTime())
    ? date
    : day.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}
