import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type {
  ConversationMessage,
  ConversationSnapshot,
} from "@/features/conversation/contracts";
import { QUESTIONS } from "@/features/conversation/script";

import { TripConversation } from "./trip-conversation";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

const message = (
  id: string,
  from: ConversationMessage["from"],
  body: ConversationMessage["body"],
): ConversationMessage => ({ id, from, body, at: "2026-11-19T08:00:00.000Z" });
const snapshot = (
  over: Partial<ConversationSnapshot> = {},
): ConversationSnapshot => ({
  messages: [],
  waiting: QUESTIONS.pace,
  needs: [],
  limited: false,
  ...over,
});
const render = (initial: ConversationSnapshot, readOnly = false) =>
  renderToStaticMarkup(
    <TripConversation
      tripId="trip-1"
      revision={3}
      initial={initial}
      readOnly={readOnly}
      month="2027-04"
    />,
  );
const count = (html: string, part: string) => html.split(part).length - 1;
// The headline picks out one word in its own element, so text is read without tags.
const words = (html: string) => html.replace(/<[^>]*>/g, "");

describe("TripConversation", () => {
  it("opens with a greeting and the first question, answerable by tapping, typing or skipping", () => {
    const html = render(snapshot());
    expect(html).toContain("plan this together");
    expect(words(html)).toContain("How packed should the days be?");
    for (const label of ["Relaxed", "Balanced", "Packed"]) {
      expect(html).toContain(`>${label}</button>`);
    }
    expect(html).toContain('name="say"');
    expect(html).toContain("Or type your answer");
    expect(html).toContain("Skip this question");
    // One choice is enough, so there is nothing to confirm and nothing ticked.
    expect(html).not.toContain("That is my answer");
    expect(html).not.toContain('aria-pressed="');
  });

  it("does not say 'Or' when there is nothing to tap instead", () => {
    const html = render(
      snapshot({ waiting: { ...QUESTIONS.pace, choices: [] } }),
    );
    expect(html).toContain("Type your answer");
    expect(html).not.toContain("Or type your answer");
  });

  it("offers a remembered answer with one tap, and the other choices beside it", () => {
    const html = render(
      snapshot({
        waiting: {
          ...QUESTIONS.pace,
          prompt:
            "Pace: from your trip “Lisbon” I remember relaxed. Same for this trip?",
          remembered: ["relaxed"],
        },
      }),
    );
    expect(html).toContain("I remember relaxed");
    expect(html).toContain(">Yes, same again</button>");
    expect(html).toContain("Or choose differently for this trip:");
    expect(html).toContain(">Packed</button>");
    expect(render(snapshot())).not.toContain("Yes, same again");
  });

  it("offers to remember something with one tap while the offer is the last thing said", () => {
    const offer = message("2", "agent", {
      kind: "offer",
      text: "Noted: vegetarian. Should I remember that for every trip?",
      remember: { texts: ["Vegetarian"], hard: true },
    });
    const asked = [
      message("1", "traveller", { kind: "text", text: "Vegetarian" }),
      offer,
    ];
    const html = render(
      snapshot({ messages: asked, waiting: QUESTIONS.getting_around }),
    );
    expect(html).toContain("Should I remember that for every trip?");
    expect(html).toContain(">Yes, remember it for every trip</button>");
    // Cards proposed meanwhile don't take it back.
    const cards = message("3", "agent", {
      kind: "proposal",
      slotId: "d1-morning",
      text: "For day 1, morning at 09:30, I suggest one of these.",
      placeNames: ["Ueno Park"],
    });
    expect(render(snapshot({ messages: [...asked, cards] }))).toContain(
      ">Yes, remember it for every trip</button>",
    );
    // Once something else is said, the offer has passed. The reply stays in view.
    const later = render(
      snapshot({
        messages: [
          ...asked,
          message("3", "traveller", { kind: "text", text: "Mostly on foot" }),
        ],
      }),
    );
    expect(later).not.toContain("Yes, remember it for every trip");
    expect(render(snapshot({ messages: asked }), true)).not.toContain(
      "Yes, remember it for every trip",
    );
  });

  it("lets several choices be ticked before answering, and none is sent until one is", () => {
    const html = render(snapshot({ waiting: QUESTIONS.interests }));
    expect(count(html, 'aria-pressed="false"')).toBe(
      QUESTIONS.interests.choices.length,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>That is my answer/);
  });

  it("asks an open question with a box to type in and no choices", () => {
    const html = render(snapshot({ waiting: QUESTIONS.where }));
    expect(words(html)).toContain("Where are you going?");
    expect(html).toContain('name="say"');
    expect(html).not.toContain("aria-pressed");
    // Typing is the only way to answer, so the send button is the dark one.
    expect(html).toContain("bg-ink text-paper");
    expect(render(snapshot())).not.toContain("size-11 bg-ink text-paper");
  });

  it("says when it is in a limited mode", () => {
    expect(render(snapshot({ limited: true }))).toContain(
      'data-qa="limited-mode"',
    );
    expect(render(snapshot())).not.toContain('data-qa="limited-mode"');
  });

  it("keeps the agent's reply in view when a proposal follows it, and the whole thread in order behind a disclosure", () => {
    const html = render(
      snapshot({
        waiting: QUESTIONS.day_shape,
        messages: [
          message("1", "agent", {
            kind: "question",
            topic: "pace",
            text: "How packed should the days be?",
          }),
          message("2", "traveller", { kind: "text", text: "Relaxed" }),
          message("3", "agent", { kind: "text", text: "Noted: relaxed." }),
          message("4", "agent", {
            kind: "proposal",
            slotId: "d1-morning",
            text: "For day 1, morning at 09:30, I suggest one of these.",
            placeNames: ["Senso-ji", "Ueno Park"],
          }),
        ],
      }),
    );
    expect(html).toContain("The conversation so far (4)");
    expect(html).toContain("Senso-ji, Ueno Park");
    expect(html.indexOf("How packed should the days be?")).toBeLessThan(
      html.indexOf("Relaxed"),
    );
    expect(html.indexOf("Relaxed")).toBeLessThan(html.indexOf("For day 1"));
    // The reply is in the thread and again, in full size, as what was last said.
    expect(count(html, "Noted: relaxed.")).toBe(2);
    expect(count(html, "For day 1, morning")).toBe(1);
    expect(html.lastIndexOf("Noted: relaxed.")).toBeGreaterThan(
      html.indexOf("For day 1, morning"),
    );
    expect(words(html)).toContain("Early starts, or late nights?");
    expect(html).not.toContain("plan this together");
  });

  it("says when the questions are done, and takes free messages only when the model can read them", () => {
    const done = {
      waiting: null,
      messages: [message("1", "agent", { kind: "text", text: "Noted." })],
    };
    const open = render(snapshot(done));
    // Loaded finished: the log holds it, and nothing is said over again.
    expect(open).not.toContain("That is everything I needed to ask.");
    expect(open).not.toContain('aria-current="step"');
    expect(open).toContain("Type a message");
    expect(open).not.toContain("Skip this question");
    const limited = render(snapshot({ ...done, limited: true }));
    expect(count(limited, "Noted.")).toBe(1);
    expect(limited).toContain('data-qa="limited-mode"');
    expect(limited).not.toContain('name="say"');
  });

  it("makes the question the headline, with the step of planning it belongs to (1B)", () => {
    const html = render(
      snapshot({ waiting: { ...QUESTIONS.who, step: { at: 3, of: 7 } } }),
    );
    expect(html).toMatch(
      /<legend[^>]*>[\s\S]*<h2[^>]*>Who is travelling\?<\/h2>/,
    );
    expect(html).toMatch(
      /aria-current="step"[^>]*>[\s\S]*?The trip<span[^>]*>, 3 of 7/,
    );
    // The count is the script's: eight trip questions when the nights are asked.
    expect(
      render(
        snapshot({ waiting: { ...QUESTIONS.who, step: { at: 4, of: 8 } } }),
      ),
    ).toMatch(/The trip<span[^>]*>, 4 of 8/);
    expect(words(html)).toContain("✓Tickets");
    // What comes after the question sentence is said small, under it.
    const day = render(snapshot({ waiting: QUESTIONS.day_shape }));
    expect(day).toMatch(/<h2[^>]*>Early starts, or late nights\?<\/h2>/);
    expect(day).toMatch(
      /<\/h2><span[^>]*>I move the whole day an hour earlier or later\.<\/span><\/legend>/,
    );
  });

  it("puts limited mode under the message line, in small text", () => {
    const html = render(snapshot({ limited: true }));
    expect(html.indexOf('name="say"')).toBeLessThan(
      html.indexOf('data-qa="limited-mode"'),
    );
    expect(html).toMatch(/data-qa="limited-mode" class="[^"]*text-\[13px\]/);
  });

  it("answers the when question on a calendar, beside typing and skipping (2B)", () => {
    const html = render(snapshot({ waiting: QUESTIONS.when }));
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain(">Confirm</button>");
    expect(html).toContain('name="say"');
    expect(html).toContain("Skip this question");
    expect(render(snapshot({ waiting: QUESTIONS.who }))).not.toContain(
      "Next month",
    );
  });

  it("opens the calendar on the month the page works out", () => {
    expect(render(snapshot({ waiting: QUESTIONS.when }))).toContain(
      "April 2027",
    );
  });

  it("asks the nights in each city on a strip, beside typing and skipping (2B)", () => {
    const html = render(
      snapshot({
        waiting: {
          ...QUESTIONS.nights,
          prompt:
            "How many nights in each city? Lisbon and Porto share 6 nights.",
          share: {
            cities: [
              { name: "Lisbon", nights: null },
              { name: "Porto", nights: null },
            ],
            total: 6,
            startDate: "2027-04-10",
          },
          step: { at: 3, of: 8 },
        },
      }),
    );
    expect(html).toMatch(
      /<h2[^>]*>How many nights in each city\?<\/h2><span[^>]*>Lisbon and Porto share 6 nights\.<\/span>/,
    );
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-label="One night more in Porto"');
    expect(html).toContain(">Confirm</button>");
    expect(html).toContain('name="say"');
    expect(html).toContain("Skip this question");
    expect(html).toMatch(/The trip<span[^>]*>, 3 of 8/);
  });

  it("shows an archived trip's thread with nothing to answer", () => {
    const html = render(
      snapshot({
        waiting: null,
        limited: true,
        messages: [
          message("1", "traveller", { kind: "text", text: "Relaxed" }),
          message("2", "agent", { kind: "text", text: "Noted: relaxed." }),
        ],
      }),
      true,
    );
    expect(html).toContain("Noted: relaxed.");
    expect(html).toContain("The conversation so far (2)");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<button");
    expect(html).not.toContain('data-qa="limited-mode"');
  });
});
