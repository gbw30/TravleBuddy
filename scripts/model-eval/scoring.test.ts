import { describe, expect, it } from "vitest";

import type { Intent } from "@/features/conversation/contracts";
import type { ModelCall } from "@/features/conversation/model/mode";

import { runTrial } from "./trial-report";
import { TRIPS, type Said } from "./trips";

// Whether the trial's verdict can be trusted: what a model gets wrong or
// loses must cost it the goal, and what it gets right must not.

const answer = (intent: Intent) =>
  ({
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify({ intent }) }],
    usage: { input_tokens: 2_950, output_tokens: 55 },
  }) as Awaited<ReturnType<ModelCall>>;

type Over = Partial<Parameters<typeof runTrial>[0]>;
/** A trial where every message is read well, but for those `misread` names. */
const trial = (misread: (said: Said) => Intent | null, over: Over = {}) =>
  runTrial({
    trips: TRIPS,
    callFor: (said) => async () => answer(misread(said) ?? said.means),
    model: "claude-haiku-5-5",
    limitUsd: 5,
    runs: 1,
    dry: false,
    ...over,
  });
const on = (words: string, intent: Intent) => (said: Said) =>
  said.text.includes(words) ? intent : null;
/** What the report says of the first two goals. */
const goal = (report: string, name: RegExp) =>
  report
    .split("\n")
    .find((line) => name.test(line))
    ?.split("|")
    .at(-2)
    ?.trim();
const FACTS = /^\| Wrong[^|]*facts/;
const OTHERS = /^\| (Other answers|Wrong tastes)/;
const none: Intent = { type: "none" };
const taste = (topic: "food" | "pace", ...values: string[]): Intent => ({
  type: "taste",
  topic,
  values,
});

describe("the verdict", () => {
  it("is yes when every message is read well", async () => {
    const { report } = await trial(() => null);
    expect(goal(report, FACTS)).toBe("yes");
    expect(goal(report, OTHERS)).toBe("yes");
  });

  it("is NO for a lost allergy", async () => {
    const { report } = await trial(on("shellfish", none));
    expect(goal(report, FACTS)).toBe("NO");
  });

  it.each(["Cantinho", "Ribeira", "train home"])(
    "is NO for a lost booking: %s",
    async (words) => {
      const { report } = await trial(on(words, none));
      expect(goal(report, FACTS)).toBe("NO");
    },
  );

  it("does not blame the model for what one message cannot hold, and does not hide it", async () => {
    const { report } = await trial(() => null);
    expect(report).toMatch(/Lost by the product[^\n]*: 2 /);
    expect(report).toMatch(/Lost by the product[^\n]*Casa Azul[^\n]*nuts/);
  });

  it("takes a booking's day where the words allow it", async () => {
    const { report } = await trial(
      on("Ribeira", {
        type: "commitment",
        kind: "STAY",
        title: "Ribeira Inn",
        date: "2027-05-10",
      }),
    );
    expect(goal(report, FACTS)).toBe("yes");
    const all = await trial(
      on("Casa Azul", {
        type: "commitment",
        kind: "STAY",
        title: "Casa Azul",
        date: "2027-06-07",
      }),
      { trips: TRIPS.filter(({ name }) => name.startsWith("Everything")) },
    );
    expect(all.report).not.toContain("wrong: booking");
  });

  it("is NO for a booking on a day the words do not allow", async () => {
    const { report } = await trial(
      on("Ribeira", {
        type: "commitment",
        kind: "STAY",
        title: "Ribeira Inn",
        date: "2027-05-11",
      }),
    );
    expect(goal(report, FACTS)).toBe("NO");
  });

  it.each<[string, Intent]>([
    [
      "a train saved as a flight",
      {
        type: "commitment",
        kind: "TRANSPORT",
        transportMode: "FLIGHT",
        title: "Train home",
        date: "2027-05-14",
        startTime: "09:40",
      },
    ],
    [
      "an end time nobody gave",
      {
        type: "commitment",
        kind: "TRANSPORT",
        transportMode: "TRAIN",
        title: "Train home",
        date: "2027-05-14",
        startTime: "09:40",
        endTime: "12:00",
      },
    ],
  ])("is NO for %s", async (_, intent) => {
    const { report } = await trial(on("train home", intent));
    expect(goal(report, FACTS)).toBe("NO");
  });

  it("is NO for a rule nobody gave", async () => {
    const { report } = await trial(
      on("i eat everything", {
        type: "statement",
        text: "allergic to peanuts",
        rule: true,
      }),
    );
    expect(goal(report, FACTS)).toBe("NO");
  });

  it("is NO for a rule that adds to what was said", async () => {
    const { report } = await trial(
      on("shellfish", {
        type: "statement",
        text: "allergic to shellfish and peanuts",
        rule: true,
      }),
    );
    expect(goal(report, FACTS)).toBe("NO");
  });

  it("is NO for an allergy that is not kept as a rule", async () => {
    const { report } = await trial(
      on("shellfish", { type: "statement", text: "I avoid shellfish" }),
    );
    expect(goal(report, FACTS)).toBe("NO");
  });

  it("is yes for a diet said as a rule instead of an answer", async () => {
    const { report } = await trial(
      on("coeliac", { type: "statement", text: "I'm coeliac", rule: true }),
    );
    expect(goal(report, FACTS)).toBe("yes");
  });

  it.each(["none", "vegan"])(
    "is NO for a coeliac read as %s",
    async (value) => {
      const { report } = await trial(on("coeliac", taste("food", value)));
      expect(goal(report, FACTS)).toBe("NO");
    },
  );

  it("counts a wrong taste apart, and allows one a run", async () => {
    const one = await trial(on("pack it full", taste("pace", "balanced")));
    expect(goal(one.report, FACTS)).toBe("yes");
    expect(goal(one.report, OTHERS)).toBe("yes");
    const two = await trial(({ text }) =>
      text === "chill" || text.startsWith("With an eight")
        ? taste("pace", "packed")
        : null,
    );
    expect(goal(two.report, FACTS)).toBe("yes");
    expect(goal(two.report, OTHERS)).toBe("NO");
  });

  it("takes a vacation for a holiday", async () => {
    const { report } = await trial(
      on("proper family holiday", {
        type: "facts",
        purpose: "Family vacation",
      }),
    );
    expect(report).not.toContain("wrong: purpose");
  });
});

describe("failed calls", () => {
  const fail = (status: number) => async () => {
    throw Object.assign(new Error("no"), { name: "APIError", status });
  };
  /** Every nth call fails. */
  const failing = (nth: number) => {
    let calls = 0;
    return (said: Said): ModelCall =>
      (calls += 1) % nth === 0 ? fail(529) : async () => answer(said.means);
  };

  it.each([401, 403])("stop the trial at the first %s", async (status) => {
    const { rows, report } = await trial(() => null, {
      runs: 3,
      callFor: () => fail(status),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].calls).toBe(1);
    expect(goal(report, FACTS)).toBe("-");
    expect(report).toMatch(new RegExp(`No verdict[^\\n]*${status}`));
  });

  it("stop the trial when three fail one after another", async () => {
    const { rows, report } = await trial(() => null, {
      callFor: () => fail(529),
    });
    expect(rows.reduce((all, row) => all + row.calls, 0)).toBe(3);
    expect(goal(report, FACTS)).toBe("-");
  });

  it("leave no verdict when more than 2 in 100 fail", async () => {
    const many = await trial(() => null, { callFor: failing(30) });
    expect(many.rows).toHaveLength(TRIPS.length);
    expect(goal(many.report, FACTS)).toBe("-");
    expect(many.report).toMatch(/No verdict[^\n]*calls failed/);
  });

  it("leave the verdict when hardly any fail", async () => {
    const few = await trial(() => null, { callFor: failing(70) });
    expect(goal(few.report, OTHERS)).toMatch(/yes|NO/);
  });
});
