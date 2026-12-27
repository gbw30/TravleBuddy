import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import Landing from "./page";

vi.mock("@/lib/auth", () => ({ auth: async () => null }));

describe("landing page", () => {
  it("has one h1, a sign-in and a sample link, and a credit per photo", async () => {
    const html = renderToStaticMarkup(await Landing());

    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('href="/login"');
    expect(html).toContain("See a sample trip");

    const shown = new Set(html.match(/\/prototype\/photos\/[\w-]+\.jpg/g));
    const footer = html.slice(html.indexOf("<footer"));
    expect(footer.match(/<li/g)).toHaveLength(shown.size);
  });
});
