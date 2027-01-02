import { TASTE_TOPICS } from "@/features/conversation/contracts";
import type { ModelCall } from "@/features/conversation/model/mode";

import {
  careful,
  converse,
  grade,
  reader,
  rules,
  type Conversation,
  type Grade,
} from "./converse";
import { PRICES, withLimit } from "./limit";
import type { Said, Trip } from "./trips";

// Runs the trial and writes it up. The model is handed in, so a dry run and
// the tests use a stand-in.

/** Set on 2027-01-02, before any result was seen. */
export const WORTH_IT = {
  /**
   * Wrong or lost cities, dates, people, money, bookings, food and rules, in
   * all runs together. What the product loses whatever the model reads is
   * counted apart.
   */
  wrongFacts: 0,
  /** Other answers wrong or lost in one run (`MINOR`): each shows in the reply and is easy to put right. */
  wrongTastes: 1,
  /** Questions spared on a middle trip. */
  spared: 3,
  /** Dollars for the most expensive trip: 1,000 such trips stay under the monthly cap of 15. */
  tripUsd: 0.01,
  /** Seconds to the answer, for 19 messages in 20. */
  seconds: 3,
};

/** More failed calls than this share, and the numbers say nothing of the model. */
const MOST_FAILED = 0.02;

/** What does less harm when it is wrong. Food is not here: it can be a rule. */
const MINOR: readonly string[] = [
  ...TASTE_TOPICS.filter((topic) => topic !== "food"),
  "purpose",
  "firm dates",
  "firm budget",
];
const isMinor = (found: string) => MINOR.includes(found.split(":")[0]);

/** One conversation: without the model, with it, and read as well as can be. */
type Row = {
  run: number;
  trip: Trip;
  without: Conversation;
  best: Conversation;
  /** Null when the trial ended inside it. */
  with: Conversation | null;
  cost: number;
  calls: number;
  tokens: [number, number];
};

const sum = (numbers: number[]) => numbers.reduce((all, n) => all + n, 0);
/** The value a share of the numbers does not pass. */
const at = (numbers: number[], share: number) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
};
const usd = (amount: number) => `$${amount.toFixed(4)}`;
const cell = (text: string) => text.replaceAll("|", "\\|").replace(/\s+/g, " ");

export type Trial = {
  rows: Row[];
  spent: number;
  stopped: boolean;
  /** Whether it can be judged: a whole run with the model, hardly a call failed. */
  judged: boolean;
  report: string;
};

export async function runTrial(input: {
  trips: Trip[];
  /** The model for one message. A dry run answers from the message itself. */
  callFor: (said: Said) => ModelCall;
  model: string;
  limitUsd: number;
  runs: number;
  dry: boolean;
  pauseMs?: number;
  /** Called after every conversation, so what is known survives a crash. */
  onReport?: (report: string) => void;
}): Promise<Trial> {
  const { trips, callFor, model, limitUsd, runs } = input;
  if (!PRICES[model]) throw new Error(`No price for ${model}.`);
  // One purse for all the runs. The message being read changes per call.
  let current: Said | undefined;
  const purse = withLimit(
    (request, options) => callFor(current!)(request, options),
    limitUsd,
    model,
  );
  const read = reader((said) => {
    current = said;
    return purse.call;
  }, input.pauseMs);
  const rows: Row[] = [];
  const write = () => {
    const made = reportOf(rows, {
      ...input,
      spent: purse.spent(),
      whyStopped: purse.whyStopped(),
      calls: purse.used.calls,
      unanswered: purse.used.unanswered,
      why: purse.used.why,
    });
    input.onReport?.(made.report);
    return made;
  };
  let written = { report: "", judged: false };
  all: for (let run = 1; run <= runs; run += 1) {
    for (const trip of trips) {
      const before = { ...purse.used, spent: purse.spent() };
      const [without, best, talked] = [
        await converse(trip, rules),
        await converse(trip, careful),
        await converse(trip, read, purse.stopped),
      ];
      rows.push({
        run,
        trip,
        without: without as Conversation,
        best: best as Conversation,
        with: talked === "stopped" ? null : talked,
        cost: purse.spent() - before.spent,
        calls: purse.used.calls - before.calls,
        tokens: [
          purse.used.inputTokens - before.inputTokens,
          purse.used.outputTokens - before.outputTokens,
        ],
      });
      written = write();
      if (purse.stopped()) break all;
    }
  }
  return {
    rows,
    spent: purse.spent(),
    stopped: purse.stopped(),
    ...written,
  };
}

/**
 * The trial of several models, one after the other, held to one limit in all.
 * When one of them is stopped, the next is not begun.
 */
export async function runTrials(
  input: Omit<Parameters<typeof runTrial>[0], "model" | "runs" | "onReport"> & {
    models: { model: string; runs: number }[];
    onReport?: (model: string, report: string) => void;
  },
): Promise<Trial[]> {
  const trials: Trial[] = [];
  let leftUsd = input.limitUsd;
  for (const { model, runs } of input.models) {
    const trial = await runTrial({
      ...input,
      model,
      runs,
      limitUsd: leftUsd,
      onReport: (report) => input.onReport?.(model, report),
    });
    trials.push(trial);
    leftUsd -= trial.spent;
    if (trial.stopped || leftUsd <= 0) break;
  }
  return trials;
}

function reportOf(
  rows: Row[],
  about: {
    trips: Trip[];
    model: string;
    limitUsd: number;
    runs: number;
    dry: boolean;
    spent: number;
    whyStopped: string | null;
    calls: number;
    unanswered: number;
    why: string[];
  },
): { report: string; judged: boolean } {
  const { dry, model } = about;
  const done = rows.filter(
    (row): row is Row & { with: Conversation } => row.with !== null,
  );
  const graded = done.map((row) => {
    const got = grade(row.trip, row.with);
    const ceiling = grade(row.trip, row.best);
    // Lost even when every message is read well: the product's loss. Anything
    // else that is wrong or lost is the model's.
    const byProduct = got.missing.filter((name) =>
      ceiling.missing.includes(name),
    );
    const byModel = [
      ...got.wrong,
      ...got.missing.filter((name) => !byProduct.includes(name)),
    ];
    return {
      ...row,
      got,
      ceiling,
      byProduct,
      byModel,
      plain: grade(row.trip, row.without),
      spared: row.without.asked - row.with.asked,
    };
  });
  const total = (pick: (row: (typeof graded)[number]) => number) =>
    sum(graded.map(pick));
  const arm = (
    name: string,
    of: (row: (typeof graded)[number]) => [Grade, Conversation],
  ) =>
    `| ${name} | ${total((r) => of(r)[0].right.length)} | ${total((r) => of(r)[0].wrong.length)} | ${total((r) => of(r)[0].missing.length)} | ${total((r) => of(r)[1].asked)} | ${total((r) => of(r)[1].notUnderstood.length)} |`;
  const times = graded.flatMap((row) => row.with.times);
  const costs = graded.map((row) => row.cost);
  const spared = at(
    graded.map((row) => row.spared),
    0.5,
  );
  const minor = total((row) => row.byModel.filter(isMinor).length);
  const wrongFacts = total((row) => row.byModel.length) - minor;
  const byProduct = graded.flatMap((row) =>
    row.byProduct.map((name) => `${name} (${row.trip.name})`),
  );
  const slow = at(times, 0.95) / 1000;
  const dearest = Math.max(0, ...costs);
  const failed = about.calls > 0 ? about.unanswered / about.calls : 0;
  const noVerdict = dry
    ? "the model was not called"
    : about.whyStopped
      ? `it was stopped: ${about.whyStopped}`
      : done.length < about.trips.length * about.runs
        ? "it is not finished"
        : failed > MOST_FAILED
          ? `${about.unanswered} of ${about.calls} calls failed, more than ${100 * MOST_FAILED} in 100`
          : null;
  const goal = (name: string, got: string, most: string, ok: boolean) =>
    `| ${name} | ${most} | ${got} | ${noVerdict ? "-" : ok ? "yes" : "NO"} |`;
  const list = (title: string, items: string[]) =>
    items.length > 0 ? [`- ${title}: ${items.map(cell).join("; ")}`] : [];

  const report = [
    `# Trial of the model in the conversation${dry ? " (dry run)" : ""}`,
    "",
    dry
      ? `A stand-in answered as a careful reader would; the model was not called. Tokens are the real lengths turned into tokens, priced as ${model}.`
      : `Model: ${model}.`,
    `Conversations: ${done.length} of ${about.trips.length * about.runs} (${about.trips.length} trips, ${about.runs} ${about.runs === 1 ? "run" : "runs"}).`,
    `Spent: ${usd(about.spent)} of a limit of ${usd(about.limitUsd)}.${about.whyStopped ? ` **Stopped: ${about.whyStopped}.** The conversation it stopped in is left out of the numbers.` : ""}`,
    `Calls without an answer, counted at the most they can cost: ${about.unanswered} of ${about.calls}${about.why.length > 0 ? ` (${[...new Set(about.why)].map(cell).join(", ")})` : ""}.`,
    "",
    "| | Facts right | Facts wrong | Facts missing | Questions asked | Messages not understood |",
    "| --- | --- | --- | --- | --- | --- |",
    arm("Without the model", (r) => [r.plain, r.without]),
    arm("With the model", (r) => [r.got, r.with]),
    arm("Every message read well", (r) => [r.ceiling, r.best]),
    "",
    `Calls: ${total((r) => r.calls)}. Tokens: ${total((r) => r.tokens[0])} in, ${total((r) => r.tokens[1])} out.`,
    `Cost of one trip: middle ${usd(at(costs, 0.5))}, most expensive ${usd(dearest)}.`,
    `Seconds to read a message: middle ${(at(times, 0.5) / 1000).toFixed(1)}, 19 in 20 within ${slow.toFixed(1)}, longest ${(Math.max(0, ...times) / 1000).toFixed(1)}.`,
    "",
    `## Against the numbers set before`,
    "",
    ...(noVerdict ? [`**No verdict: ${noVerdict}.**`, ""] : []),
    "| | Wanted | Got | Reached |",
    "| --- | --- | --- | --- |",
    goal(
      "Wrong or lost facts: city, date, people, budget, booking, food, rule",
      String(wrongFacts),
      String(WORTH_IT.wrongFacts),
      wrongFacts <= WORTH_IT.wrongFacts,
    ),
    goal(
      "Other answers wrong or lost: taste, purpose, firmness",
      String(minor),
      `at most ${WORTH_IT.wrongTastes * about.runs}`,
      minor <= WORTH_IT.wrongTastes * about.runs,
    ),
    goal(
      "Questions spared on a middle trip",
      String(spared),
      `at least ${WORTH_IT.spared}`,
      spared >= WORTH_IT.spared,
    ),
    goal(
      "Most expensive trip",
      usd(dearest),
      `at most ${usd(WORTH_IT.tripUsd)}`,
      dearest <= WORTH_IT.tripUsd,
    ),
    goal(
      "Seconds, 19 messages in 20",
      slow.toFixed(1),
      `at most ${WORTH_IT.seconds}`,
      slow <= WORTH_IT.seconds,
    ),
    "",
    `Lost by the product and not counted above: ${byProduct.length}${byProduct.length > 0 ? ` (${[...new Set(byProduct)].map(cell).join("; ")})` : ""}. One message can lead to one kind of change only, so these are lost even when it is read well. The traveller still loses them.`,
    "",
    "## By conversation",
    "",
    "| Trip | Run | Right | Wrong | Missing | Spared | Not understood | Calls | Tokens in | Tokens out | Cost | Longest wait (s) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...graded.map(
      (r) =>
        `| ${r.trip.name} | ${r.run} | ${r.got.right.length} | ${r.got.wrong.length} | ${r.got.missing.length} | ${r.spared} | ${r.with.notUnderstood.length} | ${r.calls} | ${r.tokens[0]} | ${r.tokens[1]} | ${usd(r.cost)} | ${(Math.max(0, ...r.with.times) / 1000).toFixed(1)} |`,
    ),
    "",
    "## What went wrong",
    "",
    ...graded.flatMap((r) => {
      const found = [
        ...list("wrong", r.got.wrong),
        ...list(
          "lost by the model",
          r.byModel.filter((name) => r.got.missing.includes(name)),
        ),
        ...list("lost by the product", r.byProduct),
        ...list("not understood", r.with.notUnderstood),
        ...list("wrong without the model", r.plain.wrong),
        ...list("missing without the model", r.plain.missing),
      ];
      return found.length > 0
        ? [`${r.trip.name}, run ${r.run}:`, "", ...found, ""]
        : [];
    }),
  ].join("\n");
  return { report, judged: noVerdict === null };
}
