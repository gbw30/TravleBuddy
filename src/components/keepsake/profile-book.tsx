"use client";

import Link from "next/link";
import { useState, type CSSProperties, type FormEvent } from "react";

import {
  dailyBudgetOf,
  fileUnder,
  SURENESS_WORDS,
  sourceWords,
  TOPIC_NAMES,
  type ProfileTopic,
  type TraceFormData,
} from "@/features/memory/contracts";
import type { Rates } from "@/lib/currency";
import { callApi } from "@/lib/trip-api";
import type {
  FiledAs,
  ProfileView,
  ShapedView,
  ShownEntry,
} from "@/use-cases/profile-view";

import { Stamp } from "./day-stamp";
import { BudgetCard } from "./profile-budget";
import { FactTags, hangingIds } from "./profile-facts";
import {
  ForgetDialog,
  rise,
  row,
  rows,
  Section,
  sheet,
  Sure,
} from "./profile-parts";
import {
  button,
  buttonLarge,
  buttonSecond,
  cardTitle,
  chip,
  eyebrow,
  fieldLabel,
  fieldLarge,
  headlineCard,
  pageTitle,
  panel,
  quiet,
} from "./styles";
import { TraceForm } from "./trace-form";

/**
 * Habits: topics that are a point on a scale, set by a slider. `stops` is
 * the scale from left to right, `unset` where the site stands when the
 * traveller has said nothing, and `does` what each stop changes in a plan.
 */
const HABITS: {
  topic: ProfileTopic;
  stops: string[];
  unset: string;
  says: Record<string, string>;
  does: Record<string, string>;
}[] = [
  {
    topic: "pace",
    stops: ["relaxed", "balanced", "packed"],
    unset: "balanced",
    says: {
      relaxed: "A relaxed pace",
      balanced: "A balanced pace",
      packed: "Full days",
    },
    does: {
      relaxed: "Up to two main sights a day, with two hours to wander.",
      balanced: "Up to three main sights a day, with an hour to wander.",
      packed: "Up to four main sights a day.",
    },
  },
  {
    topic: "day_shape",
    stops: ["early", "neither", "late"],
    unset: "neither",
    says: {
      early: "Early starts",
      neither: "The usual hours",
      late: "Late nights",
    },
    does: {
      early: "The whole day runs an hour earlier, dinner included.",
      neither: "Mornings begin between nine and ten.",
      late: "The whole day runs an hour later, dinner included.",
    },
  },
];
const HABIT_TOPICS = HABITS.map((habit) => habit.topic);
const ALLERGY =
  "I never call a place safe for an allergy. Every meal card tells you to check with the venue.";
const DOTS_MEAN =
  "The dots show how sure I am. Three dots means you told me yourself.";
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The picture of the traveller in one sentence, from the entries themselves. */
export function profileSentence(entries: ShownEntry[]): string[] {
  const of = (topic: ProfileTopic) =>
    entries.find((entry) => entry.topic === topic);
  const pace = {
    relaxed: "slowly",
    balanced: "at an even pace",
    packed: "with full days",
  }[of("pace")?.value ?? ""];
  const start = { early: "start early", late: "stay out late" }[
    of("day_shape")?.value ?? ""
  ];
  const allergy = of("allergies");
  const rule = of("dietary_rules");
  const parts = [
    pace ? `You travel ${pace}` : null,
    start ?? null,
    allergy
      ? `never eat ${allergy.value}`
      : rule
        ? `eat ${lower(rule.label)}`
        : null,
  ].filter((part): part is string => part !== null);
  // The first part carries the subject, whichever it is.
  return parts.map((part, at) =>
    at === 0 && !part.startsWith("You ") ? `You ${part}` : part,
  );
}

/**
 * The profile page (PRD 12.5): everything the site believes about the
 * traveller, with where each thing came from and how sure it is, and the
 * means to correct, remove, add and forget. The server holds the profile;
 * every action goes to it and the profile it answers is shown.
 */
export function ProfileBook({
  initial,
  rates = null,
  shaped = null,
  trace,
}: {
  initial: ProfileView;
  /** The day's exchange rates for the daily budget; null when they cannot be had. */
  rates?: Rates | null;
  /** What the profile did to the traveller's latest trip, when there is one to show. */
  shaped?: ShapedView | null;
  /** For the question about where a place fact comes from (TB-TRU-08). */
  trace?: TraceFormData;
}) {
  const [profile, setProfile] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [hard, setHard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const { entries, notes, topics } = profile;
  const kind = (entry: ShownEntry) =>
    topics.find((info) => info.topic === entry.topic)?.kind ?? "taste";
  const rules = entries.filter((entry) => kind(entry) === "hard_limit");
  // A daily budget that reads as an amount has its own card. Older free
  // words under "budget" stay in the list below.
  const budget = entries.find(
    (entry) => entry.topic === "budget" && dailyBudgetOf(entry.value),
  );
  // A habit has its own card with a slider; the rest of the tastes are listed.
  const tastes = entries.filter(
    (entry) =>
      kind(entry) === "taste" &&
      !HABIT_TOPICS.includes(entry.topic) &&
      entry !== budget,
  );
  // Where a slider stands while it is moved, before it is saved.
  const [moved, setMoved] = useState<Partial<Record<ProfileTopic, string>>>({});
  const trips = [
    ...new Map(
      entries.flatMap((entry) =>
        entry.source.type === "trip"
          ? [[entry.source.tripId, entry.source.tripTitle] as const]
          : [],
      ),
    ),
  ];
  const empty = entries.length === 0 && notes.length === 0;
  const hung = hangingIds(rules, tastes, notes);
  const hungRules = rules.filter((entry) => hung.has(entry.id));
  const ruleRows = rules.filter((entry) => !hung.has(entry.id));
  const tasteRows = tastes.filter((entry) => !hung.has(entry.id));
  const noteRows = notes.filter((note) => !hung.has(note.id));
  // Dots stand beside a habit or the budget that is set and is no guess.
  const dotted = entries.some(
    (entry) =>
      (entry === budget || HABIT_TOPICS.includes(entry.topic)) &&
      (entry === budget || entry.sureness !== "think"),
  );
  const sentence = profileSentence(entries);
  const learnedFrom =
    trips.length === 0
      ? "I have learned nothing from your trips yet."
      : `I have learned from ${trips.length} ${trips.length === 1 ? "trip" : "trips"}.`;
  const filing = draft.trim() ? fileUnder(draft, hard, topics) : null;

  /** Sends one change and shows the profile it answers. */
  async function send<T extends { profile: ProfileView }>(
    path: string,
    init: { method: "POST" | "PUT" | "PATCH" | "DELETE"; body?: object },
  ): Promise<T | null> {
    setBusy(true);
    setProblem(null);
    setSaid(null);
    const result = await callApi<T>(`/api/v1/profile${path}`, init);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message);
      return null;
    }
    setProfile(result.data.profile);
    return result.data;
  }

  async function tell(text: string, asRule: boolean) {
    const answer = await send<{ filed: FiledAs; profile: ProfileView }>(
      "/entries",
      { method: "POST", body: { text, hard: asRule } },
    );
    if (!answer) return false;
    setSaid(
      answer.filed.type === "entry"
        ? `Remembered under ${TOPIC_NAMES[answer.filed.entry.topic]}: ${answer.filed.entry.label}.`
        : "Noted. It does not affect suggestions yet.",
    );
    return true;
  }

  async function change(entry: ShownEntry, value: string) {
    const answer = await send(`/entries/${entry.id}`, {
      method: "PATCH",
      body: { value },
    });
    if (answer) setEditing(null);
  }

  const remove = (entry: ShownEntry) =>
    send(`/entries/${entry.id}`, { method: "DELETE" });

  const removeNote = (id: string) => send(`/notes/${id}`, { method: "DELETE" });

  const actions = (entry: ShownEntry, place = "ml-auto") => (
    <span className={`flex gap-4 ${place}`}>
      <button
        type="button"
        className={quiet}
        disabled={busy}
        aria-label={`Change ${entry.label}`}
        onClick={() => setEditing(entry.id)}
      >
        Change
      </button>
      <button
        type="button"
        className={quiet}
        disabled={busy}
        aria-label={`Remove ${entry.label}`}
        onClick={() => void remove(entry)}
      >
        Remove
      </button>
    </span>
  );

  const editForm = (entry: ShownEntry) => {
    const info = topics.find((item) => item.topic === entry.topic);
    return (
      <form
        className="mt-1.5 flex min-w-0 flex-wrap gap-2"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const value = String(
            new FormData(event.currentTarget).get("value") ?? "",
          ).trim();
          if (value) void change(entry, value);
        }}
      >
        {info?.freeText ? (
          <input
            name="value"
            defaultValue={entry.value}
            maxLength={80}
            aria-label={`Change ${entry.label}`}
            autoFocus
            className={`${fieldLarge} min-w-0 flex-1 basis-40`}
          />
        ) : (
          <select
            name="value"
            defaultValue={entry.value}
            aria-label={`Change ${entry.label}`}
            autoFocus
            className={`${fieldLarge} min-w-0 flex-1 basis-40 cursor-pointer`}
          >
            {info?.choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className={button} disabled={busy}>
          Save
        </button>
        <button
          type="button"
          className={buttonSecond}
          onClick={() => setEditing(null)}
        >
          Cancel
        </button>
      </form>
    );
  };

  // On coloured paper the accent is too faint for a small link: it stays ink.
  const tagFoot =
    "mt-auto pt-0.5 min-[701px]:pt-2.5 [&_button:hover]:text-ink [&_button:hover]:decoration-ink";
  const tags = [
    ...[...hungRules, ...tastes.filter((entry) => hung.has(entry.id))].map(
      (entry) => {
        const allergy = entry.topic === "allergies";
        const from = `${capital(sourceWords(entry.source))}.`;
        return {
          id: entry.id,
          title: allergy ? `No ${entry.label}` : entry.label,
          body:
            editing === entry.id ? (
              editForm(entry)
            ) : (
              <>
                <p>
                  {kind(entry) === "taste"
                    ? `${TOPIC_NAMES[entry.topic]}: you gravitate to this, ${SURENESS_WORDS[entry.sureness]}. ${from}`
                    : `A rule I never break. ${allergy ? ALLERGY : "Every meal card names it."} ${from}`}
                </p>
                {actions(entry, tagFoot)}
              </>
            ),
        };
      },
    ),
    ...notes
      .filter((note) => hung.has(note.id))
      .map((note) => ({
        id: note.id,
        title: note.text,
        body: (
          <>
            <p>Your note. It does not change what I suggest yet.</p>
            <span className={`flex ${tagFoot}`}>
              <button
                type="button"
                className={quiet}
                disabled={busy}
                aria-label={`Remove the note: ${note.text}`}
                onClick={() => void removeNote(note.id)}
              >
                Remove
              </button>
            </span>
          </>
        ),
      })),
  ];

  return (
    <div data-qa="profile-book">
      <header
        className={`z-10 mx-auto -mt-14 max-w-[66rem] px-5 py-6 min-[701px]:-mt-44 min-[701px]:px-11 min-[701px]:pt-[38px] min-[701px]:pb-[34px] ${headlineCard}`}
      >
        <h1
          className={`rise [overflow-wrap:anywhere] ${pageTitle}`}
          style={rise(0)}
        >
          {sentence.length > 0 ? (
            <>
              {sentence[0]}
              {sentence.length > 1 &&
                `, ${sentence
                  .slice(1, -1)
                  .map((part) => `${part}, `)
                  .join("")}and ${sentence.at(-1)}`}
              .
            </>
          ) : (
            "I am still getting to know you."
          )}
        </h1>
        <p
          className="rise mt-6 max-w-[34rem] text-[17px] text-ink/75"
          style={rise(1)}
        >
          {empty
            ? "Nothing is saved about you yet. Move a slider or tell me something below, and I will start from it on your next trip."
            : `This is my picture of you so far. I use it to make better first suggestions, and you can correct any of it. What you say about one trip always wins, and does not change this page. ${learnedFrom}`}
        </p>
      </header>

      {tags.length > 0 && (
        <section
          aria-labelledby="facts-heading"
          className="mx-auto max-w-[66rem]"
        >
          <h2 id="facts-heading" className="sr-only">
            What I know about you
          </h2>
          <FactTags facts={tags} />
          {hungRules.length > 0 && (
            <p className="mt-6 text-[13px] text-muted">
              I will not suggest a place whose listing breaks one of your rules.
              Where the listing does not say, the card tells you to check.
            </p>
          )}
        </section>
      )}

      {ruleRows.length > 0 && (
        <div className={`mx-auto mt-7 max-w-[66rem] ${sheet}`}>
          <Section
            id="rules-heading"
            title="Rules I never break"
            label={`${ruleRows.length} ${ruleRows.length === 1 ? "rule" : "rules"}, for every trip`}
            note="I will not suggest a place whose listing breaks one of these. Where the listing does not say, the card tells you to check."
          >
            <ul className={rows}>
              {ruleRows.map((entry) => {
                const allergy = entry.topic === "allergies";
                return (
                  <li key={entry.id} className={row}>
                    {editing === entry.id ? (
                      editForm(entry)
                    ) : (
                      <>
                        <p className={eyebrow}>{TOPIC_NAMES[entry.topic]}</p>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <h3 className="min-w-0 text-[19px] leading-snug [overflow-wrap:anywhere]">
                            {allergy ? `No ${entry.label}` : entry.label}
                          </h3>
                          <Stamp
                            label={allergy ? "NEVER" : "ALWAYS"}
                            spoken="A rule I never break"
                          />
                        </div>
                        <p className="mt-1 text-[15px] text-ink/75">
                          {allergy
                            ? ALLERGY
                            : "Every meal card names this rule, and says when a place’s listing cannot confirm it."}
                        </p>
                        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
                          <span className="first-letter:uppercase">
                            {sourceWords(entry.source)}
                          </span>
                          {actions(entry)}
                        </p>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>
      )}

      <div className="mx-auto mt-12 grid max-w-[66rem] items-start gap-7 min-[1000px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className={`min-w-0 ${sheet}`}>
          <Section
            data-qa="profile-habits"
            id="habits-heading"
            title="How you like your days"
            label={`Drag to ${budget || entries.some((entry) => HABIT_TOPICS.includes(entry.topic)) ? "correct" : "set"}`}
            note={`Habits, not rules. I lean this way unless a trip calls for something else.${dotted ? ` ${DOTS_MEAN}` : ""}`}
          >
            <ul className={rows}>
              {HABITS.map((habit) => {
                const info = topics.find((item) => item.topic === habit.topic);
                const entry = entries.find(
                  (item) => item.topic === habit.topic,
                );
                const name = TOPIC_NAMES[habit.topic];
                const value = moved[habit.topic] ?? entry?.value ?? habit.unset;
                const index = Math.max(habit.stops.indexOf(value), 0);
                const label = (stop: string) =>
                  info?.choices.find((choice) => choice.value === stop)
                    ?.label ?? stop;
                const guess = entry?.sureness === "think";
                // Saved when the slider is let go, not at every step on the way.
                // It stays where it was let go until the save has answered, so
                // it does not jump back and a second arrow key starts from there.
                const settle = () => {
                  const next = moved[habit.topic];
                  if (next === undefined) return;
                  const done = () =>
                    setMoved((current) =>
                      current[habit.topic] === next
                        ? { ...current, [habit.topic]: undefined }
                        : current,
                    );
                  if (next === entry?.value) return done();
                  void (
                    entry ? change(entry, next) : tell(label(next), false)
                  ).finally(done);
                };
                return (
                  <li key={habit.topic} className={row}>
                    <p className={eyebrow}>{name}</p>
                    <h3
                      className={`text-[19px] leading-snug italic ${entry ? "" : "text-muted"}`}
                    >
                      {habit.says[habit.stops[index]]}
                    </h3>
                    <p className="mt-1 text-[15px] text-muted">
                      {habit.does[habit.stops[index]]}
                    </p>
                    <input
                      type="range"
                      min={0}
                      max={habit.stops.length - 1}
                      step={1}
                      value={index}
                      aria-label={name}
                      aria-valuetext={label(habit.stops[index])}
                      onChange={(event) =>
                        setMoved((current) => ({
                          ...current,
                          [habit.topic]:
                            habit.stops[Number(event.target.value)],
                        }))
                      }
                      onPointerUp={settle}
                      onKeyUp={settle}
                      onBlur={settle}
                      className="keepsake-range mt-4 pointer-coarse:h-11!"
                      style={
                        {
                          "--fill": `${(index / (habit.stops.length - 1)) * 100}%`,
                        } as CSSProperties
                      }
                    />
                    <p
                      aria-hidden
                      className="mt-1.5 flex justify-between gap-2 text-[13px] text-muted"
                    >
                      {habit.stops.map((stop, at) => (
                        <span
                          key={stop}
                          className={at === index ? "text-ink" : ""}
                        >
                          {label(stop)}
                        </span>
                      ))}
                    </p>
                    <div className="mt-3">
                      {!entry ? (
                        <p className="text-[13px] text-muted">Not set yet.</p>
                      ) : guess ? (
                        <div className="flex flex-wrap items-center gap-2.5 rounded-control bg-terracotta/8 py-3 pr-3 pl-4 text-[13px]">
                          <p className="flex-1 basis-40 leading-snug font-medium">
                            Still a guess, {sourceWords(entry.source)}. Is this
                            right?
                          </p>
                          <button
                            type="button"
                            className={button}
                            disabled={busy}
                            aria-label={`Yes, ${entry.label} is right`}
                            onClick={() => void change(entry, entry.value)}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            className={quiet}
                            disabled={busy}
                            aria-label={`Remove ${name}`}
                            onClick={() => void remove(entry)}
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                          <Sure sureness={entry.sureness} />
                          <span className="first-letter:uppercase">
                            {sourceWords(entry.source)}
                          </span>
                          <button
                            type="button"
                            className={`${quiet} ml-auto`}
                            disabled={busy}
                            aria-label={`Remove ${name}`}
                            onClick={() => void remove(entry)}
                          >
                            Remove
                          </button>
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
              <BudgetCard
                key={budget?.value ?? "unset"}
                entry={budget}
                rates={rates}
                busy={busy}
                onSave={(next) =>
                  void send("/budget", { method: "PUT", body: next })
                }
                onRemove={(entry) => void remove(entry)}
              />
            </ul>
          </Section>

          {tasteRows.length > 0 && (
            <Section
              id="tastes-heading"
              title="What you gravitate to"
              label={`${tasteRows.length} ${tasteRows.length === 1 ? "taste" : "tastes"}`}
              note={DOTS_MEAN}
            >
              <ul className={rows}>
                {tasteRows.map((entry) => {
                  const guess = entry.sureness === "think";
                  return (
                    <li key={entry.id} className={row}>
                      {editing === entry.id ? (
                        editForm(entry)
                      ) : (
                        <>
                          <p className={eyebrow}>{TOPIC_NAMES[entry.topic]}</p>
                          <h3 className="text-[19px] leading-snug [overflow-wrap:anywhere]">
                            {entry.label}
                          </h3>
                          <p className="mt-1 text-[13px] text-muted first-letter:uppercase">
                            {sourceWords(entry.source)}
                          </p>
                        </>
                      )}
                      {guess && editing !== entry.id ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-control bg-terracotta/8 py-3 pr-3 pl-4 text-[13px]">
                          <p className="flex-1 basis-40 leading-snug font-medium">
                            Still a guess. Is this right?
                          </p>
                          <button
                            type="button"
                            className={button}
                            disabled={busy}
                            aria-label={`Yes, ${entry.label} is right`}
                            onClick={() => void change(entry, entry.value)}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            className={buttonSecond}
                            aria-label={`${entry.label} is not quite right`}
                            onClick={() => setEditing(entry.id)}
                          >
                            Not quite
                          </button>
                          <button
                            type="button"
                            className={quiet}
                            disabled={busy}
                            aria-label={`Remove ${entry.label}`}
                            onClick={() => void remove(entry)}
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                          <Sure sureness={entry.sureness} />
                          {actions(entry)}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {noteRows.length > 0 && (
            <Section
              id="notes-heading"
              title="Things I have noted"
              label={`${noteRows.length} ${noteRows.length === 1 ? "note" : "notes"}`}
              note="I keep these as you said them. They do not change what I suggest yet."
            >
              <ul data-qa="profile-notes" className={rows}>
                {noteRows.map((note) => (
                  <li
                    key={note.id}
                    className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${row}`}
                  >
                    <p className="min-w-0 flex-1 font-serif text-[19px] leading-snug italic [overflow-wrap:anywhere]">
                      {note.text}
                    </p>
                    <button
                      type="button"
                      className={quiet}
                      disabled={busy}
                      aria-label={`Remove the note: ${note.text}`}
                      onClick={() => void removeNote(note.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div className="min-w-0">
          <form
            onSubmit={async (event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const text = draft.trim();
              if (text && (await tell(text, hard))) {
                setDraft("");
                setHard(false);
              }
            }}
            aria-labelledby="tell-heading"
            className={`grid gap-6 px-5 py-8 md:px-10 ${panel}`}
          >
            <div>
              <h2 id="tell-heading" className={cardTitle}>
                Tell me something new
              </h2>
              <p className="mt-2 text-[15px] text-muted">
                Say it however you like. I show you where it belongs before I
                save it.
              </p>
            </div>
            <div>
              <label htmlFor="tell" className={fieldLabel}>
                What should I remember?
              </label>
              <textarea
                id="tell"
                name="text"
                required
                rows={2}
                maxLength={300}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-describedby="tell-example"
                className={`${fieldLarge} mt-2 block w-full resize-none px-4 py-3 font-serif text-[19px] leading-snug italic`}
              />
              <p id="tell-example" className="mt-2.5 text-[13px] text-muted">
                For example: “I’m vegetarian”, “allergic to shellfish”, or “I
                get tired of museums after two hours”.
              </p>
              <p
                aria-live="polite"
                className="mt-3.5 inline-flex min-h-8 items-center rounded-full bg-tint px-3 text-[13px] text-ink/75 empty:hidden"
              >
                {filing &&
                  (filing.type === "entry" ? (
                    <>
                      I would file this under&nbsp;
                      <b className="font-medium text-ink">
                        {TOPIC_NAMES[filing.topic]}
                      </b>
                    </>
                  ) : (
                    "I would keep this as a note. It will not affect suggestions yet."
                  ))}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
                <button type="submit" className={buttonLarge} disabled={busy}>
                  Remember this
                </button>
                <label className="flex cursor-pointer items-center gap-2.5 text-[15px] pointer-coarse:min-h-11">
                  <input
                    type="checkbox"
                    checked={hard}
                    onChange={(event) => setHard(event.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden
                    className="relative h-[22px] w-[38px] rounded-full bg-tint shadow-[inset_0_0_0_1px_rgb(29_26_22/0.5)] transition-colors duration-150 peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-terracotta after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-card after:shadow-print after:transition-transform after:duration-150 peer-checked:after:translate-x-4"
                  />
                  Make it a rule I never break
                </label>
              </div>

              <details className="mt-7 border-t border-ink/12 pt-5">
                <summary className={`${quiet} cursor-pointer`}>
                  Or pick from what I understand
                </summary>
                <div className="mt-4 space-y-4">
                  {topics
                    .filter(
                      (info) =>
                        info.choices.length > 0 &&
                        !HABIT_TOPICS.includes(info.topic),
                    )
                    .map((info) => (
                      <fieldset key={info.topic} disabled={busy}>
                        <legend className={eyebrow}>{info.name}</legend>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {info.choices.map((choice) => (
                            <button
                              key={choice.value}
                              type="button"
                              className={chip}
                              aria-pressed={entries.some(
                                (entry) =>
                                  entry.topic === info.topic &&
                                  entry.value === choice.value,
                              )}
                              onClick={() =>
                                void tell(
                                  choice.label,
                                  info.kind === "hard_limit",
                                )
                              }
                            >
                              {choice.label}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                    ))}
                </div>
              </details>
            </div>
          </form>

          {/* With nothing to say it takes no room, and stays for screen readers. */}
          <div
            aria-live="polite"
            className={`${said || problem ? "mt-4 min-h-6 " : ""}font-sans text-[15px]`}
          >
            {said && <p data-qa="profile-said">{said}</p>}
            <p role="alert" className="text-stamp">
              {problem}
            </p>
          </div>

          {shaped && shaped.pairs.length > 0 && (
            <section
              data-qa="profile-shaped"
              aria-labelledby="shaped-heading"
              className="mt-7 grid gap-6 rounded-paper bg-ink px-5 py-8 text-paper md:px-10"
            >
              <div>
                <h2
                  id="shaped-heading"
                  className={`[overflow-wrap:anywhere] ${cardTitle}`}
                >
                  How this shaped {shaped.title}
                </h2>
                <p className="mt-2 text-[15px] text-paper/70">
                  Each line can be seen in that trip&rsquo;s plan.
                </p>
                <Link
                  href={`/trips/${shaped.tripId}`}
                  className="mt-5 inline-flex min-h-8 items-center text-[15px] font-medium underline decoration-paper/40 pointer-coarse:min-h-11 decoration-[1.5px] underline-offset-4 transition-colors duration-150 hover:decoration-paper"
                >
                  Open the trip
                </Link>
              </div>
              <ul>
                {shaped.pairs.map(({ memory, effect }) => (
                  <li
                    key={memory}
                    className="grid items-center gap-x-5 gap-y-2 border-b border-paper/15 py-[18px] first:pt-1"
                  >
                    <span className="font-serif text-[19px] leading-snug italic">
                      {memory}
                    </span>
                    <span className="text-[15px] text-paper/85">
                      <span className="mb-0.5 block text-[13px] text-paper/60">
                        So in this trip
                      </span>
                      {effect}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {trace && <TraceForm {...trace} />}

          <ForgetDialog
            className="mt-6"
            offered={entries.length > 0 || notes.length > 0}
            busy={busy}
            onForget={async () => void (await send("", { method: "DELETE" }))}
          />
        </div>
      </div>
    </div>
  );
}
