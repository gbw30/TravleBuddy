import { describe, expect, it } from "vitest";

import {
  arrival,
  bends,
  follow,
  indexAt,
  pathOf,
  progress,
  scrollFor,
  skyAt,
  skyLayers,
  trace,
  type Scene,
} from "./story-math";

const screen = 1000;
// 900 px of its height is scrolled while its stage stays put.
const pinned: Scene = { kind: "pinned", top: 2000, height: 1900 };
const opening: Scene = { kind: "opening", top: 0, height: 1500 };
const passing: Scene = { kind: "passing", top: 3000, height: 800 };

describe("how far a scene has played", () => {
  it.each([
    ["the opening waits at the top", opening, 0, 0],
    ["the opening is half way", opening, 250, 0.5],
    ["the opening lets go", opening, 500, 1],
    ["a pinned scene starts as its top reaches mid-screen", pinned, 1500, 0],
    ["a pinned scene has begun by the time it is pinned", pinned, 2000, 5 / 14],
    ["a pinned scene ends as it lets go", pinned, 2900, 1],
    ["a passing scene starts as it comes in from below", passing, 2000, 0],
    ["a passing scene ends near the top", passing, 2900, 1],
    ["nothing plays before its turn", pinned, 0, 0],
    ["nothing plays on after its end", pinned, 9000, 1],
  ])("%s", (_, scene, scroll, want) => {
    expect(progress(scene, scroll, screen)).toBeCloseTo(want, 6);
  });

  it("knows where to scroll for a scene to have played to a point", () => {
    expect(scrollFor(pinned, 0.6, screen)).toBeCloseTo(2340, 6);
    expect(scrollFor(opening, 0, screen)).toBe(0);
  });

  it("brings a headline in while its scene is still rising", () => {
    expect(arrival(pinned, 1000, screen)).toBe(0);
    expect(arrival(pinned, 1325, screen)).toBeCloseTo(0.5, 6);
    expect(arrival(pinned, 1650, screen)).toBe(1);
  });
});

describe("how the story follows the scroll", () => {
  it("arrives, without passing it, and stays", () => {
    let at = 0;
    for (let i = 0; i < 90; i++) at = follow(at, 300, 1, screen);
    expect(at).toBe(300);
    expect(follow(at, 300, 1, screen)).toBe(300);
  });

  it("plays a flick at a limited pace, either way", () => {
    expect(follow(0, 400, 1, screen)).toBe(30);
    expect(follow(400, 0, 1, screen)).toBe(370);
  });

  it("stays within half a window, however far the page jumps", () => {
    expect(follow(0, 9000, 1, screen)).toBe(8500);
    expect(follow(9000, 0, 1, screen)).toBe(500);
  });
});

describe("the sky", () => {
  it("lays haze, warm light, dusk and night over the paper one after another", () => {
    expect(skyLayers(0)).toEqual([0, 0, 0, 0]);
    expect(skyLayers(1.5)).toEqual([1, 0.5, 0, 0]);
    expect(skyLayers(4)).toEqual([1, 1, 1, 1]);
  });

  it("changes only while the photograph covers the screen", () => {
    const behindPhoto = { from: 2, to: 3, start: 0.5, end: 0.7 };
    expect(skyAt(behindPhoto, 0.4)).toBe(2);
    expect(skyAt(behindPhoto, 0.6)).toBeCloseTo(2.5, 6);
    expect(skyAt(behindPhoto, 0.9)).toBe(3);
  });
});

describe("the plane's route", () => {
  const route = bends([
    [100, 0],
    [900, 400],
    [100, 1000],
  ]);

  it("leaves and arrives straight down at every point", () => {
    expect(pathOf(route)).toBe(
      "M100,0 C100,200 900,200 900,400 C900,700 100,700 100,1000",
    );
  });

  it("is traced in even steps from its first point to its last", () => {
    const { x, y } = trace(route, 10);
    const steps = x
      .slice(1)
      .map((_, i) => Math.hypot(x[i + 1] - x[i], y[i + 1] - y[i]));

    expect([x[0], y[0]]).toEqual([100, 0]);
    expect(x.at(-1)).toBeCloseTo(100, 6);
    expect(y.at(-1)).toBeCloseTo(1000, 6);
    expect(Math.max(...steps)).toBeLessThan(10.5);
    expect(Math.min(...steps)).toBeGreaterThan(9.5);
  });

  it("never turns back up the page", () => {
    const { y } = trace(route, 10);
    expect(y.slice(1).every((value, i) => value >= y[i])).toBe(true);
  });

  it("finds the plane's place on the route from a height on the page", () => {
    const heights = [0, 10, 20, 20, 40];
    expect(indexAt(heights, 15)).toBe(1.5);
    expect(indexAt(heights, 30)).toBe(3.5);
    expect(indexAt(heights, -5)).toBe(0);
    expect(indexAt(heights, 99)).toBe(4);
    // The first points can belong to the take-off, which is flown separately.
    expect(indexAt(heights, 5, 2)).toBe(2);
  });
});
