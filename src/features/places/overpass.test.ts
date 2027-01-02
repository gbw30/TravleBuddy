import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OVERPASS_ENDPOINTS, runOverpass, sightsReach } from "./overpass";
import { resetPoliteFetch, USER_AGENT } from "./osm-http";

const reach = sightsReach({ latitude: 1, longitude: 1 });
const fetchMock = vi.fn();

async function run() {
  const result = runOverpass("q", reach);
  const settled = result.then(
    (v) => v,
    (e) => e,
  );
  await vi.advanceTimersByTimeAsync(10_000);
  return settled;
}

describe("runOverpass", () => {
  beforeEach(() => {
    resetPoliteFetch();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it.each([
    ["a 406", () => new Response("", { status: 406 })],
    ["a 429", () => new Response("", { status: 429 })],
    ["a 503", () => new Response("", { status: 503 })],
    ["a timeout", () => Promise.reject(new DOMException("t", "TimeoutError"))],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("tries the next endpoint after %s", async (_name, first) => {
    fetchMock.mockImplementationOnce(async () => first());
    fetchMock.mockResolvedValue(Response.json({ elements: [] }));
    const result = await run();
    expect(result).toHaveProperty("places");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(
      OVERPASS_ENDPOINTS.slice(0, 2),
    );
  });

  // Seen on 2027-01-02: a 200 without places, saved as "this city has none"
  // and not asked again for 30 days.
  it("takes an answer without places that Overpass cut short for a failure (TB-TRU-06)", async () => {
    const remark = 'runtime error: Query timed out in "query" at line 3';
    fetchMock.mockImplementation(async () =>
      Response.json({ elements: [], remark }),
    );
    expect(await run()).toBeInstanceOf(Error);
    expect(fetchMock).toHaveBeenCalledTimes(OVERPASS_ENDPOINTS.length);
  });

  it("stops trying endpoints once 25 s are spent, inside the plan route's 30 s", async () => {
    // Every endpoint hangs until its own time runs out.
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("t", "TimeoutError")),
          ),
        ),
    );
    let outcome: unknown = "running";
    void runOverpass("q", reach).then(
      (v) => (outcome = v),
      (e) => (outcome = e),
    );
    await vi.advanceTimersByTimeAsync(25_000);
    expect(outcome).toBeInstanceOf(Error);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up at the deadline of the request it is for, before its own 25 s", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    let ended = 0;
    const started = Date.now();
    void runOverpass("q", reach, started + 7_000).catch(
      () => (ended = Date.now() - started),
    );
    await vi.advanceTimersByTimeAsync(30_000);
    expect(ended).toBe(7_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("counts the wait behind another read: the second still ends at its own deadline, and is never sent", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const started = Date.now();
    const ended: number[] = [];
    const read = (i: number, deadline: number) =>
      void runOverpass("q", reach, deadline).catch(
        () => (ended[i] = Date.now() - started),
      );
    read(0, started + 25_000);
    await vi.advanceTimersByTimeAsync(3_000);
    read(1, started + 20_000);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(ended).toEqual([25_000, 20_000]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws the last error when every endpoint fails", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    const result = await run();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe("Provider answered 503");
    expect(fetchMock).toHaveBeenCalledTimes(OVERPASS_ENDPOINTS.length);
  });

  it("sends the PLACES_USER_AGENT header to each", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    await run();
    for (const call of fetchMock.mock.calls)
      expect(call[1].headers["User-Agent"]).toBe(USER_AGENT);
  });
});
