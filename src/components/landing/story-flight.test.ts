import { describe, expect, it } from "vitest";

import { legs } from "./story-flight";
import { sunAt } from "./story-sky";

const order = [
  "opening",
  "asks",
  "places",
  "booked",
  "days",
  "photo",
  "memory",
  "quick",
  "soon",
  "start",
];

describe.each([
  ["a laptop", 1440, 810, false],
  ["a phone", 390, 844, true],
])("the plane's way down the page on %s", (_, width, height, upright) => {
  const sun = (day: number) => sunAt(day, width, height);
  const way = legs({
    width,
    height,
    upright,
    start: { x: width * 0.8, y: height * 0.7 },
    runway: width * 0.9,
    lane: 75,
    floor: 370,
    sun,
  });

  it("goes through every scene in order", () => {
    const at = way.map(([scene, p]) => order.indexOf(scene) + p / 2);
    expect(new Set(way.map(([scene]) => scene))).toEqual(new Set(order));
    expect(at.every((now, i) => i === 0 || now > at[i - 1])).toBe(true);
  });

  it("goes once around the sun", () => {
    const angles = way
      .filter(([scene, p]) => scene === "days" && p >= 0.54 && p <= 0.79)
      .map(([, day, x, y]) => Math.atan2(y - sun(day).y, x - sun(day).x));
    const turned = angles.slice(1).reduce((sum, angle, i) => {
      const step = angle - angles[i];
      return sum + Math.atan2(Math.sin(step), Math.cos(step));
    }, 0);
    expect(Math.abs(turned)).toBeCloseTo(Math.PI * 2, 5);
  });

  it("lands on the runway", () => {
    expect(way.at(-1)![2]).toBe(width * 0.9);
  });
});
