import { clamp, ease, mix } from "./story-math";

// The landing page's sky: one day of travel, from a blue morning through a gold
// afternoon and dusk to a night full of stars.

type Stop = readonly [
  scene: string,
  /** How far that scene has played. */
  p: number,
  top: string,
  bottom: string,
  /** How much of the night has come: stars, and clouds without light. */
  night: number,
];

export const DAY: readonly Stop[] = [
  ["opening", 0, "#b9d8e6", "#fbe3c6", 0],
  ["opening", 1, "#a9d0e2", "#f4ead2", 0],
  ["asks", 0.9, "#9accde", "#e9efdf", 0],
  ["places", 0.9, "#a7d2dc", "#f7edcf", 0],
  ["booked", 0.3, "#c9dcd2", "#fbe2ae", 0],
  ["booked", 1, "#f3d69c", "#fbdcae", 0],
  ["days", 0.4, "#f8cf8e", "#fbc58c", 0],
  ["days", 1, "#f3ab72", "#f3bb9a", 0],
  // The sun has yet to set when the photograph comes in over the sample day.
  ["photo", 0, "#f3ab72", "#f3bb9a", 0],
  ["photo", 1, "#7d5470", "#d77f63", 0.4],
  ["memory", 0.05, "#34365f", "#8a445c", 0.5],
  ["memory", 1, "#28305a", "#653e60", 0.7],
  ["quick", 0.6, "#1c284c", "#4c3e68", 0.85],
  ["soon", 0.6, "#141e3a", "#2d3158", 1],
  ["start", 1, "#0d1730", "#3b3a55", 1],
];
const NIGHT = DAY[DAY.length - 1][2];

/** The sky behind a scene on the page that stands still: from its first colour to the next scene's. */
export function skyOf(scene: string) {
  const first = DAY.findIndex(([name]) => name === scene);
  const next = DAY.slice(first).find(([name]) => name !== scene);
  return { "--from": DAY[first][2], "--to": next?.[2] ?? NIGHT };
}

type Colour = [number, number, number];
const channels = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Colour;
export const cssOf = (colour: Colour) =>
  `rgb(${colour.map((channel) => Math.round(channel * 255)).join(" ")})`;

export type Sky = { top: Colour; bottom: Colour; night: number };

/** The day's stops, each at the scroll position `at` gives it, as a function of the scroll. */
export function skyThrough(at: (scene: string, p: number) => number) {
  const stops = DAY.map(([scene, p, top, bottom, night]) => ({
    at: at(scene, p),
    top: channels(top),
    bottom: channels(bottom),
    night,
  }));
  return (scroll: number): Sky => {
    let i = 0;
    while (i < stops.length - 2 && scroll > stops[i + 1].at) i++;
    const [a, b] = [stops[i], stops[i + 1]];
    const t = clamp((scroll - a.at) / (b.at - a.at || 1));
    const blend = (from: Colour, to: Colour) =>
      from.map((channel, n) => mix(channel, to[n], t)) as Colour;
    return {
      top: blend(a.top, b.top),
      bottom: blend(a.bottom, b.bottom),
      night: mix(a.night, b.night, t),
    };
  };
}

/** The middle of the sun, in pixels, once `day` (0 to 1) of the sample day has gone by. */
export const sunAt = (day: number, width: number, height: number) => ({
  x: mix(0.1 * height, width - 0.16 * height, day),
  // In an upright window the headline is under it.
  y:
    ((width > height ? 0.52 : 0.45) -
      Math.sin(clamp(day * 1.05) * Math.PI) * 0.28) *
    height,
});

/** How strongly the sun shines: it comes with the sample day and sets with the photograph. */
export const sunshine = (day: number, photo: number) =>
  ease(day, 0.02, 0.14) * (1 - ease(photo, 0.02, 0.16));

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0, 1);
}`;

// Lengths are in window heights, from the bottom left.
const FRAGMENT = `#version 300 es
precision highp float;
out vec4 colour;
uniform vec2 size;
uniform vec3 above, below, sun; // sun: x, y and how strongly it shines
uniform float seconds, scrolled, night, dawn;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float billow(vec2 p) {
  float weight = .5, sum = 0.;
  for (int i = 0; i < 5; i++) {
    sum += weight * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    weight *= .5;
  }
  return sum;
}
void main() {
  vec2 at = gl_FragCoord.xy / size.y;
  float wash = billow(at * 1.4 + vec2(0, scrolled * .3)) - .5;
  vec3 c = mix(below, above, smoothstep(.02, .98, clamp(at.y + wash * .22, 0., 1.)));

  vec2 away = at - sun.xy;
  float r = length(away);
  c = mix(c, vec3(1., .86, .6), sun.z * .55 * exp(-r * r * 7.));
  c = mix(c, mix(vec3(1., .74, .42), vec3(.96, .44, .28), smoothstep(-.09, .1, -away.y)),
    sun.z * smoothstep(.098, .09, r + wash * .02));

  // Two layers of painted clouds, the nearer one faster. At dusk they lose
  // their light before the type on them turns pale.
  float dusk = smoothstep(0., .4, night);
  for (int k = 0; k < 2; k++) {
    float z = float(k);
    vec2 p = vec2(at.x * (1.05 + z * .5) + seconds * (.012 + z * .006) + z * 7.,
      at.y * (2.5 + z) - scrolled * (.55 + z * .35) + z * 3.);
    float f = billow(p + .55 * billow(p * 2.1 + seconds * .01));
    float body = smoothstep(.55, .63, f) * (.42 + .4 * smoothstep(.58, .8, f));
    float edge = smoothstep(.55, .575, f) - smoothstep(.575, .66, f);
    vec3 lit = mix(vec3(1., .985, .95), mix(above, below, .45) * 1.25 + .02, dusk);
    c = mix(c, lit, body * (1. - dusk * .62) * (1. - z * .35));
    c -= edge * .035 * (1. - dusk);
  }

  float star = fract(sin(dot(floor(gl_FragCoord.xy / (size.y / 260.)) + 7., vec2(12.9898, 78.233))) * 43758.5453);
  c += night * step(.9965, star) * (.6 + .4 * sin(seconds * 1.7 + star * 4000.))
    * smoothstep(.15, .7, at.y) * smoothstep(.9965, 1., star) * 1.3 * vec3(.75, .74, .66);
  c += dawn * .42 * exp(-at.y * 7.) * vec3(1., .55, .28);
  c += (hash(gl_FragCoord.xy * 1.7) * .5 + noise(gl_FragCoord.xy * .42) * .5 - .5) * .045;
  colour = vec4(c, 1);
}`;

export type SkyNow = Sky & {
  sun: { x: number; y: number; shine: number };
  /** Seconds the clouds have drifted for. */
  seconds: number;
  scroll: number;
  /** The glow over the runway at the end, 0 to 1. */
  dawn: number;
};

/**
 * Paints the sky on a canvas, or gives null where that would be slow or is not
 * possible: the two colours behind the canvas are then all there is.
 */
export function skyPainter(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const place = Object.fromEntries(
    "size above below sun seconds scrolled night dawn"
      .split(" ")
      .map((name) => [name, gl.getUniformLocation(program, name)]),
  );

  return {
    /** `scale` canvas pixels to a pixel of the page: clouds have no fine detail. */
    fit(scale: number) {
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    paint(now: SkyNow) {
      const tall = canvas.clientHeight;
      gl.uniform2f(place.size, canvas.width, canvas.height);
      gl.uniform3f(place.above, ...now.top);
      gl.uniform3f(place.below, ...now.bottom);
      gl.uniform3f(
        place.sun,
        now.sun.x / tall,
        1 - now.sun.y / tall,
        now.sun.shine,
      );
      gl.uniform1f(place.seconds, now.seconds);
      gl.uniform1f(place.scrolled, now.scroll / tall);
      gl.uniform1f(place.night, now.night);
      gl.uniform1f(place.dawn, now.dawn);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    leave: () => gl.deleteProgram(program),
  };
}
