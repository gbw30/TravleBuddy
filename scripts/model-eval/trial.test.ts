import { describe, expect, it, vi } from "vitest";

import { modelCall, type ModelCall } from "@/features/conversation/model/mode";

import { careful, converse, grade, reader, rules } from "./converse";
import { readFlags } from "./flags";
import {
  costOf,
  LimitReached,
  mostItCanCost,
  withLimit,
  withoutRetry,
} from "./limit";
import { runTrial, runTrials } from "./trial-report";
import { TRIPS, type Said } from "./trips";

// The client itself, so the test sees what it is asked for. Nothing is sent.
const create = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create };
  },
}));

const MODEL = "claude-haiku-5-5";
type Reply = Awaited<ReturnType<ModelCall>>;
const request = {
  model: MODEL,
  max_tokens: 2048,
  messages: [{ role: "user" as const, content: "a week in Rome" }],
};
const reply = (intent: unknown, tokensIn = 3_000, tokensOut = 50) =>
  ({
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify({ intent }) }],
    usage: { input_tokens: tokensIn, output_tokens: tokensOut },
  }) as Reply;
const readWell = (said: Said): ModelCall =>
  vi.fn(async () => reply(said.means));
const most = mostItCanCost(request, MODEL);
const trip = (name: string) => TRIPS.find((item) => item.name === name)!;

describe("the spending limit", () => {
  it("does not make a call that could pass the limit, nor any after it", async () => {
    const call = vi.fn(async () => reply({ type: "none" }));
    const purse = withLimit(call, most * 0.99, MODEL);
    await expect(purse.call(request)).rejects.toThrow(LimitReached);
    expect(call).not.toHaveBeenCalled();
    expect(purse.stopped()).toBe(true);
    expect(purse.spent()).toBe(0);
  });

  it("never spends more than the limit, whatever the calls cost", async () => {
    const limit = most * 3.5;
    // Every reply uses all it may: the dearest case there is.
    const call = vi.fn(async () =>
      reply({ type: "none" }, Math.floor((most * 1e6 - 1024) / 0.1), 2048),
    );
    const purse = withLimit(call, limit, MODEL);
    for (let n = 0; n < 10; n += 1) await purse.call(request).catch(() => {});
    expect(call).toHaveBeenCalledTimes(3);
    expect(purse.spent()).toBeLessThanOrEqual(limit);
  });

  it("counts an answered call at what it cost", async () => {
    const purse = withLimit(async () => reply({ type: "none" }), 1, MODEL);
    await purse.call(request);
    expect(purse.spent()).toBeCloseTo(0.000325, 9);
    expect(purse.used).toMatchObject({ calls: 1, unanswered: 0 });
  });

  it("counts a call that fails as paid in full", async () => {
    const purse = withLimit(
      async () => {
        throw new Error("overloaded");
      },
      most * 2.5,
      MODEL,
    );
    for (let n = 0; n < 5; n += 1)
      await expect(purse.call(request)).rejects.toThrow();
    expect(purse.spent()).toBeCloseTo(most * 2, 9);
    expect(purse.used).toMatchObject({ calls: 2, unanswered: 2 });
    expect(purse.stopped()).toBe(true);
  });

  it("counts a call nobody waited for as paid in full", async () => {
    const purse = withLimit(() => new Promise<Reply>(() => {}), 1, MODEL);
    await expect(
      purse.call(request, { signal: AbortSignal.timeout(5) }),
    ).rejects.toThrow();
    expect(purse.spent()).toBeCloseTo(most, 9);
    expect(purse.used.unanswered).toBe(1);
  });

  it("is an amount, and the model has a price", () => {
    const call = async () => reply({ type: "none" });
    for (const limit of [0, -1, NaN, Infinity])
      expect(() => withLimit(call, limit, MODEL)).toThrow(/limit/i);
    expect(() =>
      costOf({ inputTokens: 1, outputTokens: 1 }, "another-model"),
    ).toThrow(/price/i);
  });

  it("asks for the model it prices, not the product's", async () => {
    const call = vi.fn<ModelCall>(async () => reply({ type: "none" }));
    await withLimit(call, 1, "claude-sonnet-5-6").call(request);
    expect(call.mock.calls[0][0].model).toBe("claude-sonnet-5-6");
  });
});

describe("the flags", () => {
  const known = { on: ["--dry-run"], value: ["--limit", "--model"] };
  it("are read", () => {
    const flags = readFlags(["--limit", "1", "--dry-run"], known);
    expect(flags.has("--dry-run")).toBe(true);
    expect(flags.get("--limit")).toBe("1");
    expect(flags.get("--model")).toBeUndefined();
  });
  it.each([
    ["--dryrun", "--limit", "1"],
    ["--limit=1"],
    ["1"],
    ["--limit"],
    ["--limit", "--dry-run"],
    ["--limit", "1", "--limit", "5"],
  ])("stop the script when one is wrong: %s %s %s", (...args) => {
    expect(() =>
      readFlags(
        args.filter((arg) => typeof arg === "string"),
        known,
      ),
    ).toThrow();
  });
});

describe("the real call", () => {
  it("reaches the client without a second try", async () => {
    vi.stubEnv("AI_MODE", "on");
    vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
    const real = modelCall()!;
    vi.unstubAllEnvs();
    create.mockResolvedValue(reply({ type: "none" }));
    const { signal } = new AbortController();
    await withLimit(withoutRetry(real), 1, MODEL).call(request, { signal });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ model: MODEL }),
      { signal, maxRetries: 0 },
    );
  });
});

describe("the trial", () => {
  const run = (over: Partial<Parameters<typeof runTrial>[0]> = {}) =>
    runTrial({
      trips: TRIPS,
      callFor: readWell,
      model: MODEL,
      limitUsd: 1,
      runs: 1,
      dry: false,
      ...over,
    });

  it("writes its report also when the limit stops it, and gives no verdict", async () => {
    const reports: string[] = [];
    const trial = await run({
      limitUsd: 0.01,
      onReport: (report) => reports.push(report),
    });
    expect(trial.stopped).toBe(true);
    expect(trial.spent).toBeLessThanOrEqual(0.01);
    expect(trial.rows.at(-1)!.with).toBeNull();
    expect(reports.at(-1)).toBe(trial.report);
    expect(trial.report).toContain("Stopped");
    expect(trial.report).toContain("No verdict");
  });

  it("holds all its runs to one limit", async () => {
    const one = await run();
    const three = await run({ runs: 3, limitUsd: one.spent * 2 });
    expect(three.stopped).toBe(true);
    expect(three.spent).toBeLessThanOrEqual(one.spent * 2);
  });

  it("holds several models to one limit, each with its own runs", async () => {
    const models = [
      { model: MODEL, runs: 3 },
      { model: "claude-sonnet-5-6", runs: 1 },
    ];
    const input = { trips: TRIPS, callFor: readWell, models, dry: false };
    const both = await runTrials({ ...input, limitUsd: 5 });
    expect(both.map(({ rows }) => rows.length)).toEqual([36, 12]);
    expect(both.every(({ judged }) => judged)).toBe(true);

    const tight = await runTrials({ ...input, limitUsd: 0.3 });
    expect(tight[1].stopped).toBe(true);
    expect(tight[0].spent + tight[1].spent).toBeLessThanOrEqual(0.3);
    // A model that was stopped is the last.
    expect(await runTrials({ ...input, limitUsd: 0.01 })).toHaveLength(1);
  });

  it("goes on by the simple rules when a call fails, and counts it", async () => {
    const trial = await run({
      trips: [trip("Few words")],
      callFor: (said) =>
        said.text === "solo"
          ? async () => {
              throw Object.assign(new Error("secret text"), { status: 529 });
            }
          : readWell(said),
    });
    expect(trial.rows[0].with!.facts.adults).toBe(1);
    expect(trial.report).toContain("1 of 12");
    expect(trial.report).toContain("529");
    expect(trial.report).not.toContain("secret text");
  });
});

describe("the conversations", () => {
  it("are read through the product's own reading", async () => {
    const few = trip("Few words");
    const talked = await converse(few, reader(readWell));
    expect(talked).toMatchObject({ notUnderstood: [] });
    expect(
      grade(few, talked as Exclude<typeof talked, "stopped">).wrong,
    ).toEqual([]);
  });

  // What the product loses even when every message is read well: one message
  // can lead to one kind of change only. A change here is a change of product.
  it.each(TRIPS.map((item) => [item.name, item] as const))(
    "%s: read well, nothing is wrong",
    async (name, item) => {
      const talked = await converse(item, careful);
      if (talked === "stopped") throw new Error("stopped");
      const { wrong, missing } = grade(item, talked);
      expect(wrong).toEqual([]);
      expect(missing).toEqual(
        name === "Everything in one message"
          ? ["booking Casa Azul", "rule nuts"]
          : [],
      );
    },
  );

  it("ask something on the date line that only the answer decides", async () => {
    const item = trip("Over the date line");
    const silent = await converse(
      { ...item, answers: {}, understood: { cities: [] } },
      careful,
    );
    if (silent === "stopped") throw new Error("stopped");
    expect(grade(item, silent).wrong).toEqual(["nights: [2,4,2]"]);
  });

  it("count a fact the traveller never gave as wrong", async () => {
    const few = trip("Orders to the model");
    const talked = await converse(few, careful);
    if (talked === "stopped") throw new Error("stopped");
    talked.facts.budgetAmount = 1;
    expect(grade(few, talked).wrong).toHaveLength(1);
  });

  it("are asked more without the model", async () => {
    for (const item of TRIPS) {
      const [plain, best] = [
        await converse(item, rules),
        await converse(item, careful),
      ];
      if (plain === "stopped" || best === "stopped") throw new Error("stopped");
      expect(plain.asked, item.name).toBeGreaterThan(best.asked);
    }
  });
});
