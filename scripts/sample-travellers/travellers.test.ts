import { describe, expect, it } from "vitest";

import { TRAVELLERS, TURNS } from "./travellers";

describe("the turns the sample travellers are planned in", () => {
  const turnOf = (key: string) => TURNS.findIndex((turn) => turn.includes(key));

  it("plans every traveller once", () => {
    expect(TURNS.flat().sort()).toEqual(TRAVELLERS.map((t) => t.key).sort());
  });

  it("lets travellers overlap only with the same profile and no city in common", () => {
    TRAVELLERS.forEach((later, i) => {
      for (const earlier of TRAVELLERS.slice(0, i)) {
        const pair = `${earlier.key} and ${later.key}`;
        if (turnOf(earlier.key) === turnOf(later.key)) {
          expect(later.profile, pair).toEqual(earlier.profile);
        }
        const shared = later.cities.some(({ name }) =>
          earlier.cities.some((city) => city.name === name),
        );
        // The earlier one's saved places are what the later one is offered.
        if (shared) {
          expect(turnOf(earlier.key), pair).toBeLessThan(turnOf(later.key));
        }
      }
    });
  });
});
