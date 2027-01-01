import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ANSWER_ROOM_MS,
  BUILD_ROOM_MS,
  deadlineOf,
  timeLeft,
} from "./deadline";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

describe("the deadline of a request", () => {
  it("is the route's limit less the room to save and answer", () => {
    expect(deadlineOf(30)).toBe(1_000_000 + 30_000 - ANSWER_ROOM_MS);
    expect(deadlineOf(60, BUILD_ROOM_MS)).toBe(1_000_000 + 50_000);
  });

  it("gives each call what is left, never more than its own limit, and nothing once under a second is left", () => {
    const deadline = deadlineOf(30);
    expect(timeLeft(deadline, 2_500)).toBe(2_500);
    vi.advanceTimersByTime(23_500);
    expect(timeLeft(deadline, 2_500)).toBe(1_500);
    vi.advanceTimersByTime(501);
    expect(timeLeft(deadline, 2_500)).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(timeLeft(deadline)).toBe(0);
  });
});
