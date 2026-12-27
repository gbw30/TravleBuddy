import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { StartTrip } from "./start-trip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("starting a trip", () => {
  const html = renderToStaticMarkup(<StartTrip />);

  it("has one headline, the choice, the ticket question and one start button", () => {
    expect(html.match(/<h[1-6]/g)).toHaveLength(1);
    expect(html).not.toContain('aria-label="Progress"');
    const order = [
      "How would you like to",
      'role="radiogroup"',
      'aria-label="Your tickets"',
      ">Start planning together<",
    ].map((part) => html.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
  });

  it("marks the chosen way for screen readers, with no arrow", () => {
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).not.toContain("→");
  });
});
