"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  TASTE_TOPICS,
  type ConversationMessage,
  type ConversationSnapshot,
  type Question,
  type Turn,
  type TurnResult,
} from "@/features/conversation/contracts";
import { changeTrip } from "@/lib/trip-api";

import {
  datesAnswer,
  DatesSlip,
  NightsSlip,
  nightsSlipKey,
} from "./answer-slip";
import { ProgressSteps } from "./progress-steps";
import { button, chipLarge, quiet } from "./styles";

/** How far a thread goes: message ids only go up. */
const newest = (conversation: ConversationSnapshot) =>
  Number(conversation.messages.at(-1)?.id ?? 0);

/** One saved message, small, for the thread of what was said earlier. */
function Line({ message }: { message: ConversationMessage }) {
  const { body } = message;
  if (message.from === "traveller") {
    return (
      <li className="ml-auto max-w-[85%] rounded-2xl bg-tint px-4 py-2 font-sans text-[14px] [overflow-wrap:anywhere]">
        <span className="sr-only">You: </span>
        {body.text}
      </li>
    );
  }
  return (
    <li className="max-w-[85%] font-serif text-[16.5px] leading-[1.45] text-ink/80 italic">
      <span className="sr-only">TravleBuddy: </span>
      {body.text}
      {body.kind === "proposal" && body.placeNames.length > 0 && (
        <span className="mt-0.5 block font-sans text-[13px] text-muted not-italic">
          {body.placeNames.join(" · ")}
        </span>
      )}
    </li>
  );
}

/** What the agent says, small: its last reply, its greeting, its closing line. */
function Said({ children }: { children: ReactNode }) {
  return (
    <p
      data-qa="agent-message"
      className="max-w-[44ch] font-serif text-[17px] leading-[1.45] text-pretty text-ink/80 italic md:text-[19px]"
    >
      {children}
    </p>
  );
}

/**
 * A question as the page's headline (1B): its question sentence large, with
 * one word picked out, and what comes before or after it small.
 */
export function splitPrompt(prompt: string) {
  const sentences = (
    prompt.match(/[^.?!]+[.?!]+\s*|[^.?!]+$/g) ?? [prompt]
  ).map((sentence) => sentence.trim());
  const at = sentences.findIndex((sentence) => sentence.endsWith("?"));
  if (at < 0) return { lead: "", head: prompt, after: "" };
  return {
    lead: sentences.slice(0, at).join(" "),
    head: sentences[at],
    after: sentences.slice(at + 1).join(" "),
  };
}

const STEPS = ["Tickets", "The trip", "Your taste", "Places"];

/** Which step of planning a question belongs to, and where it is in that step. */
function stepOf(waiting: Question | null) {
  if (!waiting) return { current: 3, count: null };
  // A fact question says where it sits: the nights question makes eight.
  const at = (TASTE_TOPICS as readonly string[]).indexOf(waiting.topic);
  const step =
    waiting.stage === "facts"
      ? waiting.step
      : at < 0
        ? undefined
        : { at: at + 1, of: TASTE_TOPICS.length };
  return {
    current: waiting.stage === "facts" ? 1 : 2,
    count: step ? `${step.at} of ${step.of}` : null,
  };
}

/** The agent's mark. */
const avatar =
  "grid size-[34px] shrink-0 place-items-center rounded-full border-[1.5px] border-terracotta font-serif text-[14px] text-terracotta-deep italic md:size-11 md:text-[18px]";

/**
 * The guided conversation (PRD 7): the agent's question with its choices to
 * tap, a box to type in, and a skip. The server holds the thread; every turn
 * goes to it and the conversation it answers is shown.
 */
export function TripConversation({
  tripId,
  revision,
  initial,
  readOnly,
  month,
}: {
  tripId: string;
  revision: number;
  initial: ConversationSnapshot;
  readOnly: boolean;
  /** The month the dates calendar opens on, worked out on the server. */
  month: string;
}) {
  const router = useRouter();
  // The conversation as the last turn answered it. The page's own copy is
  // shown instead once it is at least as new: a page reload that started
  // before a later turn must not put an older thread back on screen.
  const [answered, setAnswered] = useState<ConversationSnapshot | null>(null);
  // The choices ticked so far, for the question they belong to.
  const [ticked, setTicked] = useState<{ topic: string; values: string[] }>({
    topic: "",
    values: [],
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const question = useRef<HTMLDivElement>(null);
  const asked = useRef<string | null | undefined>(undefined);

  const { messages, waiting, limited } =
    answered && newest(answered) > newest(initial) ? answered : initial;
  const topic = waiting?.topic ?? null;
  const chosen = ticked.topic === topic ? ticked.values : [];

  // After an answer the next question takes the keyboard focus, so a
  // keyboard or screen-reader user is not left on a button that is gone.
  useEffect(() => {
    if (asked.current !== undefined && asked.current !== topic) {
      question.current?.focus();
    }
    asked.current = topic;
  }, [topic]);

  async function take(turn: Turn): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    const result = await changeTrip<
      TurnResult & { conversation: ConversationSnapshot }
    >(tripId, revision, "POST", { turn }, "/conversation");
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message);
      // A stale screen, or a question that moved on, is brought up to date.
      if (result.error === "stale_revision" || result.error === "refused") {
        router.refresh();
      }
      return false;
    }
    setAnswered(result.data.conversation);
    // A day the traveller named becomes the slot the workspace shows. After
    // any other change the facts, what is decided and the plan are read
    // again; a message that changed nothing leaves the page as it is.
    if (result.data.focus) {
      router.replace(`?slot=${result.data.focus}`, { scroll: false });
    } else if (result.data.changed) {
      router.refresh();
    }
    return true;
  }

  async function say(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept now: the event no longer names the form once the request returns.
    const form = event.currentTarget;
    const text = String(new FormData(form).get("say") ?? "").trim();
    if (text && (await take({ type: "say", text }))) form.reset();
  }

  // The agent's reply to the last thing said stays in view. A proposal made
  // after it is in the thread, and its cards are in the workspace below.
  const reply = messages.findLast(
    (message) =>
      message.from === "agent" &&
      (message.body.kind === "text" || message.body.kind === "offer"),
  );
  // An offer to remember something stands while it is the last thing said.
  const offered = messages.at(-1)?.body.kind === "offer";
  const several = waiting?.form === "pick_several";
  // Without the model a typed message is read only as an answer to a question.
  const canType = !readOnly && (waiting !== null || !limited);

  const { current, count } = stepOf(waiting);
  const prompt = waiting && splitPrompt(waiting.prompt);
  const space = prompt?.head.lastIndexOf(" ") ?? -1;
  const typeWords = waiting ? "Or type your answer" : "Type a message";

  return (
    <section
      data-qa="trip-conversation"
      aria-label="The conversation"
      className="max-w-[700px] space-y-5 md:space-y-6"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5">
        <span aria-hidden className={avatar}>
          tb
        </span>
        <p className="font-mono text-[11px] tracking-[0.14em] text-ink uppercase">
          Planning together
        </p>
        {!readOnly && (
          <ProgressSteps
            compact
            current={current}
            className="col-span-2 sm:col-span-1 sm:col-start-2 sm:-mt-1.5"
            steps={STEPS.map((step, index) =>
              index === current ? (
                <span key={step}>
                  {step}
                  {count && (
                    <span className="max-[379px]:sr-only"> · {count}</span>
                  )}
                </span>
              ) : (
                // A phone shows only the current step's name.
                <span key={step} className="max-sm:sr-only lg:max-xl:sr-only">
                  {step}
                </span>
              ),
            )}
          />
        )}
      </div>

      {messages.length > 0 && (
        <details className="group">
          <summary className={`${quiet} cursor-pointer`}>
            The conversation so far ({messages.length})
          </summary>
          {/* A region that scrolls must be reachable by keyboard. */}
          <ol
            tabIndex={0}
            aria-label="The conversation so far"
            className="mt-3 flex max-h-[420px] flex-col gap-2.5 overflow-y-auto rounded-2xl bg-card p-4 shadow-sheet"
          >
            {messages.map((message) => (
              <Line key={message.id} message={message} />
            ))}
          </ol>
        </details>
      )}

      <div aria-live="polite" className="space-y-3">
        {messages.length === 0 && !readOnly && (
          <Said>
            Let’s plan this together. I will ask a few questions: tap an answer,
            type one, or skip.
          </Said>
        )}
        {reply && <Said>{reply.body.text}</Said>}
        {offered && !readOnly && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void take({ type: "remember" })}
          >
            Yes, remember it for every trip
          </button>
        )}
        {busy && (
          <p className="font-sans text-[14px] text-muted">One moment…</p>
        )}
      </div>

      {!readOnly && (
        <div
          ref={question}
          tabIndex={-1}
          className="space-y-5 outline-none md:space-y-6"
        >
          {waiting && prompt ? (
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              {/* The question is the page's headline (1B). */}
              <legend className="mb-5 w-full p-0 md:mb-6">
                {prompt.lead && (
                  <span className="mb-3 block max-w-[44ch] font-serif text-[17px] leading-[1.45] text-ink/80 italic md:text-[19px]">
                    {prompt.lead}
                  </span>
                )}
                <h2
                  className={`font-serif tracking-[-0.04em] text-balance ${prompt.head.length > 48 ? "text-[30px] leading-[1.08] md:text-[40px] xl:text-[44px]" : "text-[40px] leading-[1.04] md:text-[52px] lg:text-[48px] xl:text-[64px] xl:leading-none"}`}
                >
                  {prompt.head.slice(0, space + 1)}
                  <em>{prompt.head.slice(space + 1)}</em>
                </h2>
                {prompt.after && (
                  <span className="mt-3 block max-w-[52ch] font-sans text-[15px] text-muted">
                    {prompt.after}
                  </span>
                )}
              </legend>
              {waiting.remembered && waiting.remembered.length > 0 && (
                <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button
                    type="button"
                    className={button}
                    onClick={() =>
                      void take({
                        type: "answer",
                        topic: waiting.topic,
                        values: waiting.remembered ?? [],
                      })
                    }
                  >
                    Yes, same again
                  </button>
                  <span className="font-sans text-[13px] text-muted">
                    Or choose differently for this trip:
                  </span>
                </p>
              )}
              {waiting.choices.length > 0 && (
                <div className="flex flex-wrap gap-2.5">
                  {waiting.choices.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      className={chipLarge}
                      aria-pressed={
                        several ? chosen.includes(choice.value) : undefined
                      }
                      onClick={() =>
                        several
                          ? setTicked({
                              topic: waiting.topic,
                              values: chosen.includes(choice.value)
                                ? chosen.filter((v) => v !== choice.value)
                                : [...chosen, choice.value],
                            })
                          : void take({
                              type: "answer",
                              topic: waiting.topic,
                              values: [choice.value],
                            })
                      }
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
              )}
              {several && (
                <button
                  type="button"
                  className={button}
                  disabled={chosen.length === 0}
                  onClick={() =>
                    void take({
                      type: "answer",
                      topic: waiting.topic,
                      values: chosen,
                    })
                  }
                >
                  That is my answer
                </button>
              )}
              {/* The dates on a calendar (2B), answered as the same turn a
                  typed answer to this question is. */}
              {waiting.topic === "when" && (
                <DatesSlip
                  month={month}
                  busy={busy}
                  onConfirm={(start, end) =>
                    void take({
                      type: "answer",
                      topic: "when",
                      values: [datesAnswer(start, end)],
                    })
                  }
                />
              )}
              {/* The nights on a strip (2B): one value per city, read by
                  the same rule as a typed answer. */}
              {waiting.share && (
                <NightsSlip
                  key={nightsSlipKey(waiting.share)}
                  cities={waiting.share.cities}
                  total={waiting.share.total}
                  startDate={waiting.share.startDate}
                  busy={busy}
                  onConfirm={(nights) =>
                    void take({
                      type: "answer",
                      topic: waiting.topic,
                      values: nights.map(
                        (count, index) =>
                          `${count} in ${waiting.share!.cities[index].name}`,
                      ),
                    })
                  }
                />
              )}
            </fieldset>
          ) : (
            messages.length > 0 && (
              <Said>
                That is everything I needed to ask.{" "}
                {limited
                  ? "Pick places below, and change anything in the facts."
                  : "Tell me anything else here, or pick places below."}
              </Said>
            )
          )}

          {canType && (
            <form
              onSubmit={say}
              className="flex max-w-[560px] items-center gap-3 border-b-[1.5px] border-ink pt-1 pb-2"
            >
              <label className="min-w-0 flex-1">
                <span className="sr-only">{typeWords}</span>
                <input
                  name="say"
                  maxLength={600}
                  autoComplete="off"
                  disabled={busy}
                  placeholder={typeWords}
                  className="w-full rounded-[6px] bg-transparent px-1 py-1 font-serif text-[19px] text-ink italic transition-shadow duration-150 ease-settle placeholder:text-desk-muted focus-visible:shadow-[0_0_0_2px_var(--color-terracotta)] focus-visible:outline-none md:text-[21px]"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="grid size-10 shrink-0 place-items-center rounded-full text-ink shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.3)] transition-[background-color,color,box-shadow] duration-150 ease-settle hover:bg-ink hover:text-paper hover:shadow-none disabled:opacity-40"
              >
                <svg
                  aria-hidden
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
                </svg>
                <span className="sr-only">Send</span>
              </button>
            </form>
          )}

          {(waiting || limited) && (
            <div className="flex flex-wrap items-baseline gap-x-[22px] gap-y-2">
              {waiting && (
                <button
                  type="button"
                  className={quiet}
                  disabled={busy}
                  onClick={() =>
                    void take({ type: "skip", topic: waiting.topic })
                  }
                >
                  Skip this question
                </button>
              )}
              {/* Limited mode sits under the message line, in small text. */}
              {limited && (
                <p
                  data-qa="limited-mode"
                  className="flex items-baseline gap-2 font-sans text-[12.5px] text-muted before:size-[7px] before:shrink-0 before:translate-y-[-1px] before:rounded-full before:shadow-[inset_0_0_0_1.5px_currentColor] before:content-['']"
                >
                  I am in a limited mode right now: I can read the choices you
                  tap and simple typed answers.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <p role="alert" className="font-sans text-[14px] text-stamp">
        {problem}
      </p>
    </section>
  );
}
