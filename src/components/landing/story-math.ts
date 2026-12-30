// The arithmetic behind the landing page's scroll story: how far each scene has
// played, and the line the plane flies. No DOM in here.

export const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));

export const mix = (from: number, to: number, t: number) =>
  from + (to - from) * t;

/** 0 to 1 while `value` goes from `from` to `to`, slow at both ends. */
export const ease = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export type Scene = {
  /**
   * opening: on screen from the start, and stays put while it plays.
   * pinned: scrolls in, stays put while it plays, scrolls out.
   */
  kind: "opening" | "pinned";
  top: number;
  height: number;
};

/** The scroll position where a scene starts to play, and how far it plays for. */
const span = ({ kind, top, height }: Scene, screen: number) =>
  kind === "opening"
    ? [0, height - screen]
    : // From the moment its top reaches mid-screen, so it is never empty once pinned.
      [top - screen / 2, height - screen / 2];

/** How far a scene has played, 0 to 1. */
export function progress(scene: Scene, scroll: number, screen: number) {
  const [start, length] = span(scene, screen);
  return clamp((scroll - start) / length);
}

/** Where to scroll for a scene to have played to `p`. */
export function scrollFor(scene: Scene, p: number, screen: number) {
  const [start, length] = span(scene, screen);
  return start + p * length;
}

/**
 * Where the story is after `frames` more sixtieths of a second, on its way from
 * `at` to the reader's `scroll`. It eases, and plays under two windows a second,
 * so a flick of a trackpad does not jump through a scene. It never falls more
 * than half a window behind, so no scene is still empty once it stays put.
 */
export function follow(
  at: number,
  scroll: number,
  frames: number,
  screen: number,
) {
  const left = scroll - at;
  if (Math.abs(left) < 0.5) return scroll;
  const step = Math.min(
    Math.abs(left) * (1 - 0.86 ** frames),
    screen * 0.03 * frames,
  );
  return clamp(
    at + Math.sign(left) * step,
    scroll - screen / 2,
    scroll + screen / 2,
  );
}

/** How far the sky rises for each pixel scrolled, and the plane's trail with it. */
export const DRIFT = 0.22;
/** Pixels of scroll between the points a flight is kept as. */
const STEP = 5;

/** Where on the screen the plane is once the reader has scrolled that far. */
export type Waypoint = readonly [scroll: number, x: number, y: number];

/** A flight as points in the sky, one for every STEP pixels scrolled. */
export type Flight = {
  start: number;
  x: number[];
  y: number[];
  /** The way flown up to each point. */
  along: number[];
};

/** A smooth line through waypoints that are in the order they are scrolled to. */
export function flightThrough(points: readonly Waypoint[]): Flight {
  const start = points[0][0];
  const end = points[points.length - 1][0];
  // The direction at a point is the one from the point before to the one after.
  const slope = (i: number, axis: 1 | 2) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    return (b[axis] - a[axis]) / Math.max(1, b[0] - a[0]);
  };
  const flight: Flight = { start, x: [], y: [], along: [] };
  let i = 0;
  for (let scroll = start; scroll < end + STEP; scroll += STEP) {
    while (i < points.length - 2 && scroll > points[i + 1][0]) i++;
    const a = points[i];
    const b = points[i + 1];
    const length = Math.max(1, b[0] - a[0]);
    const t = clamp((scroll - a[0]) / length);
    const at = (axis: 1 | 2) =>
      (1 + 2 * t) * (1 - t) ** 2 * a[axis] +
      t * (1 - t) ** 2 * length * slope(i, axis) +
      t * t * (3 - 2 * t) * b[axis] +
      t * t * (t - 1) * length * slope(i + 1, axis);
    flight.x.push(at(1));
    flight.y.push(at(2) + DRIFT * scroll);
  }
  flight.along = [0];
  for (let k = 1; k < flight.x.length; k++)
    flight.along.push(
      flight.along[k - 1] +
        Math.hypot(
          flight.x[k] - flight.x[k - 1],
          flight.y[k] - flight.y[k - 1],
        ),
    );
  return flight;
}

/** The plane once the reader has scrolled that far: the last point it passed, and where it is on the screen. */
export function planeAt({ start, x, y }: Flight, scroll: number) {
  const at = clamp((scroll - start) / STEP, 0, x.length - 1.001);
  const point = Math.floor(at);
  return {
    point,
    x: mix(x[point], x[point + 1], at - point),
    y: mix(y[point], y[point + 1], at - point) - DRIFT * scroll,
  };
}

/** The way the plane is heading around a point, in radians. */
export function heading({ x, y }: Flight, point: number, reach = 5) {
  const a = Math.max(0, point - reach);
  const b = Math.min(x.length - 1, point + reach + 1);
  return Math.atan2(y[b] - y[a], x[b] - x[a]);
}
