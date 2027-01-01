"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from "react";
import { flushSync } from "react-dom";

import {
  TRACE_ABOUT,
  TRACE_ABOUT_LABELS,
  TRACE_NO_ADDRESS,
  TRACE_NOTE_HINT,
  TRACE_NOTE_MAX,
  TRACE_TITLE,
  type TraceAbout,
  type TraceChoice,
  type TraceFormData,
} from "@/features/memory/contracts";
import { callApi } from "@/lib/trip-api";

import { Problem, Select } from "./facts-fields";
import {
  button,
  buttonSecond,
  cardTitle,
  fieldLabel,
  fieldLarge,
  panel,
  quiet,
} from "./styles";

// "Ask where a place fact comes from" on the profile page (TB-TRU-08,
// TB-TRU-09). A person answers, so no time is promised.

/** How far the places of the chosen trip are. */
export type Places =
  | { at: "none" }
  | { at: "loading" }
  | { at: "ready"; places: TraceChoice[] }
  | { at: "failed"; message: string; again: boolean };

type Values = { tripId: string; placeId: string; about: TraceAbout | null };
type Problems = { trip?: string; place?: string; about?: string };
type Failure = { error: string; message: string };

export function problemsOf(
  { tripId, placeId, about }: Values,
  places: Places,
): Problems {
  // An empty or failed list already says why no place can be chosen.
  const said =
    places.at === "failed" ||
    (places.at === "ready" && places.places.length === 0);
  return {
    ...(!tripId && { trip: "Choose a trip." }),
    ...(!placeId && !said && { place: "Choose a place." }),
    ...(!about && { about: "Choose what it is about." }),
  };
}

// "not_found" has words of its own here: callApi's are about the trip.
export function loadFailure({ error, message }: Failure): Places {
  return error === "not_found"
    ? {
        at: "failed",
        message: "I can’t find this trip any more. Choose another trip.",
        again: false,
      }
    : { at: "failed", message, again: true };
}

export function sendFailure({ error, message }: Failure): {
  place?: string;
  send?: string;
} {
  return error === "not_found"
    ? {
        place:
          "I can’t find this place in your trip any more. Choose it again.",
      }
    : { send: message };
}

export function sentWords({
  place,
  trip,
  about,
  email,
}: {
  place: string;
  trip: string;
  about: TraceAbout;
  email: string;
}): string {
  const phrase = {
    hours: `the opening hours of ${place}`,
    food: `the food rules for ${place}`,
    reason: `the reason on the card of ${place}`,
    other: place,
  }[about];
  return `I passed on your question about ${phrase}, in your trip “${trip}”. A person reads it and answers by email, to ${email}.`;
}

// The trip facts' select, at the size of this page's other fields.
const largeSelect =
  "pt-1 has-disabled:opacity-40 [&_select]:cursor-pointer [&_select]:py-2.5 [&_select]:pl-3.5 [&_select]:text-[15px] pointer-coarse:[&_select]:text-base [&_select:disabled]:cursor-default";

export function PlaceField({
  places,
  value,
  problem,
  onChange,
  onRetry,
  ref,
}: {
  places: Places;
  value: string;
  problem?: string;
  onChange: (placeId: string) => void;
  onRetry: () => void;
  ref?: Ref<HTMLSelectElement>;
}) {
  const id = useId();
  const noteId = useId();
  const problemId = useId();
  const list = places.at === "ready" ? places.places : [];
  const note =
    places.at === "loading"
      ? "I am looking up the places in this trip."
      : places.at === "failed"
        ? places.message
        : places.at === "ready" && list.length === 0
          ? "This trip has no places yet. Choose another trip."
          : "";
  return (
    <div className="mt-4">
      <label htmlFor={id} className={fieldLabel}>
        Place
      </label>
      <div className={largeSelect}>
        <Select
          id={id}
          ref={ref}
          value={value}
          disabled={list.length === 0}
          aria-invalid={problem ? true : undefined}
          aria-describedby={
            [note && noteId, problem && problemId].filter(Boolean).join(" ") ||
            undefined
          }
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">
            {places.at === "none" ? "Choose a trip first" : "Choose a place"}
          </option>
          {list.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        {/* Always there, so that a screen reader hears what arrives in it. */}
        <p
          id={noteId}
          role="status"
          className={`mt-2 min-w-0 text-[13px] empty:hidden ${places.at === "failed" ? "text-stamp" : "text-muted"}`}
        >
          {note}
        </p>
        {places.at === "failed" && places.again && (
          <button type="button" className={`${quiet} mt-2`} onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
      <Problem id={problemId} text={problem} />
    </div>
  );
}

/** What was sent, in place of the form. It takes the focus the button had. */
export function SentNote({
  words,
  onAgain,
}: {
  words: string;
  onAgain: () => void;
}) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => note.current?.focus(), []);
  return (
    <div className="mt-4">
      <p
        ref={note}
        tabIndex={-1}
        className="text-[15px] [overflow-wrap:anywhere]"
      >
        {words}
      </p>
      <button
        type="button"
        className={`${buttonSecond} mt-4`}
        onClick={onAgain}
      >
        Ask about something else
      </button>
    </div>
  );
}

const blank: Values & { note: string } = {
  tripId: "",
  placeId: "",
  about: null,
  note: "",
};

export function TraceForm({ trips, email }: TraceFormData) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(blank);
  const [places, setPlaces] = useState<Places>({ at: "none" });
  const [problems, setProblems] = useState<Problems>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  // Counts the lists asked for, so that a late answer for another trip is dropped.
  const asked = useRef(0);
  const tripSelect = useRef<HTMLSelectElement>(null);
  const placeSelect = useRef<HTMLSelectElement>(null);
  const firstAbout = useRef<HTMLInputElement>(null);

  const set = (change: Partial<typeof blank>) =>
    setValues((current) => ({ ...current, ...change }));

  async function load(tripId: string) {
    const ticket = ++asked.current;
    if (!tripId) return setPlaces({ at: "none" });
    setPlaces({ at: "loading" });
    const result = await callApi<{ places: TraceChoice[] }>(
      `/api/v1/profile/trace-requests?tripId=${encodeURIComponent(tripId)}`,
      { method: "GET" },
    );
    if (ticket !== asked.current) return;
    // Asked for while the list was on its way, and now there is nothing to pick.
    if (!result.ok || result.data.places.length === 0) {
      setProblems((current) => ({ ...current, place: undefined }));
    }
    setPlaces(
      result.ok
        ? { at: "ready", places: result.data.places }
        : loadFailure(result),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>, to: string) {
    event.preventDefault();
    const found = problemsOf(values, places);
    setProblems(found);
    setFailed(null);
    const { tripId, placeId, about, note } = values;
    const trip = trips.find((item) => item.id === tripId);
    const place =
      places.at === "ready"
        ? places.places.find((item) => item.id === placeId)
        : undefined;
    if (!trip || !place || !about) {
      // With no message on the place, the way on is another trip.
      const first =
        found.trip || (!place && !found.place)
          ? tripSelect
          : found.place
            ? placeSelect
            : firstAbout;
      // A list still on its way leaves the place disabled.
      (first.current?.disabled ? tripSelect : first).current?.focus();
      return;
    }
    setBusy(true);
    const result = await callApi("/api/v1/profile/trace-requests", {
      method: "POST",
      body: { tripId, placeId, about, note },
    });
    setBusy(false);
    if (result.ok) {
      setSent(
        sentWords({ place: place.name, trip: trip.name, about, email: to }),
      );
      return;
    }
    const failure = sendFailure(result);
    setFailed(failure.send ?? null);
    if (failure.place) {
      // Cleared, so that the same place can be chosen again.
      set({ placeId: "" });
      setProblems({ place: failure.place });
    }
  }

  function again() {
    flushSync(() => {
      setSent(null);
      setValues(blank);
      setPlaces({ at: "none" });
      setOpen(true);
    });
    tripSelect.current?.focus();
  }

  return (
    <section
      data-qa="profile-trace"
      aria-labelledby={`${id}title`}
      className={`mt-7 px-5 py-8 md:px-10 ${panel}`}
    >
      <h2 id={`${id}title`} className={cardTitle}>
        {TRACE_TITLE}
      </h2>
      {email === null ? (
        <p className="mt-2 text-[15px] text-muted">{TRACE_NO_ADDRESS}</p>
      ) : trips.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">
          You have no trips yet. Once a trip has places in it, you can ask about
          them here.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[15px] text-muted">
            Choose a place from one of your trips and say what you want to know
            about. I pass your question on. A person reads it and answers by
            email.
          </p>
          {sent ? (
            <SentNote words={sent} onAgain={again} />
          ) : (
            <details
              open={open}
              onToggle={(event) => setOpen(event.currentTarget.open)}
              className="mt-5"
            >
              <summary className={`${quiet} cursor-pointer`}>
                Ask about a place
              </summary>
              <form
                noValidate
                className="mt-4"
                onSubmit={(event) => void submit(event, email)}
              >
                <label htmlFor={`${id}trip`} className={fieldLabel}>
                  Trip
                </label>
                <div className={largeSelect}>
                  <Select
                    id={`${id}trip`}
                    ref={tripSelect}
                    value={values.tripId}
                    aria-invalid={problems.trip ? true : undefined}
                    aria-describedby={
                      problems.trip ? `${id}trip-problem` : undefined
                    }
                    onChange={(event) => {
                      const tripId = event.target.value;
                      set({ tripId, placeId: "" });
                      setProblems(({ about }) => ({ about }));
                      void load(tripId);
                    }}
                  >
                    <option value="">Choose a trip</option>
                    {trips.map((trip) => (
                      <option key={trip.id} value={trip.id}>
                        {trip.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Problem id={`${id}trip-problem`} text={problems.trip} />

                <PlaceField
                  ref={placeSelect}
                  places={places}
                  value={values.placeId}
                  problem={problems.place}
                  onChange={(placeId) => {
                    set({ placeId });
                    setProblems((current) => ({
                      ...current,
                      place: undefined,
                    }));
                  }}
                  onRetry={() => void load(values.tripId)}
                />

                <fieldset
                  className="mt-4 min-w-0"
                  aria-describedby={
                    problems.about ? `${id}about-problem` : undefined
                  }
                >
                  <legend className={fieldLabel}>What is it about?</legend>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
                    {TRACE_ABOUT.map((about, index) => (
                      <label
                        key={about}
                        className="inline-flex min-h-8 items-center gap-2 pointer-coarse:min-h-11"
                      >
                        <input
                          ref={index === 0 ? firstAbout : undefined}
                          type="radio"
                          name={`${id}about`}
                          checked={values.about === about}
                          onChange={() => {
                            set({ about });
                            setProblems((current) => ({
                              ...current,
                              about: undefined,
                            }));
                          }}
                          className="accent-(--color-ink)"
                        />
                        {TRACE_ABOUT_LABELS[about]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Problem id={`${id}about-problem`} text={problems.about} />

                <label htmlFor={`${id}note`} className={`mt-4 ${fieldLabel}`}>
                  Anything to add? (optional)
                </label>
                <textarea
                  id={`${id}note`}
                  rows={2}
                  maxLength={TRACE_NOTE_MAX}
                  value={values.note}
                  onChange={(event) => set({ note: event.target.value })}
                  aria-describedby={`${id}hint`}
                  className={`${fieldLarge} mt-2 block w-full resize-none`}
                />
                <p
                  id={`${id}hint`}
                  className="mt-2 flex flex-wrap justify-between gap-x-4 text-[13px] text-muted"
                >
                  <span>{TRACE_NOTE_HINT}</span>
                  <span>{`${values.note.length} of ${TRACE_NOTE_MAX} characters`}</span>
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="submit" className={button} disabled={busy}>
                    Send my question
                  </button>
                  <p
                    role="alert"
                    className="min-w-0 text-[13px] font-semibold text-stamp empty:hidden"
                  >
                    {failed}
                  </p>
                </div>
                <p className="mt-2.5 text-[13px] text-muted [overflow-wrap:anywhere]">
                  The answer goes to {email}.
                </p>
              </form>
            </details>
          )}
        </>
      )}
    </section>
  );
}
