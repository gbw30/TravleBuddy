import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { ProfileTopicInfo } from "@/features/memory/contracts";
import type { ProfileView, ShownEntry } from "@/use-cases/profile-view";

import { ProfileBook, profileSentence } from "./profile-book";

const info = (
  topic: ProfileTopicInfo["topic"],
  name: string,
  choices: [string, string][],
  over: Partial<ProfileTopicInfo> = {},
): ProfileTopicInfo => ({
  topic,
  name,
  kind: "taste",
  several: false,
  choices: choices.map(([value, label]) => ({ value, label })),
  freeText: false,
  ...over,
});
const topics = [
  info("pace", "Pace", [
    ["relaxed", "Relaxed"],
    ["balanced", "Balanced"],
    ["packed", "Packed"],
  ]),
  info("day_shape", "Shape of the day", [
    ["early", "Early starts"],
    ["late", "Late nights"],
    ["neither", "Neither"],
  ]),
  info(
    "interests",
    "Interests",
    [
      ["museums", "Museums and exhibitions"],
      ["views", "Views"],
    ],
    { several: true },
  ),
  info("dietary_rules", "Dietary rules", [["vegetarian", "Vegetarian"]], {
    kind: "hard_limit",
    several: true,
  }),
  info("allergies", "Allergies", [], {
    kind: "hard_limit",
    several: true,
    freeText: true,
  }),
];
const told = (
  id: string,
  topic: ShownEntry["topic"],
  value: string,
  label = value,
): ShownEntry => ({
  id,
  topic,
  value,
  label,
  sureness: "always",
  source: { type: "told" },
});
const learned = (
  id: string,
  topic: ShownEntry["topic"],
  value: string,
  label: string,
  sureness: ShownEntry["sureness"] = "think",
): ShownEntry => ({
  id,
  topic,
  value,
  label,
  sureness,
  source: { type: "trip", tripId: "t-lisbon", tripTitle: "Lisbon in spring" },
});
const view = (over: Partial<ProfileView> = {}): ProfileView => ({
  revision: 1,
  entries: [],
  notes: [],
  topics,
  ...over,
});
const render = (initial: ProfileView) =>
  renderToStaticMarkup(<ProfileBook initial={initial} />);
const count = (html: string, part: string) => html.split(part).length - 1;

describe("the profile's one-sentence picture", () => {
  it("is written from the entries: pace, the shape of the day, and the first hard limit", () => {
    expect(
      profileSentence([
        told("1", "pace", "relaxed", "Relaxed"),
        told("2", "day_shape", "late", "Late nights"),
        told("3", "allergies", "shellfish"),
      ]),
    ).toEqual(["You travel slowly", "stay out late", "never eat shellfish"]);
    expect(
      profileSentence([told("1", "dietary_rules", "vegetarian", "Vegetarian")]),
    ).toEqual(["You eat vegetarian"]);
    expect(
      profileSentence([
        told("1", "interests", "museums", "Museums and exhibitions"),
      ]),
    ).toEqual([]);
  });
});

describe("ProfileBook", () => {
  it("starts fresh when nothing is known, and still lets the traveller tell it something", () => {
    const html = render(view());
    expect(html).toContain("getting to know");
    // The heading already says it; no second "nothing yet" line.
    expect(html).not.toContain("Nothing yet.");
    // Said once: the lede says nothing is saved and what to do next.
    expect(html).not.toContain("Nothing learned from trips yet");
    expect(count(html, "Nothing is saved about you yet.")).toBe(1);
    expect(html).toContain("Tell me something");
    expect(html).toContain("Make it a rule I never break");
    expect(html).not.toContain('id="rules-heading"');
    expect(html).not.toContain('id="tastes-heading"');
  });

  it("lists every entry with its topic, where it came from and how sure, and the means to change and remove it", () => {
    const html = render(
      view({
        entries: [
          told("e1", "pace", "relaxed", "Relaxed"),
          learned(
            "e2",
            "interests",
            "museums",
            "Museums and exhibitions",
            "usually",
          ),
          told("e3", "dietary_rules", "vegetarian", "Vegetarian"),
          told("e4", "allergies", "shellfish"),
        ],
      }),
    );
    // The two hard limits hang first; the learned taste is a row further down.
    expect(html).not.toContain('id="rules-heading"');
    expect(count(html, 'data-qa="luggage-tag"')).toBe(2);
    expect(html.indexOf('data-qa="luggage-tag"')).toBeLessThan(
      html.indexOf('id="tastes-heading"'),
    );
    // Pace is a habit with its own slider; one taste is left in the list.
    expect(html).toContain("1 taste");
    expect(html.indexOf('id="habits-heading"')).toBeLessThan(
      html.indexOf('id="tastes-heading"'),
    );
    for (const text of [
      "Relaxed",
      "Museums and exhibitions",
      "Vegetarian",
      "No shellfish",
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).toContain("you told me");
    expect(html).toContain("from your trip “Lisbon in spring”");
    expect(html).toContain("usually");
    expect(html).toContain("always");
    for (const label of [
      "Museums and exhibitions",
      "Vegetarian",
      "shellfish",
    ]) {
      expect(html, label).toContain(`aria-label="Change ${label}"`);
      expect(html, label).toContain(`aria-label="Remove ${label}"`);
    }
    // A habit is changed with its slider and removed by its topic's name.
    expect(html).toContain('aria-label="Remove Pace"');
    expect(html).not.toContain('aria-label="Change Relaxed"');
    // The trips it learned from are counted.
    expect(html).toContain("I have learned from 1 trip.");
    expect(html).toContain("You travel slowly, and never eat shellfish.");
    expect(html).not.toContain("<em>");
  });

  it("never calls a place safe for an allergy", () => {
    const html = render(
      view({ entries: [told("e4", "allergies", "shellfish")] }),
    );
    expect(html).toContain("I never call a place safe for an allergy");
    expect(html).toContain("A rule I never break.");
    // The same on the sheet, where the stamp says what the words do.
    const rows = render(
      view({
        entries: [told("e4", "allergies", "shellfish".repeat(5))],
      }),
    );
    expect(rows).toContain("I never call a place safe for an allergy");
    expect(rows).toContain('aria-label="A rule I never break"');
  });

  it("asks the traveller to confirm a guess, with a way to correct or remove it", () => {
    const html = render(
      view({
        entries: [learned("e2", "interests", "views", "Views")],
      }),
    );
    expect(html).toContain("Still a guess. Is this right?");
    expect(html).toContain('aria-label="Yes, Views is right"');
    expect(html).toContain('aria-label="Views is not quite right"');
    expect(html).toContain('aria-label="Remove Views"');
  });

  describe("habits", () => {
    const slider = (html: string, name: string) =>
      html.match(
        new RegExp(`<input type="range"[^>]*aria-label="${name}"[^>]*>`),
      )?.[0] ?? "";

    it("shows pace and the shape of the day as sliders, even before anything is known", () => {
      const html = render(view());
      expect(html).toContain("How you like your days");
      expect(html).toContain("Drag to set");
      // Nothing is set, so there are no dots to explain.
      expect(html).not.toContain("The dots show");
      // An unset habit reads as a starting point, not a fact.
      expect(html).toMatch(/<h3 class="[^"]*text-muted[^"]*">A balanced pace</);
      // Where the site stands when nothing is said, and that it is not a memory.
      expect(slider(html, "Pace")).toContain('aria-valuetext="Balanced"');
      expect(slider(html, "Shape of the day")).toContain(
        'aria-valuetext="Neither"',
      );
      // The two habits and the daily budget.
      expect(count(html, "Not set yet.")).toBe(3);
      expect(html).toContain("A balanced pace");
      expect(html).toContain(
        "Up to three main sights a day, with an hour to wander.",
      );
    });

    it("stands at what is remembered, and says what that does to a plan", () => {
      const html = render(
        view({
          entries: [
            told("e1", "pace", "packed", "Packed"),
            told("e2", "day_shape", "early", "Early starts"),
          ],
        }),
      );
      expect(slider(html, "Pace")).toContain('value="2"');
      expect(slider(html, "Pace")).toContain('aria-valuetext="Packed"');
      expect(html).toContain("Full days");
      expect(html).toContain("Up to four main sights a day.");
      expect(slider(html, "Shape of the day")).toContain('value="0"');
      expect(html).toContain(
        "The whole day runs an hour earlier, dinner included.",
      );
      // Only the daily budget is still unset.
      expect(count(html, "Not set yet")).toBe(1);
      expect(html).toContain('aria-label="Remove Shape of the day"');
    });

    it("asks about a habit it only guessed, naming the trip it comes from", () => {
      const html = render(
        view({ entries: [learned("e2", "pace", "relaxed", "Relaxed")] }),
      );
      expect(html).toContain(
        "Still a guess, from your trip “Lisbon in spring”. Is this right?",
      );
      expect(html).toContain('aria-label="Yes, Relaxed is right"');
      expect(html).toContain('aria-label="Remove Pace"');
    });

    it("gives a daily budget its own card, and keeps older free words in the list", () => {
      const set = render(view({ entries: [told("b1", "budget", "90 EUR")] }));
      expect(set).toContain('data-qa="profile-budget"');
      expect(set).toContain('aria-label="Remove Daily budget"');
      expect(set).not.toContain('id="tastes-heading"');
      const words = render(
        view({ entries: [told("b1", "budget", "150 EUR a day")] }),
      );
      expect(words).toContain("Budget: you gravitate to this, always.");
      expect(words).toContain('aria-label="Change 150 EUR a day"');
    });

    it("orders the stops of the day from early to late", () => {
      const html = render(view());
      // The row of stop names under the slider.
      const from = html.indexOf('aria-label="Shape of the day"');
      const row = html.slice(html.indexOf('aria-hidden="true"', from));
      expect(row.indexOf("Early starts")).toBeLessThan(row.indexOf("Neither"));
      expect(row.indexOf("Neither")).toBeLessThan(row.indexOf("Late nights"));
    });
  });

  it("shows what the profile did to the latest trip, with a link to it, and nothing when there is nothing to show", () => {
    const html = renderToStaticMarkup(
      <ProfileBook
        initial={view()}
        shaped={{
          tripId: "trip-9",
          title: "Lisbon",
          pairs: [
            {
              memory: "A relaxed pace",
              effect: "No day has more than 2 sights or activities.",
            },
          ],
        }}
      />,
    );
    expect(html).toContain("How this shaped Lisbon");
    expect(html).toContain('href="/trips/trip-9"');
    expect(html).toContain("A relaxed pace");
    expect(html).toContain("So in this trip");
    expect(html).toContain("No day has more than 2 sights or activities.");
    expect(html.indexOf('id="tell-heading"')).toBeLessThan(
      html.indexOf('id="shaped-heading"'),
    );
    expect(render(view())).not.toContain("How this shaped");
    expect(
      renderToStaticMarkup(
        <ProfileBook
          initial={view()}
          shaped={{ tripId: "t", title: "Lisbon", pairs: [] }}
        />,
      ),
    ).not.toContain("How this shaped");
  });

  it("shows notes as kept but not yet affecting suggestions", () => {
    const html = render(view({ notes: [{ id: "n1", text: "I hate queues" }] }));
    expect(html).toContain("Your note. It does not change what I suggest yet.");
    expect(html).toContain("I hate queues");
    expect(html).toContain('aria-label="Remove the note: I hate queues"');
    expect(html).not.toContain('aria-label="Change I hate queues"');
    const long = "I would always rather walk than take a crowded train";
    const row = render(view({ notes: [{ id: "n2", text: long }] }));
    expect(row).toContain('id="notes-heading"');
    expect(row).toContain("They do not change what I suggest yet.");
    expect(row).not.toContain('data-qa="luggage-tag"');
    expect(row).toContain(`aria-label="Remove the note: ${long}"`);
  });

  it("offers the values it understands to pick from, marking those already held", () => {
    const html = render(
      view({ entries: [told("e1", "interests", "views", "Views")] }),
    );
    expect(html).toContain("Or pick from what I understand");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Views<\/button>/);
    expect(html).toMatch(
      /aria-pressed="false"[^>]*>Museums and exhibitions<\/button>/,
    );
    // What a slider holds is not offered again as a list.
    expect(html).not.toMatch(/<legend[^>]*>Pace<\/legend>/);
    expect(html).not.toMatch(/<legend[^>]*>Shape of the day<\/legend>/);
    // A topic with no listed values, such as allergies, is told in words instead.
    expect(html).not.toMatch(/<legend[^>]*>Allergies<\/legend>/);
  });

  it("places the question about a fact after telling and before forgetting, only when given", () => {
    const html = renderToStaticMarkup(
      <ProfileBook
        initial={view({ entries: [told("e1", "interests", "views", "Views")] })}
        trace={{ trips: [], email: "ana@example.com" }}
      />,
    );
    const at = html.indexOf('data-qa="profile-trace"');
    expect(at).toBeGreaterThan(html.indexOf('id="tell-heading"'));
    expect(at).toBeLessThan(html.indexOf("Forget everything and start again"));
    expect(render(view())).not.toContain("profile-trace");
    // The empty line between the two takes no room.
    expect(html.slice(0, at)).toMatch(
      /<div aria-live="polite" class="font-sans text-\[15px\]"><p role="alert"/,
    );
  });

  describe("which facts hang as tags", () => {
    const allergy = (n: number) => told(`a${n}`, "allergies", `nut${n}`);
    const taste = (n: number) =>
      told(`t${n}`, "interests", `v${n}`, `Taste ${n}`);
    const note = (n: number) => ({ id: `n${n}`, text: `Note ${n}` });
    /** What is on the tags, and what stands on the sheets below them. */
    const split = (html: string) => {
      const from = html.indexOf('aria-labelledby="facts-heading"');
      const to = from < 0 ? -1 : html.indexOf("</ul>", from);
      return {
        tags: from < 0 ? "" : html.slice(from, to),
        rest: from < 0 ? html : html.slice(0, from) + html.slice(to),
        count: count(html, 'data-qa="luggage-tag"'),
      };
    };
    const once = (html: string, name: string) => {
      expect(count(html, `aria-label="Remove ${name}"`), name).toBe(1);
    };

    it("hangs nothing when nothing is known", () => {
      const html = render(view());
      expect(split(html).count).toBe(0);
      expect(html).not.toContain("What I know about you");
    });

    it("hangs one limit first, then two tastes, and says what the rules do", () => {
      const html = render(view({ entries: [taste(1), taste(2), allergy(1)] }));
      const { tags, count: hanging } = split(html);
      expect(hanging).toBe(3);
      expect(tags.indexOf("No nut1")).toBeLessThan(tags.indexOf("Taste 1"));
      expect(tags).toContain(": you gravitate to this, always. You told me.");
      expect(html).toContain("breaks one of your rules");
      expect(html).toContain('<h2 id="facts-heading"');
      expect(html).not.toContain('id="tastes-heading"');
    });

    it("keeps the fourth fact as a row, and never hangs a guess", () => {
      const html = render(
        view({
          entries: [
            learned("g1", "interests", "views", "Views"),
            allergy(1),
            allergy(2),
            allergy(3),
            taste(1),
          ],
        }),
      );
      const { tags, rest, count: hanging } = split(html);
      expect(hanging).toBe(3);
      expect(tags).not.toContain("Taste 1");
      expect(tags).not.toContain("Views");
      expect(rest).toContain("Taste 1");
      expect(rest).toContain("Still a guess. Is this right?");
    });

    it("puts four limits all on the sheet under the card, and hangs nothing", () => {
      const html = render(
        view({
          entries: [taste(1), ...[1, 2, 3, 4].map(allergy)],
          notes: [note(1)],
        }),
      );
      expect(split(html).count).toBe(0);
      expect(html).toContain("4 rules, for every trip");
      expect(html.indexOf('id="rules-heading"')).toBeLessThan(
        html.indexOf('id="habits-heading"'),
      );
      for (const n of [1, 2, 3, 4]) once(html, `nut${n}`);
      once(html, "Taste 1");
    });

    it("hangs at most three of twenty facts, each shown once with its means", () => {
      const html = render(
        view({
          entries: [
            allergy(1),
            ...Array.from({ length: 9 }, (_, n) => taste(n)),
          ],
          notes: Array.from({ length: 10 }, (_, n) => note(n)),
        }),
      );
      expect(split(html).count).toBe(3);
      for (const label of [
        "nut1",
        ...Array.from({ length: 9 }, (_, n) => `Taste ${n}`),
      ]) {
        once(html, label);
        expect(count(html, `aria-label="Change ${label}"`), label).toBe(1);
        const heading = label === "nut1" ? "No nut1" : label;
        expect(count(html, `>${heading}</h3>`), label).toBe(1);
      }
      for (let n = 0; n < 10; n++) {
        once(html, `the note: Note ${n}`);
        expect(count(html, `>Note ${n}<`), `Note ${n}`).toBe(1);
      }
    });
  });

  it("asks before forgetting everything", () => {
    expect(render(view())).not.toContain("Forget everything and start again");
    const html = render(
      view({ entries: [told("e1", "interests", "views", "Views")] }),
    );
    expect(html).toContain("Drag to set");
    expect(html).toContain("Forget everything and start again");
    expect(html).toContain("your past trips");
    expect(html).toContain("This cannot be undone.");
  });
});
