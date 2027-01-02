import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PlanEntry, PlanView } from "@/features/itinerary/contracts";
import type { CardDto } from "@/features/recommendations/contracts";

import {
  currentDay,
  dayDots,
  inDay,
  PlanItinerary,
  previewNote,
  slotLabel,
  slotOptions,
} from "./plan-itinerary";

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

const view: PlanView = {
  blockers: [],
  pace: "balanced",
  provisionalDates: false,
  shelf: [],
  unplaced: [
    {
      commitmentId: "u",
      title: "Skytree",
      reason: "That day has no free slot.",
    },
  ],
  days: [
    {
      day: 1,
      date: "2027-05-10",
      city: "Tokyo",
      stayNote: null,
      returnNote: null,
      entries: [
        {
          type: "commitment",
          city: "Tokyo",
          commitmentId: "f",
          commitmentKind: "TRANSPORT",
          title: "Flight in",
          start: "14:35",
          minutes: 0,
          slotId: null,
          ticket: null,
        },
        {
          type: "commitment",
          city: "Tokyo",
          commitmentId: "m",
          commitmentKind: "MUST_SEE",
          title: "teamLab",
          start: null,
          minutes: null,
          slotId: "d1-afternoon",
          ticket: null,
        },
        {
          type: "place",
          city: "Tokyo",
          slotId: "d1-afternoon-2",
          kind: "afternoon-2",
          cityKey: "tokyo|japan",
          placeId: "p1",
          start: "16:00",
          minutes: 120,
          minutesEstimated: true,
          travelIn: { means: "walk", minutes: 12 },
          flags: [
            {
              rule: "hours-unknown",
              message: "Opening hours are not known. Check before you go.",
              fix: null,
            },
          ],
        },
        {
          type: "open",
          city: "Tokyo",
          slotId: "d1-dinner",
          kind: "dinner",
          start: "19:00",
          cityKey: "tokyo|japan",
        },
      ],
    },
    {
      day: 2,
      date: "2027-05-11",
      city: "Tokyo",
      stayNote: null,
      returnNote: null,
      entries: [
        {
          type: "open",
          city: "Tokyo",
          slotId: "d2-morning",
          kind: "morning",
          start: "09:30",
          cityKey: "tokyo|japan",
        },
        {
          type: "transfer",
          city: "Tokyo",
          from: "Tokyo",
          to: "Kyoto",
          start: "12:00",
          minutes: 345,
          arriveLocal: null,
        },
        {
          type: "wander",
          start: "13:45",
          minutes: 60,
          area: "Ueno Park",
          city: "Tokyo",
        },
      ],
    },
  ],
};
const handlers = {
  onFocus: vi.fn(),
  onMove: vi.fn(),
  onRemove: vi.fn(),
  onLook: vi.fn(),
  onMinutes: vi.fn(),
  onTransfer: vi.fn(),
};
const render = (readOnly = false, shown: PlanView = view) =>
  renderToStaticMarkup(
    <PlanItinerary
      view={shown}
      chosen={{ p1: card("p1", "Tokyo National Museum") }}
      focusSlotId="d1-dinner"
      readOnly={readOnly}
      {...handlers}
    />,
  );

describe("the days of a finished plan", () => {
  const html = renderToStaticMarkup(
    <PlanItinerary
      spread
      view={view}
      chosen={{ p1: card("p1", "Tokyo National Museum") }}
      focusSlotId={null}
      readOnly={false}
      {...handlers}
    />,
  );

  it("opens every day, with each place's kind, note and options", () => {
    expect(html).not.toContain("<details");
    expect(html.match(/<section aria-label="Day /g)).toHaveLength(2);
    expect(html).toContain("Museum, 2 h (estimate)");
    expect(html).toContain('aria-label="Options for Tokyo National Museum"');
    expect(html.match(/data-slot=/g)).toHaveLength(3);
  });

  it("shows the way between places and where there is time to wander (TB-ITN-02, TB-ITN-03)", () => {
    expect(html).toContain("about 12 min on foot");
    expect(html).toContain("Time to wander around Ueno Park, 60 min");
    expect(html.match(/>Hide travel times and directions/g)).toHaveLength(2);
  });

  it("marks every row with its kind from the start, so that a filled row is as a fresh page draws it", () => {
    expect(
      html.match(/data-slot="[^"]+" data-entry="(open|place)"/g),
    ).toHaveLength(3);
  });
});

describe("a day wholly on board (TB-ITN-24)", () => {
  const shown = (aboard: PlanView["days"][number]["aboard"]) => {
    const empty = { ...view.days[1], entries: [], aboard };
    const plan = { ...view, days: [view.days[0], empty] };
    return [true, false].map((spread) =>
      renderToStaticMarkup(
        <PlanItinerary
          spread={spread}
          view={plan}
          chosen={{}}
          focusSlotId={null}
          readOnly={false}
          {...handlers}
        />,
      ).replaceAll("<!-- -->", ""),
    );
  };
  const lands = "2027-05-12";

  it("says where to and when it lands, in the finished plan and in the day list", () => {
    for (const html of shown({ to: "Tokyo", lands, flight: true })) {
      expect(html).toMatch(
        /<p [^>]*>On the way to Tokyo, landing Wednesday 12 May<\/p>/,
      );
    }
  });

  it("lands only a flight, and names no place the ticket doesn't", () => {
    expect(shown({ to: "Oslo", lands, flight: false })[0]).toContain(
      ">On the way to Oslo, arriving Wednesday 12 May</p>",
    );
    expect(shown({ to: null, lands, flight: true })[0]).toContain(
      ">On the way, landing Wednesday 12 May</p>",
    );
  });

  it("says nothing on any other empty day", () => {
    for (const html of shown(undefined)) {
      expect(html).not.toContain("On the way");
    }
  });
});

describe("PlanItinerary", () => {
  it("shows each day with its stamp, in time order", () => {
    const html = render();
    expect(html).toMatch(
      /<h3[^>]*>Day (<!-- -->)?1 <span[^>]*>Monday 10 May<\/span><\/h3>/,
    );
    expect(html).toContain('aria-label="Tokyo, day 1"');
    expect(html.indexOf("Flight in")).toBeLessThan(
      html.indexOf("Tokyo National Museum"),
    );
    expect(html.indexOf("Tokyo National Museum")).toBeLessThan(
      html.indexOf("Dinner"),
    );
  });

  it("shows booked items as ticket stubs with no way to move or remove them", () => {
    const html = render();
    expect(html.match(/data-qa="ticket-stub"/g)).toHaveLength(2);
    expect(html).toContain("time to be set, I plan around it");
    expect(html).not.toContain("Remove Flight in");
    expect(html).not.toContain("Move teamLab");
  });

  it("reads a ticket by the clock of each end, or says its length is unknown", () => {
    const flight = (
      minutes: number | null,
      arrivesOn: string | null = null,
    ): PlanView => ({
      ...view,
      days: [
        {
          ...view.days[0],
          entries: [
            {
              type: "commitment",
              city: "Tokyo",
              commitmentId: "f",
              commitmentKind: "TRANSPORT",
              title: "Flight",
              start: "10:00",
              minutes,
              slotId: null,
              ticket: {
                from: "London",
                to: "Rome",
                arrives: "13:00",
                arrivesOn,
              },
            },
          ],
        },
      ],
    });
    expect(render(false, flight(120))).toContain(
      "Leaves 10:00 London time, arrives 13:00 Rome time, 2 h",
    );
    expect(render(false, flight(null))).toContain(
      "arrives 13:00 Rome time, length unknown",
    );
    // A ticket that lands on another date names it.
    expect(render(false, flight(1620, "2026-07-11"))).toContain(
      "arrives Sat 11 Jul 13:00 Rome time, 27 h",
    );
    // To the minute: a length worked out from a ticket is not rounded.
    expect(render(false, flight(140))).toContain("Rome time, 2 h 20 min");
    expect(render(false, flight(610))).toContain("Rome time, 10 h 10 min");
  });

  it("gives a booking its length to the minute, and none when it isn't known", () => {
    const booking = (minutes: number | null): PlanView => ({
      ...view,
      days: [
        {
          ...view.days[0],
          entries: [
            {
              type: "commitment",
              city: "Tokyo",
              commitmentId: "b",
              commitmentKind: "RESERVATION",
              title: "Club",
              start: "22:30",
              minutes,
              slotId: null,
              ticket: null,
            },
          ],
        },
      ],
    });
    expect(render(false, booking(140))).toContain("Reservation, 2 h 20 min");
    expect(render(false, booking(null))).toMatch(/Reservation</);
  });

  it("shows a place with its estimated travel and visit length, its flag, and its controls", () => {
    const html = render();
    expect(html).toContain("about 12 min on foot");
    expect(html).toContain("2 h (estimate)");
    expect(html).toContain(
      "Needs a look: Opening hours are not known. Check before you go.",
    );
    for (const label of [
      "Details for Tokyo National Museum",
      "Swap Tokyo National Museum",
      "Move Tokyo National Museum to…",
      "Visit length for Tokyo National Museum",
      "Remove Tokyo National Museum",
    ]) {
      expect(html, label).toContain(label);
    }
  });

  it("says in words, under the place, which rule is not confirmed (TB-MEM-05)", () => {
    const row = (
      unconfirmed: string[] | undefined,
      flagged: boolean,
      saysNo?: string[],
    ) =>
      renderToStaticMarkup(
        <PlanItinerary
          view={{
            ...view,
            days: view.days.map((day) => ({
              ...day,
              entries: day.entries.map((entry) =>
                entry.type === "place" && !flagged
                  ? { ...entry, flags: [] }
                  : entry,
              ),
            })),
          }}
          chosen={{
            p1: {
              ...card("p1", "Soba House"),
              kind: "restaurant",
              unconfirmed,
              saysNo,
            },
          }}
          focusSlotId="d1-dinner"
          readOnly={false}
          {...handlers}
        />,
      );
    expect(row(["shellfish allergy"], false)).toContain(
      "Needs a look: Not confirmed for shellfish allergy. Check with the venue.",
    );
    // It joins what else the row has to say.
    expect(row(["vegan", "halal", "shellfish allergy"], true)).toContain(
      "Needs a look: Opening hours are not known. Check before you go. Not confirmed for vegan, halal and shellfish allergy. Check with the venue.",
    );
    expect(row(undefined, false)).not.toContain("Needs a look");
    // A listing's no is said as one, ahead of what is only not confirmed.
    expect(row(undefined, false, ["vegetarian"])).toContain(
      "Needs a look: Its listing says it has no vegetarian options. Check with the venue.",
    );
    expect(row(["shellfish allergy"], false, ["vegan"])).toContain(
      "Needs a look: Its listing says it has no vegan options. Not confirmed for shellfish allergy. Check with the venue.",
    );
  });

  it("keeps a place's row compact: its changes wait behind one button, still in the page", () => {
    const html = render();
    expect(html).toContain("Museum, 2 h (estimate)");
    const tools = html.match(
      /<button[^>]*aria-expanded="false"[^>]*aria-label="Options for Tokyo National Museum"[^>]*>[\s\S]*?<\/button><span id="([^"]+)" hidden=""/,
    );
    expect(tools).not.toBeNull();
    // The button ends the title line, so it comes before the full-width note.
    expect(tools!.index).toBeLessThan(html.indexOf("Museum, 2 h (estimate)"));
    // The menus are in the hidden part, out of the row's middle.
    const hidden = html.slice(html.indexOf(`id="${tools![1]}"`));
    expect(hidden).toContain("Move Tokyo National Museum to…");
    expect(hidden).toContain("Details for Tokyo National Museum");
  });

  it("marks the open slot being chosen, and offers the others", () => {
    const html = render();
    expect(html).toContain("choosing now");
    expect(html).toContain('aria-label="Choose Day 2, 09:30 Morning"');
    expect(html).not.toContain('aria-label="Choose Day 1, 19:00 Dinner"');
  });

  it("says when a transfer arrives by the clock there, when that clock differs", () => {
    const abroad: PlanView = {
      ...view,
      days: view.days.map((day) => ({
        ...day,
        entries: day.entries.map((entry) =>
          entry.type === "transfer"
            ? { ...entry, arriveLocal: "18:45" }
            : entry,
        ),
      })),
    };
    expect(render(false, abroad)).toContain(
      "Travel from Tokyo to Kyoto, about 6 h, assumed, not booked. You arrive about 18:45, Kyoto time",
    );
    expect(render()).not.toContain("You arrive about");
  });

  it("shows an assumed transfer as not booked, time to wander, and what is still to fit in", () => {
    const html = render();
    expect(html).toContain(
      "Travel from Tokyo to Kyoto, about 6 h, assumed, not booked",
    );
    expect(html).toContain("Time to wander around Ueno Park, 60 min");
    expect(html).toContain("Still to fit in");
    expect(html).toContain("Skytree");
  });

  it("shows the time allowed at an airport, station or port, with a quiet doubt line", () => {
    const allowed = (
      way: "to" | "from",
      mode: string | null,
      start: string,
      minutes: number,
    ): PlanView => ({
      ...view,
      days: [
        {
          ...view.days[0],
          entries: [
            { type: "allowance", way, mode, start, minutes, city: "Tokyo" },
          ],
        },
      ],
    });
    const none = [
      render(false, allowed("from", null, "14:35", 60)),
      render(false, allowed("to", null, "15:40", 120)),
    ];
    expect(none[0]).toContain("After you arrive, about 1 h allowed");
    expect(none[1]).toContain("Before you leave, 2 h allowed, from 15:40");
    for (const html of none) {
      expect(html).toContain("Check the transfer time for this journey");
      expect(html).toContain("font-sans text-[13px] leading-6 text-muted");
      expect(html).not.toMatch(/airport|station|port\b/);
    }
    const from = render(false, allowed("from", "FLIGHT", "14:35", 60));
    expect(from).toContain("From the airport, about 1 h allowed");
    expect(from).toContain("Check the transfer time for your airport");
    expect(from).toContain("font-sans text-[13px] leading-6 text-muted");
    const to = render(false, allowed("to", "FLIGHT", "15:40", 120));
    expect(to).toContain(
      "To the airport and check-in, 2 h allowed, from 15:40",
    );
    const train = render(false, allowed("to", "TRAIN", "08:30", 30));
    expect(train).toContain(
      "To the station and check-in, 30 min allowed, from 08:30",
    );
    expect(train).toContain("Check the transfer time for your station");
    expect(render(false, allowed("from", "BUS", "11:00", 20))).toContain(
      "From the station, about 20 min allowed",
    );
    expect(render(false, allowed("from", "FERRY", "11:00", 20))).toContain(
      "Check the transfer time for your port",
    );
    for (const html of [from, to, train]) {
      expect(html).not.toMatch(/travel|min \(estimate\)/i);
    }
  });

  it("shows the way back to the stay, travel to a check-in, and the quiet notes", () => {
    const html = render(false, {
      ...view,
      days: [
        {
          ...view.days[0],
          stayNote: "Travel from where you stay is not counted.",
          returnNote: "The way back from Senso-ji is not counted.",
          entries: [
            {
              type: "commitment",
              city: "Tokyo",
              commitmentId: "s",
              commitmentKind: "STAY",
              title: "Check in at Hotel Aurora",
              start: "15:00",
              minutes: 30,
              slotId: null,
              ticket: null,
              travelIn: { means: "transit", minutes: 21 },
            },
            {
              type: "return",
              city: "Tokyo",
              stay: "Hotel Aurora",
              start: "19:30",
              travel: { means: "walk", minutes: 12 },
            },
          ],
        },
      ],
    });
    expect(html).toContain("Check in at Hotel Aurora");
    expect(html).toContain("about 21 min by public transport");
    expect(html).toContain(
      "Back to Hotel Aurora, Walk, about 12 min (estimate)",
    );
    expect(html).toContain("Travel from where you stay is not counted.");
    expect(html).toContain("The way back from Senso-ji is not counted.");
  });

  it("offers no changes when the trip is archived", () => {
    const html = render(true);
    expect(html).toContain("Details for Tokyo National Museum");
    for (const gone of [
      "Swap Tokyo",
      "Remove Tokyo",
      "Move Tokyo",
      ">Choose<",
      "Leave at",
    ]) {
      expect(html, gone).not.toContain(gone);
    }
  });
});

describe("slot labels and options", () => {
  it("names a slot by day, time and part of the day", () => {
    expect(
      slotLabel(2, {
        type: "open",
        city: "Tokyo",
        slotId: "d2-morning",
        kind: "morning",
        start: "09:30",
        cityKey: "x",
      }),
    ).toBe("Day 2, 09:30 Morning");
  });

  it("lists every slot a place could go into, never one that is already decided", () => {
    expect(slotOptions(view).map((option) => option.value)).toEqual([
      "d1-afternoon-2",
      "d1-dinner",
      "d2-morning",
    ]);
    expect(
      slotOptions(view, "d1-dinner").map((option) => option.value),
    ).toEqual(["d1-afternoon-2", "d2-morning"]);
  });
});

describe("a day that changes city (TB-ITN-25)", () => {
  const row = (
    city: string,
    title: string,
    start: string,
  ): PlanView["days"][number]["entries"][number] => ({
    type: "commitment",
    commitmentId: title,
    commitmentKind: "RESERVATION",
    title,
    start,
    minutes: 60,
    slotId: null,
    ticket: null,
    city,
  });
  const changing: PlanView = {
    ...view,
    unplaced: [],
    days: [
      {
        ...view.days[0],
        city: "Rome",
        entries: [
          row("Rome", "Rome Central Market", "10:00"),
          {
            type: "allowance",
            way: "to",
            mode: "TRAIN",
            start: "11:00",
            minutes: 30,
            city: "Rome",
          },
          {
            type: "commitment",
            commitmentId: "t",
            commitmentKind: "TRANSPORT",
            title: "Train · Rome → Florence",
            start: "12:00",
            minutes: 255,
            slotId: null,
            ticket: {
              from: "Rome",
              to: "Florence",
              arrives: "16:15",
              arrivesOn: null,
            },
            city: "Rome",
          },
          {
            type: "allowance",
            way: "from",
            mode: "TRAIN",
            start: "16:15",
            minutes: 20,
            city: "Florence",
          },
          row("Florence", "Dinner at Lantern Grill", "19:00"),
        ],
      },
    ],
  };

  it("groups the rows by city, with the ticket and its allowances between the groups", () => {
    const html = render(false, changing);
    const at = (text: string) => html.indexOf(text);
    expect(html.match(/data-qa="city-group"/g)).toHaveLength(2);
    expect(html.match(/data-qa="journey-strip"/g)).toHaveLength(1);
    expect(at("Rome Central Market")).toBeLessThan(at("To the station"));
    expect(at("To the station")).toBeLessThan(at("Train, Rome to Florence"));
    expect(at("Train, Rome to Florence")).toBeLessThan(at("From the station"));
    expect(at("From the station")).toBeLessThan(at("Dinner at Lantern Grill"));
    // The strip is between the two groups, naming both ends.
    const strip = html.slice(
      html.indexOf('data-qa="journey-strip"'),
      html.indexOf("Dinner at Lantern Grill"),
    );
    expect(strip).toContain("Rome");
    expect(strip).toContain("Florence");
    expect(strip).toContain("Train, Rome to Florence");
    expect(strip).not.toContain("Rome Central Market");
  });

  it("leaves a day in one city as one plain list", () => {
    const html = render(false, {
      ...changing,
      days: [
        {
          ...changing.days[0],
          entries: changing.days[0].entries.map((entry) => ({
            ...entry,
            city: "Rome",
          })),
        },
      ],
    });
    expect(html).not.toContain('data-qa="city-group"');
    expect(html).not.toContain('data-qa="journey-strip"');
  });
});

describe("folded days (3A)", () => {
  const shown = (
    focusSlotId: string | null,
    landed = null as null | { slotId: string },
  ) =>
    renderToStaticMarkup(
      <PlanItinerary
        view={view}
        chosen={{ p1: card("p1", "Tokyo National Museum") }}
        focusSlotId={focusSlotId}
        landed={landed}
        readOnly={false}
        {...handlers}
      />,
    );
  const opened = (html: string) =>
    [
      ...html.matchAll(
        /<section aria-label="Day (\d+)[^"]*"><details( open="")?/g,
      ),
    ]
      .filter((match) => match[2])
      .map((match) => Number(match[1]));

  it("is on the day of the slot being filled, or else the first day with an open slot", () => {
    expect(currentDay(view, "d2-morning")).toBe(2);
    expect(currentDay(view, "d1-dinner")).toBe(1);
    expect(currentDay(view, null)).toBe(1);
    const filled: PlanView = {
      ...view,
      days: view.days.map((day) => ({
        ...day,
        entries: day.entries.filter((entry) => entry.type !== "open"),
      })),
    };
    expect(currentDay(filled, null)).toBe(1);
    expect(currentDay({ ...view, days: [] }, null)).toBeNull();
  });

  it("gives a folded day a dot per slot in order, filled, open or being chosen, and a bar per ticket", () => {
    expect(dayDots(view.days[0], null)).toEqual(["ticket", "filled", "open"]);
    expect(dayDots(view.days[0], "d1-dinner")).toEqual([
      "ticket",
      "filled",
      "active",
    ]);
    expect(dayDots(view.days[1], null)).toEqual(["open"]);
  });

  it("opens only the current day; every other day folds to one line that still lists its open slots", () => {
    const html = shown("d1-dinner");
    expect(opened(html)).toEqual([1]);
    // The folded day keeps its rows in the page, and its count in the line.
    const second = html.slice(html.indexOf('aria-label="Day 2'));
    expect(second).toMatch(/<summary[\s\S]*1 open[\s\S]*<\/summary>/);
    expect(second).toContain('aria-label="Choose Day 2, 09:30 Morning"');
    // Naming another day opens it, and the one before folds.
    expect(opened(shown("d2-morning"))).toEqual([2]);
  });

  it("keeps the day a pick is landing in open", () => {
    expect(opened(shown("d2-morning", { slotId: "d1-afternoon-2" }))).toEqual([
      1, 2,
    ]);
  });
});

describe("where a place sits in the day (TB-CRD-04)", () => {
  const placed = (slotId: string, start: string, minutes: number) => ({
    type: "place" as const,
    city: "Tokyo",
    slotId,
    kind: "dinner" as const,
    cityKey: "tokyo",
    placeId: "den",
    start,
    minutes,
    minutesEstimated: true,
    travelIn: { means: "walk" as const, minutes: 15 },
    flags: [],
  });
  const planned = (...entries: ReturnType<typeof placed>[]): PlanView => ({
    ...view,
    days: entries.map((entry, i) => ({
      ...view.days[0],
      day: i + 1,
      entries: [entry],
    })),
  });

  const chosen = { den: card("den", "Den"), p1: card("p1", "Nezu Shrine") };
  /** What is said of Den when these rows come before it. */
  const after = (...rows: PlanView["days"][number]["entries"]) => {
    const plan = planned(placed("d1-dinner", "19:00", 75));
    plan.days[0].entries.unshift(...rows);
    return inDay(plan, chosen, "den");
  };
  const open = {
    type: "open" as const,
    city: "Tokyo",
    slotId: "d1-afternoon",
    kind: "afternoon" as const,
    cityKey: "tokyo",
    start: "15:00",
  };

  it("names the day, when it starts and ends, and the way from the stop before", () => {
    const shrine = { ...placed("d1-morning", "10:00", 60), placeId: "p1" };
    // An open slot between the two is no stop.
    expect(after(shrine, open)).toBe(
      "Day 1, 19:00. Dinner until 20:15. About 15 min on foot from Nezu Shrine.",
    );
  });

  it("starts the way at the stay when nothing comes before", () => {
    expect(after()).toMatch(/About 15 min on foot from where you stay\.$/);
  });

  it("leaves the way out when the stop before has no name here", () => {
    const unknown = { ...placed("d1-morning", "10:00", 60), placeId: "gone" };
    expect(after(unknown)).toBe("Day 1, 19:00. Dinner until 20:15.");
  });

  it("ends a late dinner at 23:59, as the itinerary's own clock does", () => {
    const late = planned(placed("d1-dinner", "23:15", 90));
    expect(inDay(late, chosen, "den")).toContain("Dinner until 23:59.");
  });

  it("names every slot that holds the place, and says nothing when none does", () => {
    const twice = planned(
      placed("d1-dinner", "19:00", 75),
      placed("d2-dinner", "18:30", 75),
    );
    expect(inDay(twice, chosen, "den")).toMatch(
      /^Day 1, 19:00\..* Day 2, 18:30\./,
    );
    expect(inDay(twice, chosen, "elsewhere")).toBeNull();
  });
});

describe("the pick goes in (M1, M2)", () => {
  it("says what a card means for its day: when it ends, the free time before what is decided, and the way there", () => {
    expect(
      previewNote(
        "lunch",
        {
          start: "12:30",
          end: "13:45",
          free: { minutes: 75, before: "“Check in”" },
          travel: { means: "transit", minutes: 12 },
        },
        "Miradouro de Santa Luzia",
      ),
    ).toBe(
      "Lunch until 13:45, then 1 h 15 min free before “Check in”. About 12 min by public transport from Miradouro de Santa Luzia.",
    );
    // Only what is known is said.
    expect(
      previewNote(
        "afternoon",
        { start: "14:00", end: "16:00", free: null, travel: null },
        null,
      ),
    ).toBe("Afternoon until 16:00.");
  });

  const at = (props: Partial<Parameters<typeof PlanItinerary>[0]>) =>
    renderToStaticMarkup(
      <PlanItinerary
        view={view}
        chosen={{ p1: card("p1", "Tokyo National Museum") }}
        focusSlotId="d1-dinner"
        readOnly={false}
        {...handlers}
        {...props}
      />,
    );

  it("shows a card pointed at as a dashed preview in its slot", () => {
    const html = at({
      preview: {
        slotId: "d1-dinner",
        name: "Den",
        start: "19:00",
        note: "Dinner until 20:30.",
      },
    });
    const ghost = html.match(/data-qa="pick-preview".*?<\/div>/)?.[0] ?? "";
    expect(ghost).toContain("border-dashed");
    expect(ghost).toContain(">Den<");
    expect(ghost).toContain(">Preview<");
    expect(ghost).toContain("Dinner until 20:30.");
    expect(html).not.toContain("Dinner: choosing now");
    expect(at({}).match(/data-qa="pick-preview"/)).toBeNull();
  });

  it("fills a landed row with its leg and stamps it, and draws it plainly otherwise", () => {
    const landed = at({ landed: { slotId: "d1-afternoon-2" } });
    const row = (html: string) =>
      html.match(/<li data-slot="d1-afternoon-2".*?<\/li>/)?.[0] ?? "";
    expect(row(landed)).toMatch(/class="relative +pick-landed"/);
    expect(row(landed)).toContain('class="leg-unfold relative');
    expect(row(landed)).toMatch(
      /<span aria-hidden="true" data-qa="picked-stamp" class="pick-stamp">Picked<br\/>Mon 10 May<br\/>16:00<\/span>/,
    );
    const plain = row(at({}));
    expect(plain).not.toContain("pick-landed");
    expect(plain).not.toContain("leg-unfold");
    expect(plain).not.toContain("picked-stamp");
  });
});

describe("a ticket that lands before it left (TB-ITN-26)", () => {
  const flight = (
    date: string,
    start: string,
    arrives: string,
    arrivesOn: string | null,
  ): PlanView => ({
    ...view,
    unplaced: [],
    days: [
      {
        ...view.days[0],
        date,
        entries: [
          {
            type: "commitment",
            commitmentId: "f",
            commitmentKind: "TRANSPORT",
            title: "Flight · Tokyo → Honolulu",
            start,
            minutes: 540,
            slotId: null,
            ticket: { from: "Tokyo", to: "Honolulu", arrives, arrivesOn },
            ...(arrivesOn && arrivesOn < date
              ? { backADay: { left: date, lands: arrivesOn } }
              : {}),
            city: "Tokyo",
          },
        ],
      },
    ],
  });

  const slot = (id: string, city: string): PlanEntry => ({
    type: "open",
    slotId: id,
    kind: "lunch",
    start: "12:30",
    cityKey: `${city.toLowerCase()}|x`,
    city,
  });
  /** Auckland to Honolulu on 3 March, which lands on 2 March: eight days for six dates. */
  const over: PlanView = (() => {
    const [flown] = flight("2027-03-03", "10:00", "20:00", "2027-03-02").days;
    const days: [string, string, PlanEntry[]][] = [
      ["2027-03-01", "Auckland", [slot("d1-lunch", "Auckland")]],
      ["2027-03-02", "Auckland", [slot("d2-lunch", "Auckland")]],
      ["2027-03-03", "Auckland", flown.entries],
      ["2027-03-02", "Honolulu", []],
      ["2027-03-03", "Honolulu", [slot("d3-rlunch", "Honolulu")]],
      ["2027-03-04", "Honolulu", [slot("d4-lunch", "Honolulu")]],
    ];
    return {
      ...view,
      unplaced: [],
      days: days.map(([date, city, entries], at) => ({
        ...view.days[0],
        day: at + 1,
        date,
        city,
        entries,
      })),
    };
  })();
  const words = (html: string) =>
    html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

  it("says which weekdays come twice when it lands on an earlier date", () => {
    const html = render(false, over);
    expect(html.match(/data-qa="back-a-day"/g)).toHaveLength(1);
    expect(html).toContain("You go back a day");
    expect(html).toContain("You get Tuesday and Wednesday twice.");
    expect(html).not.toContain("behind");
    expect(html).not.toContain("earlier on the clock");
  });

  it("names only a weekday that really comes twice", () => {
    // The trip starts with the flight, so its landing date comes once.
    expect(render(false, { ...over, days: over.days.slice(2) })).toContain(
      "You get Wednesday twice.",
    );
    // The flight ends the trip: nothing comes again.
    const last = render(false, { ...over, days: over.days.slice(0, 3) });
    expect(last).toContain("You go back a day");
    expect(last).toContain("You land on Tuesday.");
    expect(last).not.toContain("twice");
  });

  it("counts only the dates its own flight repeats, in a trip with two such flights", () => {
    const later = over.days.map((day) => ({
      ...day,
      day: day.day + 6,
      date: day.date.replace("-03-", "-05-"),
      entries: day.entries.map((entry) =>
        entry.type === "commitment"
          ? {
              ...entry,
              commitmentId: "g",
              ticket: { ...entry.ticket!, arrivesOn: "2027-05-02" },
              backADay: { left: "2027-05-03", lands: "2027-05-02" },
            }
          : { ...entry, slotId: `${"slotId" in entry ? entry.slotId : ""}-b` },
      ) as PlanEntry[],
    }));
    const html = render(false, { ...over, days: [...over.days, ...later] });
    expect(html.match(/You get [^.]+ twice\./g)).toEqual([
      "You get Tuesday and Wednesday twice.",
      "You get Sunday and Monday twice.",
    ]);
  });

  it("says it at the landing that starts the trip, and for a ticket without details", () => {
    const [landed] = over.days[2].entries;
    const html = render(false, {
      ...over,
      days: [
        {
          ...over.days[3],
          day: 1,
          entries: [{ ...landed, ticket: null } as PlanEntry],
        },
        { ...over.days[4], day: 2 },
      ],
    });
    expect(words(html)).toContain("You go back a dayYou land on Tuesday.");
  });

  it("names the city of a date that comes twice, and says the second time", () => {
    for (const spread of [false, true]) {
      const html = renderToStaticMarkup(
        <PlanItinerary
          view={over}
          chosen={{}}
          focusSlotId={null}
          readOnly={false}
          spread={spread}
          {...handlers}
        />,
      );
      const headings = [...html.matchAll(/<h3.*?<\/h3>/g)].map(([h]) =>
        words(h).trim(),
      );
      const ordinary = spread ? ", Auckland" : "";
      expect(headings).toEqual([
        `Day 1 Monday 1 March${ordinary}`,
        "Day 2 Tuesday 2 March, Auckland",
        "Day 3 Wednesday 3 March, Auckland",
        "Day 4 Tuesday 2 March, Honolulu second Tuesday",
        "Day 5 Wednesday 3 March, Honolulu second Wednesday",
        `Day 6 Thursday 4 March${spread ? ", Honolulu" : ""}`,
      ]);
      expect(html).toContain('aria-label="Day 2, Tue 2 Mar 2027, Auckland"');
      expect(html).toContain('aria-label="Day 4, Tue 2 Mar 2027, Honolulu"');
      expect(html).toContain('aria-label="Day 6, Thu 4 Mar 2027"');
    }
  });

  it("tells the two days of one date apart in the move menu", () => {
    expect(slotOptions(over).map(({ label }) => label)).toEqual([
      "Day 1, 12:30 Lunch",
      "Day 2, Auckland, 12:30 Lunch",
      "Day 5, Honolulu, 12:30 Lunch",
      "Day 6, 12:30 Lunch",
    ]);
  });

  it("opens the repeated day when its slot is being chosen", () => {
    expect(currentDay(over, "d3-rlunch")).toBe(5);
  });

  it("shows only a small clock when it lands on the same date at an earlier time", () => {
    const html = render(false, flight("2027-07-10", "18:00", "06:30", null));
    expect(html).toContain('data-qa="earlier-clock"');
    expect(html).toContain("Lands 06:30, earlier on the clock than it left.");
    expect(html).not.toContain('data-qa="back-a-day"');
  });

  it("shows no cue for an ordinary ticket", () => {
    for (const html of [
      render(false, flight("2027-07-10", "10:00", "13:30", null)),
      render(false, flight("2027-07-10", "20:00", "06:00", "2027-07-11")),
    ]) {
      expect(html).not.toContain('data-qa="back-a-day"');
      expect(html).not.toContain('data-qa="earlier-clock"');
    }
  });
});

describe("a leg shows both ways on one line (TB-ITN-27)", () => {
  const withLeg = (travelIn: PlanView["days"][number]["entries"][number]) =>
    render(false, {
      ...view,
      unplaced: [],
      days: [{ ...view.days[0], entries: [travelIn] }],
    });
  const place = (
    travelIn: Extract<
      PlanView["days"][number]["entries"][number],
      { type: "place" }
    >["travelIn"],
  ) =>
    withLeg({
      type: "place",
      slotId: "d1-afternoon-2",
      kind: "afternoon-2",
      cityKey: "tokyo|japan",
      placeId: "p1",
      start: "16:00",
      minutes: 120,
      minutesEstimated: true,
      travelIn,
      flags: [],
      city: "Tokyo",
    });
  const directions =
    "https://www.google.com/maps/dir/?api=1&origin=35.1%2C139.1&destination=35.2%2C139.2&travelmode=transit";

  it("gives the traveller's means, the walk, and a directions link in one paragraph", () => {
    const html = place({
      means: "transit",
      minutes: 10,
      walk: { metres: 650, minutes: 9 },
      directions,
    });
    const line = html.match(
      /<p[^>]*>about 10 min by public transport.*?<\/p>/,
    )![0];
    expect(line.replace(/<[^>]+>/g, "")).toBe(
      "about 10 min by public transport, or 650 m, about 9 min on foot, Directions",
    );
    expect(line).toContain(`href="${directions.replaceAll("&", "&amp;")}"`);
    expect(line).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("badge");
  });

  it("leaves the walk off when the hop is too far, or when the means is walking", () => {
    expect(place({ means: "transit", minutes: 21, directions })).toContain(
      "about 21 min by public transport, ",
    );
    expect(place({ means: "transit", minutes: 21, directions })).not.toContain(
      "on foot",
    );
    const walked = place({ means: "walk", minutes: 9, directions });
    expect(walked).toContain("about 9 min on foot");
    expect(walked).not.toContain(", or ");
    expect(place({ means: "drive", minutes: 6 })).toContain(
      "about 6 min by car",
    );
    expect(place({ means: "drive", minutes: 6 })).not.toContain("Directions");
  });
});
