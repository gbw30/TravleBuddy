import { describe, expect, it } from "vitest";

import {
  flightThrough,
  follow,
  heading,
  planeAt,
  progress,
  scrollFor,
  type Scene,
} from "./story-math";

const screen = 1000;
// 900 px of its height is scrolled while its stage stays put.
const pinned: Scene = { kind: "pinned", top: 2000, height: 1900 };
const opening: Scene = { kind: "opening", top: 0, height: 1500 };

describe("how far a scene has played", () => {
  it.each([
    ["the opening waits at the top", opening, 0, 0],
    ["the opening is half way", opening, 250, 0.5],
    ["the opening lets go", opening, 500, 1],
    ["a pinned scene starts as its top reaches mid-screen", pinned, 1500, 0],
    ["a pinned scene has begun by the time it is pinned", pinned, 2000, 5 / 14],
    ["a pinned scene ends as it lets go", pinned, 2900, 1],
    ["nothing plays before its turn", pinned, 0, 0],
    ["nothing plays on after its end", pinned, 9000, 1],
  ])("%s", (_, scene, scroll, want) => {
    expect(progress(scene, scroll, screen)).toBeCloseTo(want, 6);
  });

  it("knows where to scroll for a scene to have played to a point", () => {
    expect(scrollFor(pinned, 0.6, screen)).toBeCloseTo(2340, 6);
    expect(scrollFor(opening, 0, screen)).toBe(0);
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

describe("the plane's flight", () => {
  const flight = flightThrough([
    [0, 100, 500],
    [1000, 900, 300],
    [2000, 100, 700],
  ]);

  it("is at each waypoint once the reader has scrolled that far", () => {
    for (const [scroll, x, y] of [
      [0, 100, 500],
      [1000, 900, 300],
      [2000, 100, 700],
    ]) {
      const plane = planeAt(flight, scroll);
      expect(plane.x).toBeCloseTo(x, 0);
      expect(plane.y).toBeCloseTo(y, 0);
    }
  });

  it("moves without a jump, and stays where it ends", () => {
    const x = Array.from({ length: 401 }, (_, i) => planeAt(flight, i * 5).x);
    const steps = x.slice(1).map((now, i) => Math.abs(now - x[i]));
    expect(Math.max(...steps)).toBeLessThan(10);
    expect(planeAt(flight, 9000).x).toBeCloseTo(100, 0);
  });

  it("points the way it flies", () => {
    const { point } = planeAt(flight, 500);
    expect(Math.abs(heading(flight, point))).toBeLessThan(Math.PI / 4);
    const back = planeAt(flight, 1500).point;
    expect(Math.abs(heading(flight, back))).toBeGreaterThan(Math.PI / 2);
  });
});
