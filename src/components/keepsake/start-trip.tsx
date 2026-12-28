"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  TICKET_MODES,
  ticketInputSchema,
  type PlanningMode,
  type TicketInput,
} from "@/features/trips/contracts";
import { callApi } from "@/lib/trip-api";

import { Stamp } from "./day-stamp";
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
    time: "About 15 minutes",
    note: "you choose every stop",
    go: "Start planning together",
  },
  brief: {
    mode: "QUICK" as PlanningMode,
    title: "Build it for me",
    text: "Fill in one short brief. I build the whole trip and tell you what I assumed. Then you refine it.",
    time: "About 3 minutes",
    note: "change anything after",
    go: "Fill in the brief",
  },
};
type Way = keyof typeof ways;

const typeWord: Record<TicketInput["mode"], string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  FERRY: "Ferry",
};
const input = `${fieldLarge} mt-1.5 block h-12 w-full`;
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
  const [draft, setDraft] = useState({ to: "", time: "", reference: "" });
  const [ticketProblem, setTicketProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function addTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = ticketInputSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      setTicketProblem(
        parsed.error.issues[0]?.path[0] === "arriveDate"
          ? "The arrival is before the departure. Check the two dates."
          : "Fill in where from, where to, and both dates and times.",
      );
      return;
    }
    setTicketProblem(null);
    setTickets((list) => [...list, parsed.data]);
    event.currentTarget.reset();
    setDraft({ to: "", time: "", reference: "" });
  }

  async function begin() {
    setStarting(true);
    setProblem(null);
    const result = await callApi<{ trip: { id: string } }>("/api/v1/trips", {
      method: "POST",
      body: { tickets, planningMode: ways[way].mode },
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
    <div className="grid items-start gap-16 py-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-20 lg:py-14">
      <div className="min-w-0">
        <h1 id="plan-heading" className={`rise ${pageTitle}`} style={rise(0)}>
          How would you like to <em>plan?</em>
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
              className={`group/choice relative flex flex-col overflow-hidden rounded-card border border-row-edge bg-card text-left shadow-sheet active:scale-[0.98] aria-checked:border-ink aria-checked:ring-2 aria-checked:ring-ink ${lift}`}
            >
              <span
                aria-hidden
                className="absolute top-3.5 right-3.5 z-[2] grid size-6 place-items-center rounded-full bg-card text-[13px] text-paper shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.3)] transition-colors duration-150 group-aria-checked/choice:bg-ink group-aria-checked/choice:shadow-none"
              >
                ✓
              </span>
              <span
                aria-hidden
                className="relative block h-32 shrink-0 overflow-hidden bg-tint"
              >
                {outcome[key]}
              </span>
              <span className="block flex-1 px-5 pt-4">
                <span className={`block ${cardTitle}`}>{ways[key].title}</span>
                <span className="mt-2 block text-[15px] leading-normal text-ink/75">
                  {ways[key].text}
                </span>
              </span>
              <span className="mx-5 mt-3 block border-t border-ink/10 pt-3 pb-4 text-[13px] text-muted">
                <span className="font-medium text-ink">{ways[key].time}</span> ·{" "}
                {ways[key].note}
              </span>
            </button>
          ))}
        </div>

        <section
          aria-label="Your tickets"
          className="rise mt-5 rounded-sheet border border-row-edge bg-card shadow-sheet"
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
            <div className="border-t border-dashed border-ink/15 p-[18px] [--notch:var(--color-card)]">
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
                        title={`${typeWord[ticket.mode]} · ${ticket.from} → ${ticket.to}`}
                        note={[ticket.arriveDate, ticket.reference]
                          .filter(Boolean)
                          .join(" · ")}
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
                onSubmit={addTicket}
                className="mt-5 grid rounded-card bg-paper/60 shadow-[inset_0_0_0_1px_rgb(29_26_22/0.12)] md:grid-cols-[minmax(0,1fr)_210px]"
              >
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <fieldset className="flex w-fit max-w-full flex-wrap gap-1 rounded-panel bg-tint p-1 sm:col-span-2">
                    <legend className="sr-only">Kind of ticket</legend>
                    {TICKET_MODES.map((type, index) => (
                      <label
                        key={type}
                        className="cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] text-ink/75 pointer-coarse:py-3 transition-colors duration-150 has-checked:bg-card has-checked:font-medium has-checked:text-ink has-checked:shadow-print has-focus-visible:outline-2 has-focus-visible:outline-terracotta"
                      >
                        <input
                          type="radio"
                          name="mode"
                          value={type}
                          defaultChecked={index === 0}
                          className="sr-only"
                        />
                        {typeWord[type]}
                      </label>
                    ))}
                  </fieldset>
                  <label className={fieldLabel}>
                    From
                    <input name="from" required className={input} />
                  </label>
                  <label className={fieldLabel}>
                    To
                    <input
                      name="to"
                      required
                      className={input}
                      value={draft.to}
                      onChange={(e) =>
                        setDraft({ ...draft, to: e.target.value })
                      }
                    />
                  </label>
                  <label className={fieldLabel}>
                    Leaves on
                    <input
                      name="departDate"
                      type="date"
                      required
                      className={input}
                    />
                  </label>
                  <label className={fieldLabel}>
                    Leaves at
                    <input
                      name="departTime"
                      type="time"
                      required
                      className={input}
                    />
                  </label>
                  <label className={fieldLabel}>
                    Arrives on
                    <input
                      name="arriveDate"
                      type="date"
                      required
                      className={input}
                    />
                  </label>
                  <label className={fieldLabel}>
                    Arrives at
                    <input
                      name="arriveTime"
                      type="time"
                      required
                      className={input}
                      value={draft.time}
                      onChange={(e) =>
                        setDraft({ ...draft, time: e.target.value })
                      }
                    />
                  </label>
                  <label className={`${fieldLabel} sm:col-span-2`}>
                    Flight or train number · optional
                    <input
                      name="reference"
                      className={input}
                      value={draft.reference}
                      onChange={(e) =>
                        setDraft({ ...draft, reference: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="flex flex-col gap-4 border-t border-dashed border-ink/15 p-5 md:border-t-0 md:border-l">
                  <p className={stampLabel}>On your itinerary</p>
                  <p aria-live="polite">
                    <span className="block font-serif text-[40px] leading-none tracking-[-0.02em]">
                      {draft.time || "--:--"}
                    </span>
                    <span className="mt-2 block text-[13px] text-muted">
                      {draft.to
                        ? `${draft.reference || "Arrive"} · ${draft.to}`
                        : "Your arrival will show here"}
                    </span>
                  </p>
                  <p role="alert" className="text-[13px] text-stamp">
                    {ticketProblem}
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

      {/* Keepsakes beside the questions: a print, a postmark and a postcard waiting to be written. */}
      <aside
        className="rise relative hidden h-[600px] lg:block"
        style={rise(2)}
      >
        <svg
          aria-hidden
          viewBox="0 0 560 640"
          fill="none"
          className="absolute -inset-x-10 -top-5 bottom-0 stroke-terracotta/35"
        >
          {[120, 138, 156, 174, 192].map((y) => (
            <path
              key={y}
              d={`M0 ${y}c70-30 140 30 210 0s140-30 210 0 140 30 210 0`}
            />
          ))}
          <circle cx="470" cy="150" r="62" />
          <circle cx="470" cy="150" r="54" />
          <path d="M20 600C140 470 300 440 520 520" strokeDasharray="3 7" />
        </svg>
        <div className="absolute top-2 left-14 w-[330px] rotate-[2.5deg] rounded-photo bg-card p-2.5 shadow-print">
          {/* eslint-disable-next-line @next/next/no-img-element -- static sample photos */}
          <img
            src="/prototype/photos/alfama-tram.jpg"
            alt=""
            className="aspect-[3/3.3] w-full rounded-photo object-cover outline outline-1 -outline-offset-1 outline-black/10"
          />
          <p className="mt-1.5 text-right text-[11px] text-muted">
            Photo: <PhotoCredit photo="alfama-tram" />
          </p>
        </div>
        <span
          aria-hidden
          className="absolute top-[430px] -right-3 rotate-[14deg]"
        >
          <Stamp label="PAR AVION" spoken="" />
        </span>
        <div
          aria-hidden
          className="absolute bottom-6 left-0 w-[300px] -rotate-[4deg] rounded-photo bg-stamp-paper px-6 pt-6 pb-8 shadow-print"
        >
          <span className="absolute top-[18px] right-[18px] grid h-[62px] w-[52px] place-items-center rounded-photo border-[1.5px] border-dashed border-ink/30 text-center font-mono text-[11px] leading-snug text-muted">
            PLACE STAMP HERE
          </span>
          <p className="font-serif text-[28px] leading-[1.12] italic">
            Your next trip
            <br />
            starts here.
          </p>
          <span className="mt-4 block h-7 w-[62%] border-y border-ink/10 bg-[linear-gradient(var(--color-row-edge),var(--color-row-edge))] bg-[length:100%_1px] bg-center bg-no-repeat" />
        </div>
      </aside>
    </div>
  );
}
