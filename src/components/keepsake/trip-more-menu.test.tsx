import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { mayClose, TripMoreMenu } from "./trip-more-menu";

it("is one named button, with its items kept in the page and hidden", () => {
  const html = renderToStaticMarkup(
    <TripMoreMenu name="Trip to Tokyo">
      <a href="/brief">Open the trip brief</a>
    </TripMoreMenu>,
  );
  expect(html).toContain('aria-label="More actions for Trip to Tokyo"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toMatch(/<div[^>]*hidden=""[^>]*>.*Open the trip brief/);
});

it("does not close over a confirm dialog or a rename being typed", () => {
  const panel = (...inside: string[]) => ({
    querySelector: (selector: string) =>
      inside.some((item) => selector.split(", ").includes(item))
        ? ({} as Element)
        : null,
  });
  expect(mayClose("outside", panel())).toBe(true);
  expect(mayClose("escape", panel())).toBe(true);
  expect(mayClose("outside", panel("dialog[open]"))).toBe(false);
  expect(mayClose("escape", panel("dialog[open]"))).toBe(false);
  expect(mayClose("outside", panel("input"))).toBe(false);
  expect(mayClose("escape", panel("input"))).toBe(true);
});
