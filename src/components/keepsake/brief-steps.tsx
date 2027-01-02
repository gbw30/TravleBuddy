"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { TasteTopic } from "@/features/memory/contracts";
import { positionedCities } from "@/features/places/contracts";
import { NEW_TRIP_TITLE, type TripFacts } from "@/features/trips/contracts";
import { changeTrip } from "@/lib/trip-api";
import {
  BRIEF_STEPS,
  changedFacts,
  step1Problems,
  toggleStyle,
  type BriefAnswer,
  type BriefProblem,
  type BriefSave,
  type BriefView,
} from "@/use-cases/brief-view";

import {
  BudgetFields,
  FirmnessChoice,
  problemField,
  PURPOSES,
  Sheet,
  WhenFields,
  WhereFields,
  WhoFields,
} from "./facts-fields";
import { ProgressLine } from "./progress-steps";
import {
  buttonLarge,
  buttonSecond,
  cardTitle,
  chip,
  chipLarge,
  eyebrow,
  field,
  headlineCard,
  panel,
  quiet,
  quietLarge,
} from "./styles";
import { TripPhoto, tripPhoto } from "./trip-photo";
import { PhotoLine } from "./place-origins";
import { TripCommitments } from "./trip-commitments";
import { TripPapers } from "./trip-papers";
import { tripName } from "./trip-so-far";

// The question that leads a step, and the ones that follow it on "Your style".
const legend = cardTitle;
const legendSmall =
  "font-headline text-[20px] leading-[1.15] font-normal tracking-headline text-balance";
/** A heading over a part of the review. */
const partHeading =
  "font-headline text-[22px] leading-[1.1] font-normal tracking-serif text-balance";
const aside = "mt-1 font-sans text-[13px] text-muted";
const sheetSpace =
  "px-[30px] pt-6 pb-7 max-[701px]:px-4 max-[701px]:pt-[18px] max-[701px]:pb-5";
const sheets = "grid gap-[18px] max-[701px]:gap-3.5";
const sheet = "rounded-card border border-row-edge bg-card px-4 py-3";
// Reading size for every field on the brief; 16 px on touch so an iPhone does not zoom.
const readable =
  "[&_:is(input,select,textarea)]:min-h-11 [&_:is(input,select,textarea)]:text-[15px] pointer-coarse:[&_:is(input,select,textarea)]:text-base";

// Below lg a long message makes the foot bar taller than the page's scroll
// padding, so what takes focus keeps another 64 px clear of it.
const clearOfBar =
  "max-lg:[&_:is(a,button,input,select,textarea,summary)]:scroll-mb-16";

/** Each step's question, the one headline on the screen, and what to know before answering. */
const STEPS: { headline: string; intro?: string }[] = [
  {
    headline: "Where, when and who?",
    intro:
      "Only the first step is needed. I fill the rest from what I remember, and tell you what I assumed.",
  },
  {
    headline: "What is already booked?",
    intro:
      "Anything already booked or decided. I plan around these and never move them. Skip this if nothing is fixed yet.",
  },
  { headline: "What shapes this trip?" },
  {
    headline: "How do you like to travel?",
    intro:
      "I have filled in what I remember. Changing an answer here affects only this trip.",
  },
  { headline: "Have I got this right?" },
];

/** The field that holds dates the trip cannot be saved with: an end before the start. */
export function datesToCorrect(facts: TripFacts): string | null {
  return facts.startDate && facts.endDate && facts.endDate < facts.startDate
    ? problemField("dates", facts)
    : null;
}

/** "Your style" lies on three sheets: the days, then food, then getting around and money. */
const NEW_SHEET_AT: TasteTopic[] = ["food", "getting_around"];
function styleSheets(answers: BriefAnswer[]): BriefAnswer[][] {
  const sheets: BriefAnswer[][] = [];
  for (const answer of answers) {
    if (sheets.length === 0 || NEW_SHEET_AT.includes(answer.topic)) {
      sheets.push([]);
    }
    sheets.at(-1)!.push(answer);
  }
  return sheets;
}

type Group = "where" | "when" | "who";
const GROUP_OF: Record<BriefProblem["field"], Group> = {
  cities: "where",
  nights: "where",
  dates: "when",
  who: "who",
};

function Question({
  asks,
  note,
  small = false,
  children,
}: {
  asks: string;
  note?: ReactNode;
  small?: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={small ? legendSmall : legend}>{asks}</legend>
      {note && <p className={aside}>{note}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Chips({
  options,
  selected,
  large = false,
  onToggle,
}: {
  options: { value: string; label: string }[];
  selected: string[];
  large?: boolean;
  onToggle: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={selected.includes(option.value)}
          onClick={() => onToggle(option.value)}
          className={large ? chipLarge : chip}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The trip brief of Quick plan (PRD 11.1): five short steps over the trip's
 * own facts, commitments and taste. A step is saved when the traveller
 * leaves it, so nothing is lost by going back or coming back later.
 */
export function BriefSteps({
  initial,
  startAt,
}: {
  initial: BriefView;
  startAt: number;
}) {
  const router = useRouter();
  const [brief, setBrief] = useState(initial);
  // The page read the trip again, after a change to what is already decided.
  // shortcut: a draft kept across this overwrites facts changed in another tab; rebase the draft if two tabs become common.
  if (initial.revision > brief.revision) setBrief(initial);

  const [step, setStep] = useState(startAt);
  // What the traveller has entered and not yet saved. A save sends only the
  // facts that differ from `brief.facts`, and this page has no conversation
  // that could change them meanwhile (see the shortcut above for two tabs).
  const [facts, setFacts] = useState(() =>
    // Opened straight at "This trip": the remembered budget is filled in.
    startAt === 2 &&
    initial.rememberedBudget &&
    initial.facts.budgetAmount === null
      ? {
          ...initial.facts,
          budgetAmount: initial.rememberedBudget.amount,
          budgetCurrency: initial.rememberedBudget.currency,
          budgetBasis: "DAY" as const,
        }
      : initial.facts,
  );
  const [style, setStyle] = useState<Partial<Record<TasteTopic, string[]>>>({});
  const [said, setSaid] = useState(initial.said?.text ?? "");
  const [touched, setTouched] = useState<Group[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** The picks the last save took off their day, named right after it. */
  const [moved, setMoved] = useState<string | null>(null);
  // False on the server, true once the form can take input.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // A new step is announced by moving to its name.
  const marker = useRef<HTMLParagraphElement>(null);
  const shownStep = useRef(startAt);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    marker.current?.focus();
  }, [step]);

  // Next on an incomplete step 1 leads to the field to fill in. An effect, so
  // the field's message is on the page before the field is announced.
  const form = useRef<HTMLDivElement>(null);
  const [sought, setSought] = useState<{ field: string } | null>(null);
  useEffect(() => {
    if (!sought) return;
    const target = form.current?.querySelector<HTMLElement>(
      `[data-field="${sought.field}"]`,
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }, [sought]);

  const problems = step1Problems(facts);
  const problemOf = (group: Group) => {
    if (!tried && !touched.includes(group)) return undefined;
    // A group has one problem at a time.
    const problem = problems.find(({ field }) => GROUP_OF[field] === group);
    return (
      problem && {
        text: problem.message,
        at: problemField(problem.field, facts),
      }
    );
  };
  const setIn = (group: Group) => (change: Partial<TripFacts>) => {
    setFacts((current) => ({ ...current, ...change }));
    setTouched((current) =>
      current.includes(group) ? current : [...current, group],
    );
  };
  const setFact = (change: Partial<TripFacts>) =>
    setFacts((current) => ({ ...current, ...change }));

  async function send(part: BriefSave): Promise<boolean> {
    if (Object.keys(part).length === 0) return true;
    setBusy(true);
    const result = await changeTrip<{
      brief: BriefView;
      moved: string | null;
    }>(brief.tripId, brief.revision, "PUT", part, "/brief");
    setBusy(false);
    if (!result.ok) {
      setFailure(result.message);
      // Someone changed the trip elsewhere: read it again, keep what is typed.
      if (result.error === "stale_revision") router.refresh();
      return false;
    }
    const saved = result.data.brief;
    setBrief(saved);
    setFailure(null);
    setMoved(result.data.moved ?? null);
    if (part.facts) setFacts(saved.facts);
    if (part.style) setStyle({});
    if (part.said !== undefined) setSaid(saved.said?.text ?? "");
    return true;
  }

  /** Saves what this step changed. False when the save was refused. */
  function save(): Promise<boolean> {
    const part: BriefSave = {};
    const changed = changedFacts(brief.facts, facts);
    // An end before the start is explained beside the dates; it is not sent.
    if (Object.keys(changed).length > 0 && !datesToCorrect(facts)) {
      part.facts = changed;
    }
    if (Object.keys(style).length > 0) part.style = style;
    if (said.trim() !== (brief.said?.text ?? "")) part.said = said;
    return send(part);
  }

  /**
   * Saves before the traveller leaves the brief. Dates that cannot be saved
   * keep the page open at their field, so nothing entered is lost (TB-QPL-04,
   * TB-QPL-12); emptying the field is enough to leave.
   */
  async function saveToLeave(): Promise<boolean> {
    if (holdsTyped()) return false;
    const field = datesToCorrect(facts);
    if (!field) return save();
    setIn("when")({});
    setSought({ field });
    return false;
  }

  /**
   * Something typed under "Already decided" and not added would go with the
   * step (TB-QPL-04). The first press says so, the second leaves it behind.
   */
  const warnedOf = useRef("");
  function holdsTyped(): boolean {
    const typed = [
      ...(form.current?.querySelectorAll<HTMLInputElement>(
        '[data-qa="commitments"] form :is(input, textarea)[name]',
      ) ?? []),
    ]
      .filter(
        (input) => input.value.trim() && input.value !== input.defaultValue,
      )
      .map((input) => input.value)
      .join("\n");
    const unsaid = typed !== "" && typed !== warnedOf.current;
    warnedOf.current = typed;
    setFailure(
      unsaid
        ? "What you typed is not added yet. Add it, or press the button again to go on without it."
        : null,
    );
    return unsaid;
  }

  const remembered = brief.rememberedBudget;
  const budgetFromMemory =
    remembered !== null &&
    facts.budgetAmount === remembered.amount &&
    facts.budgetCurrency === remembered.currency &&
    facts.budgetBasis === "DAY";
  function fillBudget() {
    if (!remembered) return;
    setFacts((current) =>
      current.budgetAmount === null
        ? {
            ...current,
            budgetAmount: remembered.amount,
            budgetCurrency: remembered.currency,
            budgetBasis: "DAY",
          }
        : current,
    );
  }

  const last = BRIEF_STEPS.length - 1;

  /** In the review what I only assume is quieter. */
  function lineClass(part: number, line: number): string | undefined {
    const from = part === 4 ? brief.style[line]?.from : undefined;
    return from === "default" || from === "none" ? "text-muted" : undefined;
  }

  async function go(target: number) {
    if (busy || holdsTyped() || !(await save())) return;
    // Only step 1 is required, and nothing after it opens without it.
    if (target > 0 && problems.length > 0) {
      setTried(true);
      setStep(0);
      if (step === 0) {
        setSought({ field: problemField(problems[0].field, facts) });
      }
      return;
    }
    // The brief fills in what the profile knows: here, the usual daily
    // budget. It is saved for this trip when the traveller leaves the step.
    if (target === 2) fillBudget();
    setStep(target);
  }

  /**
   * Starts the build with its first day and opens the trip, where the rest
   * is built with the itinerary in view (PRD 11.3).
   */
  async function buildTrip() {
    if (busy || !(await save())) return;
    if (problems.length > 0) {
      setTried(true);
      setStep(0);
      return;
    }
    setBusy(true);
    const result = await changeTrip(
      brief.tripId,
      brief.revision,
      "POST",
      { start: true },
      "/build",
    );
    if (!result.ok) {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    router.push(`/trips/${brief.tripId}`);
  }

  /**
   * Turns to the conversation, keeping everything entered: both ways of
   * planning read the same trip (PRD 11.5).
   */
  async function talkInstead() {
    if (busy || !(await saveToLeave())) return;
    setBusy(true);
    const result = await changeTrip(brief.tripId, brief.revision, "PATCH", {
      action: "mode",
      planningMode: "GUIDED",
    });
    if (!result.ok) {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    router.push(`/trips/${brief.tripId}`);
  }

  const name = tripName(brief.title, facts.cities);
  const { photo } = tripPhoto(
    facts.cities[0]?.city.name,
    brief.tripId,
    brief.commitments,
  );

  return (
    <>
      <TripPhoto
        photo={photo}
        shape="strip"
        className="mt-3.5 h-[138px] max-[701px]:mt-1 max-[701px]:h-28"
      />
      {/* Pulled up over the photograph's lower edge. */}
      <div
        data-qa="trip-brief"
        data-ready={ready}
        className="-mt-28 max-[701px]:-mt-[76px] lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_auto_1fr] lg:gap-x-10 xl:gap-x-[60px]"
      >
        <div
          className={`${headlineCard} mb-7 max-w-[700px] px-[30px] pt-5 pb-[22px] max-[701px]:-mx-2.5 max-[701px]:mb-[18px] max-[701px]:px-3.5 max-[701px]:pt-3 max-[701px]:pb-3.5 lg:col-start-1 ${clearOfBar}`}
        >
          <h1 className="font-headline text-[44px] leading-[1.02] font-normal tracking-headline text-balance max-[701px]:text-[31px] max-[341px]:text-[27px]">
            {STEPS[step]!.headline}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 max-[701px]:mt-0.5">
            <p
              ref={marker}
              tabIndex={-1}
              data-qa="brief-progress"
              className="font-sans text-sm font-medium [overflow-wrap:anywhere] outline-none max-[701px]:text-[13px]"
            >
              Step {step + 1} of {BRIEF_STEPS.length}
              {name !== NEW_TRIP_TITLE && `, ${name}`}
              <span className="sr-only">: {BRIEF_STEPS[step]}</span>
            </p>
            {/* Saves first: nothing else on the site edits cities or firmness. */}
            <button
              type="button"
              className={quiet}
              disabled={busy}
              onClick={async () => {
                if (await saveToLeave()) router.push(`/trips/${brief.tripId}`);
              }}
            >
              Back to the trip
            </button>
          </div>
          {STEPS[step]!.intro && (
            <p className="mt-0.5 max-w-[58ch] text-[15px] leading-[1.5] text-pretty text-muted max-[701px]:text-sm max-[701px]:leading-[1.45]">
              {STEPS[step]!.intro}
            </p>
          )}
          <ProgressLine
            count={BRIEF_STEPS.length}
            current={step}
            className="mt-3.5 max-[701px]:mt-2.5"
          />
        </div>

        {/* Below lg only the review has room for the papers: they are part of it. */}
        <TripPapers
          facts={facts}
          commitments={step === 1 ? undefined : brief.commitments}
          tickets={brief.commitments}
          onEdit={step === last ? go : undefined}
          className={`lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:pt-28 ${step === last ? "max-w-[700px] max-lg:mb-[22px]" : "max-lg:hidden"}`}
        />

        <div
          ref={form}
          className={`min-w-0 max-w-[700px] lg:col-start-1 ${readable} ${clearOfBar}`}
        >
          {step === 0 && (
            <div className={sheets}>
              <Sheet answered={facts.cities.length > 0} className={sheetSpace}>
                <Question asks="Where are you going?">
                  <WhereFields
                    facts={facts}
                    commitments={brief.commitments}
                    set={setIn("where")}
                    problem={problemOf("where")}
                  />
                </Question>
              </Sheet>
              <Sheet
                answered={Boolean(
                  facts.startDate || (facts.lengthNights && facts.timeOfYear),
                )}
                className={sheetSpace}
              >
                <Question asks="When?">
                  <WhenFields
                    facts={facts}
                    set={setIn("when")}
                    problem={problemOf("when")}
                  />
                </Question>
              </Sheet>
              <Sheet answered={Boolean(facts.adults)} className={sheetSpace}>
                <Question asks="Who is travelling?">
                  <WhoFields
                    facts={facts}
                    set={setIn("who")}
                    problem={problemOf("who")}
                  />
                </Question>
              </Sheet>
            </div>
          )}

          {step === 1 && (
            <TripCommitments
              tripId={brief.tripId}
              revision={brief.revision}
              initial={{
                commitments: brief.commitments,
                clashes: brief.clashes,
              }}
              cities={positionedCities(brief.facts.cities)}
              readOnly={false}
              asStep
            />
          )}

          {step === 2 && (
            <div className={sheets}>
              <Sheet answered={Boolean(facts.purpose)} className={sheetSpace}>
                <Question asks="What is this trip for?">
                  <Chips
                    large
                    options={[
                      ...PURPOSES,
                      // A purpose given elsewhere in the traveller's own words.
                      ...(facts.purpose && !PURPOSES.includes(facts.purpose)
                        ? [facts.purpose]
                        : []),
                    ].map((purpose) => ({ value: purpose, label: purpose }))}
                    selected={facts.purpose ? [facts.purpose] : []}
                    onToggle={(purpose) =>
                      setFact({
                        purpose: facts.purpose === purpose ? null : purpose,
                      })
                    }
                  />
                </Question>
              </Sheet>
              <Sheet
                answered={Boolean(facts.budgetAmount)}
                className={sheetSpace}
              >
                <Question
                  asks="What is the budget?"
                  note={
                    budgetFromMemory && remembered
                      ? `What I remember (${remembered.source}). Change it here and only this trip changes.`
                      : "Leave it empty and I will leave costs for you to judge."
                  }
                >
                  <BudgetFields facts={facts} set={setFact} />
                  <FirmnessChoice
                    name="budget-firmness"
                    value={facts.budgetFirmness}
                    words={{
                      FIXED: "The budget is fixed",
                      FLEXIBLE: "The budget can stretch",
                    }}
                    onChange={(budgetFirmness) => setFact({ budgetFirmness })}
                  />
                </Question>
              </Sheet>
              <Sheet
                answered={facts.datesFirmness !== null}
                className={sheetSpace}
              >
                <Question asks="How firm are the dates?">
                  <FirmnessChoice
                    name="dates-firmness"
                    value={facts.datesFirmness}
                    words={{
                      FIXED: "The dates are fixed",
                      FLEXIBLE: "The dates can move",
                    }}
                    onChange={(datesFirmness) => setFact({ datesFirmness })}
                  />
                </Question>
              </Sheet>
            </div>
          )}

          {step === 3 && (
            <div className={sheets}>
              {styleSheets(brief.style).map((answers) => (
                <Sheet
                  key={answers[0].topic}
                  answered={answers.some(
                    (answer) =>
                      (style[answer.topic] ?? answer.values).length > 0,
                  )}
                  className={`${sheetSpace} grid gap-[34px]`}
                >
                  {answers.map((answer) => {
                    const leads = answer === brief.style[0];
                    const changed = style[answer.topic];
                    return (
                      <Question
                        key={answer.topic}
                        asks={answer.asks}
                        small={!leads}
                        note={
                          changed || answer.from === "trip"
                            ? "For this trip."
                            : answer.from === "profile"
                              ? `What I remember (${answer.source}).`
                              : `If you leave this: ${answer.assumes}`
                        }
                      >
                        <Chips
                          large={leads}
                          options={answer.choices}
                          selected={changed ?? answer.values}
                          onToggle={(value) =>
                            setStyle((current) => ({
                              ...current,
                              [answer.topic]: toggleStyle(
                                answer,
                                current[answer.topic] ?? answer.values,
                                value,
                              ),
                            }))
                          }
                        />
                        {answer.topic === "food" && (
                          <p className={`${aside} mt-3`}>
                            Dietary rules and allergies on your profile hold for
                            every trip; a trip can add to them.
                            {brief.allergies.length > 0 &&
                              ` Allergies I respect: ${brief.allergies.join(", ")}.`}{" "}
                            <Link href="/profile" className={quiet}>
                              Open your profile
                            </Link>
                          </p>
                        )}
                      </Question>
                    );
                  })}
                </Sheet>
              ))}
            </div>
          )}

          {step === 4 && (
            <>
              {/* Where, when and what is decided stand in the papers above. */}
              <div className={`${panel} px-[30px] py-1.5 max-[701px]:px-4`}>
                {brief.review
                  .filter((part) => part.step >= 3)
                  .map((part) => (
                    <section
                      key={part.step}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 border-t border-ink/12 py-6 first:border-t-0 sm:py-7"
                    >
                      <h2 className={`${partHeading} self-center`}>
                        {part.title}
                      </h2>
                      <button
                        type="button"
                        className={`${quiet} justify-end self-center`}
                        onClick={() => go(part.step - 1)}
                      >
                        Edit<span className="sr-only"> {part.title}</span>
                      </button>
                      <ul className="col-span-2 mt-1.5 space-y-1.5 text-[15px] [overflow-wrap:anywhere]">
                        {part.lines.map((line, at) => (
                          <li key={line} className={lineClass(part.step, at)}>
                            {line}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
              </div>

              <div className="mt-10">
                <label htmlFor="brief-said" className={partHeading}>
                  Anything else I should know?
                </label>
                <p className={aside}>
                  I show you how I understood it before I use any of it.
                </p>
                <textarea
                  id="brief-said"
                  rows={3}
                  maxLength={600}
                  value={said}
                  onChange={(event) => setSaid(event.target.value)}
                  className={`${field} mt-3 block w-full text-[15px]`}
                />
                <button
                  type="button"
                  className={`${buttonSecond} mt-3`}
                  disabled={busy || said.trim() === (brief.said?.text ?? "")}
                  onClick={save}
                >
                  Show me how you understood it
                </button>

                {brief.said && (
                  <div data-qa="brief-said" className="mt-5 space-y-4">
                    {brief.said.understood.length > 0 && (
                      <div>
                        <p className={eyebrow}>How I understood it</p>
                        <ul className="mt-2 space-y-2">
                          {brief.said.understood.map((item) => (
                            <li
                              key={`${item.topic}-${item.value}`}
                              className={`${sheet} flex flex-wrap items-center justify-between gap-x-4 gap-y-1`}
                            >
                              <span className="text-[15px]">
                                {item.name}: {item.label}
                              </span>
                              {item.inUse ? (
                                <span className="font-sans text-[13px] text-muted">
                                  In use for this trip
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className={quiet}
                                  disabled={busy}
                                  onClick={() => {
                                    const answer = brief.style.find(
                                      (entry) => entry.topic === item.topic,
                                    );
                                    if (!answer) return;
                                    send({
                                      style: {
                                        [item.topic]: toggleStyle(
                                          answer,
                                          answer.values,
                                          item.value,
                                        ),
                                      },
                                    });
                                  }}
                                >
                                  Use this
                                  <span className="sr-only">
                                    {" "}
                                    for {item.name}: {item.label}
                                  </span>
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {brief.said.unused.length > 0 && (
                      <div>
                        <p className={eyebrow}>Kept as you said it</p>
                        <p className={aside}>
                          I could not turn this into an answer, so it does not
                          affect suggestions yet.
                        </p>
                        <ul className="mt-2 space-y-1 text-[15px]">
                          {brief.said.unused.map((sentence) => (
                            <li key={sentence}>“{sentence}”</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {brief.said.allergies.length > 0 && (
                      <p className="text-[15px]">
                        An allergy holds for every trip, so it belongs on your
                        profile: {brief.said.allergies.join(", ")}.{" "}
                        <Link href="/profile" className={quiet}>
                          Add it to your profile
                        </Link>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Below lg the step's main action stays at the foot of the screen;
            there the wrapper steps aside so the bar can stick in the long column. */}
        <div className="max-lg:contents lg:col-start-1 lg:mt-8 lg:flex lg:max-w-[700px] lg:items-end lg:justify-between lg:gap-x-5 lg:self-start">
          <div
            data-foot-bar
            className="sticky bottom-0 z-10 -mx-5 mt-8 border-t border-ink/12 bg-card px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:-mx-10 md:px-10 lg:static lg:m-0 lg:border-0 lg:bg-transparent lg:p-0 [@media(height<30rem)]:static"
          >
            <p
              role="status"
              className={`font-sans text-[15px] not-empty:mb-3 ${failure ? "text-stamp" : "text-ink"}`}
            >
              {failure ?? moved}
            </p>
            <div className="flex items-center gap-x-5">
              {step > 0 && (
                <button
                  type="button"
                  className={quietLarge}
                  disabled={busy}
                  onClick={() => go(step - 1)}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                className={`${buttonLarge} max-sm:flex-1`}
                disabled={busy}
                onClick={step < last ? () => go(step + 1) : buildTrip}
              >
                {step < last
                  ? busy
                    ? "Saving…"
                    : "Next"
                  : busy
                    ? "Building day 1…"
                    : "Build my trip"}
              </button>
            </div>
          </div>
          <button
            type="button"
            className={`${quietLarge} shrink-0 max-lg:mt-3`}
            disabled={busy}
            onClick={talkInstead}
          >
            Talk it through instead
          </button>
        </div>
      </div>
      <div className="mt-[34px]">
        <PhotoLine photo={photo.photo} />
      </div>
    </>
  );
}
