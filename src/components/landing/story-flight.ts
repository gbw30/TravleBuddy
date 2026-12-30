import type { Flight } from "./story-math";

type Spot = { x: number; y: number };
/** Where the plane is once a scene has played that far. */
type Leg = readonly [scene: string, p: number, x: number, y: number];

/**
 * The plane's way down the page, on the screen: off the ticket, down the
 * margins, across the bottom between two scenes where nothing is written, once
 * around the sun, and onto the runway.
 */
export function legs({
  width: w,
  height: h,
  upright,
  start,
  runway,
  lane,
  floor,
  sun,
}: {
  width: number;
  height: number;
  /** An upright window has no margins to fly in. */
  upright: boolean;
  /** Where it is parked on the ticket. */
  start: Spot;
  /** The middle of the runway, from the left. */
  runway: number;
  /** The free lane between the header and the headline, from the top. */
  lane: number;
  /** Where the sample day's headline starts, from the top. */
  floor: number;
  sun: (day: number) => Spot;
}): Leg[] {
  // Over the top of the sun, down on its left and back up on its right.
  const radius = Math.min(
    h * 0.135,
    w * 0.27,
    upright ? floor - lane * 0.35 - sun(0.66).y : Infinity,
  );
  const loop = Array.from({ length: 9 }, (_, i): Leg => {
    const day = 0.54 + i * 0.03;
    const turn = -Math.PI / 2 - (i / 8) * Math.PI * 2;
    const { x, y } = sun(day);
    return [
      "days",
      day,
      x + Math.cos(turn) * radius,
      y + Math.sin(turn) * radius,
    ];
  });
  const landing = (p: number, y: number): Leg => ["start", p, runway, h * y];
  // It is parked at 14 degrees and leaves the same way.
  const off: Leg[] = [
    ["opening", 0, start.x, start.y],
    ["opening", 0.12, start.x + w * 0.05, start.y - w * 0.0125],
  ];

  if (upright)
    return [
      ...off,
      ["opening", 0.34, w * 0.9, h * 0.44],
      ["opening", 0.62, w * 0.62, h * 0.2],
      ["opening", 0.95, w * 0.2, lane + h * 0.03],
      ["asks", 0.2, w * 0.14, lane],
      ["asks", 0.9, w * 0.86, lane],
      ["places", 0.2, w * 0.86, lane],
      ["places", 0.9, w * 0.14, lane],
      ["booked", 0.2, w * 0.14, lane],
      ["booked", 0.9, w * 0.6, lane],
      ["days", 0.1, w * 0.86, lane],
      ["days", 0.36, w * 0.88, lane],
      ...loop,
      ["days", 0.9, w * 0.88, lane],
      ["photo", 0.3, w * 0.7, h * 0.16],
      ["photo", 0.9, w * 0.24, h * 0.18],
      ["memory", 0.2, w * 0.14, lane],
      ["memory", 0.9, w * 0.86, lane],
      ["quick", 0.2, w * 0.86, lane],
      ["quick", 0.9, w * 0.14, lane],
      ["soon", 0.2, w * 0.14, lane],
      ["soon", 0.9, w * 0.86, lane],
      ["start", 0.08, w * 1.1, h * 0.4],
      ["start", 0.24, w * 1.1, h * 0.9],
      landing(0.38, 0.96),
      landing(0.62, 0.7),
      landing(1, 0.46),
    ];

  return [
    ...off,
    ["opening", 0.42, w * 0.95, h * 0.42],
    ["opening", 0.68, w * 0.72, h * 0.15],
    ["opening", 0.95, w * 0.36, h * 0.2],
    ["asks", 0.05, w * 0.08, h * 0.3],
    ["asks", 0.3, w * 0.03, h * 0.48],
    ["asks", 0.85, w * 0.032, h * 0.62],
    ["asks", 1, w * 0.12, h * 0.86],
    ["places", 0.08, w * 0.62, h * 0.9],
    ["places", 0.2, w * 0.95, h * 0.8],
    ["places", 0.5, w * 0.982, h * 0.68],
    ["places", 0.92, w * 0.982, h * 0.66],
    ["booked", 0.06, w * 0.9, h * 0.9],
    ["booked", 0.35, w * 0.4, h * 0.94],
    ["booked", 0.7, w * 0.06, h * 0.9],
    ["booked", 0.93, w * 0.014, h * 0.68],
    ["booked", 1, w * 0.016, h * 0.6],
    ["days", 0.05, w * 0.24, h * 0.46],
    ["days", 0.14, w * 0.62, h * 0.3],
    ["days", 0.24, w * 0.84, h * 0.24],
    ["days", 0.4, w * 0.76, h * 0.12],
    ...loop,
    ["days", 0.88, w * 0.93, h * 0.14],
    ["days", 0.97, w * 0.965, h * 0.14],
    ["photo", 0.2, w * 0.9, h * 0.2],
    ["photo", 0.45, w * 0.6, h * 0.17],
    ["photo", 0.8, w * 0.8, h * 0.2],
    ["memory", 0.05, w * 0.96, h * 0.4],
    ["memory", 0.5, w * 0.976, h * 0.62],
    ["memory", 0.82, w * 0.95, h * 0.93],
    ["memory", 1, w * 0.5, h * 0.95],
    ["quick", 0.2, w * 0.05, h * 0.93],
    ["quick", 0.45, w * 0.022, h * 0.86],
    ["quick", 0.95, w * 0.026, h * 0.8],
    ["soon", 0.06, w * 0.3, h * 0.95],
    ["soon", 0.25, w * 0.8, h * 0.96],
    ["soon", 0.45, w * 0.972, h * 0.75],
    ["soon", 0.95, w * 0.976, h * 0.55],
    ["start", 0.06, w * 0.965, h * 0.8],
    ["start", 0.2, w * 0.9, h * 1.02],
    landing(0.36, 0.93),
    landing(0.6, 0.66),
    landing(1, 0.42),
  ];
}

/** How much of the way behind the plane is drawn, in pixels. */
const LENGTH = 800;

/** Draws the dashes behind the plane, fixed in the sky, like a route on an old map. */
export function drawTrail(
  canvas: HTMLCanvasElement,
  { x, y, along }: Flight,
  point: number,
  risen: number,
  size: number,
  colour: string,
) {
  const g = canvas.getContext("2d")!;
  const dots = canvas.width / canvas.clientWidth;
  g.setTransform(dots, 0, 0, dots, 0, 0);
  g.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  g.strokeStyle = colour;
  g.lineWidth = size * 0.032;
  g.lineCap = g.lineJoin = "round";
  let drawing = false;
  for (let i = point; i > 0; i--) {
    const behind = along[point] - along[i];
    if (behind > LENGTH) break;
    const dash = behind > size * 0.42 && along[i] % 26 < 14;
    if (dash && !drawing) {
      g.globalAlpha = 0.95 * (1 - behind / LENGTH) ** 0.7;
      g.beginPath();
      g.moveTo(x[i], y[i] - risen);
    }
    if (dash) g.lineTo(x[i - 1], y[i - 1] - risen);
    else if (drawing) g.stroke();
    drawing = dash;
  }
  if (drawing) g.stroke();
}
