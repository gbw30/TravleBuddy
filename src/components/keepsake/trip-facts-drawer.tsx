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
import {
  extraNightWords,
  nightsOf,
  PACES,
  nightsToSave,
  type Pace,
} from "@/features/itinerary/contracts";
import type {
  CommitmentDto,
  TripFacts,
  TripFactsInput,
} from "@/features/trips/contracts";
import { callApi, changeTrip, failureWords } from "@/lib/trip-api";
import type { DisplacedPick } from "@/use-cases/plan-snapshot";

import {
  DatesControl,
  fitNights,
  nightsAs,
  NightsControl,
  Stepper,
  type Dates,
} from "./answer-slip";
import { DateLineStamp } from "./date-line-stamp";
import { BudgetFields, PurposeField, Sheet } from "./facts-fields";
import { dateRange, nightsBetween, shortDayLabel } from "./format";
import { button, buttonSecond, cardTitle, chip, quiet } from "./styles";
import { nightWords } from "./trip-papers";

// The trip facts drawer (F2): every fact's control in one side panel, saved
// together. Only what changed is sent, and picks the change takes off their
// day are named before the save (option A, developer 2026-11-20).

const CLOSE_MS = 150;

/**
 * What the traveller has set in the drawer, and nothing else: every fact not
 * set here is read from the trip as it is now, so a save sends only edits
 * (findings 2 and 3), even after the trip changed underneath.
 */
export type Draft = {
  /** The dates as picked here; null until the calendar is used. */
  dates: Dates | null;
  /** Each city's nights as moved here by hand; null until moved. */
  nights: number[] | null;
  /** Who, the budget and the purpose, as edited here. */
  edits: Partial<TripFacts>;
  /** The pace chosen here; null until chosen. */
  pace: Pace | null;
};

export const newDraft = (): Draft => ({
  dates: null,
  nights: null,
  edits: {},
  pace: null,
});

/** The trip's nights by the calendar: its dates, else its length, else every city's set nights. */
function calendarNights(facts: TripFacts): number | null {
  if (facts.startDate && facts.endDate) {
    return nightsBetween(facts.startDate, facts.endDate);
  }
  if (facts.lengthNights) return facts.lengthNights;
  const set = facts.cities.map((entry) => entry.nights);
  return set.length > 0 && set.every((nights) => nights !== null)
    ? set.reduce<number>((sum, nights) => sum + (nights ?? 0), 0)
    : null;
}

/** The dates the drawer shows: as picked here, else the trip's. */
export function shownDates(initial: TripFacts, draft: Draft): Dates {
  return (
    draft.dates ?? {
      start: initial.startDate,
      end: initial.endDate,
      choosing: "start",
      problem: null,
    }
  );
}

/**
 * The nights the drawer shows, and whether a save sends them. They are sent
 * only when the traveller moved them by hand, or changed the trip's length
 * here and every city had its nights: then they are fitted to the new length,
 * the last cities taking the change, always from the nights as set, so dates
 * that only move keep them. Otherwise they show as stored, with unset nights
 * as the dates would share them. `fits` is false when the trip is now
 * shorter than its cities.
 *
 * These are the nights as the trip's facts keep them, worked out from the
 * calendar's. Where a flight back over the date line repeats one, the drawer
 * shows those slept (`sleptAt`), and what it saves reads back as just those.
 */
export function nightsAt(
  initial: TripFacts,
  draft: Draft,
  commitments: CommitmentDto[] = [],
): { nights: number[] | null; fits: boolean; send: boolean } {
  const { start, end } = shownDates(initial, draft);
  const at = { ...initial, startDate: start, endDate: end };
  const saved = initial.cities.map((entry) => entry.nights);
  const set = saved.every((nights) => nights !== null);
  const now = nightsOf(initial, commitments);
  const stored = set ? now.shared : saved;
  const hand = draft.nights?.length === stored.length ? draft.nights : null;
  const before = calendarNights({
    ...initial,
    cities: initial.cities.map(({ city }, index) => ({
      city,
      nights: stored[index],
    })),
  });
  const total = start && end ? nightsBetween(start, end) : before;
  const resized = draft.dates !== null && total !== null && total !== before;
  const fits = !resized || (total ?? 0) >= stored.length;
  // Nights saved as slept don't fill other dates: the flight is off them.
  const moved = start !== initial.startDate || end !== initial.endDate;
  const unfit =
    moved && Boolean(start && end) && stored.some((n, i) => n !== saved[i]);
  if (hand || ((resized || unfit) && set)) {
    const base = hand ?? (stored as number[]);
    const kept =
      total === null
        ? base
        : ((hand && nightsToSave(at, commitments, hand, true)) ??
          fitted(at, commitments, base, total));
    if (!kept) return { nights: base, fits: false, send: false };
    const had = moved ? saved : now.saved;
    const send = kept.some((count, index) => count !== had[index]);
    return { nights: kept, fits: true, send };
  }
  if (set) return { nights: now.saved as number[], fits, send: false };
  // A flight back over the date line says which nights come before it.
  const flown = nightsOf(at, commitments);
  // One city with no nights of its own follows the dates.
  const shared = flown.twice.length
    ? (flown.saved as number[])
    : total && (stored.length > 1 || stored[0] !== null)
      ? shareNights(stored, total)
      : null;
  return { nights: shared, fits, send: false };
}

/** The calendar's nights fitted to a new length, as the facts keep them. */
function fitted(
  facts: TripFacts,
  commitments: CommitmentDto[],
  nights: number[],
  total: number,
): number[] | null {
  const fit = fitNights(nights, total);
  return fit && nightsToSave(facts, commitments, fit, true);
}

/** The nights slept, as the drawer shows them: with the dates and the nights set here. */
export function sleptAt(
  initial: TripFacts,
  draft: Draft,
  commitments: CommitmentDto[],
) {
  const { start, end } = shownDates(initial, draft);
  const at = { ...initial, startDate: start, endDate: end };
  const { nights } = nightsAt(initial, draft, commitments);
  return nights ? nightsAs(at, commitments, nights) : nightsOf(at, commitments);
}

/**
 * What Save changes sends: only the facts the traveller changed here whose
 * value differs from the trip's now, and the pace when it changed. `ready`
 * is false while the dates are half picked, or too few for a night in each
 * city.
 */
export function draftChange(
  initial: TripFacts,
  pace: Pace | null,
  draft: Draft,
  commitments: CommitmentDto[] = [],
): { facts: TripFactsInput; pace: Pace | null; ready: boolean } {
  const facts: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(draft.edits)) {
    if (initial[key as keyof TripFacts] !== value) facts[key] = value;
  }
  const { start, end } = shownDates(initial, draft);
  if (
    draft.dates &&
    start &&
    end &&
    (start !== initial.startDate || end !== initial.endDate)
  ) {
    // Both ends, so the "ends before it starts" rule is checked.
    facts.startDate = start;
    facts.endDate = end;
  }
  const shared = nightsAt(initial, draft, commitments);
  if (shared.send && shared.nights) {
    const nights = shared.nights;
    facts.cities = initial.cities.map((entry, index) => ({
      ...entry,
      nights: nights[index],
    }));
  }
  return {
    facts: facts as TripFactsInput,
    pace: draft.pace !== null && draft.pace !== pace ? draft.pace : null,
    ready: (!draft.dates || Boolean(start) === Boolean(end)) && shared.fits,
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
  stamp,
  answered = true,
  children,
}: {
  title: string;
  aside?: string;
  /** Beside the aside: why its count is higher than the dates say. */
  stamp?: ReactNode;
  answered?: boolean;
  children: ReactNode;
}) {
  return (
    <Sheet answered={answered} className="mt-4 px-[18px] pt-4 pb-[18px]">
      <fieldset className="grid min-w-0 gap-3">
        <legend className="sr-only">{title}</legend>
        <div className="relative flex items-center gap-2">
          <p
            aria-hidden
            className="flex min-w-0 flex-1 items-baseline justify-between gap-3 font-sans text-sm"
          >
            <span className="font-headline text-[20px] leading-[1.1] tracking-serif">
              {title}
            </span>
            {aside && <span className="text-right">{aside}</span>}
          </p>
          {stamp}
        </div>
        {children}
      </fieldset>
    </Sheet>
  );
}

/** Each pick a change displaces. Long lists scroll, so the buttons below stay. */
export function DisplacedList({ displaced }: { displaced: DisplacedPick[] }) {
  return (
    <div
      role="group"
      aria-label="What this changes"
      tabIndex={0}
      className="max-h-[30dvh] overflow-y-auto overscroll-contain [@media(height<34rem)]:max-h-[18dvh]"
    >
      <ul className="grid gap-1">
        {displaced.map((item) => (
          <li key={item.slotId}>{displacedWords(item)}</li>
        ))}
      </ul>
    </div>
  );
}

/** The foot of the drawer: what the change does, then Save and Cancel. */
export function DrawerFoot({
  changes,
  saving,
  blocked,
  problem,
  onCancel,
}: {
  /** What this changes; nothing while nothing is changed. */
  changes: ReactNode;
  saving: boolean;
  blocked: boolean;
  problem: string | null;
  onCancel: () => void;
}) {
  return (
    <footer className="grid gap-3 border-t border-ink/12 bg-page px-5 py-4">
      {changes && (
        <div
          role="status"
          className="grid gap-1 rounded-paper bg-sky px-3.5 py-3 text-[15px]"
        >
          <p className="font-sans text-[13px] font-semibold">
            What this changes
          </p>
          {changes}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={button} disabled={saving || blocked}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button type="button" className={buttonSecond} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p role="alert" className="font-sans text-[15px] text-stamp">
        {problem}
      </p>
    </footer>
  );
}

/**
 * What a change that moves no pick says. The day numbers stay; the first
 * day's date moving moves them all. With nothing picked, no pick is named.
 */
export const keptWords = (picked: boolean, datesMove: boolean) =>
  !picked
    ? datesMove
      ? "The days fall on the new dates."
      : "Your days stay as they are."
    : datesMove
      ? "Every pick keeps its day of the trip. The days fall on the new dates."
      : "Every pick keeps its day.";

/** What happens to one displaced place. A build may have chosen it, so it is not called the traveller's pick. */
export const displacedWords = (item: DisplacedPick) =>
  `${item.name}, on ${item.date ? shortDayLabel(item.date) : `day ${item.day}`}, ${
    item.stays === null
      ? "goes back to Saved for later."
      : `comes off that day and stays chosen for day ${item.stays}.`
  } ${item.reason}`;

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
  commitments = [],
  pace,
  picked,
  month,
}: {
  tripId: string;
  revision: number;
  facts: TripFacts;
  /** What is decided: a flight back over the date line repeats a night. */
  commitments?: CommitmentDto[];
  /** The pace the plan's days go by, when there is a plan. */
  pace: Pace | null;
  /** Whether any day holds a pick. */
  picked: boolean;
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
    /** Why the check failed, when the traveller can do something about it. */
    problem: string | null;
  } | null>(null);
  /** Asked again after a failed check or a refused save. */
  const [attempt, setAttempt] = useState(0);

  const open = draft !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  const change = draft && draftChange(initial, pace, draft, commitments);
  const layout = change && layoutChange(change);
  const layoutKey = layout ? JSON.stringify(layout) : null;
  const changed =
    change !== null &&
    (Object.keys(change.facts).length > 0 || change.pace !== null);
  // A new revision of the trip, or another try, asks again: the plan may
  // have changed since the last answer.
  const checkKey = layoutKey && `${revision}|${attempt}|${layoutKey}`;

  // The picks the change would take off their day, asked for once the
  // traveller pauses. An older answer never replaces a newer one.
  useEffect(() => {
    if (!checkKey || !layoutKey) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await callApi<{ displaced: DisplacedPick[] }>(
        `/api/v1/trips/${tripId}/plan/displaced`,
        { method: "POST", body: JSON.parse(layoutKey) },
      );
      if (current) {
        setPreview({
          key: checkKey,
          displaced: result.ok ? result.data.displaced : null,
          problem: result.ok ? null : failureWords(result, null),
        });
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [checkKey, layoutKey, tripId]);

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
    if (!change || !changed || !change.ready || !named) return;
    setSaving(true);
    setProblem(null);
    const result = await changeTrip(
      tripId,
      revision,
      "PUT",
      {
        ...(Object.keys(change.facts).length > 0 && { facts: change.facts }),
        ...(change.pace && { style: { pace: [change.pace] } }),
        // The server refuses the save if it would move other picks (finding 1).
        named,
      },
      "/brief",
    );
    setSaving(false);
    if (result.ok) close();
    else {
      setProblem(result.message);
      // Check the days again: the plan may have changed since.
      setAttempt((count) => count + 1);
    }
    router.refresh();
  }

  const update = (next: (draft: Draft) => Draft) =>
    setDraft((current) => current && next(current));
  const facts = draft ? { ...initial, ...draft.edits } : initial;
  const set = (edit: Partial<TripFacts>) =>
    update((current) => ({ ...current, edits: { ...current.edits, ...edit } }));
  const names = initial.cities.map((entry) => entry.city.name);
  const checking = checkKey !== null && preview?.key !== checkKey;
  // Not checked (a refused request, the network, too many requests): the
  // picks cannot be named, so nothing is saved until a check succeeds.
  const failed = checkKey !== null && !checking && !preview?.displaced;
  const displaced = checkKey ? (checking ? null : preview?.displaced) : [];
  const named = displaced?.map(({ slotId, placeId }) => ({ slotId, placeId }));
  const dates = draft ? shownDates(initial, draft) : null;
  const { start, end } = dates ?? { start: null, end: null };
  const shared = draft
    ? nightsAt(initial, draft, commitments)
    : { nights: null, fits: true, send: false };
  const slept = draft && sleptAt(initial, draft, commitments);
  const extraNight = slept && extraNightWords(slept);
  const sleptNights =
    shared.nights &&
    nightWords(
      (slept?.cities ?? shared.nights).reduce<number>(
        (sum, nights) => sum + (nights ?? 0),
        0,
      ),
    );

  return (
    <>
      <button
        type="button"
        className={buttonSecond}
        aria-haspopup="dialog"
        onClick={() => {
          setProblem(null);
          setDraft(newDraft());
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
        className="trip-drawer my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-full overflow-y-auto bg-page text-ink shadow-lift sm:max-w-[460px] [&_.font-mono]:font-sans [&_.font-mono]:tracking-normal"
      >
        {draft && (
          <form onSubmit={save} className="flex h-full flex-col">
            <header className="flex items-center justify-between gap-4 border-b border-ink/12 bg-page px-5 py-4">
              <h2 id="trip-facts-title" className={cardTitle}>
                Trip facts
              </h2>
              <button type="button" className={quiet} onClick={close}>
                Close
              </button>
            </header>

            {/* It scrolls between the two, so neither covers what takes focus.
                In a window too low for all three, the drawer itself scrolls. */}
            <div className="min-h-[160px] flex-1 overflow-y-auto overscroll-contain px-5 pb-[18px]">
              {names.length > 1 && (
                <Section
                  title="Nights in each city"
                  aside={sleptNights || undefined}
                  stamp={
                    extraNight && (
                      <DateLineStamp {...extraNight} slip="right-0" />
                    )
                  }
                >
                  {!shared.fits && (
                    <p role="alert" className="text-[15px] text-stamp">
                      Those dates leave fewer nights than cities. Each city
                      needs a night.
                    </p>
                  )}
                  {shared.nights ? (
                    <NightsControl
                      names={names}
                      startDate={start}
                      nights={shared.nights}
                      slept={slept ?? undefined}
                      read={(nights) =>
                        sleptAt(initial, { ...draft!, nights }, commitments)
                      }
                      onNights={(nights) =>
                        update((current) => ({ ...current, nights }))
                      }
                    />
                  ) : (
                    <p className="text-[15px] text-muted">
                      Set the dates first, then share the nights.
                    </p>
                  )}
                </Section>
              )}

              <Section
                title="Dates"
                aside={
                  start && end
                    ? `${dateRange(start, end)}, ${nightWords(slept?.twice.length ? slept.total! : nightsBetween(start, end))}`
                    : undefined
                }
                answered={Boolean(start)}
              >
                <DatesControl
                  month={start?.slice(0, 7) ?? month}
                  dates={dates!}
                  onDates={(dates) =>
                    update((current) => ({ ...current, dates }))
                  }
                  nights={slept?.twice.length ? slept.total : null}
                  saysRange={false}
                />
              </Section>

              <Section
                title="Who is travelling"
                answered={Boolean(facts.adults)}
              >
                <div className="flex flex-wrap gap-x-6 gap-y-3 text-[13px]">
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

              <Section
                title="Budget"
                answered={Boolean(facts.budgetAmount)}
                aside={facts.budgetAmount ? undefined : "Still open"}
              >
                <BudgetFields facts={facts} set={set} />
              </Section>

              <Section
                title="Pace of the days"
                answered={(draft.pace ?? pace) !== null}
              >
                <p className="flex flex-wrap gap-2">
                  {PACES.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={(draft.pace ?? pace) === choice}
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

              <Section
                title="What the trip is for"
                answered={Boolean(facts.purpose)}
                aside={facts.purpose ? undefined : "Still open"}
              >
                <PurposeField facts={facts} set={set} />
              </Section>
            </div>

            <DrawerFoot
              changes={
                !changed ? null : !layout ? (
                  <p>Your days stay as they are.</p>
                ) : checking ? (
                  <p>Checking your days…</p>
                ) : failed || !displaced ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p>
                      {preview?.problem ??
                        "I could not check your days just now, so this cannot be saved yet."}
                    </p>
                    <button
                      type="button"
                      className={quiet}
                      onClick={() => setAttempt((count) => count + 1)}
                    >
                      Check again
                    </button>
                  </div>
                ) : displaced.length === 0 ? (
                  <p>
                    {keptWords(
                      picked,
                      Boolean(
                        change?.facts.startDate &&
                        change.facts.startDate !== initial.startDate,
                      ),
                    )}
                  </p>
                ) : (
                  <DisplacedList displaced={displaced} />
                )
              }
              saving={saving}
              // Not before the picks the change displaces are named.
              blocked={!changed || !change?.ready || checking || failed}
              problem={problem}
              onCancel={close}
            />
          </form>
        )}
      </dialog>
    </>
  );
}
