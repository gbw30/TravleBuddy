import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BuildReport } from "@/use-cases/plan-snapshot";

import { BuildProgress, PlanReport } from "./build-report";

const done: BuildReport = {
  building: false,
  days: [
    { day: 1, date: "2027-04-12", city: null, state: "built" },
    { day: 2, date: "2027-04-13", city: null, state: "built" },
  ],
  built: ["2 days in Lisbon.", "I chose 4 places: 2 to see and 2 to eat at."],
  assumed: [{ line: "Pace: relaxed (you told me).", step: 4 }],
  unfitted: [
    { line: "Nothing I know fits dinner on day 1.", slotId: "d1-dinner" },
  ],
  unsure: [
    {
      line: "Two places were close for lunch on day 2. I chose Garden Table.",
      slotId: "d2-lunch",
    },
    {
      line: "I do not know the opening hours of Castle. Check before you go.",
      slotId: null,
    },
  ],
};
const show = (report: BuildReport, readOnly = false) =>
  renderToStaticMarkup(
    <PlanReport
      tripId="trip-1"
      report={report}
      readOnly={readOnly}
      onChoose={() => {}}
      onHide={() => {}}
    />,
  );
const building = (report: BuildReport, problem: string | null = null) =>
  renderToStaticMarkup(
    <BuildProgress report={report} problem={problem} onContinue={() => {}} />,
  );

describe("the report of a build on screen", () => {
  it("says what was assumed, not fitted and unsure", () => {
    const html = show(done);
    for (const heading of [
      "What I assumed",
      "What I could not fit",
      "Where I was unsure",
    ]) {
      expect(html, heading).toContain(heading);
    }
  });

  it("gives its first heading the focus when the link above the days is used", () => {
    expect(show(done)).toMatch(
      /<h3 id="report-heading" tabindex="-1"[^>]*>What I assumed<\/h3>/,
    );
  });

  it("offers nothing to change on an archived trip", () => {
    const html = show(done, true);
    expect(html).toContain("Pace: relaxed (you told me).");
    expect(html).not.toMatch(/<a |<button/);
  });

  it("lets every assumption be changed, at the step of the brief that holds it", () => {
    const html = show(done);
    expect(html).toContain('href="/trips/trip-1/brief?step=4"');
    expect(html).toContain('aria-label="Change. Pace: relaxed (you told me)."');
  });

  it("offers a choice where one can be made, and only there", () => {
    const html = show(done);
    expect(html.match(/>Let me choose</g)).toHaveLength(2);
    expect(html).toContain(
      'aria-label="Let me choose. Nothing I know fits dinner on day 1."',
    );
  });

  it("says so plainly when a part has nothing in it", () => {
    const html = show({ ...done, assumed: [], unfitted: [], unsure: [] });
    expect(html).toContain("Nothing: you answered everything I went by.");
    expect(html).toContain("Nothing was left over.");
    expect(html).toContain("Nowhere this time.");
    expect(html).not.toContain("Let me choose");
  });

  it("shows each day's progress while the build runs", () => {
    const html = building({
      ...done,
      building: true,
      days: [
        { day: 1, date: "2027-04-12", city: null, state: "built" },
        { day: 2, date: "2027-04-13", city: null, state: "next" },
        { day: 3, date: "2027-04-14", city: null, state: "later" },
      ],
    });
    expect(html).toContain(">Building your trip</h2>");
    expect(html).toContain("You can leave and come back; I keep what is");
    expect(html.match(/>built</g)).toHaveLength(1);
    expect(html.match(/working on it…/g)).toHaveLength(1);
    expect(html.match(/to come/g)).toHaveLength(1);
    expect(html).not.toContain("What I assumed");
  });

  it("names the city of a date that comes twice, which is built after the others", () => {
    const html = building({
      ...done,
      building: true,
      days: [
        { day: 1, date: "2027-03-02", city: "Auckland", state: "built" },
        { day: 2, date: "2027-03-02", city: "Honolulu", state: "later" },
        { day: 3, date: "2027-03-04", city: null, state: "next" },
      ],
    });
    expect(
      [...html.matchAll(/<li.*?<\/li>/g)].map(([li]) =>
        li
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      ),
    ).toEqual([
      "Day 1, Tue 2 Mar 2027, Auckland built",
      "Day 2, Tue 2 Mar 2027, Honolulu to come",
      "Day 3, Thu 4 Mar 2027 working on it…",
    ]);
  });

  it("says why a build stopped and offers to continue", () => {
    const html = building(
      {
        ...done,
        building: true,
        days: [{ day: 1, date: "2027-04-12", city: null, state: "next" }],
      },
      "That did not work. Please try again.",
    );
    expect(html).toContain("That did not work. Please try again.");
    expect(html).toContain("Continue building");
    expect(html).not.toContain("working on it…");
  });
});
