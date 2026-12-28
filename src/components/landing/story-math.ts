// The arithmetic behind the landing page's scroll story: how far each scene has
// played, what colour the sky is, and where the plane flies. No DOM in here.

export const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));

/** Slow at both ends. */
export const smooth = (t: number) => t * t * (3 - 2 * t);

export type Scene = {
  /**
   * opening: on screen from the start, and stays put while it plays.
   * pinned: scrolls in, stays put while it plays, scrolls out.
   * passing: plays as it scrolls by.
   */
  kind: "opening" | "pinned" | "passing";
  top: number;
  height: number;
};

/** The scroll position where a scene starts to play, and how far it plays for. */
function span({ kind, top, height }: Scene, screen: number): [number, number] {
  if (kind === "opening") return [0, height - screen];
  // From the moment its top reaches mid-screen, so it is never empty once pinned.
  if (kind === "pinned") return [top - screen / 2, height - screen / 2];
  return [top - screen, screen * 0.9];
}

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

/** How far a scene has come into view, 0 to 1. Its headline rises with this. */
export const arrival = ({ top }: Scene, scroll: number, screen: number) =>
  clamp((scroll - top + screen) / (screen * 0.65));

/** The sky runs from 0 (paper) through 1 (haze), 2 (warm light) and 3 (dusk) to 4 (night). */
export type Sky = { from: number; to: number; start: number; end: number };

/** The sky once `through` (0 to 1) of a scene has gone by. It holds outside start and end. */
export const skyAt = ({ from, to, start, end }: Sky, through: number) =>
  from + (to - from) * smooth(clamp((through - start) / (end - start)));

/** How strongly each layer over the paper shows: haze, warm light, dusk, night. */
export const skyLayers = (sky: number) =>
  [0, 1, 2, 3].map((layer) => clamp(sky - layer));

type Point = readonly [x: number, y: number];
export type Curve = readonly [
  start: Point,
  bend1: Point,
  bend2: Point,
  end: Point,
];

/** A smooth line through `points`, straight down at each, so it never turns back up. */
export const bends = (points: readonly Point[]): Curve[] =>
  points.slice(1).map((end, i) => {
    const start = points[i];
    const half = (end[1] - start[1]) / 2;
    return [start, [start[0], start[1] + half], [end[0], end[1] - half], end];
  });

export const pathOf = (curves: readonly Curve[]) =>
  `M${curves[0][0]} ${curves.map(([, a, b, end]) => `C${a} ${b} ${end}`).join(" ")}`;

/** The line as points about `step` apart, measured along it. */
export function trace(curves: readonly Curve[], step: number) {
  const fine: Point[] = [curves[0][0]];
  for (const [p0, p1, p2, p3] of curves) {
    const count = Math.ceil(Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) / 2) + 8;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const u = 1 - t;
      const at = (axis: 0 | 1) =>
        u * u * u * p0[axis] +
        3 * u * u * t * p1[axis] +
        3 * u * t * t * p2[axis] +
        t * t * t * p3[axis];
      fine.push([at(0), at(1)]);
    }
  }
  const along = [0];
  for (let i = 1; i < fine.length; i++)
    along.push(
      along[i - 1] +
        Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]),
    );

  const steps = Math.max(1, Math.round(along[along.length - 1] / step));
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const at = indexAt(along, (along[along.length - 1] * i) / steps);
    x.push(between(fine, at, 0));
    y.push(between(fine, at, 1));
  }
  return { x, y };
}

function between(points: readonly Point[], at: number, axis: 0 | 1) {
  const i = Math.min(points.length - 2, Math.floor(at));
  return points[i][axis] + (points[i + 1][axis] - points[i][axis]) * (at - i);
}

/** Where `value` falls in a rising list, as a fractional index, never before `from`. */
export function indexAt(rising: readonly number[], value: number, from = 0) {
  let low = from;
  let high = rising.length - 1;
  if (value <= rising[low]) return low;
  if (value >= rising[high]) return high;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (rising[middle] <= value) low = middle;
    else high = middle;
  }
  return low + (value - rising[low]) / (rising[high] - rising[low]);
}
