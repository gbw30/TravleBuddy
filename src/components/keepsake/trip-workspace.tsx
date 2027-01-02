"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { PACES, type PlanAction } from "@/features/itinerary/contracts";
import { PLACE_KINDS, kindLabel } from "@/features/places/contracts";
import {
  discardReason,
  limitWords,
  type CardDto,
} from "@/features/recommendations/contracts";
import { inOrder } from "@/lib/in-order";
import { callApi, changeTrip, patiently } from "@/lib/trip-api";
import type { PlanSnapshot } from "@/use-cases/plan-snapshot";

import { AgentMessage } from "./agent-message";
import { BuildProgress, PlanReport } from "./build-report";
import { CardRow } from "./card-row";
import { CloserLook } from "./closer-look";
import { DiscardReasons } from "./discard-reasons";
import { dayLabel, longDayLabel, shortDayLabel } from "./format";
import {
  cityOfTwin,
  dayNote,
  inDay,
  PlanItinerary,
  previewNote,
  slotOptions,
  slotWord,
} from "./plan-itinerary";
import { fly, landingOf } from "./pick-flight";
import type { SamplePhoto } from "./photo-credit";
import {
  PhotoLine,
  PlaceCredit,
  placeOrigins,
  SampleLine,
} from "./place-origins";
import { Postcard } from "./postcard";
import { dayLines, Postmark } from "./postmark";
import { Shelf } from "./shelf";
import { NameCard } from "./trip-so-far";
import {
  button,
  buttonSecond,
  cardTitle,
  chip,
  eyebrow,
  field,
  quiet,
  sectionTitle,
} from "./styles";
import { useKeepFocus } from "./use-keep-focus";
import { essentialFacts, type CardPlace } from "./types";

/** What the list of places found by name says of one, under its name. */
export function FoundFacts({ card }: { card: CardDto }) {
  return (
    <>
      <span className="block font-sans text-[13px] text-muted">
        {[...essentialFacts(card), card.address].filter(Boolean).join(". ")}
      </span>
      {card.ruleNote && (
        <span className="block font-sans text-[13px] text-muted">
          {card.ruleNote}
        </span>
      )}
    </>
  );
}

/** A card's data in the shape the postcard draws. Unknown facts stay null. */
function toCardPlace(
  card: CardDto,
  offeredFor?: CardPlace["offeredFor"],
): CardPlace {
  return {
    offeredFor,
    id: card.placeId,
    name: card.name,
    essentials: card.essentials,
    summary: card.summary,
    reason: card.reason,
    address: card.address ?? "Address not known",
    hours: card.hours,
    priceLevel: null,
    rating: null,
    photo: null,
    photoCredit: null,
    links: card.links,
    hoursDoubt: card.hoursDoubt,
    own: card.origin === "USER",
    kind: card.kind,
  };
}

const blockerWord = {
  where: "where you are going",
  when: "when you are going",
  nights: "how many nights you spend in each city",
};
// Three postcards fanned on a table; a plain row to swipe on a phone.
const fan =
  "flex w-[84%] shrink-0 snap-start flex-col sm:w-auto sm:nth-1:translate-x-2.5 sm:nth-1:translate-y-3.5 sm:nth-1:-rotate-[2.2deg] sm:nth-2:relative sm:nth-2:z-[2] sm:nth-2:-translate-y-1.5 sm:nth-3:-translate-x-2.5 sm:nth-3:translate-y-4 sm:nth-3:rotate-2";

/**
 * What the workspace does when the page brings a new plan. A day named in the
 * conversation (a new `slot`) shows that slot's plan at once, so the slot
 * before it is never left on screen, and reads its cards; any other change
 * reads the plan again for the slot the traveller is on.
 */
export function onNewPage(
  shownSlot: string | undefined,
  slot: string | undefined,
  initial: PlanSnapshot,
  wanted: string | null,
): { show: PlanSnapshot | null; read: string | null } {
  return shownSlot !== slot
    ? { show: initial, read: slot ?? null }
    : { show: null, read: wanted };
}

/**
 * Whether the plan's days are what there is to see: a build has reported, no
 * slot is open, or nothing can change any more.
 */
function isDone({ view, build }: PlanSnapshot, readOnly: boolean): boolean {
  if (view.blockers.length > 0 || view.days.length === 0) return false;
  if (readOnly) return true;
  if (build?.building) return false;
  return (
    build !== null ||
    view.days.every((day) => day.entries.every(({ type }) => type !== "open"))
  );
}

/**
 * Everything in it is off while the page is brought up to date. Not a fieldset:
 * in Chromium the tickets and the stamps' pictures inside one, which size
 * themselves by their container, vanish when the window is made narrower.
 */
function Held({
  while: off,
  className = "",
  children,
}: {
  while: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div inert={off} className={`min-w-0 ${className}`}>
      {children}
    </div>
  );
}

/**
 * The planning workspace (PRD 6) under the trip's name card: the question or
 * the cards for the slot being chosen on the left, and on the right the
 * itinerary as a paper sheet, from the first question to the last pick. Once
 * the plan is finished its days come first, each on a sheet of its own. The
 * server holds the plan; every action goes to it and the plan it answers is
 * shown.
 */
export function TripWorkspace({
  tripId,
  revision,
  initial,
  readOnly,
  slot,
  ask,
  tripSoFar,
  asking = false,
  name,
  hung = false,
  photo,
  finish,
  archivedNote,
  decided,
  children,
}: {
  tripId: string;
  revision: number;
  initial: PlanSnapshot;
  readOnly: boolean;
  /** The slot the page was asked for: a day named in the conversation. */
  slot?: string;
  /** The conversation, whose question leads the left column (1B). */
  ask?: ReactNode;
  /** The right column while no day can be laid out yet. */
  tripSoFar?: ReactNode;
  /** The conversation is waiting on a question: what the plan still needs is not said beside it. */
  asking?: boolean;
  /** The trip's name and its actions. The card is drawn here, as the sample line goes by the picks. */
  name: ReactNode;
  /** A luggage tag hangs beside the card. */
  hung?: boolean;
  /** The photograph above, to be credited below. */
  photo?: SamplePhoto;
  /** Under a finished plan: its one decision left, or an archived trip's way back. */
  finish?: ReactNode;
  /** What is said of an archived trip above its days. */
  archivedNote?: string;
  /** What was decided before the plan: beside the days, or under the plan. */
  decided?: ReactNode;
  /** What stands between the card and a plan with no days to show. */
  children?: ReactNode;
}) {
  const router = useRouter();
  // Not a draft: every action answers with the server's plan, which replaces this copy.
  const [plan, setPlan] = useState(initial);
  // The slot the traveller is on. A read of the plan asks for this slot, so
  // a read started by a change elsewhere on the page keeps their place.
  const wanted = useRef(initial.proposal?.slotId ?? null);
  const show = (next: PlanSnapshot) => {
    wanted.current = next.proposal?.slotId ?? null;
    setPlan(next);
  };
  /** The card pointed at or focused: its preview shows in the slot (M2). */
  const [previewing, setPreviewing] = useState<string | null>(null);
  /**
   * The slot a pick has just landed in, until its row has filled and been
   * stamped. `bar`: it landed on the folded itinerary's bar (a phone).
   */
  const [landed, setLanded] = useState<{
    slotId: string;
    at: number;
    bar: boolean;
  } | null>(null);
  const [looking, setLooking] = useState<CardPlace | null>(null);
  /** The cards being turned down: the whole set, or one card. */
  const [discarding, setDiscarding] = useState<string[] | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** What the plan says after a place the traveller added was removed. */
  const [removed, setRemoved] = useState<string | null>(null);
  /** How many changes are being saved: a second one waits for the first. */
  const [sending, setSending] = useState(0);
  /** A stale screen is being brought up to date: until it is, every change would be refused. */
  const [catching, startCatching] = useTransition();
  const busy = sending > 0 || catching;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [found, setFound] = useState<CardDto[] | null>(null);
  const [searchNote, setSearchNote] = useState("");
  const asked = useRef(false);
  /** The plan's reads and changes, and the places added by hand, each in order. */
  const [planOrder] = useState(inOrder);
  const [addOrder] = useState(inOrder);
  const [adding, setAdding] = useState(false);
  const [buildProblem, setBuildProblem] = useState<string | null>(null);
  const [reportHidden, setReportHidden] = useState(false);
  const building = useRef(false);
  // A build asks for no further day once the page is left (TB-QPL-08): each
  // day is saved as it is built, and the rest waits for the traveller.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  /** A slot of a finished plan is being chosen again; the days come back after it. */
  const [choosing, setChoosing] = useState(Boolean(slot && initial.proposal));
  const [starting, setStarting] = useState(false);
  useKeepFocus(busy || starting || adding);
  /** Set from a Choose until its cards are read, by whichever read comes last. */
  const toChoose = useRef(false);

  // Set when a slot is chosen in the itinerary; its Choose button may be hidden.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (
      document.getElementById("choosing-heading") ??
      document.getElementById("plan-message")
    )?.focus();
  }, [plan]);

  const { view, proposal } = plan;
  const done = isDone(plan, readOnly);
  const finished =
    done && (readOnly || !(choosing && (proposal || plan.holding)));
  // The conversation keeps the place it had when the page opened: moved, it
  // would lose what is being typed.
  const [askFirst] = useState(asking || !finished);
  const report =
    plan.build && !plan.build.building && !reportHidden ? plan.build : null;

  // The days and the cards take each other's place, and the report goes: the
  // focus goes to the slot it was about, else to the headline, never nowhere.
  const returnTo = useRef<string | null>(null);
  const layout = `${finished} ${finished && report !== null} ${readOnly} ${Boolean(finish)}`;
  const shownLayout = useRef(layout);
  useLayoutEffect(() => {
    if (shownLayout.current === layout) return;
    shownLayout.current = layout;
    const row =
      returnTo.current &&
      document.querySelector(`[data-slot="${CSS.escape(returnTo.current)}"]`);
    returnTo.current = null;
    if (finished && row) {
      row.scrollIntoView({ block: "center" });
      row.querySelector("button")?.focus({ preventScroll: true });
    } else if (document.activeElement === document.body) {
      (
        document.getElementById("plan-heading") ??
        document.getElementById("choosing-heading") ??
        document.getElementById("the-plan")
      )?.focus();
    }
  }, [layout, finished]);
  // No slot is in hand among the days, whatever was last chosen.
  const focus = finished ? null : (proposal?.slotId ?? null);
  const focusEntry = view.days
    .flatMap((day) => day.entries.map((entry) => ({ day, entry })))
    .find(({ entry }) => "slotId" in entry && entry.slotId === focus);
  const focusSlot =
    focusEntry &&
    (focusEntry.entry.type === "open" || focusEntry.entry.type === "place")
      ? { day: focusEntry.day.day, ...focusEntry.entry }
      : null;

  /**
   * `patient`: a build's read waits out a request limit a few times
   * (TB-SYS-16). Hands back the limit's message when it still stands.
   */
  async function refresh(slot?: string | null, patient = false) {
    wanted.current = slot ?? null;
    // Only the newest read is shown, and never one from before a change.
    const result = await planOrder.read((newest) => {
      // Asked again after a change, it is for the slot the traveller is on by
      // then, unless a Choose still waits for its cards.
      const at = toChoose.current ? slot : wanted.current;
      const read = () =>
        callApi<{ plan: PlanSnapshot }>(
          `/api/v1/trips/${tripId}/plan${at ? `?slot=${at}` : ""}`,
          { method: "GET" },
        );
      return patient ? patiently(read, setBuildProblem, newest) : read();
    });
    if (!result) return null;
    if (result.ok) {
      show(result.data.plan);
      if (toChoose.current) setChoosing(true);
      toChoose.current = false;
      return null;
    }
    toChoose.current = false;
    refocus.current = false;
    setProblem(result.message);
    return result.retryAfter ? result.message : null;
  }

  // The page loads without waiting for the place provider; ask for the
  // places now. Once is enough: the answer says ready, unavailable or capped.
  useEffect(() => {
    if (proposal?.status !== "pending" || asked.current) return;
    asked.current = true;
    void refresh(proposal.slotId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the status turns pending
  }, [proposal?.status]);

  // The page reads the trip again after a change made elsewhere on it: an
  // answer in the conversation, a saved fact, something newly decided. The
  // plan is then read again for the slot in focus, so the traveller keeps
  // their place instead of being sent back to the first open slot.
  // A day named in the conversation moves the workspace to that slot; the
  // workspace stays mounted so the conversation beside it keeps its place.
  const shown = useRef(initial);
  const shownSlot = useRef(slot);
  useEffect(() => {
    if (shown.current === initial) return;
    shown.current = initial;
    const next = onNewPage(shownSlot.current, slot, initial, wanted.current);
    shownSlot.current = slot;
    if (next.show) {
      // What belonged to the slot before goes with it, as a remount did.
      show(next.show);
      setChoosing(slot !== undefined);
      setDiscarding(null);
      setFound(null);
      setProblem(null);
      setHeard(null);
      setRemoved(null);
      setSearchNote("");
    }
    void refresh(next.read);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the page brings new data
  }, [initial]);

  /**
   * Brings a stale screen up to date before the next try. The page is read
   * again, not the plan alone: only the page carries the trip's new revision,
   * without which every next change is refused too (TB-SYS-07). The plan
   * follows from it, by the effect above.
   */
  function catchUp(error: string) {
    if (error === "stale_revision") startCatching(() => router.refresh());
  }

  /**
   * The days again, after a pick or without one. The slot a conversation named
   * leaves the address too, or the next load would open its cards once more.
   */
  function leaveCards() {
    toChoose.current = false;
    wanted.current = null;
    setPreviewing(null);
    setChoosing(false);
    shownSlot.current = undefined;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("slot")) return;
    url.searchParams.delete("slot");
    window.history.replaceState(null, "", url);
  }

  async function send(
    action: PlanAction,
    nextFocus?: string | null,
  ): Promise<PlanSnapshot | null> {
    const result = await planOrder.change(() => {
      setSending((count) => count + 1);
      setProblem(null);
      setRemoved(null);
      return changeTrip<{ plan: PlanSnapshot }>(
        tripId,
        revision,
        "POST",
        { action, ...(nextFocus ? { focus: nextFocus } : {}) },
        "/plan",
      );
    }, JSON.stringify(action));
    // The second tap of a double one: the first is on its way.
    if (!result) return null;
    setSending((count) => count - 1);
    if (result.ok) return result.data.plan;
    setProblem(result.message);
    catchUp(result.error);
    return null;
  }

  /**
   * Asks for one day after another until the build says it is done
   * (PRD 11.3). Each day is saved by the server as it is built, and the plan
   * is read again so the day appears in the itinerary.
   */
  async function runBuild(start: boolean) {
    if (building.current) return;
    building.current = true;
    setBuildProblem(null);
    setProblem(null);
    setReportHidden(false);
    leaveCards();
    setStarting(start);
    for (let first = start; ; ) {
      const body = first ? { start: true } : {};
      // Over a request limit the same step is asked for again, a few times.
      const result = await patiently(
        () =>
          changeTrip<{ done: boolean }>(
            tripId,
            revision,
            "POST",
            body,
            "/build",
          ),
        setBuildProblem,
        () => !left.current,
      );
      if (left.current) break;
      if (!result.ok) {
        setBuildProblem(result.message);
        // Nothing shows a problem unless a build is on screen.
        if (first) setProblem(result.message);
        catchUp(result.error);
        break;
      }
      first = false;
      // A read still over a limit stops the build; "Continue building" resumes.
      const limited = await refresh(wanted.current, true);
      if (left.current) break;
      if (limited) {
        setBuildProblem(limited);
        break;
      }
      setStarting(false);
      if (result.data.done) break;
    }
    setStarting(false);
    building.current = false;
  }

  // A build that was left part-way resumes when the traveller returns.
  const unfinished = plan.build?.building === true && !readOnly;
  useEffect(() => {
    if (unfinished) void runBuild(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when a build is found unfinished
  }, [unfinished]);

  /** Answers whether it was saved. */
  async function act(action: PlanAction, nextFocus?: string | null) {
    const next = await send(action, nextFocus);
    if (next) show(next);
    return next !== null;
  }

  /**
   * Undoes the last change. Undoing a facts save puts its facts back too
   * (finding 8), so the page reads the trip again for its header and drawer.
   */
  async function undo() {
    const next = await send({ type: "undo" }, focus);
    if (!next) return;
    show(next);
    router.refresh();
  }

  /**
   * Picks a card. A copy of it flies to its slot, the row fills and a
   * postmark presses onto it (M1, M2); with less motion asked for, the row
   * only fades in. Afterwards the row is the same as after any pick.
   */
  async function pick(placeId: string, slotId: string) {
    // Where the card is now, before the plan replaces it.
    const card = document.querySelector(`[data-card="${CSS.escape(placeId)}"]`);
    const from = (card ?? document.activeElement)?.getBoundingClientRect();
    const name =
      proposal?.cards.find((item) => item.placeId === placeId)?.name ??
      plan.chosen[placeId]?.name ??
      "";
    const next = await send({ type: "pick", slotId, placeId });
    if (!next) return;
    setFound(null);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const at = Date.now();
    // On a phone with the itinerary folded away, the copy lands on its bar
    // and the postmark is pressed there, where it is seen (finding 7).
    const toggle = document.querySelector('[data-qa="itinerary-toggle"]');
    const toDays = isDone(next, readOnly);
    const bar =
      !toDays && !sheetOpen && (toggle?.getClientRects().length ?? 0) > 0;
    if (toDays && !finished) returnTo.current = slotId;
    flushSync(() => {
      leaveCards();
      show(next);
      setLanded({ slotId, at, bar });
    });
    const to = landingOf(slotId);
    if (!still && from && to) fly(from, to, name);
    setTimeout(
      () => setLanded((current) => (current?.at === at ? null : current)),
      still ? 900 : 1900,
    );
  }

  /** Removes a place the traveller added; the slots holding it reopen. */
  async function removePlace(placeId: string) {
    const result = await changeTrip<{ summary: string }>(
      tripId,
      revision,
      "DELETE",
      {},
      `/places/${placeId}`,
    );
    setLooking(null);
    if (!result.ok) {
      setProblem(result.message);
      catchUp(result.error);
      return;
    }
    setRemoved(result.data.summary);
    await refresh(wanted.current);
  }

  /** The titles of the traveller's other trips that hold a place, for the confirm step. */
  async function tripsHolding(placeId: string): Promise<string[] | null> {
    const result = await callApi<{ otherTrips: { title: string }[] }>(
      `/api/v1/trips/${tripId}/places/${placeId}`,
      { method: "GET" },
    );
    return result.ok ? result.data.otherTrips.map((trip) => trip.title) : null;
  }

  async function searchByName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(
      new FormData(event.currentTarget).get("q") ?? "",
    ).trim();
    if (query.length < 2) return;
    setSearchNote("Searching…");
    const result = await callApi<{ cards: CardDto[] }>(
      `/api/v1/trips/${tripId}/places?q=${encodeURIComponent(query)}${focus ? `&slot=${focus}` : ""}`,
      { method: "GET" },
    );
    if (!result.ok) {
      setFound(null);
      setSearchNote(result.message);
      return;
    }
    setFound(result.data.cards);
    setSearchNote(
      result.data.cards.length === 0
        ? `I could not find “${query}”. You can add it by hand below.`
        : `${result.data.cards.length} found.`,
    );
  }

  async function addByHand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept now: the event no longer names the form once the request returns.
    const form = event.currentTarget;
    const data = new FormData(form);
    const result = await addOrder.change(() => {
      setAdding(true);
      return callApi<{ card: CardDto }>(`/api/v1/trips/${tripId}/places`, {
        method: "POST",
        body: {
          name: String(data.get("name") ?? ""),
          kind: String(data.get("kind") ?? "sight"),
          ...(focus ? { slotId: focus } : {}),
        },
      });
    });
    // The same place is still being added.
    if (!result) return;
    setAdding(false);
    if (!result.ok) {
      setSearchNote(result.message);
      return;
    }
    setFound([result.data.card]);
    setSearchNote("Added. Pick it for this slot or save it for later.");
    form.reset();
  }

  const blocked = view.blockers.length > 0;
  const progress = !readOnly && plan.build?.building ? plan.build : null;
  // One large headline: a waiting question, else the build, else the slot.
  const slotIsHeadline = !asking && !progress;
  const slots = view.days
    .flatMap((day) => day.entries)
    .filter((entry) => entry.type === "open" || entry.type === "place");
  const openSlots = slots.filter((entry) => entry.type === "open").length;
  const chosenSlots = slots.length - openSlots;
  const sheetName = blocked ? "The trip so far" : "Itinerary";
  const stamped = landed?.bar
    ? view.days.flatMap((day) =>
        day.entries.flatMap((entry) =>
          entry.type === "place" && entry.slotId === landed.slotId
            ? [{ date: day.date, start: entry.start }]
            : [],
        ),
      )[0]
    : undefined;
  const cards = proposal?.cards ?? [];
  const origins = placeOrigins([...Object.values(plan.chosen), ...cards]);
  const pointed = cards.find((card) => card.placeId === previewing);
  const offeredFor =
    proposal && focusEntry
      ? { city: proposal.cityName, date: focusEntry.day.date }
      : undefined;
  const meaning = pointed && proposal?.previews[pointed.placeId];
  const preview =
    pointed && meaning && focusSlot
      ? {
          slotId: focusSlot.slotId,
          name: pointed.name,
          start: meaning.start,
          note: previewNote(focusSlot.kind, meaning, proposal.from),
        }
      : null;
  /** The closer look at a suggested card, with what picking it would mean for the day. */
  function lookAtCard(card: CardDto) {
    const meant = proposal?.previews[card.placeId];
    setLooking({
      ...toCardPlace(card, offeredFor),
      ...(meant && focusSlot && !readOnly
        ? {
            inDay: {
              picked: false,
              text: dayNote(
                focusSlot.day,
                focusSlot.kind,
                meant,
                proposal.from,
              ),
            },
          }
        : {}),
    });
  }
  /** Choose, Swap and Let me choose: the cards for one slot. */
  function choose(slotId: string) {
    // On a phone the sheet closes on Choose; keyboard focus goes to the cards.
    setSheetOpen(false);
    refocus.current = true;
    toChoose.current = true;
    setProblem(null);
    void refresh(slotId);
  }
  const itinerary = (
    <PlanItinerary
      spread={finished}
      view={view}
      chosen={plan.chosen}
      focusSlotId={finished ? null : focus}
      preview={finished ? null : preview}
      landed={landed?.bar ? null : landed}
      readOnly={readOnly}
      onFocus={choose}
      onMove={(fromSlotId, toSlotId) =>
        act({ type: "move", fromSlotId, toSlotId }, focus)
      }
      onRemove={(slotId) => act({ type: "remove", slotId }, focus)}
      onLook={(placeId) => {
        const card = plan.chosen[placeId];
        if (!card) return;
        const text = inDay(view, plan.chosen, placeId);
        setLooking({
          ...toCardPlace(card),
          ...(text ? { inDay: { picked: true, text } } : {}),
        });
      }}
      onMinutes={(slotId, minutes) =>
        act({ type: "minutes", slotId, minutes }, focus)
      }
      onTransfer={(day, start) => act({ type: "transfer", day, start }, focus)}
    />
  );
  // An empty shelf says nothing the cards' Save does not.
  const shelf = view.shelf.some((item) => plan.chosen[item.placeId]) && (
    <Held while={catching}>
      <Shelf
        places={view.shelf.flatMap((item) =>
          plan.chosen[item.placeId]
            ? [
                {
                  ...toCardPlace(plan.chosen[item.placeId]),
                  shelfReason: item.reason,
                  origin: plan.chosen[item.placeId].origin,
                  saysNo: plan.chosen[item.placeId].saysNo,
                  unconfirmed: plan.chosen[item.placeId].unconfirmed,
                },
              ]
            : [],
        )}
        showPhoto
        openSlots={readOnly ? [] : slotOptions(view)}
        onPlace={(placeId, slotId) => pick(placeId, slotId)}
        onLook={(placeId) =>
          plan.chosen[placeId] && setLooking(toCardPlace(plan.chosen[placeId]))
        }
      />
    </Held>
  );
  const pace = (
    <>
      <p className={eyebrow}>Pace of the days</p>
      <p className="mt-1.5 flex flex-wrap gap-2">
        {PACES.map((pace) => (
          <button
            key={pace}
            type="button"
            aria-pressed={view.pace === pace}
            disabled={readOnly || busy}
            className={chip}
            onClick={() => act({ type: "pace", pace }, null)}
          >
            {pace[0].toUpperCase() + pace.slice(1)}
          </button>
        ))}
      </p>
    </>
  );
  const buildRest = !readOnly && openSlots > 0 && !plan.build?.building && (
    <button
      type="button"
      data-qa="build-rest"
      className={quiet}
      disabled={busy || starting}
      onClick={() => void runBuild(true)}
    >
      {starting ? "Building…" : "Build the rest for me"}
    </button>
  );
  const undoButton = !readOnly && (
    <button
      type="button"
      className={quiet}
      disabled={!plan.canUndo || busy}
      onClick={undo}
    >
      Undo
    </button>
  );
  const firstDay = view.days[0];
  const provisional = view.provisionalDates && firstDay && (
    <div className="max-w-[620px]">
      <AgentMessage>
        You have not set dates, so I am planning as if you arrive on{" "}
        {dayLabel(firstDay.date)}. Change the dates in the facts at any time.
      </AgentMessage>
    </div>
  );
  // It stays in sight above the rows: what was refused may be far down the days.
  const refusal = (
    <p
      role="alert"
      className="sticky top-3 z-10 w-fit max-w-[700px] font-sans text-[15px] text-stamp not-empty:mt-3 not-empty:rounded-[4px] not-empty:bg-card not-empty:px-4 not-empty:py-2.5 not-empty:shadow-lift"
    >
      {problem}
    </p>
  );
  const days = finished && (
    <Held while={catching}>
      <h2
        id="plan-heading"
        tabIndex={-1}
        className={`focus:outline-none ${asking ? cardTitle : sectionTitle}`}
      >
        {readOnly
          ? "This trip is archived"
          : report || openSlots > 0
            ? "Your trip is built"
            : "Every slot is filled"}
      </h2>
      <p className="mt-2.5 max-w-[60ch] text-[17px] leading-normal max-[701px]:mt-1.5 max-[701px]:text-[16px]">
        {readOnly
          ? [
              "Restore it to change anything.",
              ...(plan.build?.built ?? []),
            ].join(" ")
          : report || openSlots > 0
            ? plan.build?.built.join(" ")
            : "Swap, move or remove anything, and I will check the plan again."}
      </p>
      {readOnly && archivedNote && (
        <p className="mt-1.5 max-w-[66ch] text-[15px] leading-normal text-ink/80">
          {archivedNote}
        </p>
      )}
      {readOnly && finish && <div className="mt-3.5">{finish}</div>}
      {report && (
        <p className="mt-1 lg:hidden">
          <a href="#report-heading" className={quiet}>
            What I assumed, and what to check
          </a>
        </p>
      )}
      <div
        id="plan-message"
        aria-live="polite"
        className="max-w-[700px] space-y-3 not-empty:mt-4"
      >
        {provisional}
        {removed && <AgentMessage>{removed}</AgentMessage>}
      </div>
      {refusal}
      <div className="mt-[22px] max-[701px]:mt-4">{itinerary}</div>
      {!readOnly && (
        <div className="mt-[22px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5">
          <div>{pace}</div>
          <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2 font-sans text-[13px] text-muted">
            <span>
              {chosenSlots} of {slots.length} slots chosen
            </span>
            {buildRest}
            {undoButton}
            {openSlots === 0 && finish}
          </div>
        </div>
      )}
    </Held>
  );

  return (
    <>
      <NameCard
        hung={hung}
        mark={
          finished &&
          !hung &&
          !view.provisionalDates && (
            <Postmark
              lines={dayLines(firstDay.city, firstDay.date)}
              spoken={dayLines(firstDay.city, firstDay.date).join(" ")}
              className="shadow-[0_6px_16px_rgb(29_26_22/0.16)] [--d:96px]"
            />
          )
        }
      >
        {name}
        <SampleLine {...origins} />
      </NameCard>
      {!finished && children}
      <section
        id="the-plan"
        tabIndex={-1}
        data-qa="trip-workspace"
        aria-label="The plan"
        className={`mt-3 pt-7 focus:outline-none max-[701px]:mt-1 ${finished ? "pb-6 md:pb-8 max-[701px]:pt-4" : "max-[701px]:pt-0"}`}
      >
        {progress && (
          <BuildProgress
            report={progress}
            headline={!asking}
            problem={buildProblem}
            onContinue={() => void runBuild(false)}
          />
        )}
        <div
          className={
            finished
              ? "grid items-start gap-x-11 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_372px]"
              : "lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-12 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-14"
          }
        >
          <div className="min-w-0 space-y-8 max-[701px]:space-y-3">
            {askFirst && ask}
            {finished ? (
              days
            ) : blocked ? (
              // While a question waits, the conversation is asking for what is
              // missing; the trip so far shows it on the sheet.
              !asking && (
                <div className="max-w-[620px]">
                  <AgentMessage>
                    Before I can lay out the days, I need to know{" "}
                    {view.blockers
                      .map((blocker) => blockerWord[blocker])
                      .join(" and ")}
                    .{" "}
                    {readOnly ? (
                      "Restore the trip to fill it in."
                    ) : (
                      <>
                        Fill it in on{" "}
                        <Link href={`/trips/${tripId}/brief`} className={quiet}>
                          the trip brief
                        </Link>{" "}
                        and I will start proposing places.
                      </>
                    )}
                  </AgentMessage>
                </div>
              )
            ) : (
              <>
                <Held
                  while={catching}
                  className="space-y-5 max-[701px]:space-y-2"
                >
                  {done && (
                    <button
                      type="button"
                      className={quiet}
                      onClick={() => {
                        returnTo.current = focus;
                        leaveCards();
                      }}
                    >
                      Back to your days
                    </button>
                  )}
                  {provisional}

                  <div className="space-y-2.5 max-[701px]:space-y-2 max-[341px]:space-y-0.5">
                    {focusSlot && focusEntry && (
                      <div className="flex flex-wrap items-baseline gap-x-[18px] gap-y-0.5">
                        <h2
                          id="choosing-heading"
                          tabIndex={-1}
                          className={`focus:outline-none ${slotIsHeadline ? sectionTitle : cardTitle}`}
                        >
                          {focusSlot.type === "place" ? "Swapping" : "Choosing"}{" "}
                          your {slotWord[focusSlot.kind].toLowerCase()}
                        </h2>
                        <p className="font-sans text-[15px] text-muted">
                          {`Day ${focusSlot.day}, ${[longDayLabel(focusEntry.day.date), cityOfTwin(view, focusEntry.day)].filter(Boolean).join(", ")}, from ${focusSlot.start}`}
                        </p>
                      </div>
                    )}

                    <div
                      id="plan-message"
                      tabIndex={-1}
                      className="max-w-[700px] space-y-3 text-ink/80 focus:outline-none"
                      aria-live="polite"
                    >
                      {removed && <AgentMessage>{removed}</AgentMessage>}
                      {plan.holding === "food" && (
                        <AgentMessage>
                          I can suggest places to eat once you have told me
                          about food. Answer or skip that question and I will.
                        </AgentMessage>
                      )}
                      {proposal?.status === "pending" && (
                        <AgentMessage>
                          Looking for places in {proposal.cityName}…
                        </AgentMessage>
                      )}
                      {proposal?.status === "unavailable" && (
                        <AgentMessage>
                          I could not reach the place provider just now.{" "}
                          {cards.length > 0
                            ? "These come from places already saved."
                            : "Try again in a moment, or add a place of your own."}
                        </AgentMessage>
                      )}
                      {proposal?.status === "capped" && (
                        <AgentMessage>
                          Today’s place lookups are used up.{" "}
                          {cards.length > 0
                            ? "These come from places already saved."
                            : "Add a place of your own, or come back tomorrow."}
                        </AgentMessage>
                      )}
                      {proposal && focusSlot && cards.length === 3 && (
                        <AgentMessage>
                          For your {slotWord[focusSlot.kind].toLowerCase()} on
                          day {focusSlot.day}, three places that fit. Turn a
                          card over to see why.
                        </AgentMessage>
                      )}
                      {proposal?.status === "ready" && cards.length === 0 && (
                        <AgentMessage>
                          I have no more places for this slot.
                        </AgentMessage>
                      )}
                      {cards.length > 0 && cards.length < 3 && (
                        <AgentMessage>
                          I only found {cards.length} that fit.
                        </AgentMessage>
                      )}
                      {plan.shelfOffer && !readOnly && (
                        <div data-qa="shelf-offer">
                          <AgentMessage>
                            {plan.shelfOffer.name} is on your shelf and fits
                            this slot.{" "}
                            {limitWords(plan.chosen[plan.shelfOffer.placeId])}
                          </AgentMessage>
                          <button
                            type="button"
                            className={`mt-2.5 ${buttonSecond}`}
                            disabled={busy}
                            onClick={() =>
                              plan.shelfOffer &&
                              void pick(
                                plan.shelfOffer.placeId,
                                plan.shelfOffer.slotId,
                              )
                            }
                          >
                            Put it here
                          </button>
                        </div>
                      )}
                      {heard && <AgentMessage>{heard}</AgentMessage>}
                    </div>
                  </div>
                  {refusal}

                  {cards.length > 0 && focus && (
                    <CardRow count={cards.length}>
                      {cards.map((card) => (
                        <li
                          key={card.placeId}
                          data-card={card.placeId}
                          className={fan}
                          // Pointing with a mouse or pen, or focusing by
                          // keyboard, previews the card in its slot (M2). A
                          // touch has nothing to point with.
                          onPointerEnter={(event) =>
                            event.pointerType !== "touch" &&
                            setPreviewing(card.placeId)
                          }
                          onPointerLeave={() => setPreviewing(null)}
                          onFocus={(event) =>
                            event.target.matches(":focus-visible") &&
                            setPreviewing(card.placeId)
                          }
                          onBlur={(event) =>
                            !event.currentTarget.contains(
                              event.relatedTarget,
                            ) && setPreviewing(null)
                          }
                        >
                          <div className="min-h-0 flex-1">
                            <Postcard
                              place={toCardPlace(card, offeredFor)}
                              showPhoto
                              busy={busy}
                              onPick={
                                readOnly
                                  ? undefined
                                  : () => pick(card.placeId, focus)
                              }
                              onSave={
                                readOnly
                                  ? undefined
                                  : () =>
                                      act(
                                        { type: "save", placeId: card.placeId },
                                        focus,
                                      )
                              }
                              onCloserLook={() => lookAtCard(card)}
                            />
                          </div>
                          {!readOnly && (
                            // No hidden text here: inside a sideways scroller it
                            // would sit outside the row and widen the page.
                            <button
                              type="button"
                              className={`${quiet} mt-2`}
                              aria-label={`Not this one: ${card.name}`}
                              disabled={busy}
                              onClick={() => setDiscarding([card.placeId])}
                            >
                              Not this one
                            </button>
                          )}
                        </li>
                      ))}
                    </CardRow>
                  )}

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                    {cards.length > 0 &&
                      focus &&
                      !readOnly &&
                      (discarding ? (
                        <div className="basis-full">
                          <DiscardReasons
                            busy={busy}
                            onCancel={() => setDiscarding(null)}
                            onConfirm={async (given) => {
                              const reasons = given.filter((text) =>
                                discardReason(text),
                              );
                              const note = given.filter(
                                (text) => !discardReason(text),
                              )[0];
                              const saved = await act(
                                {
                                  type: "others",
                                  slotId: focus,
                                  placeIds: discarding,
                                  reasons,
                                  note: note ?? null,
                                },
                                focus,
                              );
                              // Not saved: the page says why, and what was
                              // written here stays for the next try.
                              if (!saved) return;
                              setDiscarding(null);
                              setHeard(
                                given.length > 0
                                  ? `Noted: ${given.join(", ").toLowerCase()}. I will keep that in mind for this trip.`
                                  : null,
                              );
                            }}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={quiet}
                          disabled={busy}
                          onClick={() =>
                            setDiscarding(cards.map((card) => card.placeId))
                          }
                        >
                          None of these?&nbsp;Show me others
                        </button>
                      ))}

                    {!readOnly && focus && (
                      <details className="max-w-[620px] open:basis-full">
                        <summary
                          className={`${quiet} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                        >
                          Add a place of my own
                        </summary>
                        <form
                          onSubmit={searchByName}
                          className="mt-3 flex flex-wrap items-end gap-2"
                        >
                          <label className="min-w-0 flex-1 font-sans text-[13px] text-muted">
                            Find a place by name
                            <input
                              name="q"
                              maxLength={80}
                              className={`${field} mt-1 block w-full`}
                            />
                          </label>
                          <button type="submit" className={buttonSecond}>
                            Find place
                          </button>
                        </form>
                        <p
                          role="status"
                          className="mt-1.5 font-sans text-[13px] text-muted"
                        >
                          {searchNote}
                        </p>
                        {found && found.length > 0 && (
                          <ul className="mt-2 space-y-2">
                            {found.map((card) => (
                              <li
                                key={card.placeId}
                                className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-photo border border-ink/10 bg-card px-4 py-3"
                              >
                                <span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
                                  <span className="block font-serif text-[19px] leading-tight">
                                    {card.name}
                                  </span>
                                  <FoundFacts card={card} />
                                </span>
                                <button
                                  type="button"
                                  className={button}
                                  disabled={busy}
                                  onClick={() => pick(card.placeId, focus)}
                                >
                                  Pick
                                  <span className="sr-only"> {card.name}</span>
                                </button>
                                <button
                                  aria-label={`Save for later: ${card.name}`}
                                  type="button"
                                  className={quiet}
                                  disabled={busy}
                                  onClick={() => {
                                    setFound(null);
                                    void act(
                                      { type: "save", placeId: card.placeId },
                                      focus,
                                    );
                                  }}
                                >
                                  Save for later
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <form
                          onSubmit={addByHand}
                          className="mt-4 flex flex-wrap items-end gap-2"
                        >
                          <label className="min-w-0 flex-1 font-sans text-[13px] text-muted">
                            Or add it by hand
                            <input
                              name="name"
                              required
                              maxLength={160}
                              className={`${field} mt-1 block w-full`}
                            />
                          </label>
                          <label className="font-sans text-[13px] text-muted">
                            Kind
                            <select
                              name="kind"
                              className={`${field} mt-1 block`}
                            >
                              {PLACE_KINDS.map((kind) => (
                                <option key={kind} value={kind}>
                                  {kindLabel(kind)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="submit"
                            className={buttonSecond}
                            disabled={adding}
                          >
                            Add
                          </button>
                        </form>
                      </details>
                    )}
                  </div>
                </Held>

                {shelf}
                <PlaceCredit {...origins} photo={photo} />
              </>
            )}
            {!askFirst && ask}
            {blocked && photo && <PhotoLine photo={photo} />}
          </div>

          {/* The itinerary is a sheet of paper; on a phone, the bar at the
            foot of the screen. */}
          {finished ? (
            report && (
              <div key="beside" className="max-w-[700px] min-w-0">
                <PlanReport
                  tripId={tripId}
                  report={report}
                  readOnly={readOnly}
                  onChoose={choose}
                  onHide={() => setReportHidden(true)}
                />
              </div>
            )
          ) : (
            <aside
              key="sheet"
              aria-label={sheetName}
              data-foot-bar
              className="fixed inset-x-3 bottom-3 z-10 lg:relative lg:inset-auto lg:z-auto lg:mt-0"
            >
              <div className="relative overflow-hidden rounded-sheet bg-card shadow-[0_0_0_1px_rgb(29_26_22/0.1),0_12px_32px_rgb(29_26_22/0.08)] lg:overflow-visible lg:px-[22px] lg:pt-[22px] lg:pb-[26px]">
                <button
                  type="button"
                  data-qa="itinerary-toggle"
                  aria-expanded={sheetOpen}
                  aria-controls="itinerary-sheet"
                  onClick={() => setSheetOpen((open) => !open)}
                  // The phone's postmark is pressed inside this bar, so it grows to hold it.
                  className={`flex w-full items-center gap-2.5 px-[18px] text-ink lg:hidden ${stamped ? "min-h-20" : "min-h-14"} ${sheetOpen ? "border-b border-row-edge" : ""}`}
                >
                  <span className="font-serif text-[19px]">{sheetName}</span>
                  {!blocked && (
                    <small className="ml-auto font-sans text-[13px] text-muted">
                      {chosenSlots} of {slots.length} chosen
                    </small>
                  )}
                  <svg
                    aria-hidden
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`${blocked ? "ml-auto" : ""} ${sheetOpen ? "rotate-180" : ""}`}
                  >
                    <path d="M3 9l4-4 4 4" />
                  </svg>
                </button>
                {stamped && (
                  <span
                    aria-hidden
                    data-qa="picked-stamp"
                    className="pick-stamp pick-stamp-bar"
                  >
                    Picked
                    <br />
                    {shortDayLabel(stamped.date)}
                    <br />
                    {stamped.start}
                  </span>
                )}
                <div
                  id="itinerary-sheet"
                  className={
                    sheetOpen
                      ? "max-h-[65vh] overflow-y-auto overscroll-contain p-4 lg:max-h-none lg:overflow-visible lg:p-0"
                      : "hidden lg:block"
                  }
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className={`hidden lg:block ${cardTitle}`}>
                      {sheetName}
                    </h2>
                    {blocked ? (
                      <span className="font-sans text-[13px] text-muted">
                        becomes the itinerary
                      </span>
                    ) : (
                      undoButton
                    )}
                  </div>
                  {blocked ? (
                    <div className="mt-4">{tripSoFar}</div>
                  ) : (
                    <>
                      {/* The count of chosen slots and the build (3A). */}
                      <div className="mt-2.5 mb-3 grid gap-[7px] font-sans text-[13px] text-muted">
                        <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
                          <span>
                            {chosenSlots} of {slots.length} slots chosen
                          </span>
                          {buildRest}
                        </div>
                        <span
                          aria-hidden
                          className="block h-[3px] overflow-hidden rounded-full bg-ink/12"
                        >
                          <i
                            className="block h-full bg-ink motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-settle"
                            style={{
                              width: `${slots.length ? (chosenSlots / slots.length) * 100 : 0}%`,
                            }}
                          />
                        </span>
                      </div>
                      <div className="mb-3">{pace}</div>
                      <Held while={catching}>{itinerary}</Held>
                    </>
                  )}
                </div>
              </div>
            </aside>
          )}
          {finished && report && shelf && (
            <div className="mt-3 lg:col-span-full">{shelf}</div>
          )}
          {/* One place for good, which only the grid moves: in another, the
            booking being typed in it would be lost. */}
          {decided && (
            <div
              key="decided"
              className={
                !finished
                  ? "mt-16 max-w-[640px] md:mt-[72px] lg:col-span-full lg:mt-6 lg:max-w-none xl:mt-4"
                  : report
                    ? "mt-3 min-w-0 lg:col-span-full"
                    : "max-w-[700px] min-w-0 lg:col-start-2 lg:row-start-1"
              }
            >
              {decided}
            </div>
          )}
          {finished && !report && shelf && (
            <div className="mt-3 lg:col-span-full">{shelf}</div>
          )}
          {finished && (
            <div className="mt-3 lg:col-span-full">
              <PlaceCredit {...origins} photo={photo} />
            </div>
          )}
        </div>

        <CloserLook
          place={looking}
          variant="enlarged"
          showPhoto
          onClose={() => setLooking(null)}
          onRemove={readOnly ? undefined : removePlace}
          othersHolding={tripsHolding}
        />
      </section>
    </>
  );
}
