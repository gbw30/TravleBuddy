import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), made: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: mocks.create };
    constructor(options: object) {
      mocks.made(options);
    }
  },
}));

import { modelCall } from "./mode";

// Every try that may be paid for is seen by whoever counts it (TB-SYS-11).
describe("the way to the model", () => {
  const request = { model: "m", max_tokens: 1, messages: [] };
  const refused = (status: number) =>
    Object.assign(new Error("refused"), { status });
  const ask = async () => {
    const call = modelCall()!;
    const answer = call(request).catch((error: Error) => error.message);
    await vi.runAllTimersAsync();
    return answer;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("AI_MODE", "on");
    vi.stubEnv("ANTHROPIC_API_KEY", "not-a-key");
    mocks.create.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("does not try again when no answer came, nor lets the client do so", async () => {
    mocks.create.mockRejectedValue(new Error("Request timed out."));
    expect(await ask()).toBe("Request timed out.");
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.made).toHaveBeenCalledWith({ timeout: 10_000, maxRetries: 0 });
  });

  it("tries once more after a refusal that may pass, which costs nothing", async () => {
    for (const status of [429, 500, 529]) {
      mocks.create.mockReset();
      mocks.create
        .mockRejectedValueOnce(refused(status))
        .mockResolvedValueOnce("answered");
      expect(await ask()).toBe("answered");
      expect(mocks.create).toHaveBeenCalledTimes(2);
    }
    mocks.create.mockReset();
    mocks.create.mockRejectedValue(refused(529));
    expect(await ask()).toBe("refused");
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a request the service finds wrong", async () => {
    mocks.create.mockRejectedValue(refused(400));
    expect(await ask()).toBe("refused");
    expect(mocks.create).toHaveBeenCalledOnce();
  });
});
