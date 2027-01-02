"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";

import type { City } from "@/features/places/contracts";
import {
  COMMITMENT_KINDS,
  commitmentInputSchema,
  TICKET_MODES,
  TIME_SHAPES,
  windowOf,
  windowWords,
  type Clash,
  type CommitmentDto,
  type CommitmentKind,
  type Located,
  type TimeShape,
} from "@/features/trips/contracts";
import { inOrder } from "@/lib/in-order";
import { changeTrip } from "@/lib/trip-api";

import { longDayLabel } from "./format";
import { StayAddress } from "./stay-address";
import {
  button,
  buttonSecond,
  eyebrow,
  fieldControl,
  fieldLabel,
  openPaper,
  quiet,
} from "./styles";
import { inWords, TicketStub } from "./ticket-stub";
import { useKeepFocus } from "./use-keep-focus";
import { WindowRow } from "./window-row";

const kindWord: Record<CommitmentKind, string> = {
  TRANSPORT: "Transport",
  STAY: "Stay",
  RESERVATION: "Reservation",
  MUST_SEE: "Must-see",
  OTHER: "Other",
};

const modeWord: Record<(typeof TICKET_MODES)[number], string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  FERRY: "Ferry",
};

const shapeWord: Record<TimeShape, string> = {
  AFTER: "Any time after",
  BEFORE: "Any time before",
  ANY: "Any time that day",
  BETWEEN: "Between two times",
};

/** Where a ticket leaves from and where it goes: both or neither. */
const TICKET_ENDS = [
  { name: "origin", label: "From" },
  { name: "destination", label: "To" },
] as const;
type TicketEnd = (typeof TICKET_ENDS)[number]["name"];

type Saved = { commitments: CommitmentDto[]; clashes: Clash[] };

/** The one form for everything already decided: to add it, and to change it. */
export function CommitmentForm({
  commitment,
  cities,
  submitWord,
  busy,
  onSubmit,
  onCancel,
}: {
  commitment?: CommitmentDto;
  cities: City[];
  submitWord: string;
  busy: boolean;
  onSubmit: (input: object, form: HTMLFormElement) => void;
  onCancel?: () => void;
}) {
  const [problem, setProblem] = useState<{
    message: string;
    /** The ticket's end it is about, if it is about one. */
    end: TicketEnd | null;
  } | null>(null);
  const initialKind = commitment?.kind ?? "RESERVATION";
  const endsId = useId();
  const [kind, setKind] = useState<CommitmentKind>(initialKind);
  const [shape, setShape] = useState<TimeShape | "">(
    commitment?.timeShape ?? "",
  );
  const [located, setLocated] = useState<Located | null>(
    commitment?.located ?? null,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const entries = [...new FormData(form)].map(([name, value]) => [
      name,
      value === "" ? null : value,
    ]);
    const parsed = commitmentInputSchema.safeParse({
      ...Object.fromEntries(entries),
      located: kind === "STAY" ? located : null,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const end = TICKET_ENDS.find(({ name }) => name === issue?.path[0]);
      // The message is on the page before its field is focused and read out.
      flushSync(() =>
        setProblem({
          message: issue?.message ?? "Check the details.",
          end: end?.name ?? null,
        }),
      );
      if (end) {
        form.querySelector<HTMLInputElement>(`[name="${end.name}"]`)?.focus();
      }
      return;
    }
    setProblem(null);
    onSubmit(parsed.data, form);
  }

  return (
    <form
      onSubmit={submit}
      onReset={() => {
        setKind(initialKind);
        setShape(commitment?.timeShape ?? "");
        setLocated(commitment?.located ?? null);
      }}
      className="mt-3 grid gap-3 sm:grid-cols-2"
    >
      <label className={`${fieldLabel} sm:col-span-2`}>
        What
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={commitment?.title}
          className={fieldControl}
        />
      </label>
      <label className={fieldLabel}>
        Kind
        <select
          name="kind"
          defaultValue={initialKind}
          onChange={(event) => {
            const next = event.target.value as CommitmentKind;
            setKind(next);
            // A ticket has set times, so its "From" is only ever a place.
            if (next === "TRANSPORT") setShape("");
          }}
          className={fieldControl}
        >
          {COMMITMENT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kindWord[kind]}
            </option>
          ))}
        </select>
      </label>
      {kind === "TRANSPORT" && (
        <fieldset className="flex flex-wrap gap-1 rounded-full bg-tint p-1 sm:col-span-2 sm:w-fit">
          <legend className="sr-only">Kind of ticket</legend>
          {TICKET_MODES.map((mode) => (
            <label
              key={mode}
              className="cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] pointer-coarse:py-3 text-ink/80 has-checked:bg-card has-checked:font-medium has-checked:text-ink has-checked:shadow-print has-focus-visible:outline-2 has-focus-visible:outline-terracotta"
            >
              <input
                type="radio"
                name="transportMode"
                value={mode}
                required
                defaultChecked={commitment?.transportMode === mode}
                className="sr-only"
              />
              {modeWord[mode]}
            </label>
          ))}
        </fieldset>
      )}
      {kind === "TRANSPORT" &&
        TICKET_ENDS.map(({ name, label }) => (
          <label key={name} className={fieldLabel}>
            {label} (optional)
            <input
              name={name}
              maxLength={120}
              defaultValue={commitment?.transport?.[name] ?? ""}
              // What it asked for is being given: the message goes.
              onInput={() => problem?.end && setProblem(null)}
              aria-invalid={problem?.end === name || undefined}
              aria-describedby={problem?.end === name ? endsId : undefined}
              className={fieldControl}
            />
          </label>
        ))}
      {kind === "TRANSPORT" && problem?.end && (
        <p
          id={endsId}
          role="alert"
          className="text-[13px] text-stamp sm:col-span-2"
        >
          {problem.message}
        </p>
      )}
      <label className={fieldLabel}>
        Date
        <input
          name="date"
          type="date"
          defaultValue={commitment?.date ?? ""}
          className={fieldControl}
        />
      </label>
      {kind !== "TRANSPORT" && (
        <label className={fieldLabel}>
          Time reads as
          <select
            name="timeShape"
            value={shape}
            onChange={(event) => setShape(event.target.value as TimeShape | "")}
            className={fieldControl}
          >
            <option value="">A set time</option>
            {TIME_SHAPES.map((value) => (
              <option key={value} value={value}>
                {shapeWord[value]}
              </option>
            ))}
          </select>
        </label>
      )}
      {shape !== "ANY" && (
        <label className={fieldLabel}>
          {shape === "" || shape === "BETWEEN"
            ? `${shape === "" ? "Starts at" : "From"} (${shape === "" ? "optional" : "required"})`
            : shape === "AFTER"
              ? "From"
              : "By"}
          <input
            name="startTime"
            type="time"
            required={shape !== ""}
            defaultValue={commitment?.startTime ?? ""}
            className={fieldControl}
          />
        </label>
      )}
      {(shape === "" ||
        shape === "BETWEEN" ||
        (kind === "STAY" && shape === "AFTER")) && (
        <label className={fieldLabel}>
          {shape === "BETWEEN" ? "To" : "Ends at (optional)"}
          <input
            name="endTime"
            type="time"
            required={shape === "BETWEEN"}
            defaultValue={commitment?.endTime ?? ""}
            className={fieldControl}
          />
        </label>
      )}
      {(shape === "" || (kind === "STAY" && shape === "AFTER")) && (
        <label className={fieldLabel}>
          Ends on another day (optional)
          <input
            name="endDate"
            type="date"
            defaultValue={commitment?.endDate ?? ""}
            className={fieldControl}
          />
        </label>
      )}
      <label className={fieldLabel}>
        Booking reference (optional)
        <input
          name="reference"
          maxLength={80}
          defaultValue={commitment?.reference ?? ""}
          className={fieldControl}
        />
      </label>
      <label className={`${fieldLabel} sm:col-span-2`}>
        Note (optional)
        <input
          name="note"
          maxLength={500}
          defaultValue={commitment?.note ?? ""}
          className={fieldControl}
        />
      </label>
      {kind === "STAY" && (
        <div className="sm:col-span-2">
          <StayAddress cities={cities} value={located} onChange={setLocated} />
        </div>
      )}
      <p role="alert" className="text-[13px] text-stamp sm:col-span-2">
        {!problem?.end && problem?.message}
      </p>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={button}>
          {submitWord}
        </button>
        {onCancel && (
          <button type="button" className={buttonSecond} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Names what would go, and what goes with it. */
export function removeQuestion(
  c: Pick<CommitmentDto, "title" | "reference" | "note">,
): string {
  const along = [c.reference && "booking reference", c.note && "note"].filter(
    Boolean,
  );
  const lost =
    along.length > 0
      ? ` Its ${along.join(" and ")} ${along.length > 1 ? "go" : "goes"} too.`
      : "";
  return `Remove ${inWords(c.title)}?${lost}`;
}

/** The step between "Remove" and removing, as in the closer look. */
export function RemoveStep({
  commitment,
  busy,
  onRemove,
  onKeep,
}: {
  commitment: Pick<CommitmentDto, "title" | "reference" | "note">;
  busy: boolean;
  onRemove: () => void;
  onKeep: () => void;
}) {
  return (
    <div
      // A tap on the words keeps the focus in here, where Escape is heard.
      tabIndex={-1}
      className="mt-2 outline-none"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onKeep();
      }}
    >
      <p role="alert" className="text-[15px] [overflow-wrap:anywhere]">
        {removeQuestion(commitment)}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          autoFocus
          className={`${buttonSecond} max-w-full`}
          disabled={busy}
          // The tap or key press that asked the question does not answer it.
          onKeyDown={(event) => event.repeat && event.preventDefault()}
          onClick={(event) => event.detail < 2 && onRemove()}
        >
          <span className="truncate">Remove {inWords(commitment.title)}</span>
        </button>
        <button
          type="button"
          className={quiet}
          disabled={busy}
          onClick={onKeep}
        >
          Keep it
        </button>
      </div>
    </div>
  );
}

/**
 * Things already decided (PRD 10). With a time a commitment is a ticket stub;
 * without one it is a must-include. Clashing commitments are both kept and
 * pointed out: the traveller decides between them (TB-FIX-06).
 */
export function TripCommitments({
  tripId,
  revision,
  initial,
  cities,
  readOnly,
  headingClass = eyebrow,
  asStep = false,
}: {
  tripId: string;
  revision: number;
  initial: Saved;
  /** The trip's cities: an address is looked up near one of them. */
  cities: City[];
  readOnly: boolean;
  headingClass?: string;
  /** Alone as a step of the brief, whose headline already names it. */
  asStep?: boolean;
}) {
  const router = useRouter();
  // What our own last change returned, shown until the page reloads past it.
  const [local, setLocal] = useState<{ revision: number; saved: Saved } | null>(
    null,
  );
  const { commitments, clashes } =
    local && local.revision >= revision ? local.saved : initial;
  const [editing, setEditing] = useState<string | null>(null);
  /** The one whose removal is being asked about. */
  const [removing, setRemoving] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const [order] = useState(inOrder);
  const [busy, setBusy] = useState(false);
  useKeepFocus(busy);
  const [problem, setProblem] = useState<string | null>(null);
  const titleOf = (id: string) =>
    inWords(
      commitments.find((commitment) => commitment.id === id)?.title ??
        "another",
    );

  // The dashed box: always under a step's tickets, and wherever none are.
  const boxed = asStep || commitments.length === 0;

  async function send(
    method: "POST" | "PATCH" | "DELETE",
    commitmentId: string | null,
    body?: object,
  ) {
    const result = await order.change(() => {
      setBusy(true);
      setProblem(null);
      return changeTrip<Saved>(
        tripId,
        revision,
        method,
        body,
        commitmentId ? `/commitments/${commitmentId}` : "/commitments",
      );
    });
    // The second tap of a double one: the first is on its way.
    if (!result) return false;
    setBusy(false);
    if (result.ok) {
      if (result.revision !== null) {
        setLocal({ revision: result.revision, saved: result.data });
      }
    } else {
      setProblem(result.message);
    }
    router.refresh();
    return result.ok;
  }

  /** Closes the question and moves to what stands in its place. */
  function closeQuestion(focus: string) {
    flushSync(() => setRemoving(null));
    section.current?.querySelector<HTMLElement>(focus)?.focus();
  }

  const add = !readOnly && (
    <details className="open:basis-full">
      <summary
        className={`${quiet} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        Add something already decided
      </summary>
      <CommitmentForm
        cities={cities}
        submitWord="Add"
        busy={busy}
        onSubmit={async (commitment, form) => {
          if (await send("POST", null, { commitment })) form.reset();
        }}
      />
    </details>
  );

  return (
    <section
      ref={section}
      data-qa="commitments"
      aria-labelledby="commitments-heading"
      className="@container"
    >
      <h2
        id="commitments-heading"
        // Takes the focus once something is removed, as its buttons are gone.
        tabIndex={-1}
        className={`${asStep ? "sr-only" : headingClass} outline-none`}
      >
        Already decided
      </h2>
      <p role="alert" className="mt-1 text-[15px] text-stamp">
        {clashes.length > 0 &&
          `${clashes.length === 1 ? "Two of these overlap" : "Some of these overlap"}. I have kept them all; change whichever is wrong.`}
        {problem && ` ${problem}`}
      </p>
      <ul
        className={`mt-2 empty:hidden ${asStep ? "space-y-3.5" : "space-y-3 @2xl:grid @2xl:grid-cols-2 @2xl:items-start @2xl:gap-x-8 @2xl:gap-y-5 @2xl:space-y-0"}`}
      >
        {commitments.map((c) => {
          const against = clashes
            .filter((clash) => clash.first === c.id || clash.second === c.id)
            .map((clash) =>
              titleOf(clash.first === c.id ? clash.second : clash.first),
            );
          const note = [
            // A ticket's own title says what it is; anything else says its kind.
            !/^(Flight|Train|Bus|Ferry)\b/.test(c.title) && kindWord[c.kind],
            c.date ? longDayLabel(c.date, true) : "Date to be set",
            // A ticket's end is its arrival, perhaps on another day.
            c.endTime &&
              `${c.kind === "TRANSPORT" ? "arrives" : c.kind === "STAY" ? "check out by" : "until"} ${c.endDate && c.endDate !== c.date ? `${longDayLabel(c.endDate)} ` : ""}${c.endTime}`,
            c.reference,
          ]
            .filter(Boolean)
            .join(", ");

          if (editing === c.id) {
            return (
              <li key={c.id} className="rounded-sheet bg-card p-4 shadow-sheet">
                <p className="font-sans text-[13px] font-medium">
                  Change “{inWords(c.title)}”
                </p>
                <CommitmentForm
                  commitment={c}
                  cities={cities}
                  submitWord="Save changes"
                  busy={busy}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (commitment) => {
                    const saved = await send("PATCH", c.id, { commitment });
                    if (saved) setEditing(null);
                  }}
                />
              </li>
            );
          }

          const window = windowOf(c);
          const words = window ? windowWords(c, window) : null;
          return (
            <li key={c.id}>
              {window && words ? (
                <WindowRow
                  time={
                    window.shape === "ANY" ? "any" : (window.from ?? window.to!)
                  }
                  title={words.title}
                  note={[note, words.note].filter(Boolean).join(", ")}
                  window={window}
                />
              ) : c.startTime ? (
                <TicketStub
                  time={c.startTime}
                  title={c.title}
                  note={note}
                  reservation={c.kind === "RESERVATION"}
                />
              ) : (
                <div className="rounded-photo border-[1.5px] border-dashed border-ink/25 px-4 py-3 text-[15px]">
                  <span className="block [overflow-wrap:anywhere]">
                    {inWords(c.title)}
                  </span>
                  <span className="block font-sans text-[13px] text-muted">
                    {note}, no time yet, I will fit it in first
                  </span>
                </div>
              )}
              {c.note && (
                <p className="mt-1 font-sans text-[13px] text-muted [overflow-wrap:anywhere]">
                  {c.note}
                </p>
              )}
              {c.located && (
                <p className="mt-1 font-sans text-[13px] text-muted [overflow-wrap:anywhere]">
                  {c.located.address}
                </p>
              )}
              {against.length > 0 && (
                <p className="mt-1 font-sans text-[13px] font-medium text-stamp">
                  Overlaps with {against.join(" and ")}.
                </p>
              )}
              {!readOnly && removing === c.id && (
                <RemoveStep
                  commitment={c}
                  busy={busy}
                  onRemove={async () => {
                    if (await send("DELETE", c.id)) {
                      closeQuestion("#commitments-heading");
                    }
                  }}
                  onKeep={() => closeQuestion(`[data-remove="${c.id}"]`)}
                />
              )}
              {!readOnly && removing !== c.id && (
                <div className="flex gap-x-5">
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => setEditing(c.id)}
                  >
                    Change
                    <span className="sr-only"> {inWords(c.title)}</span>
                  </button>
                  <button
                    type="button"
                    data-remove={c.id}
                    disabled={busy}
                    className={quiet}
                    onClick={() => setRemoving(c.id)}
                  >
                    Remove
                    <span className="sr-only"> {inWords(c.title)}</span>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {/* One box whether or not it is drawn: a form being filled in stays. */}
      {(boxed || add) && (
        <div
          className={
            boxed
              ? `${openPaper} ${asStep ? "mt-5" : "mt-3"} flex flex-wrap items-center justify-between gap-x-5 gap-y-0.5`
              : "mt-4 lg:max-w-[640px]"
          }
        >
          {boxed && (
            <p className="max-w-[62ch] text-pretty">
              {commitments.length === 0
                ? "Nothing yet. Add a booked flight, a hotel, a reservation or a sight you will not miss, and I will plan around it."
                : "A hotel, another ticket, a sight you will not miss?"}
            </p>
          )}
          {add}
        </div>
      )}
    </section>
  );
}
