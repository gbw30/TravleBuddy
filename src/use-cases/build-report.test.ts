import { describe, expect, it } from "vitest";

import type {
  BuildProgress,
  PlanEntry,
  PlanView,
} from "@/features/itinerary/contracts";
import type { PlaceDto } from "@/features/places/contracts";
import { fillAll } from "@/lib/wording";

import type { BriefAnswer } from "./brief-view";
import { buildReportOf, reportShown } from "./build-report";

const place = (id: string, over: Partial<PlaceDto> = {}): PlaceDto => ({
  id,
  origin: "SAMPLE",
  name: id,
  kind: "sight",
  cityKey: "lisbon|portugal",
  latitude: 38.7,
  longitude: -9.1,
  address: null,
  openingHours: null,
  notable: false,
  serves: [],
  servesNot: [],
  originRef: null,
  tags: {},
  lastEditedAt: null,
  fetchedAt: null,
  hoursDoubt: null,
  ...over,
});
const open = (slotId: string, kind: PlanEntry & { type: "open" }): PlanEntry =>
  ({ ...kind, slotId }) as PlanEntry;
const at = (
  slotId: string,
  placeId: string | null,
  flags: string[] = [],
): PlanEntry => {
  const kind = slotId.split("-").slice(1).join("-");
  return placeId
    ? ({
        type: "place",
        slotId,
        kind,
        cityKey: "lisbon|portugal",
        placeId,
        start: "10:00",
        minutes: 60,
        minutesEstimated: true,
        travelIn: null,
        flags: flags.map((rule) => ({ rule, message: "", fix: null })),
      } as PlanEntry)
    : open(slotId, {
        type: "open",
        kind,
        start: "10:00",
        cityKey: "lisbon|portugal",
      } as never);
};
const view = (days: PlanEntry[][], over: Partial<PlanView> = {}): PlanView => ({
  days: days.map((entries, index) => ({
    day: index + 1,
    date: `2027-04-${12 + index}`,
    city: "Lisbon",
    entries,
    stayNote: null,
    returnNote: null,
  })),
  blockers: [],
  pace: "relaxed",
  provisionalDates: false,
  shelf: [],
  unplaced: [],
  ...over,
});
const places = Object.fromEntries(
  [
    place("Castle"),
    place("Gallery", { kind: "museum" }),
    place("Old Town"),
    place("Corner Noodles", { kind: "restaurant", serves: ["vegetarian"] }),
    place("Garden Table", { kind: "restaurant" }),
    place("Tile Museum", { kind: "museum" }),
  ].map((item) => [item.id, item]),
);
const progress = (over: Partial<BuildProgress> = {}): BuildProgress => ({
  nextDay: 3,
  built: {},
  close: [],
  empty: [],
  unreachable: false,
  ...over,
});
const answer = (
  topic: BriefAnswer["topic"],
  from: BriefAnswer["from"],
  values: string[] = [],
  source: string | null = null,
): BriefAnswer => ({
  topic,
  name: {
    pace: "Pace",
    interests: "Interests",
    food: "Food",
    stay: "Where you stay",
  }[topic as "pace"],
  asks: "",
  several: false,
  choices: values.map((value) => ({
    value,
    label: value[0].toUpperCase() + value.slice(1),
  })),
  values,
  from,
  source,
  assumes: "I will keep a balanced pace.",
});
type Input = Parameters<typeof buildReportOf>[0];
/** What the build put there is the agent's; the rest is the traveller's own, unless a test says otherwise. */
const made = (input: Omit<Input, "who"> & { who?: Input["who"] }) =>
  buildReportOf({
    ...input,
    who: {
      ...Object.fromEntries(
        input.view.days
          .flatMap((day) => day.entries)
          .flatMap((entry) =>
            entry.type === "place"
              ? [
                  [
                    entry.slotId,
                    input.progress.built[entry.slotId] === entry.placeId
                      ? "agent"
                      : "traveller",
                  ],
                ]
              : [],
          ),
      ),
      ...input.who,
    },
  });
const worded = (over: Partial<Input> = {}) =>
  made({
    view: view([
      [
        at("d1-morning", "Castle"),
        at("d1-lunch", "Corner Noodles"),
        at("d1-dinner", null),
      ],
      [at("d2-morning", "Gallery"), at("d2-lunch", "Garden Table")],
    ]),
    places,
    progress: progress({
      built: {
        "d1-morning": "Castle",
        "d1-lunch": "Corner Noodles",
        "d2-morning": "Gallery",
        "d2-lunch": "Garden Table",
      },
    }),
    style: [],
    dietaryRules: [],
    allergies: [],
    cities: ["Lisbon"],
    decided: 0,
    ...over,
  });
const report = (over: Partial<Input> = {}) => worded(over).report;

describe("the report of a build", () => {
  it("has a record of sentences for each line, in the order the report reads", () => {
    const { report: made, sentences } = worded({
      view: view([[at("d1-morning", "Castle", ["hours-unknown"])]], {
        provisionalDates: true,
      }),
      style: [answer("pace", "profile", ["relaxed"], "from your trip")],
      progress: progress({
        built: { "d1-morning": "Castle" },
        close: ["d1-morning"],
      }),
    });
    const lines = [
      ...made.built,
      ...made.assumed.map((item) => item.line),
      ...made.unfitted.map((item) => item.line),
      ...made.unsure.map((item) => item.line),
    ];
    expect(lines.length).toBeGreaterThan(4);
    expect(sentences.map((item) => fillAll(item))).toEqual(lines);
    expect(sentences.flat().every((item) => item.template.length > 0)).toBe(
      true,
    );
    expect(
      sentences.flat().flatMap((item) => item.facts).length,
    ).toBeGreaterThan(0);
  });

  it("maps every kind of line back to its sentences in the order said, and refuses texts of another count", () => {
    const slots = ["d1-morning", "d1-lunch", "d2-morning", "d2-lunch"];
    const { report: made, sentences } = worded({
      view: view(
        [
          [
            at("d1-morning", "Castle", ["hours-unknown"]),
            at("d1-lunch", "Corner Noodles"),
            at("d1-afternoon", null),
            at("d1-dinner", null),
          ],
          [
            at("d2-morning", "Gallery"),
            at("d2-lunch", "Garden Table"),
            at("d2-afternoon", null),
            at("d2-dinner", null),
            at("d2-evening", "Old Town"),
          ],
        ],
        {
          provisionalDates: true,
          shelf: [
            { placeId: "Tile Museum", reason: "Swapped out of day 1." },
            { placeId: "Gallery", reason: null },
          ],
        },
      ),
      style: [answer("pace", "profile", ["relaxed"], "from your trip")],
      dietaryRules: ["vegetarian"],
      decided: 2,
      progress: progress({
        built: {
          "d1-morning": "Castle",
          "d1-lunch": "Corner Noodles",
          "d2-morning": "Gallery",
          "d2-lunch": "Garden Table",
        },
        close: slots,
        empty: ["d1-afternoon", "d1-dinner", "d2-afternoon", "d2-dinner"],
        unreachable: true,
      }),
    });
    const lines = [
      ...made.built,
      ...made.assumed.map((item) => item.line),
      ...made.unfitted.map((item) => item.line),
      ...made.unsure.map((item) => item.line),
    ];
    // Every kind: built, own, assumed, shelf, open and its rest, close and
    // its rest, diet, hours and unreachable.
    expect(lines).toHaveLength(18);
    expect(sentences.map((item) => fillAll(item))).toEqual(lines);
    const shown = lines.map((line, i) => `${i}: ${line}`);
    const back = reportShown(made, shown);
    expect([
      ...back.built,
      ...back.assumed.map((item) => item.line),
      ...back.unfitted.map((item) => item.line),
      ...back.unsure.map((item) => item.line),
    ]).toEqual(shown);
    expect(back.unsure.map((item) => item.slotId)).toEqual(
      made.unsure.map((item) => item.slotId),
    );
    expect(() => reportShown(made, shown.slice(1))).toThrow(/18 lines/);
  });

  it("keeps every caution, doubt and assumption as fixed text, and leaves what it did free", () => {
    const { sentences } = worded({
      view: view(
        [
          [at("d1-morning", "Castle", ["hours-unknown"])],
          [at("d2-lunch", "Garden Table")],
        ],
        { provisionalDates: true },
      ),
      style: [answer("pace", "profile", ["relaxed"], "from your trip")],
      dietaryRules: ["vegetarian"],
      progress: progress({
        built: { "d1-morning": "Castle", "d2-lunch": "Garden Table" },
        close: ["d1-morning"],
        unreachable: true,
      }),
    });
    const fixed = (template: string) =>
      sentences.flat().filter((item) => item.template === template);
    for (const template of [
      "hours-unknown",
      "check-first",
      "diet-unconfirmed",
      "places-unreachable",
      "assumed-start",
      "style-pace-from",
      "close-for-slot",
    ]) {
      expect(fixed(template).length, template).toBeGreaterThan(0);
      expect(fixed(template).every((item) => item.fixed === true)).toBe(true);
    }
    for (const template of ["built-days", "built-both", "close-chose"]) {
      expect(fixed(template).length, template).toBeGreaterThan(0);
      expect(fixed(template).some((item) => item.fixed)).toBe(false);
    }
  });

  it("keeps the admissions of a limit as fixed text", () => {
    const empty = worded({
      view: view([
        [at("d1-morning", null), at("d1-lunch", null)],
        [at("d2-morning", null), at("d2-lunch", null)],
        [at("d3-morning", null), at("d3-lunch", null)],
        [at("d4-morning", null), at("d4-lunch", null)],
      ]),
      progress: progress({
        empty: [
          "d1-morning",
          "d1-lunch",
          "d2-morning",
          "d2-lunch",
          "d3-morning",
        ],
      }),
    }).sentences.flat();
    for (const template of [
      "built-nothing",
      "open-nothing-fits",
      "open-more",
    ]) {
      const found = empty.filter((item) => item.template === template);
      expect(found.length, template).toBeGreaterThan(0);
      expect(found.every((item) => item.fixed === true)).toBe(true);
    }
  });

  it("says what was built in two sentences", () => {
    expect(report().built).toEqual([
      "2 days in Lisbon.",
      "I chose 4 places: 2 to see and 2 to eat at.",
    ]);
    expect(report({ cities: ["Lisbon", "Porto"], decided: 1 }).built[0]).toBe(
      "2 days in Lisbon and Porto, planned around 1 thing already decided.",
    );
  });

  it("counts only what the build chose and the traveller left in place", () => {
    const swapped = report({
      view: view([
        // The traveller swapped the morning and chose a dinner themselves.
        [
          at("d1-morning", "Tile Museum"),
          at("d1-lunch", "Corner Noodles"),
          at("d1-dinner", "Garden Table"),
        ],
        [at("d2-morning", "Gallery"), at("d2-lunch", null)],
      ]),
    });
    expect(swapped.built.slice(1)).toEqual([
      "I chose 2 places: 1 to see and 1 to eat at.",
      "2 places you chose yourself stayed where they were.",
    ]);
    expect(report({ progress: progress() }).built[1]).toBe(
      "I have not placed anything yet.",
    );
  });

  it("says who chose each of the other places, and never that the traveller chose one they did not", () => {
    const days = view([
      [at("d1-morning", "Castle"), at("d1-lunch", "Corner Noodles")],
      [at("d2-morning", "Gallery"), at("d2-lunch", "Garden Table")],
    ]);
    const { report: mixed, sentences } = worded({
      view: days,
      progress: progress({ built: { "d1-morning": "Castle" } }),
      who: {
        "d1-lunch": "suggested",
        "d2-morning": "moved",
        "d2-lunch": "unknown",
      },
    });
    expect(mixed.built.slice(1)).toEqual([
      "I chose 1 place to see.",
      "1 place I suggested and you picked stayed where it was.",
      "You moved 1 place I chose.",
      "1 other place in your plan stayed where it was.",
    ]);
    expect(mixed.built.join(" ")).not.toContain("you chose yourself");
    // Both "I" and "you": kept word for word, so they cannot trade places.
    for (const template of ["built-suggested", "built-moved"])
      expect(
        sentences.flat().find((item) => item.template === template)?.fixed,
      ).toBe(true);
  });

  it("does not call a place moved that also stands where the build put it", () => {
    expect(
      report({
        view: view([
          [at("d1-breakfast", "Corner Noodles")],
          [at("d2-breakfast", "Corner Noodles")],
        ]),
        progress: progress({ built: { "d1-breakfast": "Corner Noodles" } }),
        who: { "d2-breakfast": "moved" },
      }).built.slice(1),
    ).toEqual(["I chose 1 place to eat at."]);
  });

  it("lists what it assumed, each with the step of the brief that changes it", () => {
    const assumed = report({
      view: view([[at("d1-morning", "Castle")]], { provisionalDates: true }),
      style: [
        answer(
          "pace",
          "profile",
          ["relaxed"],
          "from your trip “Porto, May 2027”",
        ),
        answer("interests", "trip", ["museums"]),
        answer("food", "none"),
        // Where to stay does not shape a build, so it is not an assumption of it.
        answer("stay", "default", ["hotel"]),
      ],
    }).assumed;
    expect(assumed).toEqual([
      {
        line: "The trip starts on Mon, 12 Apr 2027, as you gave no dates.",
        step: 1,
      },
      { line: "Pace: relaxed (from your trip “Porto, May 2027”).", step: 4 },
      { line: "Food: I will keep a balanced pace.", step: 4 },
    ]);
    expect(report().assumed).toEqual([]);
  });

  it("says what is on the shelf and why, and which slots nothing fitted", () => {
    const unfitted = report({
      view: view(
        [
          [
            at("d1-morning", "Castle"),
            at("d1-dinner", null),
            at("d1-afternoon", "Old Town"),
          ],
        ],
        {
          shelf: [
            { placeId: "Tile Museum", reason: "Swapped out of day 1." },
            { placeId: "Gallery", reason: null },
          ],
        },
      ),
      // The afternoon was empty after the build; the traveller has since filled it.
      progress: progress({ nextDay: 2, empty: ["d1-dinner", "d1-afternoon"] }),
    }).unfitted;
    expect(unfitted).toEqual([
      {
        line: "Tile Museum is on your shelf. Swapped out of day 1.",
        slotId: null,
      },
      {
        line: "Gallery is on your shelf. You saved it for later.",
        slotId: null,
      },
      { line: "Nothing I know fits dinner on day 1.", slotId: "d1-dinner" },
    ]);
    expect(report().unfitted).toEqual([]);
  });

  it("offers a close choice to the traveller, while the place it chose still stands", () => {
    const unsure = report({
      progress: progress({
        built: {
          "d1-morning": "Castle",
          "d2-morning": "Tile Museum",
          "d2-lunch": "Garden Table",
        },
        // Day 2's morning was close too, but the traveller has changed it since.
        close: ["d1-morning", "d2-morning", "d2-lunch"],
      }),
    }).unsure;
    expect(unsure).toEqual([
      {
        line: "Two places were close for the morning on day 1. I chose Castle.",
        slotId: "d1-morning",
      },
      {
        line: "Two places were close for lunch on day 2. I chose Garden Table.",
        slotId: "d2-lunch",
      },
    ]);
  });

  it("says what to check before leaving ahead of the choices that were close", () => {
    const unsure = report({
      view: view([
        [
          at("d1-morning", "Castle", ["hours-unknown"]),
          at("d1-lunch", "Corner Noodles"),
        ],
      ]),
      progress: progress({
        built: { "d1-morning": "Castle", "d1-lunch": "Corner Noodles" },
        close: ["d1-lunch"],
      }),
    }).unsure.map(({ line }) => line);
    expect(unsure).toEqual([
      "I do not know the opening hours of Castle. Check before you go.",
      "Two places were close for lunch on day 1. I chose Corner Noodles.",
    ]);
  });

  it("words a breakfast like the other meals, and counts it as a place to eat at", () => {
    const withBreakfast = report({
      view: view([
        [at("d1-breakfast", "Corner Noodles"), at("d1-morning", "Castle")],
      ]),
      progress: progress({
        built: { "d1-breakfast": "Corner Noodles", "d1-morning": "Castle" },
        close: ["d1-breakfast"],
      }),
    });
    expect(withBreakfast.unsure[0].line).toBe(
      "Two places were close for breakfast on day 1. I chose Corner Noodles.",
    );
    expect(withBreakfast.built[1]).toBe(
      "I chose 2 places: 1 to see and 1 to eat at.",
    );
  });

  it("counts a place chosen for several slots once", () => {
    const repeated = report({
      view: view([
        [
          at("d1-breakfast", "Corner Noodles"),
          at("d1-morning", "Castle"),
          at("d1-lunch", "Garden Table"),
        ],
        [at("d2-breakfast", "Corner Noodles"), at("d2-lunch", "Garden Table")],
      ]),
      progress: progress({
        built: {
          "d1-breakfast": "Corner Noodles",
          "d1-morning": "Castle",
          "d2-breakfast": "Corner Noodles",
        },
      }),
    });
    expect(repeated.built.slice(1)).toEqual([
      "I chose 2 places: 1 to see and 1 to eat at.",
      "1 place you chose yourself stayed where it was.",
    ]);
  });

  it("spells out three close choices and counts the rest", () => {
    const slots = ["d1-morning", "d1-lunch", "d2-morning", "d2-lunch"];
    const all = made({
      view: view([
        [at("d1-morning", "Castle"), at("d1-lunch", "Corner Noodles")],
        [at("d2-morning", "Gallery"), at("d2-lunch", "Garden Table")],
      ]),
      places,
      progress: progress({
        built: {
          "d1-morning": "Castle",
          "d1-lunch": "Corner Noodles",
          "d2-morning": "Gallery",
          "d2-lunch": "Garden Table",
        },
        close: slots,
      }),
      style: [],
      dietaryRules: [],
      allergies: [],
      cities: ["Lisbon"],
      decided: 0,
    }).report.unsure;
    expect(all).toHaveLength(4);
    expect(all[3]).toEqual({
      line: "1 more choice was close too.",
      slotId: null,
    });
  });

  it("names the places whose hours it does not know, and meals that do not confirm a dietary rule", () => {
    const unsure = report({
      view: view([
        [
          at("d1-morning", "Castle", ["hours-unknown"]),
          at("d1-lunch", "Corner Noodles"),
        ],
        [
          at("d2-morning", "Gallery", ["hours-unknown"]),
          at("d2-lunch", "Garden Table"),
        ],
      ]),
      dietaryRules: ["vegetarian"],
    }).unsure;
    expect(unsure).toEqual([
      {
        line: "Garden Table does not say whether vegetarian food is served. Check before you go.",
        slotId: null,
      },
      {
        line: "I do not know the opening hours of Castle and Gallery. Check before you go.",
        slotId: null,
      },
    ]);
  });

  it("cites the profile entry of a remembered rule, and the trip's answer for one given for this trip", () => {
    const refOfRules = (dietaryEntries: Record<string, string>) =>
      worded({
        view: view([[at("d1-lunch", "Garden Table")]]),
        progress: progress({ built: { "d1-lunch": "Garden Table" } }),
        dietaryRules: ["vegetarian", "halal"],
        dietaryEntries,
      })
        .sentences.flat()
        .flatMap((item) => item.facts)
        .find((fact) => fact.gap === "rules")?.source;
    expect(refOfRules({ vegetarian: "e1" })).toEqual({
      type: "traveller",
      ref: "profile:e1,trip-taste:food",
    });
    expect(refOfRules({})).toEqual({
      type: "traveller",
      ref: "trip-taste:food",
    });
  });

  describe("a flight back over the date line (TB-ITN-26)", () => {
    const lived = (over: Partial<BuildProgress>) => {
      const days: [string, string][] = [
        ["2027-03-01", "Auckland"],
        ["2027-03-02", "Auckland"],
        ["2027-03-03", "Auckland"],
        ["2027-03-02", "Honolulu"],
        ["2027-03-03", "Honolulu"],
        ["2027-03-04", "Honolulu"],
      ];
      const made = view(days.map(() => []));
      return report({
        view: {
          ...made,
          days: made.days.map((day, index) => ({
            ...day,
            date: days[index][0],
            city: days[index][1],
          })),
        },
        cities: ["Auckland", "Honolulu"],
        progress: progress(over),
      });
    };

    it("counts each date once and says which come twice", () => {
      expect(lived({ nextDay: 7 }).built.join(" ")).toContain(
        "4 days in Auckland and Honolulu. 2 March and 3 March come twice.",
      );
      expect(lived({ nextDay: 7 }).building).toBe(false);
    });

    it("ticks the days in the order they are built, with the city of a date that comes twice", () => {
      // Three dates are behind it; 4 March is next, then the two repeated days.
      const { days, building } = lived({ nextDay: 4 });
      expect(building).toBe(true);
      expect(days).toEqual([
        { day: 1, date: "2027-03-01", city: null, state: "built" },
        { day: 2, date: "2027-03-02", city: "Auckland", state: "built" },
        { day: 3, date: "2027-03-03", city: "Auckland", state: "built" },
        { day: 4, date: "2027-03-02", city: "Honolulu", state: "later" },
        { day: 5, date: "2027-03-03", city: "Honolulu", state: "later" },
        { day: 6, date: "2027-03-04", city: null, state: "next" },
      ]);
    });
  });

  describe("a listing that says no, and an allergy (TB-MEM-05)", () => {
    const more = (...items: PlaceDto[]) => ({
      ...places,
      ...Object.fromEntries(items.map((item) => [item.id, item])),
    });
    const grill = place("Grill", {
      origin: "OSM",
      kind: "restaurant",
      servesNot: ["vegetarian"],
    });
    /** The lines of a plan whose every place the build chose. */
    const lines = (over: Partial<Input>) =>
      report({
        ...over,
        who: Object.fromEntries(
          (over.view?.days ?? [])
            .flatMap((day) => day.entries)
            .flatMap((entry) =>
              entry.type === "place" ? [[entry.slotId, "agent" as const]] : [],
            ),
        ),
      }).unsure.map(({ line }) => line);

    it("gives a no its own line, and keeps the other for places that do not say", () => {
      expect(
        lines({
          view: view([
            [at("d1-lunch", "Grill"), at("d1-dinner", "Corner Noodles")],
            [at("d2-lunch", "Garden Table")],
          ]),
          places: more(grill),
          dietaryRules: ["vegetarian"],
        }),
      ).toEqual([
        "The listing of Grill says it has no vegetarian options. Check before you go.",
        "Garden Table does not say whether vegetarian food is served. Check before you go.",
      ]);
    });

    it("has one line for all places, whatever each listing says no to", () => {
      const made = lines({
        view: view([
          [at("d1-lunch", "Grill"), at("d1-dinner", "Steakhouse")],
          [at("d2-lunch", "Canteen"), at("d2-dinner", "Grill")],
        ]),
        places: more(
          grill,
          place("Steakhouse", {
            ...grill,
            id: "Steakhouse",
            name: "Steakhouse",
          }),
          place("Canteen", {
            kind: "restaurant",
            serves: ["vegetarian"],
            servesNot: ["vegan"],
          }),
        ),
        dietaryRules: ["vegetarian", "vegan"],
      });
      expect(made[0]).toBe(
        "The listings of Grill and Steakhouse say they have no vegetarian options. The sample data says Canteen has no vegan options. Check before you go.",
      );
      // No vegetarian food leaves nothing unsaid of vegan food.
      expect(made).toHaveLength(1);
    });

    it("says what a listing leaves unsaid beside its no, also of the traveller's own pick", () => {
      const over = {
        view: view([
          [at("d1-lunch", "Grill"), at("d1-dinner", "Garden Table")],
        ]),
        places: more(grill),
        dietaryRules: ["vegan", "halal"],
      };
      const no =
        "The listing of Grill says it has no vegetarian options. Check before you go.";
      expect(lines(over)).toEqual([
        no,
        "Grill does not say whether halal food is served. Garden Table does not say whether vegan and halal food is served. Check before you go.",
      ]);
      // All picked by the traveller: only a place with a no is taken in.
      expect(
        report({ ...over, progress: progress() }).unsure.map(
          ({ line }) => line,
        ),
      ).toEqual([
        no,
        "Grill does not say whether halal food is served. Check before you go.",
      ]);
    });

    it("counts a café or a bar outside a meal, and no market among the sights", () => {
      const allergy =
        "Place data cannot tell whether a place to eat is safe for your shellfish allergy. Check before you go.";
      const among = (kind: PlaceDto["kind"]) =>
        lines({
          view: view([[at("d1-afternoon", "Stop")]]),
          places: more(place("Stop", { kind, servesNot: ["vegetarian"] })),
          dietaryRules: ["vegetarian"],
          allergies: ["shellfish"],
        });
      for (const kind of ["cafe", "bar"] as const) {
        expect(among(kind), kind).toEqual([
          "The sample data says Stop has no vegetarian options. Check before you go.",
          allergy,
        ]);
      }
      expect(among("market")).toEqual([]);
    });

    it("names the allergies once when there are places to eat", () => {
      const allergies = ["shellfish", "peanut"];
      expect(lines({ allergies })).toEqual([
        "Place data cannot tell whether a place to eat is safe for your shellfish and peanut allergy. Check before you go.",
      ]);
      expect(
        lines({ allergies, view: view([[at("d1-morning", "Castle")]]) }),
      ).toEqual([]);
    });

    it("keeps both as fixed text, and cites the rules and the allergies", () => {
      const made = worded({
        view: view([[at("d1-lunch", "Grill")]]),
        places: more(grill),
        dietaryRules: ["vegetarian"],
        dietaryEntries: { vegetarian: "e1" },
        allergies: ["shellfish"],
        allergyEntries: { shellfish: "e2" },
      }).sentences.flat();
      for (const [template, gap, ref] of [
        ["diet-says-no", "rules", "profile:e1"],
        ["allergy-unknown", "allergy", "profile:e2"],
      ]) {
        const found = made.find((item) => item.template === template);
        expect(found?.fixed, template).toBe(true);
        expect(found?.facts.find((fact) => fact.gap === gap)?.source).toEqual({
          type: "traveller",
          ref,
        });
      }
    });
  });

  it("says when it could not look up new places", () => {
    expect(
      report({ progress: progress({ unreachable: true }) }).unsure,
    ).toEqual([
      {
        line: "I could not look up new places for part of this, so I used the places I already knew.",
        slotId: null,
      },
    ]);
  });

  it("shows how far a build is while it runs", () => {
    const running = report({ progress: progress({ nextDay: 2 }) });
    expect(running.building).toBe(true);
    expect(running.days).toEqual([
      { day: 1, date: "2027-04-12", city: null, state: "built" },
      { day: 2, date: "2027-04-13", city: null, state: "next" },
    ]);
    expect(report().building).toBe(false);
  });
});
