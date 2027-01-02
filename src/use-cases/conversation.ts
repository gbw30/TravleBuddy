import {
  aiMode,
  appendMessages,
  decide,
  decideDifference,
  intentOfTap,
  labelsOf,
  lastQuestionTopic,
  OFFER_ASK,
  readLastSaid,
  nextQuestion,
  readAnswerByRule,
  readConversation,
  readiness,
  readinessNote,
  readSkippedFacts,
  readTypedInput,
  skipFact,
  stateAfter,
  type Decision,
  type ModelCall,
  type NewMessage,
  type ScriptState,
} from "@/features/conversation";
import type {
  ConversationSnapshot,
  Intent,
  Question,
  Turn,
  TurnResult,
} from "@/features/conversation/contracts";
import {
  fillAll,
  fixedSentence,
  fromTraveller,
  sentence,
  type Sentence,
} from "@/lib/wording";
import { PACES } from "@/features/itinerary/contracts";
import { TOPIC_NAMES } from "@/features/memory/contracts";
import {
  readProfile,
  readTripDifference,
  readTripTaste,
  saveTripAnswer,
  saveTripDifference,
} from "@/features/memory";
import { findCities } from "@/features/places";
import {
  timeLeft,
  type City,
  type Deadline,
} from "@/features/places/contracts";
import {
  addCommitment,
  commitmentsFull,
  datesBackwards,
  getTrip,
  saveTripFacts,
  todayIn,
} from "@/features/trips";
import type { TripDetail } from "@/features/trips/contracts";
import { db } from "@/lib/db";

import { LAYOUT_TIME, planChange, settleFactsChange } from "./facts-change";
import { modelGate, payForModel } from "./model-gate";
import { planDays } from "./plan";
import { tellProfileIn } from "./profile";
import { Refusal, runTripAction, type TripActionOutcome } from "./trip-action";
import { wordingOf, wordMessage } from "./wording";

// The guided conversation spans five services: Conversation holds the script,
// the thread and the AI model boundary; Trips the facts and commitments;
// Memory the trip's taste; Places the city lookup; Itinerary the days. The
// model only reads: every change here goes through the same service functions
// the forms use (TB-AGT-14, TB-TRU-03).

const readScript = (tripId: string, userId: string) =>
  Promise.all([
    readTripTaste(db, tripId),
    readSkippedFacts(db, tripId),
    readProfile(db, userId),
    readTripDifference(db, tripId),
  ]);

function scriptState(
  trip: TripDetail,
  [taste, skippedFacts, personal, difference]: Awaited<
    ReturnType<typeof readScript>
  >,
): ScriptState {
  return {
    // What is remembered from before this trip: the agent confirms it
    // instead of asking again (TB-AGT-06).
    remembered: personal.entries,
    differs: difference.differs,
    facts: trip.facts,
    commitments: {
      count: trip.commitments.length,
      hasStay: trip.commitments.some((item) => item.kind === "STAY"),
      tickets: trip.commitments.filter((item) => item.kind === "TRANSPORT"),
    },
    profile: { taste, skippedFacts },
  };
}

/**
 * The way to call the model, or null when it is off, this month's cap is
 * reached (TB-SYS-11), or the person has spent their share of today (TB-SYS-17).
 */
const openModel = async (now: Date): Promise<ModelCall | null> => {
  const gate = await modelGate(now);
  return typeof gate === "string" ? null : gate;
};

/** A reply of one fixed sentence: an instruction that names a label, never reworded. */
const reply = (template: string, text: string) => ({
  says: text,
  sentences: [fixedSentence(template, text)],
});

/**
 * The reading's own limit: the client's ten seconds, its one retry and the
 * pause between them (model/mode.ts). The model can ask for a longer pause.
 */
const READING_LIMIT_MS = 21_000;

/**
 * What a typed message means. The model reads it when it can; otherwise, and
 * whenever its reply cannot be used, the simple rules do (TB-AGT-15).
 */
async function readSaid(
  text: string,
  waiting: Question | null,
  trip: TripDetail,
  deadline: Deadline = Infinity,
): Promise<{ intent: Intent; limited: boolean }> {
  const byRule = (): Intent =>
    waiting ? readAnswerByRule(waiting, text) : { type: "none" };
  const now = new Date();
  const call = await openModel(now);
  const left = timeLeft(deadline, READING_LIMIT_MS);
  if (!call || left === 0) return { intent: byRule(), limited: true };

  const reading = await readTypedInput(
    {
      text,
      question: waiting,
      today: todayIn(trip.facts.cities[0]?.city.timeZone ?? null, now),
      startDate: trip.facts.startDate,
      endDate: trip.facts.endDate,
    },
    call,
    AbortSignal.timeout(left),
  );
  // Counted outside the turn's transaction: the call is paid for whatever
  // happens to the turn, and perhaps also when its answer never came.
  if (reading.usage) await payForModel(reading.usage, now);
  if (reading.status === "failed") return { intent: byRule(), limited: true };
  return {
    intent: reading.status === "read" ? reading.intent : byRule(),
    limited: false,
  };
}

/** Each named city, looked up in order: the best match, or null when there is none. */
async function lookUp(
  names: string[],
  deadline?: Deadline,
): Promise<(City | null)[] | "unavailable"> {
  const found: (City | null)[] = [];
  for (const name of names) {
    const outcome = await findCities(name, deadline);
    if (outcome.status !== "ok") return "unavailable";
    found.push(outcome.cities[0] ?? null);
  }
  return found;
}

/** The conversation as it stands, or null when the trip is not the traveller's. */
export async function loadConversation(
  userId: string,
  tripId: string,
  /** The trip, from a caller that has already read it. */
  read?: TripDetail,
): Promise<ConversationSnapshot | null> {
  const [trip, messages, script, call] = await Promise.all([
    read ?? getTrip(userId, tripId),
    readConversation(db, tripId),
    readScript(tripId, userId),
    openModel(new Date()),
  ]);
  if (!trip) return null;
  const state = scriptState(trip, script);
  return {
    messages,
    waiting: trip.archived ? null : nextQuestion(state),
    needs: readiness(state).needs,
    limited: call === null,
  };
}

/** What the traveller said and what it leads to, or why the turn cannot be taken. */
async function prepare(
  turn: Turn,
  waiting: Question | null,
  trip: TripDetail,
  userId: string,
  /** The dietary rules the personal profile already holds. */
  knownRules: string[],
  deadline: Deadline | undefined,
): Promise<{ said: string; decision: Decision } | Refusal> {
  // Yes to the agent's offer: what it offered goes into the personal
  // profile. The offer is read from the thread, never taken from the request.
  if (turn.type === "remember") {
    const last = await readLastSaid(db, trip.id);
    if (last?.kind !== "offer") {
      return new Refusal("There is nothing waiting to be remembered.");
    }
    return {
      said: "Yes, remember it for every trip",
      decision: {
        change: { type: "remember", ...last.remember },
        says: "",
        sentences: [],
      },
    };
  }
  // "Is this trip different?" is answered by a tapped purpose, a skip, or
  // the traveller's own words. It needs no reading by the model.
  if (
    waiting?.topic === "difference" &&
    (turn.type === "say" || turn.topic === "difference")
  ) {
    const answered = decideDifference(waiting, turn);
    if (!answered) return new Refusal("That is not one of the choices.");
    const { said, ...decision } = answered;
    return { said, decision };
  }
  if (turn.type === "say") {
    const { intent, limited } = await readSaid(
      turn.text,
      waiting,
      trip,
      deadline,
    );
    // Cities are looked up only when they could be saved: a trip keeps the
    // cities it has.
    const named =
      intent.type === "facts" && trip.facts.cities.length === 0
        ? (intent.cities ?? [])
        : [];
    return {
      said: turn.text,
      decision: decide({
        intent,
        waiting,
        trip,
        cities: named.length > 0 ? await lookUp(named, deadline) : [],
        days: intent.type === "go_to" ? await planDays(userId, trip) : [],
        limited,
        knownRules,
      }),
    };
  }

  if (waiting?.topic !== turn.topic) {
    return new Refusal(
      "That question is no longer waiting. Reload the page to see where we are.",
    );
  }
  if (
    turn.type === "answer" &&
    turn.topic === "decided" &&
    turn.values[0] === "something"
  ) {
    return {
      said: labelsOf(waiting, ["something"])[0],
      decision: {
        change: { type: "skip_fact", topic: "decided" },
        ...(aiMode() === "on"
          ? reply(
              "decided-add-or-tell",
              "Add it under Already decided, or tell me here what it is, with its day and time.",
            )
          : reply("decided-add", "Add it under Already decided.")),
      },
    };
  }
  const intent: Intent =
    turn.type === "skip" ? { type: "skip" } : intentOfTap(waiting, turn.values);
  if (intent.type === "none") {
    return new Refusal("That is not one of the choices.");
  }
  return {
    said:
      turn.type === "skip"
        ? "Skip"
        : labelsOf(
            waiting,
            intent.type === "taste"
              ? intent.values
              : // The nights slip sends one value per city.
                waiting.topic === "nights"
                ? turn.values
                : turn.values.slice(0, 1),
          ).join(", "),
    decision: decide({
      intent,
      waiting,
      trip,
      cities: [],
      days: [],
      limited: false,
      knownRules,
    }),
  };
}

/**
 * One turn of the conversation, through the replay ledger: a tapped answer, a
 * skip or a typed message. It makes at most one change and saves what was
 * said, in order, in the same transaction (TB-AGT-13).
 */
export async function takeTurn(input: {
  userId: string;
  tripId: string;
  control: { operationId: string; expectedRevision: number };
  turn: Turn;
  /** When the turn stops waiting for the model and the city lookup. */
  deadline?: Deadline;
}): Promise<TripActionOutcome<TurnResult>> {
  const { userId, tripId, turn, deadline } = input;
  const trip = await getTrip(userId, tripId);
  if (!trip) return { status: "not_found" };
  // Only a turn saves a question, and every turn moves the trip's revision, so
  // the last one asked is still the last one when the ledger saves this turn.
  const [script, lastAsked] = await Promise.all([
    readScript(tripId, userId),
    lastQuestionTopic(db, tripId),
  ]);
  const state = scriptState(trip, script);
  const waiting = nextQuestion(state);
  // Worked out before the ledger is asked, because reading a message can call
  // the model. A refusal still goes to the ledger: a repeat of a turn that
  // went through must get its first answer, not "no longer waiting".
  const prepared = trip.archived
    ? null
    : await prepare(
        turn,
        waiting,
        trip,
        userId,
        (state.remembered ?? [])
          .filter((entry) => entry.topic === "dietary_rules")
          .map((entry) => entry.value),
        deadline,
      );

  // What the agent says before the transaction changes anything: the
  // decision, the note on what it now knows and an offer's question, which
  // comes last. Sentences made inside the transaction are added after these.
  const made =
    prepared && !(prepared instanceof Refusal)
      ? [
          ...prepared.decision.sentences,
          ...readinessNote(
            readiness(state),
            readiness(stateAfter(state, prepared.decision.change)),
            prepared.decision.change,
          ),
          ...(prepared.decision.offer ? [OFFER_ASK] : []),
        ]
      : [];
  // The model words it here, never inside the transaction. A turn that is a
  // repeat or made against an old revision has moved the trip's revision on
  // (or will be refused), so it is not worded again and not paid for twice.
  // A turn the transaction will refuse is not worded: its refusal is fixed text.
  // The transaction still decides. What this misses (a change between here and
  // there, two in-flight requests with one operation id) is bounded by the cap.
  const change =
    prepared && !(prepared instanceof Refusal)
      ? prepared.decision.change
      : null;
  const refused =
    (change?.type === "facts" && datesBackwards(trip.facts, change.facts)) ||
    (change?.type === "commitment" && commitmentsFull(trip.commitments.length));
  const worded =
    made.length > 0 &&
    !refused &&
    trip.revision === input.control.expectedRevision
      ? await wordMessage(made, deadline).catch(() => ({ fallback: "error" }))
      : { fallback: "off" };

  return runTripAction<TurnResult>({
    userId,
    tripId,
    kind: "conversation_turn",
    control: input.control,
    request: turn,
    // A nights or dates answer lays the plan out twice.
    transactionOptions: LAYOUT_TIME,
    editable: true,
    apply: async (tx) => {
      if (!prepared) return "archived";
      if (prepared instanceof Refusal) return prepared;

      const { said, decision } = prepared;
      const { change } = decision;
      // Made inside the transaction, from what it saved: shown as templates.
      let tail: Sentence[] = [];
      if (change?.type === "facts") {
        // Picks the answer takes off their day go back to Saved for later,
        // named in this reply (option A).
        const planned = await planChange(tx, userId, trip, {
          facts: change.facts,
        });
        const saved = await saveTripFacts(tx, userId, tripId, change.facts);
        if (typeof saved === "string") return saved;
        if (planned) tail.push(...(await settleFactsChange(tx, trip, planned)));
      }
      if (change?.type === "taste") {
        // The pace answer is also the plan's pace: it sets how many slots a
        // day has. Planned before the answer is saved, from the pace before
        // it; picks it takes off their day are named, as for a facts answer.
        const pace =
          change.topic === "pace"
            ? PACES.find((item) => item === change.answer.values[0])
            : undefined;
        const planned = pace
          ? await planChange(tx, userId, trip, { pace })
          : null;
        await saveTripAnswer(tx, tripId, change.topic, change.answer);
        if (planned) {
          const moved = await settleFactsChange(tx, trip, planned);
          if (planned.next.pace !== planned.state.pace)
            tail.push(
              sentence("pace-follows", "The plan now follows a {pace} pace.", [
                fromTraveller("pace", pace!, "trip-taste:pace"),
              ]),
            );
          tail.push(...moved);
        }
      }
      if (change?.type === "remember") {
        // Filed by the same rule as the profile page: an entry when it
        // plainly is one, otherwise a note (TB-MEM-07, TB-MEM-14).
        const filed = [];
        for (const text of change.texts) {
          filed.push(await tellProfileIn(tx, userId, text, change.hard));
        }
        // "Dietary rules: Vegetarian and Gluten-free", one part per topic.
        const byTopic = new Map<string, string[]>();
        for (const item of filed) {
          if (item.type !== "entry") continue;
          const name = TOPIC_NAMES[item.entry.topic];
          byTopic.set(name, [...(byTopic.get(name) ?? []), item.entry.label]);
        }
        const entries = [...byTopic].map(
          ([name, labels]) => `${name}: ${labels.join(" and ")}`,
        );
        tail =
          entries.length > 0
            ? [
                sentence(
                  "remembered",
                  "I will remember that for every trip ({entries}).",
                  [
                    fromTraveller(
                      "entries",
                      entries.join("; "),
                      filed
                        .flatMap((item) =>
                          item.type === "entry"
                            ? [`profile:${item.entry.id}`]
                            : [],
                        )
                        .join(","),
                    ),
                  ],
                ),
              ]
            : [
                fixedSentence(
                  "remembered-note",
                  "Noted for every trip. It does not affect suggestions yet.",
                ),
              ];
      }
      if (change?.type === "difference") {
        await saveTripDifference(tx, tripId, change.because);
      }
      if (change?.type === "skip_fact") {
        await skipFact(tx, tripId, change.topic);
      }
      if (change?.type === "commitment") {
        const added = await addCommitment(
          tx,
          userId,
          tripId,
          change.commitment,
        );
        if (typeof added === "string") return added;
        const known = new Set(trip.commitments.map((item) => item.id));
        const fresh = added.commitments.find((item) => !known.has(item.id));
        const clashes =
          fresh &&
          added.clashes.some(
            (clash) => clash.first === fresh.id || clash.second === fresh.id,
          );
        if (clashes) {
          tail.push(
            fixedSentence(
              "commitment-clash",
              "It overlaps with something else you have decided. Have a look under Already decided.",
            ),
          );
        }
      }

      // The waiting question joins the thread the first time the traveller
      // responds while it is on screen.
      const asked: NewMessage[] =
        waiting && lastAsked !== waiting.topic
          ? [
              {
                from: "agent",
                body: {
                  kind: "question",
                  topic: waiting.topic,
                  text: waiting.prompt,
                },
              },
            ]
          : [];
      const sentences = [...made, ...tail];
      const says = [
        "shown" in worded ? worded.shown : fillAll(made),
        fillAll(tail),
      ]
        .filter(Boolean)
        .join(" ");
      await appendMessages(tx, tripId, [
        ...asked,
        { from: "traveller", body: { kind: "text", text: said } },
        {
          from: "agent",
          body: decision.offer
            ? { kind: "offer", text: says, remember: decision.offer }
            : { kind: "text", text: says },
          sentences,
          wording: wordingOf(worded),
        },
      ]);
      return {
        focus: change?.type === "go_to" ? change.slotId : null,
        changed: change !== null && change.type !== "go_to",
      };
    },
  });
}
