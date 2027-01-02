"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import {
  TICKET_MODES,
  ticketInputSchema,
  type PlanningMode,
  type TicketInput,
} from "@/features/trips/contracts";
import { callApi } from "@/lib/trip-api";

import { dateRange, longDayLabel } from "./format";
import { LuggageTag } from "./luggage-tag";
import { PhotoCredit } from "./photo-credit";
import {
  button,
  buttonLarge,
  cardTitle,
  fieldLabel,
  fieldLarge,
  lift,
  pageTitle,
  quiet,
  stampLabel,
} from "./styles";
import { TicketStub } from "./ticket-stub";

/** Where the sample prototype goes instead of saving a trip. */
export type SampleLinks = { together: string; brief: string; back: string };

const ways = {
  together: {
    mode: "GUIDED" as PlanningMode,
    title: "Plan it together",
    text: "I ask a few questions, then show you three places at a time. You pick, and the trip takes shape.",
    note: "you choose every stop",
    go: "Start planning together",
  },
  brief: {
    mode: "QUICK" as PlanningMode,
    title: "Build it for me",
    text: "Fill in one short brief. I build the whole trip and tell you what I assumed. Then you refine it.",
    note: "change anything after",
    go: "Fill in the brief",
  },
};
type Way = keyof typeof ways;
/**
 * How long each way takes, such as "About 15 minutes". Nothing is shown until
 * somebody has timed it with real travellers: fill in the measured words here.
 */
const measured: Partial<Record<Way, string>> = {};

const typeWord: Record<TicketInput["mode"], string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  FERRY: "Ferry",
};
const input = `${fieldLarge} mt-1.5 block h-12 w-full`;
/** The form's fields in reading order. All but the last are needed. */
const ticketFields = [
  { name: "from", label: "From", maxLength: 120 },
  { name: "to", label: "To", maxLength: 120 },
  { name: "departDate", label: "Leaves on", type: "date" },
  { name: "departTime", label: "Leaves at", type: "time" },
  { name: "arriveDate", label: "Arrives on", type: "date" },
  { name: "arriveTime", label: "Arrives at", type: "time" },
  {
    name: "reference",
    label: "Flight or train number (optional)",
    maxLength: 80,
  },
] as const;
type TicketField = (typeof ticketFields)[number]["name"];
type TicketDraft = Record<TicketField, string> & { mode: TicketInput["mode"] };
type TicketProblem = { field: TicketField; message: string };
export const NO_TICKET: TicketDraft = {
  mode: TICKET_MODES[0],
  from: "",
  to: "",
  departDate: "",
  departTime: "",
  arriveDate: "",
  arriveTime: "",
  reference: "",
};

/** The ticket in the form, or the first field that keeps it from being one. */
export function readTicket(
  draft: TicketDraft,
): { ticket: TicketInput } | { problem: TicketProblem } {
  const missing = ticketFields.find(
    ({ name }) => name !== "reference" && !draft[name].trim(),
  );
  if (missing) {
    return {
      problem: {
        field: missing.name,
        message: "Fill this in to add the ticket.",
      },
    };
  }
  const parsed = ticketInputSchema.safeParse(draft);
  if (parsed.success) return { ticket: parsed.data };
  const at = parsed.error.issues[0]?.path[0];
  const field = ticketFields.find(({ name }) => name === at)?.name;
  return {
    problem:
      !field || field === "arriveDate"
        ? {
            field: "arriveDate",
            message:
              "The arrival is before the departure. Check the two dates.",
          }
        : { field, message: "Check this." },
  };
}

/**
 * The tickets a trip starts with: those added, and the one still in the form
 * (TB-STA-02). An unfinished one is a problem; an untouched form is not.
 */
export function ticketsToStart(
  added: TicketInput[],
  draft: TicketDraft,
): { tickets: TicketInput[] } | { problem: TicketProblem } {
  if (ticketFields.every(({ name }) => !draft[name].trim())) {
    return { tickets: added };
  }
  const read = readTicket(draft);
  return "problem" in read ? read : { tickets: [...added, read.ticket] };
}

// Blocks arrive one after another, in reading order.
const rise = (i: number) => ({ "--i": i }) as CSSProperties;
const slip =
  "absolute top-4 left-1/2 block w-[256px] -translate-x-1/2 rounded-photo bg-card p-3 shadow-print";
const answer =
  "rounded-full px-2.5 py-0.5 shadow-[inset_0_0_0_1px_rgb(29_26_22/0.25)]";

/** What each way gives you, in small: a question to answer, or a built day. */
const outcome: Record<Way, ReactNode> = {
  together: (
    <span className={`${slip} -rotate-2`}>
      <span className="block font-serif text-[17px] leading-tight italic">
        How full should a day be?
      </span>
      <span className="mt-3 flex flex-wrap gap-1.5 text-[13px]">
        <span className="rounded-full bg-ink px-2.5 py-0.5 text-paper">
          Relaxed
        </span>
        <span className={answer}>In between</span>
        <span className={answer}>Full</span>
      </span>
    </span>
  ),
  brief: (
    <span className={`${slip} rotate-2`}>
      {[
        ["09:30", "Meiji Jingu"],
        ["13:00", "Yanaka Ginza"],
        ["17:00", "Senso-ji"],
      ].map(([time, place]) => (
        <span
          key={time}
          className="flex items-baseline gap-3 border-b border-ink/10 py-1 last:border-b-0"
        >
          <span className="font-mono text-[11px] text-muted tabular-nums">
            {time}
          </span>
          <span className="font-serif text-[15px]">{place}</span>
        </span>
      ))}
    </span>
  ),
};

const credit = (
  <>
    Photo: <PhotoCredit photo="alfama-tram" />
  </>
);
/** Shown in two places, one at each width, so neither is fetched before it is seen. */
function TramPhoto({ className }: { className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- two sizes, both made by hand
    <img
      src="/prototype/photos/alfama-tram-wide.jpg"
      srcSet="/prototype/photos/alfama-tram.jpg 960w, /prototype/photos/alfama-tram-wide.jpg 2000w"
      // Cropped at the sides beside the questions, so it is drawn wider than its column.
      sizes="(min-width: 1024px) 90vw, 66vw"
      loading="lazy"
      fetchPriority="high"
      alt="Tram tracks curving up a cobbled street in Alfama"
      className={`object-cover ${className}`}
    />
  );
}

/**
 * The start of a trip: tickets already held, then how to plan (PRD 5). With
 * `sample` it is the design prototype and saves nothing; without, it creates
 * the trip and opens it.
 */
export function StartTrip({ sample }: { sample?: SampleLinks }) {
  const router = useRouter();
  const [way, setWay] = useState<Way>("together");
  const [addingTickets, setAddingTickets] = useState(false);
  const [tickets, setTickets] = useState<TicketInput[]>([]);
  const [draft, setDraft] = useState(NO_TICKET);
  const [ticketProblem, setTicketProblem] = useState<TicketProblem | null>(
    null,
  );
  const ticketForm = useRef<HTMLFormElement>(null);
  const problemId = useId();
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** Shows what the ticket lacks, and moves to that field. */
  function showProblem(problem: TicketProblem) {
    // The form and the message are on the page before the field is focused.
    flushSync(() => {
      setAddingTickets(true);
      setTicketProblem(problem);
    });
    const field = ticketForm.current?.querySelector<HTMLInputElement>(
      `[name="${problem.field}"]`,
    );
    // In the middle, so its label is in view too.
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }

  /** The list with the form's ticket in it, and the form empty again. */
  function keepTickets(list: TicketInput[]) {
    setTickets(list);
    setDraft(NO_TICKET);
    setTicketProblem(null);
  }

  function addTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const read = readTicket(draft);
    if ("problem" in read) showProblem(read.problem);
    else keepTickets([...tickets, read.ticket]);
  }

  async function begin() {
    const start = ticketsToStart(tickets, draft);
    if ("problem" in start) {
      showProblem(start.problem);
      return;
    }
    keepTickets(start.tickets);
    setStarting(true);
    setProblem(null);
    const result = await callApi<{ trip: { id: string } }>("/api/v1/trips", {
      method: "POST",
      body: { tickets: start.tickets, planningMode: ways[way].mode },
    });
    if (result.ok) {
      // Quick plan begins with its brief; Guided planning with the conversation.
      router.push(
        `/trips/${result.data.trip.id}${ways[way].mode === "QUICK" ? "/brief" : ""}`,
      );
      return;
    }
    setStarting(false);
    setProblem(result.message);
  }

  return (
    <div className="grid items-start gap-3.5 pb-8 lg:grid-cols-[minmax(0,1fr)_var(--side)] lg:gap-16 lg:[--side:340px] xl:gap-20 xl:[--side:440px] lg:py-14">
      <div className="mx-[calc(50%-50vw)] mt-3.5 mb-2 h-[150px] bg-sky lg:hidden">
        <TramPhoto className="size-full object-[50%_78%]" />
      </div>
      <div className="min-w-0">
        <h1 id="plan-heading" className={`rise ${pageTitle}`} style={rise(0)}>
          How would you like to plan?
        </h1>
        <p
          className="rise mt-4 text-[17px] text-pretty text-ink/75"
          style={rise(1)}
        >
          Both end in the same place: an itinerary you can keep changing.
        </p>

        <div
          role="radiogroup"
          aria-labelledby="plan-heading"
          className="rise mt-6 grid gap-4 sm:grid-cols-2"
          style={rise(2)}
        >
          {(Object.keys(ways) as Way[]).map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={way === key}
              onClick={() => setWay(key)}
              className={`group/choice relative flex flex-col overflow-hidden rounded-paper border border-ink/14 bg-card text-left shadow-sheet active:scale-[0.98] aria-checked:border-ink aria-checked:ring-2 aria-checked:ring-ink ${lift}`}
            >
              <span
                aria-hidden
                className="absolute top-3.5 right-3.5 z-[2] grid size-6 place-items-center rounded-full bg-card text-[13px] text-transparent shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.3)] transition-colors duration-150 group-aria-checked/choice:bg-ink group-aria-checked/choice:text-paper group-aria-checked/choice:shadow-none"
              >
                ✓
              </span>
              <span
                aria-hidden
                className="relative block h-32 shrink-0 overflow-hidden bg-sky"
              >
                {outcome[key]}
              </span>
              <span className="block flex-1 px-5 pt-4">
                <span className={`block ${cardTitle}`}>{ways[key].title}</span>
                <span className="mt-2 block text-[15px] leading-normal text-ink/75">
                  {ways[key].text}
                </span>
              </span>
              <span className="mx-5 mt-3 block border-t border-ink/10 pt-3 pb-4 text-[13px] text-muted first-letter:uppercase">
                {measured[key] && (
                  <>
                    <span className="font-medium text-ink">
                      {measured[key]}
                    </span>
                    ,{" "}
                  </>
                )}
                {ways[key].note}
              </span>
            </button>
          ))}
        </div>

        <section
          aria-label="Your tickets"
          // An outline while nothing is booked; paper once there is a ticket.
          className={`rise mt-5 rounded-[4px] border-[1.5px] ${tickets.length === 0 ? "border-dashed border-ink/50" : "border-ink/14 bg-card shadow-sheet"}`}
          style={rise(3)}
        >
          <div className="flex items-center gap-3.5 px-[18px] py-3 text-[15px]">
            <span className="font-medium">Tickets</span>
            <span className="flex-1 text-muted">
              {tickets.length === 0
                ? "Not booked yet"
                : `${tickets.length} added`}
            </span>
            <button
              type="button"
              aria-expanded={addingTickets}
              className={quiet}
              onClick={() => setAddingTickets((open) => !open)}
            >
              {addingTickets ? "Done" : "Change"}
            </button>
          </div>

          {addingTickets && (
            <div className="border-t border-dashed border-ink/15 p-[18px]">
              <p className="max-w-[32rem] text-[15px] text-muted">
                Flights or trains you have booked decide your dates and cities,
                so I start from them. Only where and when matter.
              </p>
              {tickets.length > 0 && (
                <ul className="mt-4 space-y-2.5">
                  {tickets.map((ticket, index) => (
                    <li key={index}>
                      <TicketStub
                        time={ticket.arriveTime}
                        title={`${typeWord[ticket.mode]}, ${ticket.from} to ${ticket.to}`}
                        note={`Arrives ${longDayLabel(ticket.arriveDate, true)}${ticket.reference ? `, ${ticket.reference}` : ""}`}
                      />
                      <button
                        type="button"
                        className={quiet}
                        onClick={() =>
                          setTickets((list) =>
                            list.filter((_, at) => at !== index),
                          )
                        }
                      >
                        Remove
                        <span className="sr-only">
                          {" "}
                          the ticket to {ticket.to}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {/* Shaped like a boarding pass: the form on the left, what it becomes on the right. */}
              <form
                ref={ticketForm}
                // What is missing is said at its field, as when the trip starts.
                noValidate
                onSubmit={addTicket}
                className="mt-5 grid rounded-card bg-paper/60 shadow-[inset_0_0_0_1px_rgb(29_26_22/0.12)] md:grid-cols-[minmax(0,1fr)_210px]"
              >
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <fieldset className="flex w-fit max-w-full flex-wrap gap-1 rounded-panel bg-tint p-1 sm:col-span-2">
                    <legend className="sr-only">Kind of ticket</legend>
                    {TICKET_MODES.map((type) => (
                      <label
                        key={type}
                        className="cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] text-ink/75 pointer-coarse:py-3 transition-colors duration-150 has-checked:bg-card has-checked:font-medium has-checked:text-ink has-checked:shadow-print has-focus-visible:outline-2 has-focus-visible:outline-terracotta"
                      >
                        <input
                          type="radio"
                          name="mode"
                          value={type}
                          checked={draft.mode === type}
                          onChange={() => setDraft({ ...draft, mode: type })}
                          className="sr-only"
                        />
                        {typeWord[type]}
                      </label>
                    ))}
                  </fieldset>
                  {ticketFields.map(({ name, label, ...kind }) => {
                    const wrong =
                      ticketProblem?.field === name ? ticketProblem : null;
                    return (
                      <div
                        key={name}
                        className={name === "reference" ? "sm:col-span-2" : ""}
                      >
                        <label className={fieldLabel}>
                          {label}
                          <input
                            {...kind}
                            name={name}
                            required={name !== "reference"}
                            className={input}
                            value={draft[name]}
                            aria-invalid={wrong ? true : undefined}
                            aria-describedby={wrong ? problemId : undefined}
                            onChange={(e) => {
                              setDraft({ ...draft, [name]: e.target.value });
                              if (wrong) setTicketProblem(null);
                            }}
                          />
                        </label>
                        {wrong && (
                          <p
                            id={problemId}
                            role="alert"
                            className="mt-1.5 text-[13px] text-stamp"
                          >
                            {wrong.message}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-col gap-4 border-t border-dashed border-ink/15 p-5 md:border-t-0 md:border-l">
                  <p className={stampLabel}>On your itinerary</p>
                  <p aria-live="polite">
                    <span className="block font-serif text-[40px] leading-none tracking-[-0.02em]">
                      {draft.arriveTime || "--:--"}
                    </span>
                    <span className="mt-2 block text-[13px] text-muted">
                      {draft.to
                        ? `${draft.reference || "Arrive"}, ${draft.to}`
                        : "Your arrival will show here"}
                    </span>
                  </p>
                  <button
                    type="submit"
                    className={`${button} mt-auto self-start`}
                  >
                    Add this ticket
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          {sample ? (
            <Link href={sample[way]} className={buttonLarge}>
              {ways[way].go}
            </Link>
          ) : (
            <button
              type="button"
              disabled={starting}
              onClick={begin}
              className={buttonLarge}
            >
              {starting ? "Starting your trip…" : ways[way].go}
            </button>
          )}
          <Link href={sample?.back ?? "/home"} className={quiet}>
            Back
          </Link>
        </div>
        <p role="alert" className="mt-3 text-[15px] text-stamp">
          {problem}
        </p>
      </div>

      {/* The photograph fills the window's right side, behind the navigation.
          The tag on it is blank until a ticket says where to. */}
      <aside
        data-photo-behind-nav
        className="relative hidden min-h-[690px] self-stretch lg:block"
      >
        <div className="absolute -top-[132px] -bottom-[150px] left-0 w-[calc(var(--side)+max(40px,50vw-580px))] [clip-path:inset(0_0_0_-120px)]">
          <TramPhoto className="size-full object-[42%_50%]" />
          <p className="absolute right-[18px] bottom-4 rounded-[3px] bg-card px-2.5 py-1 text-[12px]">
            {credit}
          </p>
          <LuggageTag
            title={tickets[0]?.to ?? "Where to?"}
            blank={tickets.length === 0}
            className="absolute! top-44 -left-[58px] w-64 -rotate-[4deg] [--string:230px]"
          >
            <p>
              {tickets[0]
                ? dateRange(
                    tickets[0].arriveDate,
                    tickets[0].arriveDate,
                    "long",
                  )
                : "No city or dates yet"}
            </p>
          </LuggageTag>
        </div>
      </aside>
      <p className="text-[12px] text-muted lg:hidden">{credit}</p>
    </div>
  );
}
