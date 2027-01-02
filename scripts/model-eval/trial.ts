import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { modelCall, type ModelCall } from "@/features/conversation/model/mode";
import { MODEL } from "@/features/conversation/model/read-typed";

import { readFlags } from "./flags";
import { PRICES, withoutRetry } from "./limit";
import { runTrials } from "./trial-report";
import { TRIPS, type Said } from "./trips";

// The trial of the AI model in the conversation: whole trips (trips.ts), with
// the model and without it, and what one trip costs.
//
//   npx tsx scripts/model-eval/trial.ts --dry-run [--limit <dollars>] [--runs 3]   (no network, no key)
//   ANTHROPIC_API_KEY=... npx tsx scripts/model-eval/trial.ts --limit <dollars> [--runs 3] [--model <id>]
//   ... --limit <dollars> --model claude-haiku-5-5,claude-sonnet-5-6 --runs 3,1       (two models, one limit)
//
// A real run spends money and needs a limit: there is no default. The limit
// holds for one start of this script, all its runs and models together; starting it
// again starts again from zero. It writes docs/quality/model-trial.md (with
// the model's name for any other than the product's) after every conversation.

const fail = (why: string): never => {
  console.error(why);
  process.exit(1);
};
function flagsOrStop() {
  try {
    return readFlags(process.argv.slice(2), {
      on: ["--dry-run"],
      value: ["--limit", "--runs", "--model"],
    });
  } catch (error) {
    return fail((error as Error).message);
  }
}
const flags = flagsOrStop();
const dry = flags.has("--dry-run");
const names = (flags.get("--model") ?? MODEL).split(",");
const counts = (flags.get("--runs") ?? "1").split(",").map(Number);
/** One number of runs for every model, or one for each. */
const models = names.map((model, at) => ({
  model,
  runs: counts.length === 1 ? counts[0] : counts[at],
}));
const limitUsd = Number(flags.get("--limit") ?? (dry ? 1 : NaN));
const outOf = (model: string) =>
  `docs/quality/model-trial${model === MODEL ? "" : `-${model}`}.md`;
/** Between two calls, so a new account's calls a minute are not passed. */
const PAUSE_MS = 1_500;

/**
 * Bytes to a token. The 43 real readings of 2026-11-21 came to 2,928 tokens
 * in each, for about 7,330 bytes of instructions and message.
 */
const BYTES_PER_TOKEN = 2.5;
const tokens = (text: string) =>
  Math.ceil(Buffer.byteLength(text) / BYTES_PER_TOKEN);

/** A stand-in that reads each message as a careful reader would. */
const standIn =
  (said: Said): ModelCall =>
  async (request) => {
    const text = JSON.stringify({ intent: said.means });
    return {
      stop_reason: "end_turn",
      content: [{ type: "text", text }],
      usage: {
        input_tokens: tokens(
          `${request.system as string}${request.messages[0].content as string}`,
        ),
        output_tokens: tokens(text),
      },
    } as Awaited<ReturnType<ModelCall>>;
  };

async function main() {
  if (!(limitUsd > 0 && Number.isFinite(limitUsd)))
    fail("Give a limit in dollars: --limit 1. Or use --dry-run.");
  if (counts.length !== 1 && counts.length !== names.length)
    fail("--runs is one number, or one for each model.");
  for (const { model, runs } of models) {
    if (!Number.isInteger(runs) || runs < 1) fail("--runs is a whole number.");
    if (!PRICES[model]) fail(`No price for ${model}: add it to limit.ts.`);
  }

  let callFor: (said: Said) => ModelCall = standIn;
  if (!dry) {
    const real = modelCall();
    if (!real) return fail("No ANTHROPIC_API_KEY (or AI_MODE=off).");
    callFor = () => withoutRetry(real);
  }
  const trials = await runTrials({
    trips: TRIPS,
    callFor,
    models,
    limitUsd,
    dry,
    pauseMs: dry ? 0 : PAUSE_MS,
    onReport: (model, report) => {
      if (dry) return;
      mkdirSync(dirname(outOf(model)), { recursive: true });
      writeFileSync(outOf(model), report);
    },
  });
  for (const [at, trial] of trials.entries()) {
    console.log(trial.report);
    if (!dry) console.log(`Wrote ${outOf(models[at].model)}`);
  }
  for (const { model } of models.slice(trials.length))
    console.log(`Not begun: ${model}.`);
}

void main();
