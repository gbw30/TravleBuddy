import Anthropic from "@anthropic-ai/sdk";

// The switch in front of the AI model (TB-SYS-10). Everything that calls the
// model goes through `modelCall`, so with the model off nothing can reach it.

/** One request to the model. Tests pass a stand-in; nothing else builds one. */
export type ModelCall = (
  request: Anthropic.MessageCreateParamsNonStreaming,
  options?: { signal?: AbortSignal },
) => Promise<Anthropic.Message>;

/** Rejects when the signal fires, so a call that ignores it cannot hold the traveller longer. */
export const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

/** Off without a key, or when switched off. The monthly cap is checked by the caller. */
export function aiMode(env: NodeJS.ProcessEnv = process.env): "on" | "off" {
  return env.AI_MODE !== "off" && env.ANTHROPIC_API_KEY ? "on" : "off";
}

/** Model wording of reasons is on only when the model is on and AI_WORDING=on. */
export function wordingMode(
  env: NodeJS.ProcessEnv = process.env,
): "on" | "off" {
  return aiMode(env) === "on" && env.AI_WORDING === "on" ? "on" : "off";
}

/** Whether the service refused for now: too much at once, or a fault of its own. */
const refusedForNow = (error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && (status === 429 || status >= 500);
};
const PAUSE_MS = 500;

let client: Anthropic | undefined;

/** The way to call the model, or null when it is off. */
export function modelCall(): ModelCall | null {
  if (aiMode() === "off") return null;
  // A traveller is waiting on the reply: give up after ten seconds and let the
  // conversation continue in its limited mode. Only a refusal is tried once
  // more, because it is not paid for. A try that got no answer may be, and the
  // client's own second try would hide it from the caps (TB-SYS-11).
  client ??= new Anthropic({ timeout: 10_000, maxRetries: 0 });
  const { messages } = client;
  return async (request, options) => {
    try {
      return await messages.create(request, options);
    } catch (error) {
      if (!refusedForNow(error)) throw error;
      await new Promise((go) => setTimeout(go, PAUSE_MS));
      return messages.create(request, options);
    }
  };
}
