import { beforeEach, describe, expect, it, vi } from "vitest";

import { computed, fillAll, fixedSentence, type Sentence } from "@/lib/wording";
import type { TripDetail, TripFacts } from "@/features/trips/contracts";

// The stores, the model and the ledger are stand-ins. The script, the rules
// and the decisions are the real ones.
const mocks = vi.hoisted(() => ({
  getTrip: vi.fn(),
  saveTripFacts: vi.fn(),
  addCommitment: vi.fn(),
  findEditable: vi.fn(),
  readTripTaste: vi.fn(),
  saveTripAnswer: vi.fn(),
  readProfile: vi.fn(),
  readTripDifference: vi.fn(),
  saveTripDifference: vi.fn(),
  findCities: vi.fn(),
  planDays: vi.fn(),
  modelCall: vi.fn(),
  readUsage: vi.fn(),
  addUsage: vi.fn(),
  appendMessages: vi.fn(),
  readConversation: vi.fn(),
  readSkippedFacts: vi.fn(),
  skipFact: vi.fn(),
  lastQuestionTopic: vi.fn(),
  readLastSaid: vi.fn(),
  tellProfileIn: vi.fn(),
  runTripAction: vi.fn(),
  aiShareLeft: vi.fn(),
  addAiSpend: vi.fn(),
  wordingMode: vi.fn(),
  planChange: vi.fn(),
  settleFactsChange: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { name: "db" } }));
vi.mock("@/features/fair-use", () => ({
  aiShareLeft: mocks.aiShareLeft,
  addAiSpend: mocks.addAiSpend,
}));
vi.mock("@/features/trips", () => ({
  getTrip: mocks.getTrip,
  saveTripFacts: mocks.saveTripFacts,
  addCommitment: mocks.addCommitment,
  findEditable: mocks.findEditable,
  commitmentsFull: (count: number) => count >= 100,
  datesBackwards: (
    have: { startDate: string | null; endDate: string | null },
    input: { startDate?: string | null; endDate?: string | null },
  ) => {
    const start = input.startDate ?? have.startDate;
    const end = input.endDate ?? have.endDate;
    return Boolean(start && end && end < start);
  },
  todayIn: () => "2026-11-19",
}));
vi.mock("@/features/memory", async (actual) => ({
  ...(await actual<typeof import("@/features/memory")>()),
  readTripTaste: mocks.readTripTaste,
  saveTripAnswer: mocks.saveTripAnswer,
  readProfile: mocks.readProfile,
  readTripDifference: mocks.readTripDifference,
  saveTripDifference: mocks.saveTripDifference,
}));
vi.mock("@/features/places", () => ({ findCities: mocks.findCities }));
vi.mock("./plan", () => ({
  planDays: mocks.planDays,
}));
vi.mock("./profile", () => ({ tellProfileIn: mocks.tellProfileIn }));
vi.mock("./facts-change", async (actual) => ({
  ...(await actual<typeof import("./facts-change")>()),
  planChange: mocks.planChange,
  settleFactsChange: mocks.settleFactsChange,
}));
vi.mock("./trip-action", async (actual) => ({
  ...(await actual<typeof import("./trip-action")>()),
  runTripAction: mocks.runTripAction,
}));
vi.mock("@/features/conversation", async (actual) => ({
  ...(await actual<typeof import("@/features/conversation")>()),
  aiMode: () => (mocks.modelCall() ? "on" : "off"),
  modelCall: mocks.modelCall,
  wordingMode: mocks.wordingMode,
  readUsage: mocks.readUsage,
  addUsage: mocks.addUsage,
  appendMessages: mocks.appendMessages,
  readConversation: mocks.readConversation,
  readSkippedFacts: mocks.readSkippedFacts,
  skipFact: mocks.skipFact,
  lastQuestionTopic: mocks.lastQuestionTopic,
  readLastSaid: mocks.readLastSaid,
}));

import { loadConversation, takeTurn } from "./conversation";
import { Refusal } from "./trip-action";

const tokyo = {
  name: "Tokyo",
  region: null,
  country: "Japan",
  latitude: 35.68,
  longitude: 139.76,
  timeZone: "Asia/Tokyo",
};
const noFacts: TripFacts = {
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
/** Every fact known, so the script is on its taste questions. */
const allFacts: TripFacts = {
  ...noFacts,
  cities: [{ city: tokyo, nights: 4 }],
  startDate: "2027-05-10",
  endDate: "2027-05-14",
  datesFirmness: "FIXED",
  adults: 2,
  children: 0,
  budgetAmount: 300000,
  budgetCurrency: "JPY",
  budgetBasis: "TRIP",
  budgetFirmness: "FLEXIBLE",
  purpose: "Holiday",
};
const dinner = {
  id: "c1",
  kind: "RESERVATION" as const,
  title: "Dinner",
  date: "2027-05-13",
  startTime: "15:30",
  endDate: null,
  endTime: null,
  reference: null,
  note: null,
  transport: null,
};
const trip = (over: Partial<TripDetail> = {}) =>
  ({
    id: "trip-1",
    archived: false,
    facts: allFacts,
    // The revision the turns below are made against.
    revision: 4,
    commitments: [dinner],
    clashes: [],
    ...over,
  }) as TripDetail;

const control = {
  operationId: "3f0f0d4c-6f0e-4c58-9d3e-6a3f1f2b7c11",
  expectedRevision: 4,
};
const tx = { name: "tx" };
const say = (text: string) =>
  takeTurn({
    userId: "user-1",
    tripId: "trip-1",
    control,
    turn: { type: "say", text },
  });
/** A stand-in for the model that reports `intent`. */
const model = (intent: unknown, over: object = {}) =>
  vi.fn(async () => ({
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify({ intent }) }],
    usage: { input_tokens: 900, output_tokens: 40 },
    ...over,
  }));
/** The messages saved by the turn, as [from, text]. */
const saved = () =>
  (mocks.appendMessages.mock.calls.at(-1)?.[2] ?? []).map(
    (message: { from: string; body: { kind: string; text: string } }) => [
      message.from,
      message.body.kind,
      message.body.text,
    ],
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getTrip.mockResolvedValue(trip());
  mocks.readTripTaste.mockResolvedValue({});
  mocks.readProfile.mockResolvedValue({ entries: [] });
  mocks.readTripDifference.mockResolvedValue({ differs: null, because: null });
  mocks.readSkippedFacts.mockResolvedValue([]);
  mocks.readConversation.mockResolvedValue([]);
  mocks.readUsage.mockResolvedValue({ inputTokens: 0, outputTokens: 0 });
  mocks.findEditable.mockResolvedValue(null);
  mocks.saveTripFacts.mockResolvedValue({ saved: true });
  mocks.lastQuestionTopic.mockResolvedValue(null);
  mocks.modelCall.mockReturnValue(null);
  mocks.wordingMode.mockReturnValue("off");
  mocks.aiShareLeft.mockResolvedValue(true);
  // The ledger runs the change once and answers with the next revision.
  mocks.runTripAction.mockImplementation(async ({ apply, editable }) => {
    const refused = editable && (await mocks.findEditable());
    const data = refused || (await apply(tx));
    if (typeof data === "string") return { status: data };
    if (data instanceof Refusal) {
      return { status: "refused", message: data.message };
    }
    return { status: "ok", data, revision: 5 };
  });
});

describe("reading the conversation", () => {
  it("answers the thread, the waiting question and what is still needed", async () => {
    mocks.getTrip.mockResolvedValue(trip({ facts: noFacts, commitments: [] }));
    mocks.readConversation.mockResolvedValue([{ id: "1" }]);
    expect(await loadConversation("user-1", "trip-1")).toMatchObject({
      messages: [{ id: "1" }],
      waiting: { topic: "where" },
      needs: ["where you are going", "when, or for how long"],
      limited: true,
    });
  });

  it("is null for a trip that is not the traveller's, and asks nothing of an archived one", async () => {
    mocks.getTrip
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(trip({ archived: true }));
    expect(await loadConversation("user-1", "trip-1")).toBeNull();
    expect((await loadConversation("user-1", "trip-1"))?.waiting).toBeNull();
  });

  it("counts the nights with the trip's tickets: a flight back over the date line repeats one (#126)", async () => {
    const at = (name: string, timeZone: string) => ({
      city: { ...tokyo, name, timeZone },
      nights: null,
    });
    const facts: TripFacts = {
      ...allFacts,
      cities: [
        at("Auckland", "Pacific/Auckland"),
        at("Honolulu", "Pacific/Honolulu"),
      ],
      startDate: "2027-03-01",
      endDate: "2027-03-06",
    };
    const flight = {
      ...dinner,
      kind: "TRANSPORT" as const,
      title: "Flight · Auckland → Honolulu",
      date: "2027-03-03",
      endDate: "2027-03-02",
      located: null,
    };
    const asks = async (commitments: TripDetail["commitments"]) => {
      mocks.getTrip.mockResolvedValue(trip({ facts, commitments }));
      return (await loadConversation("user-1", "trip-1"))?.waiting?.prompt;
    };
    expect(await asks([flight])).toContain("share 6 nights. You fly back");
    expect(await asks([])).toMatch(/share 5 nights\.$/);
  });

  it("is limited at the monthly cap even with the model switched on", async () => {
    mocks.modelCall.mockReturnValue(model({ type: "none" }));
    expect((await loadConversation("user-1", "trip-1"))?.limited).toBe(false);
    // Fifteen dollars of input tokens: the default cap.
    mocks.readUsage.mockResolvedValue({
      inputTokens: 150_000_000,
      outputTokens: 0,
    });
    expect((await loadConversation("user-1", "trip-1"))?.limited).toBe(true);
  });
});

describe("each person's daily share of AI spend", () => {
  it("leaves the agent limited once the person's share is spent, inside the monthly cap", async () => {
    const call = model({ type: "taste", topic: "pace", values: ["packed"] });
    mocks.modelCall.mockReturnValue(call);
    mocks.aiShareLeft.mockResolvedValue(false);
    expect((await loadConversation("user-1", "trip-1"))?.limited).toBe(true);
    await say("relaxed");
    expect(call).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
  });

  it("counts a call's cost once in the month and once against the person who made it", async () => {
    mocks.modelCall.mockReturnValue(
      model({ type: "taste", topic: "pace", values: ["relaxed"] }),
    );
    await say("relaxed");
    expect(mocks.addUsage).toHaveBeenCalledTimes(1);
    // 900 input and 40 output tokens.
    expect(mocks.addAiSpend).toHaveBeenCalledTimes(1);
    expect(mocks.addAiSpend.mock.calls[0][0]).toBeCloseTo(0.00011, 10);
  });
});

describe("a traveller the site already knows", () => {
  const relaxed = {
    id: "e1",
    topic: "pace",
    value: "relaxed",
    sureness: "think",
    source: { type: "trip", tripId: "t0", tripTitle: "Lisbon in spring" },
  };

  it("is asked to confirm what is remembered, and yes saves it for this trip as told", async () => {
    mocks.readProfile.mockResolvedValue({ entries: [relaxed] });
    const conversation = await loadConversation("user-1", "trip-1");
    expect(conversation?.waiting).toMatchObject({
      topic: "pace",
      prompt:
        "Pace: from your trip “Lisbon in spring” I remember relaxed. Same for this trip?",
      remembered: ["relaxed"],
    });
    expect(mocks.readProfile).toHaveBeenCalledWith({ name: "db" }, "user-1");

    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "pace", values: ["relaxed"] },
    });
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
    expect(saved()[0]).toEqual([
      "agent",
      "question",
      "Pace: from your trip “Lisbon in spring” I remember relaxed. Same for this trip?",
    ]);
  });

  it("goes by the memory when the question is skipped, and by the typed yes", async () => {
    mocks.readProfile.mockResolvedValue({ entries: [relaxed] });
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "skip", topic: "pace" },
    });
    expect(mocks.saveTripAnswer).toHaveBeenLastCalledWith(
      tx,
      "trip-1",
      "pace",
      {
        values: ["relaxed"],
        source: "default",
      },
    );
    await say("yes");
    expect(mocks.saveTripAnswer).toHaveBeenLastCalledWith(
      tx,
      "trip-1",
      "pace",
      {
        values: ["relaxed"],
        source: "told",
      },
    );
  });
});

describe("remembering something for every trip", () => {
  const food = {
    pace: { values: ["relaxed"], source: "told" },
    day_shape: { values: ["early"], source: "told" },
    interests: { values: ["views"], source: "told" },
    atmosphere: { values: ["quiet"], source: "told" },
  };
  const offer = {
    kind: "offer",
    text: "Noted: vegetarian. Should I remember that for every trip?",
    remember: { texts: ["Vegetarian"], hard: true },
  };
  const remember = () =>
    takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "remember" },
    });

  it("is offered after a dietary rule is given for a trip, and nothing is saved to the profile yet", async () => {
    mocks.readTripTaste.mockResolvedValue(food);
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "food", values: ["vegetarian"] },
    });
    const [, , reply] = mocks.appendMessages.mock.calls.at(-1)?.[2] ?? [];
    expect(reply).toEqual({
      from: "agent",
      body: {
        kind: "offer",
        text: "Noted: vegetarian. I think I know enough to suggest places to eat. Should I remember that for every trip?",
        remember: { texts: ["Vegetarian"], hard: true },
      },
      sentences: expect.any(Array),
      wording: { fallback: "off" },
    });
    expect(mocks.tellProfileIn).not.toHaveBeenCalled();
  });

  it("is not offered for a rule the profile already holds", async () => {
    mocks.readTripTaste.mockResolvedValue(food);
    mocks.readProfile.mockResolvedValue({
      entries: [
        {
          id: "e1",
          topic: "dietary_rules",
          value: "vegetarian",
          sureness: "always",
          source: { type: "told" },
        },
      ],
    });
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "food", values: ["vegetarian"] },
    });
    expect(saved().at(-1)?.[1]).toBe("text");
  });

  it("goes into the personal profile on yes, through the profile's own filing, and says where it went", async () => {
    mocks.readLastSaid.mockResolvedValue(offer);
    mocks.tellProfileIn.mockResolvedValue({
      type: "entry",
      entry: {
        id: "e1",
        topic: "dietary_rules",
        value: "vegetarian",
        label: "Vegetarian",
      },
    });
    expect(await remember()).toEqual({
      status: "ok",
      data: { focus: null, changed: true },
      revision: 5,
    });
    expect(mocks.readLastSaid).toHaveBeenCalledWith({ name: "db" }, "trip-1");
    expect(mocks.tellProfileIn).toHaveBeenCalledWith(
      tx,
      "user-1",
      "Vegetarian",
      true,
    );
    expect(saved()).toEqual([
      ["agent", "question", "How packed should the days be?"],
      ["traveller", "text", "Yes, remember it for every trip"],
      [
        "agent",
        "text",
        "I will remember that for every trip (Dietary rules: Vegetarian).",
      ],
    ]);
  });

  it("names several rules under their topic once", async () => {
    mocks.readLastSaid.mockResolvedValue({
      ...offer,
      remember: { texts: ["Vegetarian", "Gluten-free"], hard: true },
    });
    mocks.tellProfileIn
      .mockResolvedValueOnce({
        type: "entry",
        entry: { id: "e1", topic: "dietary_rules", label: "Vegetarian" },
      })
      .mockResolvedValueOnce({
        type: "entry",
        entry: { id: "e2", topic: "dietary_rules", label: "Gluten-free" },
      });
    await remember();
    expect(saved().at(-1)?.[2]).toBe(
      "I will remember that for every trip (Dietary rules: Vegetarian and Gluten-free).",
    );
  });

  it("says so when what was said can only be kept as a note", async () => {
    mocks.readLastSaid.mockResolvedValue({
      ...offer,
      remember: { texts: ["I hate queues"], hard: false },
    });
    mocks.tellProfileIn.mockResolvedValue({
      type: "note",
      note: { id: "n1", text: "I hate queues" },
    });
    await remember();
    expect(saved().at(-1)?.[2]).toBe(
      "Noted for every trip. It does not affect suggestions yet.",
    );
  });

  it("is refused when no offer is the last thing said", async () => {
    mocks.readLastSaid
      .mockResolvedValueOnce({ kind: "text", text: "Noted." })
      .mockResolvedValueOnce(null);
    for (let i = 0; i < 2; i += 1) {
      expect(await remember()).toEqual({
        status: "refused",
        message: "There is nothing waiting to be remembered.",
      });
    }
    expect(mocks.tellProfileIn).not.toHaveBeenCalled();
  });

  it("is offered when the model reads a general statement, and still waits for the yes", async () => {
    mocks.modelCall.mockReturnValue(
      model({
        type: "statement",
        text: "I'm allergic to shellfish",
        rule: true,
      }),
    );
    await say("by the way I'm allergic to shellfish");
    const reply = (mocks.appendMessages.mock.calls.at(-1)?.[2] ?? []).at(-1);
    expect(reply.body).toEqual({
      kind: "offer",
      text: "You said: “I'm allergic to shellfish”. Should I remember that for every trip?",
      remember: { texts: ["I'm allergic to shellfish"], hard: true },
    });
    expect(mocks.tellProfileIn).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
  });
});

describe("an answer that goes against the profile", () => {
  const remembered = {
    entries: [
      {
        id: "e1",
        topic: "pace",
        value: "relaxed",
        sureness: "usually",
        source: { type: "trip", tripId: "t0", tripTitle: "Lisbon in spring" },
      },
    ],
  };
  const answer = (turn: Parameters<typeof takeTurn>[0]["turn"]) =>
    takeTurn({ userId: "user-1", tripId: "trip-1", control, turn });

  beforeEach(() => {
    mocks.readProfile.mockResolvedValue(remembered);
    mocks.readTripTaste.mockResolvedValue({
      pace: { values: ["packed"], source: "told" },
    });
  });

  it("is followed once by the question of why this trip is different", async () => {
    expect((await loadConversation("user-1", "trip-1"))?.waiting).toMatchObject(
      {
        topic: "difference",
        prompt:
          "Pace: you chose packed for this trip, and I remember relaxed. Is this trip different from your usual?",
      },
    );
    mocks.readTripDifference.mockResolvedValue({
      differs: false,
      because: null,
    });
    expect((await loadConversation("user-1", "trip-1"))?.waiting?.topic).toBe(
      "day_shape",
    );
  });

  it("marks the trip as different with the purpose tapped, and saves the exchange", async () => {
    await answer({
      type: "answer",
      topic: "difference",
      values: ["Honeymoon"],
    });
    expect(mocks.saveTripDifference).toHaveBeenCalledWith(
      tx,
      "trip-1",
      "Honeymoon",
    );
    expect(saved()).toEqual([
      [
        "agent",
        "question",
        expect.stringMatching(/Is this trip different from your usual\?$/),
      ],
      ["traveller", "text", "Yes, it is a honeymoon"],
      [
        "agent",
        "text",
        "Understood: this trip is different. I will plan it your way, and I will not take it as your usual.",
      ],
    ]);
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
  });

  it("keeps it an ordinary trip for a no or a skip, and takes typed words as the reason without the model", async () => {
    await answer({ type: "answer", topic: "difference", values: ["ordinary"] });
    expect(mocks.saveTripDifference).toHaveBeenLastCalledWith(
      tx,
      "trip-1",
      null,
    );
    await answer({ type: "skip", topic: "difference" });
    expect(mocks.saveTripDifference).toHaveBeenLastCalledWith(
      tx,
      "trip-1",
      null,
    );
    await say("We are travelling with my parents");
    expect(mocks.saveTripDifference).toHaveBeenLastCalledWith(
      tx,
      "trip-1",
      "We are travelling with my parents",
    );
    expect(mocks.modelCall).not.toHaveBeenCalled();
  });

  it("refuses a value that is not one of the choices, and an answer to another question", async () => {
    expect(
      await answer({
        type: "answer",
        topic: "difference",
        values: ["Holiday"],
      }),
    ).toEqual({
      status: "refused",
      message: "That is not one of the choices.",
    });
    expect(
      await answer({ type: "answer", topic: "day_shape", values: ["early"] }),
    ).toMatchObject({ status: "refused" });
    expect(mocks.saveTripDifference).not.toHaveBeenCalled();
  });
});

describe("a tapped answer", () => {
  it("saves the taste, and the question, the answer and the reply in order, in one ledger action", async () => {
    const turn = {
      type: "answer" as const,
      topic: "pace" as const,
      values: ["relaxed"],
    };
    const outcome = await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn,
    });

    expect(outcome).toEqual({
      status: "ok",
      data: { focus: null, changed: true },
      revision: 5,
    });
    expect(mocks.runTripAction).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        tripId: "trip-1",
        kind: "conversation_turn",
        control,
        request: turn,
      }),
    );
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
    expect(mocks.appendMessages).toHaveBeenCalledWith(
      tx,
      "trip-1",
      expect.any(Array),
    );
    expect(saved()).toEqual([
      ["agent", "question", "How packed should the days be?"],
      ["traveller", "text", "Relaxed"],
      ["agent", "text", "Noted: relaxed."],
    ]);
    expect(mocks.modelCall).not.toHaveBeenCalled();
  });

  it("sets the plan's pace from the pace answer, names the picks it moves, and says so only when it changed", async () => {
    const turn = {
      type: "answer" as const,
      topic: "pace" as const,
      values: ["relaxed"],
    };
    const calls: string[] = [];
    mocks.planChange.mockImplementation(async () => {
      calls.push("plan");
      return { state: { pace: "balanced" }, next: { pace: "relaxed" } };
    });
    mocks.saveTripAnswer.mockImplementation(async () => {
      calls.push("answer");
    });
    mocks.settleFactsChange.mockImplementation(async () => {
      calls.push("settle");
      return [
        fixedSentence(
          "facts-shelved",
          "{places} went back to Saved for later.",
          [computed("places", "Den", "picks-displaced")],
        ),
      ];
    });
    await takeTurn({ userId: "user-1", tripId: "trip-1", control, turn });
    // Planned before the answer is saved, so the pace it starts from is the old one.
    expect(calls).toEqual(["plan", "answer", "settle"]);
    expect(mocks.planChange).toHaveBeenCalledWith(
      tx,
      "user-1",
      expect.objectContaining({ id: "trip-1" }),
      { pace: "relaxed" },
    );
    expect(saved().at(-1)?.[2]).toBe(
      "Noted: relaxed. The plan now follows a relaxed pace. Den went back to Saved for later.",
    );
    // The reply carries the sentences it was made of, for its private record.
    const [, , agent] = mocks.appendMessages.mock.calls.at(-1)?.[2] ?? [];
    expect(agent.sentences.map((item: Sentence) => item.template)).toEqual([
      "taste-noted",
      "pace-follows",
      "facts-shelved",
    ]);
    expect(fillAll(agent.sentences)).toBe(agent.body.text);

    mocks.planChange.mockResolvedValue({
      state: { pace: "relaxed" },
      next: { pace: "relaxed" },
    });
    mocks.settleFactsChange.mockResolvedValue([]);
    await takeTurn({ userId: "user-1", tripId: "trip-1", control, turn });
    expect(saved().at(-1)?.[2]).toBe("Noted: relaxed.");
  });

  it("does not save the question a second time", async () => {
    mocks.lastQuestionTopic.mockResolvedValue("pace");
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "skip", topic: "pace" },
    });
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["balanced"],
      source: "default",
    });
    expect(saved()).toEqual([
      ["traveller", "text", "Skip"],
      ["agent", "text", "I will keep a balanced pace."],
    ]);
  });

  it("is refused when it answers a question that is not the one waiting, or with a value that is not a choice", async () => {
    const stale = await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "food", values: ["vegan"] },
    });
    const unknown = await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "pace", values: ["warp"] },
    });
    expect(stale).toMatchObject({ status: "refused" });
    expect(unknown).toEqual({
      status: "refused",
      message: "That is not one of the choices.",
    });
    expect(mocks.appendMessages).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
  });

  it("lets the ledger answer a repeat of a turn that went through, even though its question has moved on", async () => {
    // The first attempt saved the pace; on the repeat the script waits on the next question.
    mocks.readTripTaste.mockResolvedValue({
      pace: { values: ["relaxed"], source: "told" },
    });
    mocks.runTripAction.mockResolvedValue({
      status: "ok",
      data: { focus: null, changed: true },
      revision: 5,
    });
    const repeat = await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "pace", values: ["relaxed"] },
    });
    expect(repeat).toEqual({
      status: "ok",
      data: { focus: null, changed: true },
      revision: 5,
    });
    expect(mocks.runTripAction).toHaveBeenCalledTimes(1);
  });

  it("remembers a skipped fact question", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...allFacts, purpose: null } }),
    );
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "skip", topic: "purpose" },
    });
    expect(mocks.skipFact).toHaveBeenCalledWith(tx, "trip-1", "purpose");
    expect(saved().at(-1)).toEqual([
      "agent",
      "text",
      "I will plan it as a holiday.",
    ]);
  });

  it("points to Already decided when something is decided, and moves on", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...allFacts, purpose: null }, commitments: [] }),
    );
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "decided", values: ["something"] },
    });
    expect(mocks.skipFact).toHaveBeenCalledWith(tx, "trip-1", "decided");
    expect(saved().slice(1)).toEqual([
      ["traveller", "text", "Yes, I will add it"],
      ["agent", "text", "Add it under Already decided."],
    ]);
  });
});

describe("a typed message with the model off", () => {
  it("is read by the rules, saved through the trip's own checks, and says when places can be suggested", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...noFacts, cities: allFacts.cities }, commitments: [] }),
    );
    await say("10 May 2027 to 14 May 2027");
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(tx, "user-1", "trip-1", {
      startDate: "2027-05-10",
      endDate: "2027-05-14",
    });
    expect(saved()).toEqual([
      ["agent", "question", expect.stringMatching(/^When are you going/)],
      ["traveller", "text", "10 May 2027 to 14 May 2027"],
      [
        "agent",
        "text",
        "Got it: Mon, 10 May 2027 to Fri, 14 May 2027. I know enough to start suggesting places for your days.",
      ],
    ]);
  });

  it("moves the picks a dates answer takes off their day and names them in the reply (finding 9)", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...noFacts, cities: allFacts.cities }, commitments: [] }),
    );
    const planned = { displaced: [{ slotId: "d1-dinner" }] };
    const calls: string[] = [];
    mocks.planChange.mockImplementation(async () => {
      calls.push("plan");
      return planned;
    });
    mocks.saveTripFacts.mockImplementation(async () => {
      calls.push("facts");
      return { saved: true };
    });
    mocks.settleFactsChange.mockImplementation(async () => {
      calls.push("settle");
      return [
        fixedSentence(
          "facts-shelved",
          "{places} went back to Saved for later.",
          [computed("places", "Den", "picks-displaced")],
        ),
      ];
    });
    await say("10 May 2027 to 14 May 2027");
    const action = mocks.runTripAction.mock.calls.at(-1)![0];
    expect(action.transactionOptions).toEqual({
      maxWait: 10_000,
      timeout: 20_000,
    });
    expect(mocks.planChange).toHaveBeenCalledWith(
      tx,
      "user-1",
      expect.objectContaining({ id: "trip-1" }),
      { facts: { startDate: "2027-05-10", endDate: "2027-05-14" } },
    );
    expect(calls).toEqual(["plan", "facts", "settle"]);
    expect(saved().at(-1)?.[2]).toMatch(
      /\. Den went back to Saved for later\.$/,
    );
  });

  it("looks the typed city up before saving it, and saves nothing when it is not found", async () => {
    mocks.getTrip.mockResolvedValue(trip({ facts: noFacts, commitments: [] }));
    mocks.findCities.mockResolvedValueOnce({
      status: "ok",
      cities: [tokyo, { ...tokyo, name: "Tokyo Bay" }],
    });
    await say("Tokyo");
    expect(mocks.findCities).toHaveBeenCalledWith("Tokyo", undefined);
    expect(mocks.saveTripFacts).toHaveBeenCalledWith(tx, "user-1", "trip-1", {
      cities: [{ city: tokyo, nights: null }],
    });

    mocks.saveTripFacts.mockClear();
    mocks.findCities.mockResolvedValueOnce({ status: "ok", cities: [] });
    await say("Atlantis");
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(saved().at(-1)).toEqual([
      "agent",
      "text",
      'I could not find "Atlantis". Please pick it under the facts.',
    ]);
  });

  it("says it is in a limited mode when it cannot read the message, and changes nothing", async () => {
    await say("I booked teamLab for Thursday at 3");
    expect(mocks.addCommitment).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).not.toHaveBeenCalled();
    const outcome = await say("still not readable");
    expect(outcome).toMatchObject({ data: { focus: null, changed: false } });
    expect(saved().at(-1)?.[2]).toMatch(
      /^I am in a limited mode and can only read simple answers\./,
    );
    expect(mocks.addUsage).not.toHaveBeenCalled();
  });
});

describe("a typed message with the model on", () => {
  it("adds a commitment told in conversation through the form's own function, and names a clash", async () => {
    const teamLab = {
      ...dinner,
      id: "c2",
      title: "teamLab Planets",
      startTime: "15:00",
    };
    mocks.modelCall.mockReturnValue(
      model({
        type: "commitment",
        kind: "RESERVATION",
        title: "teamLab Planets",
        date: "2027-05-13",
        startTime: "15:00",
      }),
    );
    mocks.addCommitment.mockResolvedValue({
      commitments: [dinner, teamLab],
      clashes: [{ first: "c1", second: "c2" }],
    });

    await say("I booked teamLab Planets for Thursday at 3");

    expect(mocks.addCommitment).toHaveBeenCalledWith(tx, "user-1", "trip-1", {
      kind: "RESERVATION",
      title: "teamLab Planets",
      date: "2027-05-13",
      startTime: "15:00",
      endDate: null,
      endTime: null,
      timeShape: null,
      reference: null,
      note: null,
      located: null,
      transportMode: null,
    });
    expect(saved().at(-1)?.[2]).toBe(
      "Added to what is already decided: teamLab Planets on Thu, 13 May 2027 at 15:00. It overlaps with something else you have decided. Have a look under Already decided.",
    );
    // The call is counted against this month's cap.
    expect(mocks.addUsage).toHaveBeenCalledWith(
      { name: "db" },
      expect.stringMatching(/^\d{4}-\d{2}$/),
      { inputTokens: 900, outputTokens: 40 },
    );
  });

  it("changes nothing when the model names a date that does not exist", async () => {
    mocks.modelCall.mockReturnValue(
      model({ type: "facts", startDate: "2027-02-30" }),
    );
    await say("we leave on the 30th of February");
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(saved().at(-1)?.[2]).toMatch(
      /^That does not fit: Not a real date\./,
    );
  });

  it("falls back to the rules when the reply does not fit, still counting its cost", async () => {
    mocks.modelCall.mockReturnValue(model({ type: "delete_everything" }));
    await say("relaxed");
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
    expect(mocks.addUsage).toHaveBeenCalledTimes(1);
  });

  it("carries on in limited mode within the same turn when the call fails", async () => {
    mocks.modelCall.mockReturnValue(
      vi.fn(async () =>
        Promise.reject(Object.assign(new Error("overloaded"), { status: 529 })),
      ),
    );
    await say("relaxed");
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
    expect(mocks.addUsage).not.toHaveBeenCalled();

    await say("something the rules cannot read");
    expect(saved().at(-1)?.[2]).toMatch(/^I am in a limited mode/);
  });

  it("counts a call whose answer never came, which may be paid for, against the cap and the share (TB-SYS-11, TB-SYS-17)", async () => {
    mocks.modelCall.mockReturnValue(
      vi.fn(async () => Promise.reject(new Error("timed out"))),
    );
    await say("relaxed");
    expect(mocks.saveTripAnswer).toHaveBeenCalled();
    expect(mocks.addUsage).toHaveBeenCalledTimes(1);
    expect(mocks.addAiSpend).toHaveBeenCalledTimes(1);
    expect(mocks.addAiSpend.mock.calls[0][0]).toBeGreaterThan(0.001);
  });

  it("does not call the model once the month's cap is reached", async () => {
    const call = model({ type: "taste", topic: "pace", values: ["packed"] });
    mocks.modelCall.mockReturnValue(call);
    mocks.readUsage.mockResolvedValue({
      inputTokens: 150_000_000,
      outputTokens: 0,
    });
    await say("relaxed");
    expect(call).not.toHaveBeenCalled();
    expect(mocks.saveTripAnswer).toHaveBeenCalledWith(tx, "trip-1", "pace", {
      values: ["relaxed"],
      source: "told",
    });
  });

  it("points the workspace at the day the traveller names", async () => {
    mocks.modelCall.mockReturnValue(model({ type: "go_to", day: 2 }));
    mocks.planDays.mockResolvedValue([
      { day: 1, date: "2027-05-10", city: "Tokyo", entries: [] },
      {
        day: 2,
        date: "2027-05-11",
        city: "Tokyo",
        entries: [
          {
            type: "open",
            slotId: "d2-morning",
            kind: "morning",
            start: "09:00",
            cityKey: "tokyo|japan",
          },
        ],
      },
    ]);
    expect(await say("let's do day 2 first")).toEqual({
      status: "ok",
      data: { focus: "d2-morning", changed: false },
      revision: 5,
    });
    expect(saved().at(-1)).toEqual(["agent", "text", "Day 2 it is."]);
  });

  it("does not replace the cities a trip already has", async () => {
    mocks.modelCall.mockReturnValue(
      model({ type: "facts", cities: ["Kyoto"] }),
    );
    await say("also Kyoto");
    expect(mocks.findCities).not.toHaveBeenCalled();
    expect(mocks.saveTripFacts).not.toHaveBeenCalled();
    expect(saved().at(-1)?.[2]).toBe(
      "The cities are already set. You can change them under the facts.",
    );
  });
});

describe("a turn on a trip that cannot change", () => {
  it("passes on a refused lone date, and saves nothing else", async () => {
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...noFacts, cities: allFacts.cities }, commitments: [] }),
    );
    mocks.saveTripFacts.mockResolvedValue("bad_dates");
    expect(await say("10 May 2027 to 14 May 2027")).toEqual({
      status: "bad_dates",
    });
  });

  it("answers not found, archived, and whatever the trip's own check refuses", async () => {
    mocks.getTrip
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(trip({ archived: true }));
    expect(await say("relaxed")).toEqual({ status: "not_found" });
    expect(mocks.runTripAction).not.toHaveBeenCalled();

    // An archived trip is refused by the trip's own check, and nothing is read for it.
    mocks.modelCall.mockReturnValue(model({ type: "none" }));
    mocks.findEditable.mockResolvedValue("archived");
    expect(await say("relaxed")).toEqual({ status: "archived" });
    expect(mocks.readUsage).not.toHaveBeenCalled();

    mocks.findEditable.mockResolvedValue("not_found");
    expect(await say("relaxed")).toEqual({ status: "not_found" });
    expect(mocks.appendMessages).not.toHaveBeenCalled();
  });

  it("passes on the ledger's answer for a stale revision", async () => {
    mocks.runTripAction.mockResolvedValue({ status: "stale" });
    expect(await say("relaxed")).toEqual({ status: "stale" });
  });
});

describe("a reply the model words", () => {
  const food = {
    pace: { values: ["relaxed"], source: "told" },
    day_shape: { values: ["early"], source: "told" },
    interests: { values: ["views"], source: "told" },
    atmosphere: { values: ["quiet"], source: "told" },
  };
  const vegetarian = () =>
    takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "food", values: ["vegetarian"] },
    });
  /** A model that answers every free sentence with these versions. */
  const wording = (versions: string[]) =>
    vi.fn(async () => ({
      stop_reason: "end_turn",
      content: [
        { type: "text", text: JSON.stringify({ versions: [versions] }) },
      ],
      usage: { input_tokens: 300, output_tokens: 30 },
    }));
  const reply = () => mocks.appendMessages.mock.calls.at(-1)?.[2].at(-1);

  beforeEach(() => {
    mocks.readTripTaste.mockResolvedValue(food);
    mocks.wordingMode.mockReturnValue("on");
  });

  it("shows the accepted version, keeps the fixed question word for word, and records the model", async () => {
    // Only the templates' own words and listed replacements.
    const call = wording([
      "Got it: {answers}.",
      "I believe I know enough to suggest places to eat.",
    ]);
    mocks.modelCall.mockReturnValue(call);
    await vegetarian();
    expect(call).toHaveBeenCalledTimes(1);
    expect(reply().body.text).toBe(
      "Got it: vegetarian. I believe I know enough to suggest places to eat. Should I remember that for every trip?",
    );
    // What the model is given never holds the question: it is fixed text.
    const [request] = call.mock.calls[0] as unknown as [
      { messages: { content: string }[] },
    ];
    expect(request.messages[0].content).not.toContain("remember");
    expect(reply().wording).toMatchObject({
      model: expect.any(String),
      inputTokens: 300,
      outputTokens: 30,
    });
    // The record keeps the templates, so the shown words can be checked.
    expect(fillAll(reply().sentences)).toBe(
      "Noted: vegetarian. I think I know enough to suggest places to eat. Should I remember that for every trip?",
    );
    expect(mocks.addUsage).toHaveBeenCalledTimes(1);
  });

  it("shows the template, with the reason, when the version changes a fact", async () => {
    mocks.modelCall.mockReturnValue(
      wording([
        "Got {answers} for 3 meals.",
        "I know enough to suggest meals.",
      ]),
    );
    await vegetarian();
    expect(reply().body.text).toBe(
      "Noted: vegetarian. I think I know enough to suggest places to eat. Should I remember that for every trip?",
    );
    // The rejected version was paid for: its tokens are kept with the reason.
    expect(reply().wording).toEqual({
      fallback: "digit",
      inputTokens: 300,
      outputTokens: 30,
    });
    expect(mocks.addUsage).toHaveBeenCalledTimes(1);
  });

  it("shows the template when the model fails, and the turn still goes through", async () => {
    mocks.modelCall.mockReturnValue(
      vi.fn(async () => {
        throw new Error("down");
      }),
    );
    const outcome = await vegetarian();
    expect(outcome.status).toBe("ok");
    expect(reply().wording).toEqual({ fallback: "error" });
  });

  it("makes no call for a reply of fixed text, such as an instruction that names a label", async () => {
    const call = wording([]);
    mocks.modelCall.mockReturnValue(call);
    mocks.getTrip.mockResolvedValue(
      trip({ facts: { ...allFacts, purpose: null }, commitments: [] }),
    );
    await takeTurn({
      userId: "user-1",
      tripId: "trip-1",
      control,
      turn: { type: "answer", topic: "decided", values: ["something"] },
    });
    expect(call).not.toHaveBeenCalled();
  });

  it("does not word a repeat or a turn against an old revision, so it is never paid for twice", async () => {
    const call = wording(["Got {answers} down.", "I know enough."]);
    mocks.modelCall.mockReturnValue(call);
    mocks.getTrip.mockResolvedValue(trip({ revision: 5 }));
    await vegetarian();
    expect(call).not.toHaveBeenCalled();
    expect(mocks.addUsage).not.toHaveBeenCalled();
    expect(reply().wording).toEqual({ fallback: "off" });
  });

  it("makes no call with wording off", async () => {
    mocks.wordingMode.mockReturnValue("off");
    const call = wording([]);
    mocks.modelCall.mockReturnValue(call);
    await vegetarian();
    expect(call).not.toHaveBeenCalled();
    expect(reply().wording).toEqual({ fallback: "off" });
  });

  describe("a turn the transaction will refuse", () => {
    const lunch = {
      type: "commitment",
      kind: "RESERVATION",
      title: "Lunch",
      date: "2027-05-13",
      startTime: "13:00",
    };
    /** The first call reads the typed message, the next ones would word the reply. */
    const reads = (intent: unknown) => {
      const reading = model(intent);
      const calls = vi.fn(async () =>
        calls.mock.calls.length === 1
          ? reading()
          : wording(["Added {title} on {day} at {time}."])(),
      );
      return calls;
    };
    const full = Array.from({ length: 100 }, (_, i) => ({
      located: null,
      ...dinner,
      id: `c${i}`,
    }));

    it("is not worded, so the model is called once only to read the message", async () => {
      const call = reads(lunch);
      mocks.modelCall.mockReturnValue(call);
      mocks.getTrip.mockResolvedValue(trip({ commitments: full }));
      mocks.addCommitment.mockResolvedValue("too_many");
      expect(await say("lunch on Thursday at 1")).toEqual({
        status: "too_many",
      });
      expect(call).toHaveBeenCalledTimes(1);
    });

    it("is worded when it is valid", async () => {
      const call = reads(lunch);
      mocks.modelCall.mockReturnValue(call);
      mocks.addCommitment.mockResolvedValue({ commitments: [], clashes: [] });
      await say("lunch on Thursday at 1");
      expect(call).toHaveBeenCalledTimes(2);
    });
  });
});
