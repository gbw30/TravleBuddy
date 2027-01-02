import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isPaused,
  politeFetch,
  ProviderBusyError,
  resetPoliteFetch,
} from "./osm-http";

describe("politeFetch by host", () => {
  const fetchMock = vi.fn();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  beforeEach(() => {
    resetPoliteFetch();
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("a 406 from one host does not pause another host", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 406 }));
    await expect(
      politeFetch("https://one.test/x", { timeoutMs: 5000 }),
    ).rejects.toBeInstanceOf(ProviderBusyError);

    fetchMock.mockResolvedValue(Response.json([]));
    const other = politeFetch("https://two.test/x", { timeoutMs: 5000 });
    await vi.advanceTimersByTimeAsync(2000);
    expect((await other).ok).toBe(true);
    await expect(
      politeFetch("https://one.test/y", { timeoutMs: 5000 }),
    ).rejects.toBeInstanceOf(ProviderBusyError);

    expect(isPaused("https://one.test/z")).toBe(true);
    expect(isPaused("https://two.test/z")).toBe(false);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(isPaused("https://one.test/z")).toBe(false);
  });

  it("logs the host and status of a refused or failed request, never the header", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 406 }));
    await expect(
      politeFetch("https://one.test/secret?q=1", { timeoutMs: 5000 }),
    ).rejects.toBeInstanceOf(ProviderBusyError);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const failed = politeFetch("https://two.test/x", { timeoutMs: 5000 });
    const assertion = expect(failed).rejects.toThrow("fetch failed");
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;

    expect(warn.mock.calls.map((c) => c[1])).toEqual([
      { host: "one.test", status: 406 },
      { host: "two.test", error: "TypeError" },
    ]);
    const { USER_AGENT } = await import("./osm-http");
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(USER_AGENT);
    expect(logged).not.toContain("secret");
  });

  it("gives up, as busy, on a call whose turn in the queue does not come within its time", async () => {
    // The first call hangs for 25 s; the second may wait 8 s in all.
    fetchMock.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("t", "TimeoutError")),
          ),
        ),
    );
    const slow = politeFetch("https://one.test/x", { timeoutMs: 25_000 });
    slow.catch(() => undefined);
    const queued = politeFetch("https://two.test/x", { timeoutMs: 8_000 });
    const settled = queued.then(
      () => "answered",
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await settled).toBeInstanceOf(ProviderBusyError);
    // It was never sent once its time was up.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
