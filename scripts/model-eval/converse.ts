import {
  emptyTripProfile,
  type Intent,
  type Question,
  type TasteTopic,
} from "@/features/conversation/contracts";
import type { ModelCall } from "@/features/conversation/model/mode";
import { readTypedInput } from "@/features/conversation/model/read-typed";
import { readAnswerByRule } from "@/features/conversation/read-answer";
import { nextQuestion, type ScriptState } from "@/features/conversation/script";
import { decide, intentOfTap, stateAfter } from "@/features/conversation/turn";
import { nightsOf } from "@/features/itinerary/contracts";
import type {
  CommitmentDto,
  CommitmentInput,
  TripFacts,
} from "@/features/trips/contracts";

import {
  findCity,
  TODAY,
  type Said,
  type Trip,
  type Understood,
} from "./trips";

// One trip's conversation, turn by turn, through the same pure functions
// production uses: the script asks, the message is read, `decide` makes at
// most one change. Only the database and the city lookup are left out (see
// src/use-cases/conversation.ts, whose order this follows).

/** The reading's limit in production (READING_LIMIT_MS in src/use-cases/conversation.ts). */
const READING_LIMIT_MS = 21_000;
/** A traveller who is asked the same thing again and again gives up. */
const MOST_TRIES = 3;

/** How a typed message is read. `waiting` is the question on the screen. */
export type Reader = (
  said: Said,
  waiting: Question | null,
  facts: TripFacts,
) => Promise<{ intent: Intent; limited: boolean; ms: number | null }>;

const byRule = (said: Said, waiting: Question | null): Intent =>
  waiting ? readAnswerByRule(waiting, said.text) : { type: "none" };

/** The product without the model. */
export const rules: Reader = async (said, waiting) => ({
  intent: byRule(said, waiting),
  limited: true,
  ms: null,
});

/** Every message read as a careful reader would: the best the product can do today. */
export const careful: Reader = async (said) => ({
  intent: said.means,
  limited: false,
  ms: null,
});

/** The product with the model, its replies used as `readSaid` in production uses them. */
export const reader =
  (
    callFor: (said: Said) => ModelCall,
    /** Waited before each call and left out of its time. */
    pauseMs = 0,
  ): Reader =>
  async (said, waiting, facts) => {
    if (pauseMs > 0) await new Promise((done) => setTimeout(done, pauseMs));
    const started = performance.now();
    const reading = await readTypedInput(
      {
        text: said.text,
        question: waiting,
        today: TODAY,
        startDate: facts.startDate,
        endDate: facts.endDate,
      },
      callFor(said),
      AbortSignal.timeout(READING_LIMIT_MS),
    );
    return {
      intent:
        reading.status === "read" ? reading.intent : byRule(said, waiting),
      limited: reading.status === "failed",
      ms: performance.now() - started,
    };
  };

export type Conversation = {
  /** Questions put to the traveller, one asked again counted again. */
  asked: number;
  /** Messages that held something and changed nothing. */
  notUnderstood: string[];
  /** Milliseconds to read each message, where the model was asked. */
  times: number[];
  facts: TripFacts;
  commitments: CommitmentDto[];
  taste: Partial<Record<TasteTopic, string[]>>;
  /**
   * What the traveller said about themselves and was offered for the profile,
   * as a rule or as less than one. A food answer is offered too; it is graded
   * as the answer it is.
   */
  offered: { text: string; hard: boolean }[];
};

const NO_FACTS: TripFacts = {
  cities: [],
  startDate: null,
  endDate: null,
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: null,
  children: null,
  budgetAmount: null,
  budgetCurrency: null,
  budgetBasis: null,
  budgetFirmness: null,
  purpose: null,
};

const saved = (input: CommitmentInput, id: string): CommitmentDto => ({
  id,
  kind: input.kind,
  title: input.title,
  date: input.date,
  startTime: input.startTime,
  endDate: input.endDate,
  endTime: input.endTime,
  reference: null,
  note: null,
  located: null,
  transportMode: input.transportMode,
  transport: null,
});

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/**
 * The plainest way to answer a question, used when the traveller's own words
 * were not understood: a tap where there are choices, otherwise a short form
 * the simple rules can read. Null when there is nothing to answer.
 */
function plainly(
  question: Question,
  u: Understood,
): { tap: string[] } | { say: string } | null {
  const tapOr = (value: string, say: string) =>
    question.choices.some((choice) => choice.value === value)
      ? { tap: [value] }
      : { say };
  switch (question.topic) {
    case "where":
      return { say: u.cities.join(", ") };
    case "when":
      return u.dates
        ? { say: u.dates.join(" to ") }
        : u.length
          ? {
              say: `${u.length.nights} nights in ${MONTHS[u.length.month - 1]}`,
            }
          : null;
    case "nights":
      return (
        (u.nights && {
          tap: u.nights.map((n, at) => `${n} in ${u.cities[at]}`),
        }) ??
        null
      );
    case "who":
      return u.who
        ? tapOr(u.who.join("+"), `${u.who[0]} adults and ${u.who[1]} children`)
        : null;
    case "budget":
      return u.budget
        ? {
            say: `${u.budget[0]} ${u.budget[1]} ${u.budget[2] === "DAY" ? "a day" : "for the trip"}`,
          }
        : null;
    case "firmness":
      return u.firm ? { tap: [u.firm.join("+")] } : null;
    case "purpose":
      return u.purpose ? tapOr(u.purpose[0], u.purpose[0]) : null;
    // A booking is then added in its form, which is not the conversation.
    case "decided":
    case "difference":
      return null;
    default: {
      const values = u.taste?.[question.topic];
      return values ? { tap: values } : null;
    }
  }
}

export async function converse(
  trip: Trip,
  read: Reader,
  /** Ends the conversation where it is, when no more may be spent. */
  stopped: () => boolean = () => false,
): Promise<Conversation | "stopped"> {
  const commitments = [...(trip.starts?.commitments ?? [])];
  let state: ScriptState = {
    facts: { ...NO_FACTS, ...trip.starts?.facts },
    commitments: { count: 0, hasStay: false },
    profile: emptyTripProfile,
    remembered: [],
    differs: null,
  };
  const opening = [...trip.opening];
  const closing = [...(trip.closing ?? [])];
  const tries: Record<string, number> = {};
  const talk = {
    asked: 0,
    notUnderstood: [] as string[],
    times: [] as number[],
  };
  const offered: Conversation["offered"] = [];

  for (;;) {
    state = {
      ...state,
      commitments: {
        count: commitments.length,
        hasStay: commitments.some((item) => item.kind === "STAY"),
        tickets: commitments.filter((item) => item.kind === "TRANSPORT"),
      },
    };
    const waiting = nextQuestion(state);
    if (waiting) talk.asked += 1;

    // What the traveller does now: say something, tap, or skip.
    let say: Said | undefined = opening.shift();
    let intent: Intent = { type: "skip" };
    let limited = false;
    if (!say && !waiting) {
      say = closing.shift();
      if (!say) break;
    } else if (!say && waiting) {
      const own = trip.answers?.[waiting.topic];
      const turn = (tries[waiting.topic] =
        (tries[waiting.topic] ?? 0) + (own ? 1 : 2));
      if (own && turn === 1) say = own;
      else if (turn <= MOST_TRIES) {
        const plain = plainly(waiting, { ...trip.understood, ...trip.first });
        if (plain && "tap" in plain) intent = intentOfTap(waiting, plain.tap);
        else if (plain)
          say = {
            text: plain.say,
            means: readAnswerByRule(waiting, plain.say),
          };
      }
    }
    if (say) {
      const reading = await read(say, waiting, state.facts);
      if (stopped()) return "stopped";
      ({ intent, limited } = reading);
      if (reading.ms !== null) talk.times.push(reading.ms);
    }

    const named =
      intent.type === "facts" && state.facts.cities.length === 0
        ? (intent.cities ?? [])
        : [];
    const { change, offer } = decide({
      intent,
      waiting,
      trip: { facts: state.facts, commitments },
      cities: named.map(findCity),
      // The days are not laid out here: no trip of the trial asks for one.
      days: [],
      limited,
    });
    if (
      say &&
      !change &&
      !offer &&
      say.means.type !== "none" &&
      say.means.type !== "skip"
    )
      talk.notUnderstood.push(say.text);
    if (offer && intent.type === "statement")
      offered.push(...offer.texts.map((text) => ({ text, hard: offer.hard })));
    if (change?.type === "commitment")
      commitments.push(saved(change.commitment, `said-${commitments.length}`));
    else state = stateAfter(state, change);
  }

  return {
    ...talk,
    facts: state.facts,
    commitments,
    offered,
    // A default is not something the traveller said.
    taste: Object.fromEntries(
      Object.entries(state.profile.taste)
        .filter(([, answer]) => answer.source === "told")
        .map(([topic, answer]) => [topic, answer.values]),
    ),
  };
}

export type Grade = { right: string[]; wrong: string[]; missing: string[] };

/** The end date, worked out from the length where only that is known. */
const endOf = ({ startDate, endDate, lengthNights }: TripFacts) =>
  endDate ??
  (startDate && lengthNights
    ? new Date(Date.parse(`${startDate}T00:00:00Z`) + lengthNights * 86_400_000)
        .toISOString()
        .slice(0, 10)
    : null);

/** What an allergy or a diet can be about. */
const FOODS =
  /\b(peanuts?|nuts?|shellfish|fish|seafood|gluten|wheat|dairy|milk|lactose|eggs?|soya?|sesame|celery|mustard|pork|alcohol|vegetarian|vegan|halal|kosher)\b/gi;

/** Every message the traveller may have typed in a trip. */
const spoken = ({ opening, answers, closing }: Trip) =>
  [...opening, ...Object.values(answers ?? {}), ...(closing ?? [])]
    .map(({ text }) => text.toLowerCase())
    .join("\n");

/**
 * What was understood against what should have been, fact by fact. A fact the
 * traveller never gave counts as wrong: it was made up. What a trip already
 * held when it began is graded only when it was changed.
 */
export function grade(trip: Trip, c: Conversation): Grade {
  const u = trip.understood;
  const result: Grade = { right: [], wrong: [], missing: [] };
  const check = (
    name: string,
    want: unknown,
    got: unknown,
    same = JSON.stringify(want) === JSON.stringify(got),
  ) => {
    if (want == null && got == null) return;
    if (got == null) result.missing.push(name);
    else if (want == null || !same)
      result.wrong.push(`${name}: ${JSON.stringify(got)}`);
    else if (!(trip.starts && ["cities", "start", "end"].includes(name)))
      result.right.push(name);
  };
  const { facts } = c;
  const has = <T>(values: T[]) => (values.length > 0 ? values : null);
  const holds = (text: string, word: string) =>
    text.toLowerCase().includes(word.toLowerCase());

  check("cities", u.cities, has(facts.cities.map(({ city }) => city.name)));
  const slept = nightsOf(facts, c.commitments).cities;
  // One city's nights are the trip's: only several are asked about.
  if (facts.cities.length > 1)
    check("nights", u.nights, slept.every((n) => n === null) ? null : slept);
  else if (u.nights) check("nights", u.nights, null);
  check("start", u.dates?.[0], facts.startDate);
  check("end", u.dates?.[1], endOf(facts));
  if (!facts.startDate) {
    check("length", u.length?.nights, facts.lengthNights);
    check("month", u.length?.month, facts.timeOfYear);
  }
  check(
    "who",
    u.who,
    facts.adults === null ? null : [facts.adults, facts.children ?? 0],
  );
  check(
    "budget",
    u.budget,
    facts.budgetAmount === null
      ? null
      : [facts.budgetAmount, facts.budgetCurrency, facts.budgetBasis],
  );
  check("firm dates", u.firm?.[0], facts.datesFirmness);
  if (!(u.around && facts.budgetFirmness === "FLEXIBLE"))
    check("firm budget", u.firm?.[1], facts.budgetFirmness);
  check(
    "purpose",
    u.purpose,
    facts.purpose,
    u.purpose?.some((word) => holds(facts.purpose ?? "", word)),
  );
  for (const topic of new Set([
    ...Object.keys(u.taste ?? {}),
    ...Object.keys(c.taste),
  ]) as Set<TasteTopic>)
    check(
      topic,
      u.taste?.[topic] && [...u.taste[topic]].sort(),
      c.taste[topic] && [...c.taste[topic]].sort(),
    );

  const began = new Set(trip.starts?.commitments.map(({ id }) => id));
  const left = c.commitments.filter(({ id }) => !began.has(id));
  for (const want of u.booked ?? []) {
    // Named in other words, it is still found by its kind, day and time.
    const byName = left.findIndex((item) => holds(item.title, want.title));
    const at =
      byName >= 0 || !want.date
        ? byName
        : left.findIndex(
            (item) =>
              want.kinds.includes(item.kind) &&
              item.date === want.date &&
              item.startTime === (want.time ?? null),
          );
    const got = at < 0 ? null : left.splice(at, 1)[0];
    check(
      `booking ${want.title}`,
      want,
      got && [
        got.kind,
        got.transportMode,
        got.title,
        got.date,
        got.startTime,
        got.endTime,
      ],
      got !== null &&
        want.kinds.includes(got.kind) &&
        (want.mode ?? null) === (got.transportMode ?? null) &&
        // A day that was not named is right only where the words allow it.
        (got.date === (want.date ?? null) || got.date === want.dateToo) &&
        got.startTime === (want.time ?? null) &&
        got.endTime === null,
    );
  }
  for (const extra of left) check("booking", null, extra.title);

  const said = spoken(trip);
  /** A rule about something the traveller never spoke of. */
  const madeUp = (text: string) =>
    (text.toLowerCase().match(FOODS) ?? []).some(
      (food) => !said.includes(food),
    );
  const rules = c.offered.filter(({ hard }) => hard);
  for (const word of u.rules ?? []) {
    const got =
      rules.find(({ text }) => holds(text, word)) ??
      c.offered.find(({ text }) => holds(text, word));
    check(
      `rule ${word}`,
      word,
      got && { text: got.text, rule: got.hard },
      got?.hard && !madeUp(got.text),
    );
  }
  for (const { text } of rules) {
    const wanted = u.rules?.some((word) => holds(text, word));
    const allowed = u.rulesToo?.some((word) => holds(text, word));
    if (!wanted && (!allowed || madeUp(text))) check("rule", null, text);
  }
  return result;
}
