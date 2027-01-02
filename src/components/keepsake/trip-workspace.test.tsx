import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PlanView } from "@/features/itinerary/contracts";
import type { CardDto } from "@/features/recommendations/contracts";
import type { PlanSnapshot } from "@/use-cases/plan-snapshot";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

import { FoundFacts, onNewPage, TripWorkspace } from "./trip-workspace";

const card = (placeId: string, name: string): CardDto => ({
  placeId,
  name,
  origin: "OSM",
  kind: "museum",
  essentials: "Museum",
  summary: "Museum in Tokyo.",
  reason: "You chose this for day 1.",
  address: null,
  hours: null,
  visitMinutes: 120,
  travel: null,
  links: null,
  hoursDoubt: null,
});
const morning = (day: number) => ({
  type: "open" as const,
  city: "Tokyo",
  slotId: `d${day}-morning`,
  kind: "morning",
  start: "09:30",
  cityKey: "tokyo|japan",
});
const view = {
  blockers: [],
  pace: "balanced",
  provisionalDates: false,
  shelf: [],
  unplaced: [],
  days: [1, 2].map((day) => ({
    day,
    date: `2027-05-1${day - 1}`,
    city: "Tokyo",
    stayNote: null,
    returnNote: null,
    entries: [morning(day)],
  })),
} as PlanView;
const plan = (slotId: string, cards: CardDto[]): PlanSnapshot => ({
  view,
  chosen: {},
  proposal: {
    slotId,
    cards,
    short: false,
    close: false,
    status: cards.length > 0 ? "ready" : "pending",
    cityName: "Tokyo",
    previews: {},
    from: null,
  },
  holding: null,
  shelfOffer: null,
  canUndo: false,
  build: null,
});
const show = (initial: PlanSnapshot) =>
  renderToStaticMarkup(
    <TripWorkspace
      tripId="trip-1"
      revision={1}
      initial={initial}
      readOnly={false}
      name={null}
    />,
  );

describe("the trip's name card", () => {
  it("shows the name and its actions over every planned trip", () => {
    const html = renderToStaticMarkup(
      <TripWorkspace
        tripId="trip-1"
        revision={1}
        initial={plan("d1-morning", [])}
        readOnly={false}
        name={<h1>Trip to Tokyo</h1>}
      />,
    );
    expect(html).toContain("<h1>Trip to Tokyo</h1>");
  });
});

describe("a day named in the conversation", () => {
  const before = plan("d1-morning", [
    card("p1", "Tokyo National Museum"),
    card("p2", "Mori Art Museum"),
  ]);
  const named = plan("d2-morning", []);

  it("shows the named slot at once, before its cards are read, with nothing of the slot before", () => {
    expect(show(before)).toContain("Day 1, Monday 10 May, from 09:30");
    expect(show(before)).toContain('aria-label="Pick Tokyo National Museum"');

    const next = onNewPage("d1-morning", "d2-morning", named, "d1-morning");
    // The page's plan for the new slot is shown, and its cards are read.
    expect(next).toEqual({ show: named, read: "d2-morning" });
    const html = show(next.show!);
    expect(html).toContain("Day 2, Tuesday 11 May, from 09:30");
    expect(html).not.toContain("Day 1, Monday 10 May");
    expect(html).not.toContain("Pick Tokyo National Museum");
    expect(html).not.toContain("Pick Mori Art Museum");
  });

  it("reads the plan again for the slot the traveller is on after any other change", () => {
    expect(onNewPage("d1-morning", "d1-morning", named, "d1-lunch")).toEqual({
      show: null,
      read: "d1-lunch",
    });
    expect(onNewPage(undefined, undefined, named, null)).toEqual({
      show: null,
      read: null,
    });
  });
});

describe("where the places come from (TB-DSN-11)", () => {
  const sample = card("s", "Nezu Museum");
  const real = { ...card("r", "Mori Art Museum"), origin: "OSM" as const };
  const own = { ...card("o", "Our picnic spot"), origin: "USER" as const };
  const CREDIT = "data © OpenStreetMap contributors";

  it("says at the top that the places are samples, and credits no map for them", () => {
    const html = show(plan("d1-morning", [{ ...sample, origin: "SAMPLE" }]));
    expect(html).toMatch(
      /data-qa="sample-line".*This trip uses sample places\./,
    );
    expect(html.indexOf("sample-line")).toBeLessThan(html.indexOf("Nezu"));
    expect(html).toContain("Places are samples, not real listings.");
    expect(html).not.toContain(CREDIT);
  });

  it("counts a place already chosen, with no suggestion on the page", () => {
    const html = show({
      ...plan("d1-morning", []),
      chosen: { s: { ...sample, origin: "SAMPLE" } },
    });
    expect(html).toContain("This trip uses sample places.");
  });

  it("says some when real places stand beside them, and keeps the map's credit", () => {
    const html = show(
      plan("d1-morning", [{ ...sample, origin: "SAMPLE" }, real]),
    );
    expect(html).toContain("This trip uses some sample places.");
    expect(html).toContain("Some places are samples, not real listings.");
    expect(html).toContain(`Other place ${CREDIT}`);
  });

  it("says nothing of samples when every place is real or the traveller's own", () => {
    for (const cards of [[real], [real, own], [own], []]) {
      const html = show(plan("d1-morning", cards));
      expect(html).not.toContain("sample");
      expect(html).toContain(`Place ${CREDIT}`);
    }
  });
});

describe("an empty shelf", () => {
  it("is left out, and the pace sits with the itinerary", () => {
    const html = show(plan("d1-morning", []));
    expect(html).not.toContain("Nothing saved yet");
    expect(html.indexOf("Pace of the days")).toBeGreaterThan(
      html.indexOf('id="itinerary-sheet"'),
    );
  });
});

describe("a place to eat under the traveller's rules (TB-MEM-05)", () => {
  const note =
    "You have a shellfish allergy, and place data cannot tell whether a place is safe for it, so check with the venue.";
  const soba: CardDto = {
    ...card("f1", "Soba House"),
    kind: "restaurant",
    essentials: "Restaurant · not confirmed: shellfish allergy",
    address: "1 Ueno",
    unconfirmed: ["shellfish allergy"],
    ruleNote: note,
  };

  it("found by name, names the rule and says to check with the venue", () => {
    const html = renderToStaticMarkup(<FoundFacts card={soba} />);
    expect(html).toContain(
      "Restaurant. Not confirmed: shellfish allergy. 1 Ueno",
    );
    expect(html).toContain(note);
    // Nothing to say: no empty line.
    expect(
      renderToStaticMarkup(<FoundFacts card={card("s1", "Senso-ji")} />),
    ).toBe(
      '<span class="block font-sans text-[13px] text-muted">Museum</span>',
    );
  });

  it("offered from the shelf, says what is not confirmed", () => {
    const html = show({
      ...plan("d1-morning", []),
      chosen: { f1: soba },
      shelfOffer: { placeId: "f1", name: "Soba House", slotId: "d1-morning" },
    });
    expect(html).toMatch(
      /this slot\. Not confirmed for shellfish allergy\. Check with the venue\./,
    );
  });

  it("on the shelf, carries its mark there", () => {
    const html = show({
      ...plan("d1-morning", []),
      view: { ...view, shelf: [{ placeId: "f1", reason: null }] },
      chosen: { f1: soba },
    });
    expect(html).toContain(
      "Not confirmed for shellfish allergy. Check with the venue.",
    );
  });

  it("says a listing's no on the shelf, in its offer and in the plan", () => {
    const words =
      "The sample data says it has no vegan options. Check with the venue.";
    const grill: CardDto = {
      ...soba,
      origin: "SAMPLE",
      unconfirmed: undefined,
      saysNo: ["vegan"],
    };
    const html = show({
      ...plan("d1-morning", []),
      view: { ...view, shelf: [{ placeId: "f1", reason: null }] },
      chosen: { f1: grill },
      shelfOffer: { placeId: "f1", name: "Soba House", slotId: "d1-morning" },
    });
    expect(html).toContain(`this slot. ${words}`);
    expect(html.split(words)).toHaveLength(3);
  });
});

describe("a shelf with places", () => {
  it("lists the latest saved first, with each card's kind and the reason it is there", () => {
    const places: [CardDto, string | null][] = [
      [card("s1", "Nezu Museum"), null],
      [
        { ...card("s2", "Sometaro"), kind: "restaurant" },
        "Swapped out of day 1.",
      ],
      [
        { ...card("s3", "Our picnic spot"), kind: "park", origin: "USER" },
        null,
      ],
      [card("s4", "Mori Art Museum"), null],
    ];
    const html = show({
      ...plan("d1-morning", []),
      view: {
        ...view,
        shelf: places.map(([{ placeId }, reason]) => ({ placeId, reason })),
      },
      chosen: Object.fromEntries(places.map(([c]) => [c.placeId, c])),
    });
    expect(
      [...html.matchAll(/aria-label="Place ([^"]+) in…"/g)].map((m) => m[1]),
    ).toEqual([
      "Mori Art Museum",
      "Our picnic spot",
      "Sometaro",
      "Nezu Museum",
    ]);
    expect(
      [...html.matchAll(/id="shelf-tab-([a-z]+)"/g)].map((m) => m[1]),
    ).toEqual(["all", "museum", "park", "restaurant"]);
    // Offered only when the reasons and the origin reach the shelf.
    for (const filter of [
      "Saved by you",
      "Taken out of the plan",
      "Added by you",
    ]) {
      expect(html).toContain(`>${filter}</button>`);
    }
  });
});

describe("what the plan still needs, while the conversation asks", () => {
  const blocked = {
    ...plan("d1-morning", []),
    view: { ...view, blockers: ["nights" as const], days: [] },
    proposal: null,
  };

  it("is not said beside a waiting question, and is said once nothing is left to ask", () => {
    const render = (asking: boolean) =>
      renderToStaticMarkup(
        <TripWorkspace
          tripId="trip-1"
          revision={1}
          initial={blocked}
          readOnly={false}
          asking={asking}
          name={null}
        />,
      );
    expect(render(true)).not.toContain("Before I can lay out the days");
    expect(render(false)).toContain(
      "Before I can lay out the days, I need to know how many nights you spend in each city",
    );
  });
});

describe("the papers on the trip page", () => {
  const offered = plan("d2-morning", [card("p1", "Mori Art Museum")]);

  it("postmarks a suggested card with its city and day", () => {
    const html = show(offered);
    expect(html).toMatch(/Tokyo<\/span><b[^>]*>11 May<\/b>/);
  });

  it("credits the photograph above, also while the plan is blocked", () => {
    const credited = (initial: PlanSnapshot) =>
      renderToStaticMarkup(
        <TripWorkspace
          tripId="trip-1"
          revision={1}
          initial={initial}
          readOnly
          name={null}
          photo="journey-wing"
        />,
      );
    expect(credited(offered)).toMatch(
      /estimates\..*Photo: <a[^>]*>PierreSelim/,
    );
    expect(
      credited({
        ...offered,
        view: { ...view, blockers: ["nights"], days: [] },
        proposal: null,
      }),
    ).toMatch(/Photo: <a[^>]*>PierreSelim/);
  });
});

describe("a finished plan", () => {
  const castle = card("p1", "Castle");
  const filled = {
    type: "place" as const,
    city: "Tokyo",
    slotId: "d1-morning",
    kind: "morning",
    start: "09:30",
    placeId: "p1",
    minutes: 60,
    minutesEstimated: true,
    travelIn: null,
    flags: [
      {
        rule: "hours-unknown",
        message: "Opening hours are not known.",
        fix: "Check before you go.",
      },
    ],
  };
  const lines = {
    building: false,
    days: [],
    built: ["2 days in Tokyo.", "I chose 1 place."],
    assumed: [{ line: "Pace: I will keep a balanced pace.", step: 4 }],
    unfitted: [
      {
        line: "Nothing I know fits the morning on day 2.",
        slotId: "d2-morning",
      },
    ],
    unsure: [
      {
        line: "I do not know the opening hours of Castle. Check before you go.",
        slotId: null,
      },
    ],
  };
  const withDays = (second: object, build: object | null) =>
    ({
      ...plan("d2-morning", []),
      chosen: { p1: castle },
      view: {
        ...view,
        days: [
          { ...view.days[0], entries: [filled] },
          { ...view.days[1], entries: [second] },
        ],
      },
      build,
    }) as unknown as PlanSnapshot;
  const built = withDays(morning(2), lines);
  const full = {
    ...withDays({ ...filled, slotId: "d2-morning" }, null),
    proposal: null,
  };
  const page = (initial: PlanSnapshot, readOnly = false) =>
    renderToStaticMarkup(
      <TripWorkspace
        tripId="trip-1"
        revision={1}
        initial={initial}
        readOnly={readOnly}
        name={<h1>Trip to Tokyo</h1>}
        finish={<button>Mark the plan as finished</button>}
        archivedNote="Tokyo 2 nights."
        decided={<p>Two tickets</p>}
      />,
    );

  it("offers no change in the report of an archived trip", () => {
    const html = page(built, true);
    expect(html).toContain(">This trip is archived</h2>");
    expect(html).toContain("Restore it to change anything.");
    expect(html).not.toContain("Pace of the days");
    expect(html).toContain("Nothing I know fits the morning on day 2.");
    expect(html).not.toMatch(/>(Change|Let me choose|Hide this report)</);
  });

  it("says of an archived trip what was built and all that is known, and isn't building it", () => {
    const html = page(withDays(morning(2), { ...lines, building: true }), true);
    expect(html).toContain(
      "Restore it to change anything. 2 days in Tokyo. I chose 1 place.",
    );
    expect(html).not.toContain("Building your trip");
  });

  it("keeps the region that reads changes out in the page while it is empty", () => {
    expect(page(built)).toMatch(
      /id="plan-message" aria-live="polite" class="(?![^"]*empty:hidden)/,
    );
  });

  it("holds no day in a fieldset, where Chromium loses the tickets in a narrower window", () => {
    const html = page(built);
    expect(html).toContain("Day 1");
    expect(html).not.toContain("<fieldset");
  });

  it("shows the days first after a build, and links to its report", () => {
    const html = page(built);
    expect(html).toMatch(
      /<h2 id="plan-heading"[^>]*>Your trip is built<\/h2><p[^>]*>2 days in Tokyo. I chose 1 place.<\/p>/,
    );
    expect(html).toContain('href="#report-heading"');
    expect(html.indexOf('data-qa="live-itinerary"')).toBeLessThan(
      html.indexOf('data-qa="build-report"'),
    );
    // Every day is open, and nothing is being chosen.
    expect(html).not.toContain("<details");
    expect(html).not.toContain("choosing now");
    expect(html).not.toContain('data-qa="itinerary-toggle"');
    expect(html).toContain('aria-label="Choose Day 2, 09:30 Morning"');
    expect(html).toContain('data-qa="build-rest"');
    // A slot is open: the plan isn't offered as finished yet.
    expect(html).not.toContain("Mark the plan as finished");
    expect(html).toContain("Tokyo 10 May 2027");
  });

  it("offers to finish a plan whose slots are all filled", () => {
    const html = page(full as PlanSnapshot);
    expect(html).toContain(">Every slot is filled</h2>");
    expect(html).toContain("2 of 2 slots chosen");
    expect(html).toContain("Mark the plan as finished");
    expect(html).not.toContain('data-qa="build-report"');
    expect(html).toContain("Two tickets");
  });

  it("warns on a place's row with the plan's own flag", () => {
    expect(page(built)).toMatch(
      /<span class="sr-only">Needs a look: <\/span>Opening hours are not known. Check before you go./,
    );
  });

  it("keeps the build's progress, not the days, in front while it runs", () => {
    const html = page(
      withDays(morning(2), {
        ...lines,
        building: true,
        days: [{ day: 1, date: "2027-05-10", city: null, state: "next" }],
      }),
    );
    expect(html).toContain(">Building your trip</h2>");
    expect(html).not.toContain('id="plan-heading"');
  });

  it("opens on the cards when a slot was asked for, with a way back to the days", () => {
    const html = renderToStaticMarkup(
      <TripWorkspace
        tripId="trip-1"
        revision={1}
        initial={built}
        readOnly={false}
        slot="d2-morning"
        name={<h1>Trip to Tokyo</h1>}
      />,
    );
    expect(html).toContain("Back to your days");
    expect(html).not.toContain('id="plan-heading"');
  });
});
