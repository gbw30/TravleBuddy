// One end time for everything a request waits for outside: the place provider,
// its queue, the city lookup and the AI model. The route sets it once, when it
// starts, and it is passed on as a value, so no part can use up the time
// another was promised and the platform never cuts the answer off.

/** A moment, in milliseconds since 1970, after which nothing outside is waited for. */
export type Deadline = number;

/**
 * Kept back from a route's limit for what comes before and after the waiting:
 * the sign-in and fair-use checks, saving up to 500 places, reading them again,
 * recording the cards and their words, and the answer. That is about ten short
 * database calls in a row, so each may take half a second.
 */
export const ANSWER_ROOM_MS = 5_000;

/**
 * Kept back by a build step: after its last request it still works out the
 * day's other slots from saved places, and its save may first wait for another
 * change to the same trip.
 */
export const BUILD_ROOM_MS = 10_000;

/** Less than this is not worth a request: a good answer seldom comes back in it. */
const LEAST_MS = 1_000;

/** When a route that may take `maxDuration` seconds, starting now, stops waiting for the outside. */
export const deadlineOf = (
  maxDuration: number,
  roomMs = ANSWER_ROOM_MS,
): Deadline => Date.now() + maxDuration * 1000 - roomMs;

/**
 * How long a call may take: its own limit, or what is left until the deadline
 * when that is less. 0 means too little is left and the call is not started.
 */
export function timeLeft(deadline: Deadline, ownLimitMs = Infinity): number {
  const left = Math.min(ownLimitMs, deadline - Date.now());
  return left < LEAST_MS ? 0 : left;
}
