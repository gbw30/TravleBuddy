import type { TokenUsage } from "@/features/conversation/model/budget";
import { aborted, type ModelCall } from "@/features/conversation/model/mode";

// A spending limit for a trial of the AI model. Before each call it works out
// the most that call can cost; a call that could pass the limit is not made.

/**
 * US dollars per million tokens, from
 * https://platform.claude.com/docs/en/about-claude/pricing, read 2027-01-02.
 * A model that is not here cannot be tried: its cost would be a guess.
 */
export const PRICES: Record<string, { input: number; output: number }> = {
  // For prompts of up to 100,000 tokens; the ones here are about 3,000.
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
};

export function costOf(usage: TokenUsage, model: string): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for ${model}. Add it to PRICES.`);
  return (
    (usage.inputTokens * price.input + usage.outputTokens * price.output) /
    1_000_000
  );
}

/** Room for the few tokens the API adds around a prompt. */
const AROUND = 500;

/**
 * The most one request can cost. A token is at least one byte, so the
 * request's length in bytes is never fewer than its tokens (it is about two
 * and a half times as many). The reply cannot pass `max_tokens`.
 */
export const mostItCanCost = (
  request: Parameters<ModelCall>[0],
  model: string,
): number =>
  costOf(
    {
      inputTokens: Buffer.byteLength(JSON.stringify(request)) + AROUND,
      outputTokens: request.max_tokens,
    },
    model,
  );

export class LimitReached extends Error {}

/** `call` without the client's second try, which would be paid and not counted. */
export const withoutRetry =
  (call: ModelCall): ModelCall =>
  (request, options) => {
    const once = { ...options, maxRetries: 0 };
    return call(request, once);
  };

/** So many failures one after another end the trial. */
const FAILURES_IN_A_ROW = 3;

export type Purse = {
  call: ModelCall;
  /** Dollars spent, a call without an answer at the most it can have cost. */
  spent: () => number;
  /** Whether the trial is over. No call is made after that. */
  stopped: () => boolean;
  /** Why it is over, or null while it is not. */
  whyStopped: () => string | null;
  /** What is known of the calls made. */
  used: TokenUsage & { calls: number; unanswered: number; why: string[] };
};

/** `call`, held to `limitUsd` in all. */
export function withLimit(
  call: ModelCall,
  limitUsd: number,
  model: string,
): Purse {
  if (!Number.isFinite(limitUsd) || limitUsd <= 0)
    throw new Error("The limit must be an amount in dollars above zero.");
  let spent = 0;
  let over: string | null = null;
  let inARow = 0;
  const used = {
    inputTokens: 0,
    outputTokens: 0,
    calls: 0,
    unanswered: 0,
    why: [] as string[],
  };
  return {
    used,
    spent: () => spent,
    stopped: () => over !== null,
    whyStopped: () => over,
    call: async (asked, options) => {
      const request = { ...asked, model };
      const most = mostItCanCost(request, model);
      if (over === null && spent + most > limitUsd)
        over = "the next call could have passed the limit";
      if (over !== null) throw new LimitReached(over);
      // Paid in full before the call. Only an answer brings it down to what
      // it cost: one that fails, or that nobody waited for, stays paid.
      spent += most;
      used.calls += 1;
      used.unanswered += 1;
      try {
        // A call nobody waits for any more has failed, answered later or not.
        const message = await (options?.signal
          ? Promise.race([call(request, options), aborted(options.signal)])
          : call(request, options));
        const usage = {
          inputTokens:
            message.usage.input_tokens +
            (message.usage.cache_creation_input_tokens ?? 0) +
            (message.usage.cache_read_input_tokens ?? 0),
          outputTokens: message.usage.output_tokens,
        };
        spent += costOf(usage, model) - most;
        used.inputTokens += usage.inputTokens;
        used.outputTokens += usage.outputTokens;
        used.unanswered -= 1;
        inARow = 0;
        return message;
      } catch (error) {
        // The name and the status only: a message could hold more.
        const { name, status } = error as { name?: string; status?: number };
        const what = [name, status].filter(Boolean).join(" ");
        used.why.push(what);
        inARow += 1;
        // A key that is refused once is refused every time.
        if (status === 401 || status === 403)
          over = `the key was refused (${what})`;
        else if (inARow >= FAILURES_IN_A_ROW)
          over = `${FAILURES_IN_A_ROW} calls failed one after another (${what})`;
        throw error;
      }
    },
  };
}
