import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  loadFailure,
  PlaceField,
  problemsOf,
  sendFailure,
  SentNote,
  sentWords,
  TraceForm,
  type Places,
} from "./trace-form";

const trips = [{ id: "t1", name: "Lisbon in spring" }];
const render = (props: Partial<Parameters<typeof TraceForm>[0]> = {}) =>
  renderToStaticMarkup(
    <TraceForm trips={trips} email="ana@example.com" {...props} />,
  );
const field = (places: Places, problem?: string) =>
  renderToStaticMarkup(
    <PlaceField
      places={places}
      value=""
      problem={problem}
      onChange={() => {}}
      onRetry={() => {}}
    />,
  );
const ready: Places = { at: "ready", places: [{ id: "p1", name: "Tasca" }] };

describe("the form that asks where a place fact comes from", () => {
  it("is titled, and keeps its fields closed until asked for", () => {
    const html = render();
    expect(html).toContain('data-qa="profile-trace"');
    expect(html).toContain("Ask where a place fact comes from</h2>");
    expect(html).toContain("A person reads it and answers by email.");
    expect(html).toMatch(/<details[^>]*><summary[^>]*>Ask about a place</);
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it("labels every field, limits the note and says where the answer goes", () => {
    const html = render();
    const controls = [
      ...html.matchAll(/<(?:select|textarea) [^>]*id="([^"]+)"/g),
    ];
    expect(controls).toHaveLength(3);
    for (const [, id] of controls) expect(html).toContain(`for="${id}"`);
    expect(html.match(/<label[^>]*><input type="radio"/g)).toHaveLength(4);
    expect(html).not.toMatch(/<input type="radio"[^>]*checked/);
    expect(html).toContain("What is it about?</legend>");
    expect(html).toMatch(/<textarea [^>]*maxLength="300"/);
    expect(html).toContain("Don’t include personal details.");
    expect(html).toContain("0 of 300 characters");
    expect(html).toContain("Send my question</button>");
    expect(html).toMatch(/The answer goes to (<!-- -->)?ana@example\.com/);
    expect(html).toMatch(/noValidate=""/i);
  });

  it("draws the chevron of both selects as the trip facts do", () => {
    expect(render().match(/<select [^>]*appearance-none/g)).toHaveLength(2);
  });

  it("says so, with no form, when there are no trips", () => {
    const html = render({ trips: [] });
    expect(html).toContain("You have no trips yet.");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("I pass your question on.");
  });

  it("offers neither form nor button to an account without an address", () => {
    const html = render({ email: null, trips: [] });
    expect(html).toContain("Your account has no email address");
    expect(html).not.toContain("You have no trips yet.");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });

  it("offers places only once they are there, and says what stands in the way", () => {
    expect(field({ at: "none" })).toMatch(/<select[^>]* disabled=""/);
    expect(field({ at: "none" })).toContain("Choose a trip first");
    expect(field({ at: "loading" })).toContain(
      "I am looking up the places in this trip.",
    );
    expect(field({ at: "ready", places: [] })).toContain(
      "This trip has no places yet. Choose another trip.",
    );
    expect(field({ at: "ready", places: [] })).toMatch(
      /<select[^>]* disabled=""/,
    );
    expect(field(ready)).not.toMatch(/<select[^>]* disabled=""/);
    expect(field(ready)).toContain("Choose a place</option>");
    expect(field(ready)).toContain(">Tasca</option>");
    expect(field(ready, "Choose a place.")).toMatch(/aria-invalid="true"/);
  });

  it("offers another try after a failed load, but not for a trip that is gone", () => {
    const failed = loadFailure({
      error: "network",
      message: "That did not work.",
    });
    expect(field(failed)).toContain("That did not work.");
    expect(field(failed)).toContain("Try again</button>");
    const gone = loadFailure({
      error: "not_found",
      message: "This trip no longer exists.",
    });
    expect(field(gone)).toContain(
      "I can’t find this trip any more. Choose another trip.",
    );
    expect(field(gone)).not.toContain("Try again");
  });

  it("names each missing field, without piling on a message already there", () => {
    const empty = { tripId: "", placeId: "", about: null };
    expect(problemsOf(empty, { at: "none" })).toEqual({
      trip: "Choose a trip.",
      place: "Choose a place.",
      about: "Choose what it is about.",
    });
    const chosen = { tripId: "t1", placeId: "", about: "hours" as const };
    expect(problemsOf(chosen, ready)).toEqual({ place: "Choose a place." });
    expect(problemsOf(chosen, { at: "ready", places: [] })).toEqual({});
    expect(
      problemsOf(chosen, { at: "failed", message: "x", again: true }),
    ).toEqual({});
    expect(problemsOf({ ...chosen, placeId: "p1" }, ready)).toEqual({});
  });

  it("puts a place that is gone at its field, and any other failure at the button", () => {
    expect(
      sendFailure({
        error: "not_found",
        message: "This trip no longer exists.",
      }),
    ).toEqual({
      place: "I can’t find this place in your trip any more. Choose it again.",
    });
    expect(sendFailure({ error: "refused", message: "No address." })).toEqual({
      send: "No address.",
    });
  });

  it("says back what was asked, for each kind, and takes the focus", () => {
    const words = (about: "hours" | "food" | "reason" | "other") =>
      sentWords({
        place: "Tasca",
        trip: "Lisbon",
        about,
        email: "ana@example.com",
      });
    expect(words("hours")).toBe(
      "I passed on your question about the opening hours of Tasca, in your trip “Lisbon”. A person reads it and answers by email, to ana@example.com.",
    );
    expect(words("food")).toContain("about the food rules for Tasca, in");
    expect(words("reason")).toContain("about the reason on the card of Tasca,");
    expect(words("other")).toContain("about Tasca, in");
    const html = renderToStaticMarkup(
      <SentNote words={words("other")} onAgain={() => {}} />,
    );
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("Ask about something else</button>");
  });

  it("never says where facts come from", () => {
    for (const html of [render(), render({ trips: [] }), field(ready)]) {
      expect(html).not.toMatch(/source|\btags?\b|openstreetmap/i);
    }
  });
});
