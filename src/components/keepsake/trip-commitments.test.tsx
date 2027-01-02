import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CommitmentDto } from "@/features/trips/contracts";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

import { CommitmentForm } from "./trip-commitments";

const show = (commitment?: Partial<CommitmentDto>) =>
  renderToStaticMarkup(
    <CommitmentForm
      commitment={commitment as CommitmentDto}
      cities={[]}
      submitWord="Save changes"
      busy={false}
      onSubmit={() => {}}
    />,
  );
const input = (html: string, name: string) =>
  html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0];
const flight = {
  kind: "TRANSPORT",
  title: "ANA to Japan",
  transportMode: "FLIGHT",
} as const;

describe("the form for something already decided", () => {
  it("asks a ticket for From and To, both optional, after its type", () => {
    const html = show({ ...flight, transport: null });
    expect(html).toContain("From (optional)");
    expect(html).toContain("To (optional)");
    for (const name of ["origin", "destination"]) {
      expect(input(html, name)).toContain('value=""');
      expect(input(html, name)).not.toContain("required");
      expect(html.indexOf(`name="${name}"`)).toBeGreaterThan(
        html.lastIndexOf('name="transportMode"'),
      );
    }
  });

  it("starts with the ends the ticket has", () => {
    const html = show({
      ...flight,
      transport: {
        mode: "FLIGHT",
        origin: "London (LHR)",
        destination: "Tokyo",
        originZone: null,
        destinationZone: null,
      },
    });
    expect(input(html, "origin")).toContain('value="London (LHR)"');
    expect(input(html, "destination")).toContain('value="Tokyo"');
  });

  it("asks nothing else for them", () => {
    for (const html of [
      show(),
      show({ kind: "STAY", title: "Hotel" }),
      show({ kind: "MUST_SEE", title: "Ghibli Museum" }),
    ]) {
      expect(input(html, "title")).toBeDefined();
      expect(input(html, "origin")).toBeUndefined();
      expect(input(html, "destination")).toBeUndefined();
    }
  });
});
