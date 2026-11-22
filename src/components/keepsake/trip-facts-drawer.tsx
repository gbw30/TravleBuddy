"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { shareNights } from "@/features/conversation/contracts";
import { PACES, type Pace } from "@/features/itinerary/contracts";
import type { TripFacts, TripFactsInput } from "@/features/trips/contracts";
import { callApi, changeTrip } from "@/lib/trip-api";
import type { DisplacedPick } from "@/use-cases/plan-snapshot";

import {
  DatesControl,
  fitNights,
  NightsControl,
  Stepper,
  type Dates,
} from "./answer-slip";
import { BudgetFields, PurposeField } from "./facts-fields";
import { nightsBetween, shortDayLabel } from "./format";
import { button, buttonSecond, chip, eyebrow, quiet } from "./styles";

// The trip facts drawer (F2): every fact's control in one side panel, saved
// together. Only what changed is sent, and picks the change takes off their
// day are named before the save (option A, developer 2026-11-20).

const CLOSE_MS = 150;

/** The drawer's working copy of the facts. */
export type Draft = {
  dates: Dates;
  /**
   * Each city's nights as opened or as last set by hand, when the trip has a
   * length and they matter. New dates fit them to the new length (nightsAt).
   */
  nights: number[] | null;
  /** Set when the traveller moved the nights by hand. */
  nightsMoved: boolean;
  /** Who, the budget and the purpose, as edited here. */
  edits: Partial<TripFacts>;
  pace: Pace | null;
};

/** The trip's nights by its facts: the dates, else its length, else every city's set nights. */
function tripNights(facts: TripFacts): number | null {
  if (facts.startDate && facts.endDate) {
    return nightsBetween(facts.startDate, facts.endDate);
  }
  if (facts.lengthNights) return facts.lengthNights;
  const set = facts.cities.map((entry) => entry.nights);
  return set.length > 0 && set.every((nights) => nights !== null)
    ? set.reduce<number>((sum, nights) => sum + (nights ?? 0), 0)
    : null;
}

export function openDraft(facts: TripFacts, pace: Pace | null): Draft {
  const total = tripNights(facts);
  const set = facts.cities.map((entry) => entry.nights);
  // One city with no nights of its own follows the dates.
  const shared =
    total && (set.length > 1 || set[0] != null)
      ? shareNights(set, total)
      : null;
  return {
    dates: {
      start: facts.startDate,
      end: facts.endDate,
      choosing: "start",
      problem: null,
    },
    nights: shared,
    nightsMoved: false,
    edits: {},
    pace,
  };
}

/**
 * The nights at the draft's dates: the nights as set, fitted to the dates'
 * length, the last cities taking the change. Always from the nights as set,
 * so dates that only move, by whatever clicks, keep them. `fits` is false
 * when the trip is now shorter than its cities.
 */
export function nightsAt(draft: Draft): {
  nights: number[] | null;
  fits: boolean;
} {
  const { start, end } = draft.dates;
  if (!draft.nights || !start || !end) {
    return { nights: draft.nights, fits: true };
  }
  const fitted = fitNights(draft.nights, nightsBetween(start, end));
  return { nights: fitted ?? draft.nights, fits: fitted !== null };
}

/**
 * What Save changes sends: only the facts whose value changed, and the pace
 * when it changed. `ready` is false while the dates are half picked, or too
 * few for a night in each city.
 */
export function draftChange(
  initial: TripFacts,
  pace: Pace | null,
  draft: Draft,
): { facts: TripFactsInput; pace: Pace | null; ready: boolean } {
  const facts: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(draft.edits)) {
    if (initial[key as keyof TripFacts] !== value) facts[key] = value;
  }
  const { start, end } = draft.dates;
  if (
    start &&
    end &&
    (start !== initial.startDate || end !== initial.endDate)
  ) {
    // Both ends, so the "ends before it starts" rule is checked.
    facts.startDate = start;
    facts.endDate = end;
  }
  const { nights, fits } = nightsAt(draft);
  // Nights the trip never had are sent only when the traveller set them.
  const had = initial.cities.some((entry) => entry.nights !== null);
  if (
    nights &&
    (draft.nightsMoved || had) &&
    nights.some((count, index) => count !== initial.cities[index]?.nights)
  ) {
    facts.cities = initial.cities.map((entry, index) => ({
      ...entry,
      nights: nights[index],
    }));
  }
  return {
    facts: facts as TripFactsInput,
    pace: draft.pace !== pace ? draft.pace : null,
    ready: Boolean(start) === Boolean(end) && fits,
  };
}

/** The part of a change that can move the days: the dates, the nights and the pace. */
export function layoutChange(change: ReturnType<typeof draftChange>) {
  const { startDate, endDate, cities } = change.facts;
  const facts = Object.fromEntries(
    Object.entries({ startDate, endDate, cities }).filter(
      ([, value]) => value !== undefined,
    ),
  );
  if (Object.keys(facts).length === 0 && !change.pace) return null;
  return { facts, ...(change.pace ? { pace: change.pace } : {}) };
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-3 border-t border-ink/12 py-5 first:border-t-0">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="flex items-baseline justify-between gap-3">
        <span className={eyebrow}>{title}</span>
        {aside && <span className="font-mono text-[12px]">{aside}</span>}
      </p>
      {children}
    </fieldset>
  );
}

const people = (one: string, many: string) => (value: number | null) => ({
  less: `One ${one} fewer`,
  more: `One ${one} more`,
  unit: value === null ? `${many}, not set` : value === 1 ? one : many,
});

/** "Trip facts" beside the trip's title, and the side panel it opens. */
export function TripFactsDrawer({
  tripId,
  revision,
  facts: initial,
  pace,
  month,
}: {
  tripId: string;
  revision: number;
  facts: TripFacts;
  /** The pace the plan's days go by, when there is a plan. */
  pace: Pace | null;
  /** The month the calendar opens on when the trip has no dates. */
  month: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    key: string;
    displaced: DisplacedPick[] | null;
  } | null>(null);

  const open = draft !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  const change = draft && draftChange(initial, pace, draft);
  const layout = change && layoutChange(change);
  const layoutKey = layout ? JSON.stringify(layout) : null;
  const changed =
    change !== null &&
    (Object.keys(change.facts).length > 0 || change.pace !== null);

  // The picks the change would take off their day, asked for once the
  // traveller pauses. An older answer never replaces a newer one.
  useEffect(() => {
    if (!layoutKey) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await callApi<{ displaced: DisplacedPick[] }>(
        `/api/v1/trips/${tripId}/plan/displaced`,
        { method: "POST", body: JSON.parse(layoutKey) },
      );
      if (current) {
        setPreview({
          key: layoutKey,
          displaced: result.ok ? result.data.displaced : null,
        });
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [layoutKey, tripId]);

  function close() {
    const dialog = ref.current;
    if (!dialog || dialog.dataset.closing) return;
    dialog.dataset.closing = "true";
    setTimeout(() => {
      delete dialog.dataset.closing;
      dialog.close();
    }, CLOSE_MS);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!change || !changed || !change.ready) return;
    setSaving(true);
    setProblem(null);
    const result = await changeTrip(
      tripId,
      revision,
      "PUT",
      {
        ...(Object.keys(change.facts).length > 0 && { facts: change.facts }),
        ...(change.pace && { style: { pace: [change.pace] } }),
        drawer: true,
      },
      "/brief",
    );
    setSaving(false);
    if (result.ok) close();
    else setProblem(result.message);
    router.refresh();
  }

  const update = (next: (draft: Draft) => Draft) =>
    setDraft((current) => current && next(current));
  const facts = draft ? { ...initial, ...draft.edits } : initial;
  const set = (edit: Partial<TripFacts>) =>
    update((current) => ({ ...current, edits: { ...current.edits, ...edit } }));
  const names = initial.cities.map((entry) => entry.city.name);
  const checking = layoutKey !== null && preview?.key !== layoutKey;
  const displaced = layoutKey && !checking ? preview?.displaced : [];
  const { start, end } = draft?.dates ?? { start: null, end: null };
  const shared = draft ? nightsAt(draft) : { nights: null, fits: true };

  return (
    <>
      <button
        type="button"
        className={quiet}
        aria-haspopup="dialog"
        onClick={() => {
          setProblem(null);
          setDraft(openDraft(initial, pace));
        }}
      >
        Trip facts
      </button>
      <dialog
        ref={ref}
        aria-labelledby="trip-facts-title"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => setDraft(null)}
        className="trip-drawer my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-full overflow-y-auto overscroll-contain bg-paper text-ink shadow-2xl sm:max-w-[460px]"
      >
        {draft && (
          <form onSubmit={save} className="flex min-h-full flex-col">
            <header className="sticky top-0 z-[1] flex items-center justify-between gap-4 border-b border-ink/12 bg-paper px-5 py-4">
              <h2
                id="trip-facts-title"
                className="font-serif text-[26px] leading-tight tracking-[-0.01em]"
              >
                Trip facts
              </h2>
              <button type="button" className={quiet} onClick={close}>
                Close
              </button>
            </header>

            <div className="flex-1 px-5">
              {names.length > 1 && (
                <Section
                  title="Nights in each city"
                  aside={
                    shared.nights
                      ? `${shared.nights.reduce((a, b) => a + b, 0)} nights`
                      : undefined
                  }
                >
                  {!shared.fits && (
                    <p role="alert" className="text-[14px] text-stamp">
                      Those dates leave fewer nights than cities. Each city
                      needs a night.
                    </p>
                  )}
                  {shared.nights ? (
                    <NightsControl
                      names={names}
                      startDate={start}
                      nights={shared.nights}
                      onNights={(nights) =>
                        update((current) => ({
                          ...current,
                          nights,
                          nightsMoved: true,
                        }))
                      }
                    />
                  ) : (
                    <p className="text-[14px] text-muted">
                      Set the dates first, then share the nights.
                    </p>
                  )}
                </Section>
              )}

              <Section
                title="Dates"
                aside={
                  start && end
                    ? `${shortDayLabel(start)} – ${shortDayLabel(end)}`
                    : undefined
                }
              >
                <DatesControl
                  month={start?.slice(0, 7) ?? month}
                  dates={draft.dates}
                  onDates={(dates) =>
                    update((current) => ({ ...current, dates }))
                  }
                />
              </Section>

              <Section title="Who is travelling">
                <div className="flex flex-wrap gap-x-6 gap-y-3 text-[13.5px]">
                  <Stepper
                    name="Adults"
                    value={facts.adults}
                    canLess={(facts.adults ?? 0) > 1}
                    canMore={(facts.adults ?? 0) < 20}
                    onLess={() => set({ adults: (facts.adults ?? 2) - 1 })}
                    onMore={() => set({ adults: (facts.adults ?? 0) + 1 })}
                    words={people("adult", "adults")(facts.adults)}
                  />
                  <Stepper
                    name="Children"
                    value={facts.children}
                    canLess={(facts.children ?? 0) > 0}
                    canMore={(facts.children ?? 0) < 20}
                    onLess={() => set({ children: (facts.children ?? 1) - 1 })}
                    onMore={() => set({ children: (facts.children ?? 0) + 1 })}
                    words={people("child", "children")(facts.children)}
                  />
                </div>
              </Section>

              <Section title="Budget">
                <BudgetFields facts={facts} set={set} />
              </Section>

              <Section title="Pace of the days">
                <p className="flex flex-wrap gap-2">
                  {PACES.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={draft.pace === choice}
                      className={chip}
                      onClick={() =>
                        update((current) => ({ ...current, pace: choice }))
                      }
                    >
                      {choice[0].toUpperCase() + choice.slice(1)}
                    </button>
                  ))}
                </p>
              </Section>

              <Section title="What the trip is for">
                <PurposeField facts={facts} set={set} />
              </Section>
            </div>

            <footer className="sticky bottom-0 grid gap-3 border-t border-ink/12 bg-paper px-5 py-4">
              {changed && (
                <div
                  role="status"
                  className="grid gap-1 rounded-[6px] bg-tint px-3.5 py-3 text-[14px]"
                >
                  <p className={eyebrow}>What this changes</p>
                  {!layout ? (
                    <p>Your days stay as they are.</p>
                  ) : checking ? (
                    <p>Checking your days…</p>
                  ) : displaced === null || displaced === undefined ? (
                    <p>
                      I could not check your days just now. A pick that no
                      longer fits its day goes back to Saved for later when you
                      save.
                    </p>
                  ) : displaced.length === 0 ? (
                    <p>Every pick keeps its day.</p>
                  ) : (
                    <ul className="grid gap-1">
                      {displaced.map((item) => (
                        <li key={item.slotId}>
                          Your pick for {shortDayLabel(item.date)}, {item.name},
                          goes back to Saved for later. {item.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className={button}
                  // Not before the picks the change displaces are named.
                  disabled={saving || !changed || !change?.ready || checking}
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
                <button type="button" className={buttonSecond} onClick={close}>
                  Cancel
                </button>
              </div>
              <p role="alert" className="font-sans text-[14px] text-stamp">
                {problem}
              </p>
            </footer>
          </form>
        )}
      </dialog>
    </>
  );
}
