"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { flushSync } from "react-dom";

import {
  buildRest,
  changedSlots,
  currentProposal,
  initialState,
  moveItem,
  offeredCount,
  pickCard,
  placeFromShelf,
  removeItem,
  saveForLater,
  setActiveSlot,
  showOthers,
  undo,
} from "@/features/prototype/planning-state";
import { read, subscribe, write } from "@/features/prototype/session-store";
import type {
  Entry,
  PlanningState,
  SamplePlace,
  SampleTrip,
} from "@/features/prototype/types";

import { AgentMessage } from "./agent-message";
import { CloserLook } from "./closer-look";
import { CommitmentsPanel } from "./commitments-panel";
import { DayStamp } from "./day-stamp";
import { DiscardReasons } from "./discard-reasons";
import { ItineraryRow } from "./itinerary-row";
import { MoveMenu } from "./move-menu";
import { PhotoCredits } from "./photo-credit";
import { Postcard } from "./postcard";
import { RowTools } from "./row-tools";
import { Shelf } from "./shelf";
import {
  cardTitle,
  chip,
  eyebrow,
  quiet,
  sectionTitle,
  stampLabel,
} from "./styles";
import { TicketStub } from "./ticket-stub";
import { placeKind } from "./types";

export type WorkspaceOptions = {
  photos: boolean;
  closerLook: "enlarged" | "overlay";
  phoneItinerary: "sheet" | "tab";
  built: boolean;
};

// Sample of a place the Quick plan build "could not fit" (PRD 11.4).
const SHELVED_BY_BUILD = "sasanoyuki";

type ViewTransitionDocument = Document & {
  startViewTransition(update: () => void): { finished: Promise<void> };
};

function parse(raw: string | null, trip: SampleTrip): PlanningState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PlanningState;
    return Array.isArray(value.entries) &&
      value.entries.length === trip.slots.length
      ? value
      : null;
  } catch {
    return null;
  }
}

export function PrototypeWorkspace({
  trip,
  options,
}: {
  trip: SampleTrip;
  options: WorkspaceOptions;
}) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const base = useMemo(() => {
    const start = initialState(trip);
    if (!options.built) return start;
    const built = buildRest(trip, start);
    // A freshly built trip is the starting point: nothing to undo yet.
    return {
      ...(trip.places[SHELVED_BY_BUILD]
        ? saveForLater(built, SHELVED_BY_BUILD)
        : built),
      past: [],
    };
  }, [trip, options.built]);
  const state = useMemo(() => parse(raw, trip) ?? base, [raw, trip, base]);

  const [transit, setTransit] = useState<{
    placeId: string;
    slotId: string;
  } | null>(null);
  const [looking, setLooking] = useState<SamplePlace | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [typed, setTyped] = useState<string[]>([]);
  const [pace, setPace] = useState("Relaxed");
  // The slot the last pick went into: its day stays open.
  const [landed, setLanded] = useState<string | null>(null);
  const [restarts, setRestarts] = useState(0);
  const [phoneView, setPhoneView] = useState<"plan" | "itinerary">("plan");
  // The itinerary as it was when last looked at on a phone.
  const [seen, setSeen] = useState<Entry[] | null>(null);

  const update = (next: PlanningState) => {
    if (next !== state) write(JSON.stringify(next));
  };

  const proposal = currentProposal(trip, state);
  const activeSlot = trip.slots.find((s) => s.id === state.activeSlotId);
  const agentLine = activeSlot
    ? (trip.agentLines[activeSlot.id] ??
      `For ${activeSlot.label.toLowerCase()} on Day ${activeSlot.day} at ${activeSlot.start}, here is what else would fit.`)
    : "Every slot is filled. Move anything you like.";
  const openSlots = trip.slots
    .filter(
      (slot) =>
        state.entries.find((e) => e.slotId === slot.id)?.type === "open",
    )
    .map((slot) => ({
      value: slot.id,
      label: `Day ${slot.day} · ${slot.start} ${slot.label}`,
    }));
  const itineraryOpen = phoneView === "itinerary";
  const changes = itineraryOpen
    ? 0
    : changedSlots(state.entries, seen ?? base.entries);
  const offered = offeredCount(trip, state);
  // Bookings and time to wander are not slots to choose.
  const slots = state.entries.filter(
    (e) => e.type === "open" || (e.type === "item" && !e.locked),
  );
  const chosen = slots.filter((e) => e.type === "item").length;
  const credits = options.photos
    ? [...proposal, ...state.shelf.map((id) => trip.places[id])].flatMap(
        (place) => place.photoCredit ?? [],
      )
    : [];

  function pick(placeId: string) {
    const slotId = state.activeSlotId;
    if (!slotId) return;
    const next = pickCard(trip, state, placeId);
    setHeard(null);
    setLanded(slotId);
    if (!("startViewTransition" in document)) {
      update(next);
      return;
    }
    // Name the card before the browser captures the "before" picture, so it
    // can animate from the card to the itinerary row that takes the same name.
    flushSync(() => setTransit({ placeId, slotId }));
    (document as ViewTransitionDocument)
      .startViewTransition(() => flushSync(() => update(next)))
      .finished.finally(() => setTransit(null));
  }

  function say(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem(
      "message",
    ) as HTMLInputElement;
    if (!input.value.trim()) return;
    setTyped((list) => [...list, input.value.trim()]);
    input.value = "";
  }

  function showPhoneView(view: "plan" | "itinerary") {
    setPhoneView(view);
    setSeen(state.entries);
  }

  function restart() {
    write(null);
    setTyped([]);
    setHeard(null);
    setPace("Relaxed");
    setLanded(null);
    setDiscarding(false);
    setSeen(null);
    setRestarts((count) => count + 1);
  }

  const sheetBody = (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`hidden lg:block ${cardTitle}`}>Itinerary</h2>
        <button
          type="button"
          className={quiet}
          disabled={state.past.length === 0}
          onClick={() => update(undo(state))}
        >
          Undo
        </button>
      </div>
      <div className="mt-2.5 mb-3 grid gap-[7px] font-sans text-[13px] text-muted">
        <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
          <span>
            {chosen} of {slots.length} slots chosen
          </span>
          {openSlots.length > 0 && (
            <button
              type="button"
              className={quiet}
              onClick={() => update(buildRest(trip, state))}
            >
              Build the rest for me
            </button>
          )}
        </div>
        <span
          aria-hidden
          className="block h-[3px] overflow-hidden rounded-full bg-ink/12"
        >
          <i
            className="block h-full bg-ink"
            style={{ width: `${(chosen / slots.length) * 100}%` }}
          />
        </span>
      </div>
      <SampleItinerary
        trip={trip}
        state={state}
        transit={transit}
        landed={landed}
        onActivate={(slotId) => {
          update(setActiveSlot(state, slotId));
          showPhoneView("plan");
        }}
        onMove={(from, to) => update(moveItem(trip, state, from, to))}
        onRemove={(slotId) => update(removeItem(state, slotId))}
        onLook={(placeId) => setLooking(trip.places[placeId])}
      />
    </>
  );

  return (
    <div
      data-qa="prototype-workspace"
      data-ready={ready}
      className={options.phoneItinerary === "sheet" ? "pb-20 lg:pb-0" : ""}
    >
      {/* The trip's name is small: the question below is the headline. */}
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 pt-6 md:pt-10">
        <div>
          <h1 className={cardTitle}>{trip.title}</h1>
          <p className={eyebrow}>
            Planning · {trip.days[0].date} to {trip.days.at(-1)!.date} · 1
            traveller
          </p>
        </div>
        <button type="button" className={quiet} onClick={restart}>
          Start the sample again
        </button>
      </header>

      <section
        aria-label="The plan"
        className="keepsake-desk -mx-3 mt-5 rounded-panel px-4 pt-6 pb-8 sm:mx-0 md:mt-8 md:px-10 md:pt-11 lg:pb-14"
      >
        {options.built && (
          <section
            data-qa="build-report"
            aria-labelledby="report-heading"
            className="mb-12 rounded-sheet bg-card p-6 shadow-print md:p-8"
          >
            <h2 id="report-heading" className={sectionTitle}>
              Your trip is <em>built</em>
            </h2>
            <div className="mt-5 grid gap-x-10 gap-y-6 text-[15px] sm:grid-cols-2">
              <div>
                <h3 className={eyebrow}>What I built</h3>
                <p className="mt-1.5">
                  Three days in Tokyo around your flight, your hotel and your
                  teamLab ticket. Each morning has one main sight, and every
                  meal is vegetarian-friendly.
                </p>
              </div>
              <div>
                <h3 className={eyebrow}>What I assumed</h3>
                <ul className="mt-1.5 space-y-1">
                  {[
                    "A relaxed pace, from your Kyoto trip.",
                    "Days start at 10:00, from your Kyoto trip.",
                    "About ¥15,000 a day, as you gave no budget.",
                  ].map((assumption) => (
                    <li key={assumption}>
                      {assumption}{" "}
                      <Link href="/prototype/quick-plan" className={quiet}>
                        Change
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className={eyebrow}>What I could not fit</h3>
                <p className="mt-1.5">
                  Sasanoyuki is on your shelf. It closes before you could get
                  there on Day 1.
                </p>
              </div>
              <div>
                <h3 className={eyebrow}>Where I was unsure</h3>
                <p className="mt-1.5">
                  Two lunch places were close for Day 2. I chose the one on your
                  way to teamLab.{" "}
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => update(setActiveSlot(state, "d2-lunch"))}
                  >
                    Let me choose
                  </button>
                </p>
              </div>
            </div>
          </section>
        )}

        {options.phoneItinerary === "tab" && (
          <div role="tablist" className="mt-6 flex gap-2 lg:hidden">
            <button
              type="button"
              role="tab"
              aria-selected={!itineraryOpen}
              className={tab}
              onClick={() => showPhoneView("plan")}
            >
              Plan with me
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={itineraryOpen}
              data-qa="itinerary-toggle"
              className={tab}
              onClick={() =>
                showPhoneView(itineraryOpen ? "plan" : "itinerary")
              }
            >
              Itinerary{changes > 0 ? ` · ${changes} new` : ""}
            </button>
          </div>
        )}

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-12 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-14">
          <div
            className={`min-w-0 space-y-12 ${options.phoneItinerary === "tab" && itineraryOpen ? "hidden lg:block" : ""}`}
          >
            <section aria-label="Conversation" className="space-y-5">
              <div className="grid max-w-[620px] grid-cols-[2rem_minmax(0,1fr)] gap-3.5 md:grid-cols-[2.5rem_minmax(0,1fr)] md:gap-[18px]">
                <span
                  aria-hidden
                  className="grid size-8 place-items-center rounded-full border-[1.5px] border-terracotta font-serif text-[15px] text-terracotta italic md:size-10 md:text-[17px]"
                >
                  tb
                </span>
                <div className="space-y-4">
                  <AgentMessage>
                    Your flight, hotel and teamLab ticket are in. You like late
                    starts, so days begin at 10:00.
                  </AgentMessage>
                </div>
              </div>
              <div>
                <p className={eyebrow}>Pace of the days</p>
                <p className="mt-2.5 flex flex-wrap gap-2">
                  {["Relaxed", "Balanced", "Packed"].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={pace === value}
                      className={chip}
                      onClick={() => {
                        setPace(value);
                        setHeard(
                          `A ${value.toLowerCase()} pace. In a trip of your own, I plan the days around it.`,
                        );
                      }}
                    >
                      {value}
                    </button>
                  ))}
                </p>
              </div>

              {activeSlot && (
                <div className="pt-4">
                  <p className={eyebrow}>
                    <span className="font-semibold text-terracotta-deep">
                      Day {activeSlot.day}
                    </span>{" "}
                    · {activeSlot.label} · {activeSlot.start}
                  </p>
                  <h2
                    className={`mt-3 ${options.built ? cardTitle : sectionTitle}`}
                  >
                    Choosing your{" "}
                    {options.built ? (
                      activeSlot.label.toLowerCase()
                    ) : (
                      <em>{activeSlot.label.toLowerCase()}</em>
                    )}
                  </h2>
                </div>
              )}
              <div className="max-w-[620px] space-y-3 text-ink/80">
                <AgentMessage>{agentLine}</AgentMessage>
                {activeSlot && offered === 0 && (
                  <AgentMessage>
                    I have no more places for this slot.
                  </AgentMessage>
                )}
                {offered > 0 && proposal.length === 0 && (
                  <AgentMessage>
                    The other places for this slot are on your shelf.
                  </AgentMessage>
                )}
                {offered > 0 && offered < 3 && (
                  <AgentMessage>I only found {offered} that fit.</AgentMessage>
                )}
                {heard && <AgentMessage>{heard}</AgentMessage>}
              </div>

              {proposal.length > 0 && (
                <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pt-2 pb-6 sm:mx-0 sm:grid sm:grid-cols-3 sm:items-start sm:gap-0 sm:overflow-visible sm:px-0 sm:pt-6 sm:pb-8">
                  {proposal.map((place) => (
                    <li
                      key={place.id}
                      className={fan}
                      style={
                        transit?.placeId === place.id
                          ? { viewTransitionName: "picked-card" }
                          : undefined
                      }
                    >
                      <Postcard
                        place={place}
                        showPhoto={options.photos}
                        onPick={() => pick(place.id)}
                        onSave={() => update(saveForLater(state, place.id))}
                        onCloserLook={() => setLooking(place)}
                      />
                    </li>
                  ))}
                </ul>
              )}

              {proposal.length > 0 &&
                (discarding ? (
                  <DiscardReasons
                    onCancel={() => setDiscarding(false)}
                    onConfirm={(reasons) => {
                      setDiscarding(false);
                      setHeard(
                        reasons.length > 0
                          ? `Noted: ${reasons.join(", ").toLowerCase()}. I will keep that in mind for this trip.`
                          : null,
                      );
                      update(showOthers(trip, state));
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => setDiscarding(true)}
                  >
                    None of these?&nbsp;Show me others
                    <span aria-hidden>&nbsp;→</span>
                  </button>
                ))}

              {typed.map((message, index) => (
                <div key={index} className="max-w-[620px] space-y-3">
                  <p className="ml-auto w-fit max-w-[85%] rounded-card border border-ink/10 bg-card px-4 py-2 text-[15px] [overflow-wrap:anywhere]">
                    {message}
                  </p>
                  <AgentMessage>
                    This is a sample trip, so a message does not change it. Sign
                    in and I will plan from what you tell me.
                  </AgentMessage>
                </div>
              ))}

              <form
                onSubmit={say}
                className="flex max-w-[620px] items-center gap-3 border-b-[1.5px] border-ink pt-6 pb-2.5"
              >
                <input
                  name="message"
                  aria-label="Message the agent"
                  placeholder="Tell me what you would rather do…"
                  className="min-w-0 flex-1 bg-transparent font-serif text-[19px] italic placeholder:text-muted"
                />
                <button
                  type="submit"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-ink font-sans text-paper transition-[background-color,scale] duration-150 ease-settle hover:bg-black active:scale-[0.96] pointer-coarse:size-11"
                >
                  <span aria-hidden>↑</span>
                  <span className="sr-only">Send</span>
                </button>
              </form>
            </section>

            <Shelf
              places={state.shelf.map((id) => trip.places[id])}
              showPhoto={options.photos}
              openSlots={openSlots}
              onPlace={(placeId, slotId) =>
                update(placeFromShelf(trip, state, placeId, slotId))
              }
              onLook={(placeId) => setLooking(trip.places[placeId])}
            />
            <p className="font-sans text-[11px] text-muted">
              Sample places. Travel times and visit lengths are estimates.
              {credits.length > 0 && (
                <>
                  {" "}
                  Photos from Wikimedia Commons:{" "}
                  <PhotoCredits photos={credits} />
                </>
              )}
            </p>
          </div>

          {options.phoneItinerary === "tab" ? (
            <aside
              aria-label="Itinerary"
              className={`${sheet} rounded-sheet p-5 shadow-sheet lg:p-6 ${itineraryOpen ? "" : "hidden lg:block"}`}
            >
              {sheetBody}
            </aside>
          ) : (
            // A paper sheet with two under it; on a phone, a bar at the foot.
            <aside
              aria-label="Itinerary"
              data-foot-bar
              className="fixed inset-x-3 bottom-3 z-10 lg:relative lg:inset-auto lg:z-auto"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-4 -top-2.5 h-5 rounded-t-card bg-tint shadow-sheet lg:inset-0 lg:-bottom-2 lg:h-auto lg:translate-x-1.5 lg:translate-y-1 lg:rotate-1 lg:rounded-sheet lg:bg-stamp-paper"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-2 -top-[5px] h-5 rounded-t-card bg-stamp-paper shadow-sheet lg:inset-0 lg:-bottom-2 lg:h-auto lg:-translate-x-2 lg:translate-y-2.5 lg:-rotate-[1.6deg] lg:rounded-sheet"
              />
              <div
                className={`relative overflow-hidden rounded-sheet shadow-lift lg:overflow-visible lg:px-[22px] lg:pt-[22px] lg:pb-[26px] lg:shadow-print ${sheet}`}
              >
                <button
                  type="button"
                  data-qa="itinerary-toggle"
                  aria-expanded={itineraryOpen}
                  onClick={() =>
                    showPhoneView(itineraryOpen ? "plan" : "itinerary")
                  }
                  className="flex min-h-12 w-full items-center gap-2.5 border-b border-ink/12 px-[18px] font-sans text-[15px] font-medium text-ink lg:hidden"
                >
                  <span>Itinerary{changes > 0 ? ` · ${changes} new` : ""}</span>
                  <small className="ml-auto text-[13px] font-normal text-muted">
                    {chosen} of {slots.length} chosen
                  </small>
                  <span aria-hidden>{itineraryOpen ? "▾" : "▴"}</span>
                </button>
                <div
                  className={
                    itineraryOpen
                      ? "max-h-[65vh] overflow-y-auto overscroll-contain p-4 lg:max-h-none lg:overflow-visible lg:p-0"
                      : "hidden lg:block"
                  }
                >
                  {sheetBody}
                </div>
              </div>
            </aside>
          )}
        </div>
      </section>

      <div className="mt-10 max-w-[640px] rounded-card bg-tint/60 p-6 [--notch:color-mix(in_srgb,var(--color-tint)_60%,var(--color-paper))]">
        <CommitmentsPanel key={restarts} initial={trip.commitments} />
      </div>

      <CloserLook
        place={looking}
        variant={options.closerLook}
        showPhoto={options.photos}
        onClose={() => setLooking(null)}
      />
    </div>
  );
}

// The itinerary is one sheet of paper. Ticket stubs on it take its colour.
const sheet = "bg-card [--notch:var(--color-card)]";
const tab =
  "inline-flex min-h-9 items-center rounded-full px-4 font-sans text-[13px] text-ink shadow-[inset_0_0_0_1px_rgb(29_26_22/0.25)] transition-[background-color,color,scale] duration-150 ease-settle active:scale-[0.96] aria-selected:bg-ink aria-selected:text-paper pointer-coarse:min-h-11";
// Three postcards fanned on a table; a plain row to swipe on a phone.
const fan =
  "w-[78%] shrink-0 snap-center sm:w-auto sm:nth-1:translate-x-2.5 sm:nth-1:translate-y-3.5 sm:nth-1:-rotate-[2.2deg] sm:nth-2:relative sm:nth-2:z-[2] sm:nth-2:-translate-y-1.5 sm:nth-3:-translate-x-2.5 sm:nth-3:translate-y-4 sm:nth-3:rotate-2";

/** The real itinerary's rows and folded days (plan-itinerary), on sample data. */
function SampleItinerary({
  trip,
  state,
  transit,
  landed,
  onActivate,
  onMove,
  onRemove,
  onLook,
}: {
  trip: SampleTrip;
  state: PlanningState;
  /** A just-picked card and the slot it is travelling to. */
  transit: { placeId: string; slotId: string } | null;
  landed: string | null;
  onActivate: (slotId: string) => void;
  onMove: (fromSlotId: string, toSlotId: string) => void;
  onRemove: (slotId: string) => void;
  onLook: (placeId: string) => void;
}) {
  const entryFor = (slotId: string) =>
    state.entries.find((e) => e.slotId === slotId)!;
  const isLocked = (slotId: string) => {
    const entry = entryFor(slotId);
    return entry.type === "item" && entry.locked;
  };
  const slotLabel = (slot: SampleTrip["slots"][number]) =>
    `Day ${slot.day} · ${slot.start} ${slot.label}`;
  const current =
    trip.slots.find((s) => s.id === state.activeSlotId)?.day ??
    trip.days[0].day;

  return (
    <div data-qa="live-itinerary" className="divide-y divide-ink/12">
      {trip.days.map((day) => {
        const slots = trip.slots.filter((slot) => slot.day === day.day);
        const entries = slots.map((slot) => entryFor(slot.id));
        const open = entries.filter((e) => e.type === "open").length;
        // A day with a problem, or with the last pick, never folds it away.
        const unfolded =
          day.day === current ||
          slots.some((slot) => slot.id === landed) ||
          entries.some((e) => e.type === "item" && e.flag);
        return (
          <section key={day.day} aria-label={`Day ${day.day}, ${day.date}`}>
            <details open={unfolded} className="group/day">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                <h3 className={`${stampLabel} min-w-0 flex-1`}>
                  Day {day.day} · {day.date}
                </h3>
                <span className="text-right font-sans text-[13px] group-open/day:hidden">
                  {open > 0 ? `${open} open` : "all chosen"}
                </span>
                <span className="hidden group-open/day:inline-block">
                  <DayStamp city={day.city} day={day.day} />
                </span>
                <span
                  aria-hidden
                  className="font-sans text-[15px] text-muted group-open/day:rotate-90 motion-safe:transition-transform motion-safe:duration-200"
                >
                  ›
                </span>
              </summary>
              <ol className="pt-1.5 pb-5">
                {slots.map((slot) => {
                  const entry = entryFor(slot.id);
                  const locked = isLocked(slot.id);
                  const active = state.activeSlotId === slot.id;
                  const place =
                    entry.type === "item" ? trip.places[entry.placeId] : null;
                  return (
                    <li
                      key={slot.id}
                      className={slot.travelIn ? "" : "mt-2.5 first:mt-0"}
                      style={
                        transit?.slotId === slot.id &&
                        entry.type === "item" &&
                        entry.placeId === transit.placeId
                          ? { viewTransitionName: "picked-card" }
                          : undefined
                      }
                      draggable={entry.type === "item" && !locked}
                      onDragStart={(event) =>
                        event.dataTransfer.setData("text/plain", slot.id)
                      }
                      onDragOver={(event) => !locked && event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        onMove(
                          event.dataTransfer.getData("text/plain"),
                          slot.id,
                        );
                      }}
                    >
                      {slot.travelIn && (
                        <p className="relative py-2 pl-[5.6rem] font-sans text-[13px] text-muted before:absolute before:inset-y-0 before:left-[2.45rem] before:border-l-[1.5px] before:border-dotted before:border-ink/25">
                          about {slot.travelIn.minutes} min{" "}
                          {slot.travelIn.means === "Walk"
                            ? "on foot"
                            : `by ${slot.travelIn.means.toLowerCase()}`}
                        </p>
                      )}
                      {place && locked && (
                        <TicketStub
                          time={slot.start}
                          title={place.name}
                          note={place.essentials}
                        />
                      )}
                      {entry.type === "item" && place && !locked && (
                        <ItineraryRow
                          time={slot.start}
                          title={place.name}
                          variant="item"
                          flag={entry.flag}
                        >
                          <RowTools name={place.name}>
                            <button
                              type="button"
                              className={quiet}
                              aria-label={`Details for ${place.name}`}
                              onClick={() => onLook(place.id)}
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              className={quiet}
                              aria-label={`Swap ${place.name}`}
                              aria-pressed={active}
                              onClick={() => onActivate(slot.id)}
                            >
                              {active ? "Choosing a swap" : "Swap"}
                            </button>
                            <MoveMenu
                              label={`Move ${place.name} to…`}
                              placeholder="Move to…"
                              action="Move"
                              actionLabel={`Move ${place.name} to the chosen slot`}
                              options={trip.slots
                                .filter(
                                  (s) => s.id !== slot.id && !isLocked(s.id),
                                )
                                .map((s) => ({
                                  value: s.id,
                                  label: slotLabel(s),
                                }))}
                              onChoose={(to) => onMove(slot.id, to)}
                            />
                            <button
                              type="button"
                              className={quiet}
                              aria-label={`Remove ${place.name}`}
                              onClick={() => onRemove(slot.id)}
                            >
                              Remove
                            </button>
                          </RowTools>
                          <span className="basis-full pl-[calc(3.1rem+12px)] font-sans text-[13px] text-muted">
                            {placeKind(place)} · {place.visitMinutes} min
                            (estimate)
                          </span>
                        </ItineraryRow>
                      )}
                      {entry.type === "wander" && (
                        <ItineraryRow
                          time={slot.start}
                          title={`Time to wander${entry.area ? ` around ${entry.area}` : ""} · ${entry.minutes} min`}
                          variant="wander"
                        />
                      )}
                      {entry.type === "open" && (
                        <ItineraryRow
                          time={slot.start}
                          title={slot.label}
                          variant="open"
                          active={active}
                        >
                          {!active && (
                            <button
                              type="button"
                              className={quiet}
                              aria-label={`Choose ${slotLabel(slot)}`}
                              onClick={() => onActivate(slot.id)}
                            >
                              Choose
                            </button>
                          )}
                        </ItineraryRow>
                      )}
                    </li>
                  );
                })}
              </ol>
            </details>
          </section>
        );
      })}
    </div>
  );
}
