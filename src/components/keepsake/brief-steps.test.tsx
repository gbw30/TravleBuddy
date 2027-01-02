import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { tasteInUse } from "@/features/memory";
import type { ProfileEntry } from "@/features/memory/contracts";
import type { TripDetail, TripFacts } from "@/features/trips/contracts";
import { briefOf } from "@/use-cases/brief";
import { step1Problems } from "@/use-cases/brief-view";

import { BriefSteps, datesToCorrect } from "./brief-steps";
import {
  problemField,
  WhenFields,
  WhereFields,
  WhoFields,
} from "./facts-fields";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const facts: TripFacts = {
  cities: [
    {
      city: {
        name: "Tokyo",
        region: null,
        country: "Japan",
        latitude: 35.6,
        longitude: 139.7,
        timeZone: "Asia/Tokyo",
      },
      nights: 4,
    },
  ],
  startDate: "2027-05-10",
  endDate: "2027-05-14",
  lengthNights: null,
  timeOfYear: null,
  datesFirmness: null,
  adults: 2,
  children: 0,
  budgetAmount: null,
  budgetCurrency: null,
  budgetBasis: null,
  budgetFirmness: null,
  purpose: "Birdwatching",
};
const personal: ProfileEntry[] = [
  {
    topic: "pace",
    value: "relaxed",
    sureness: "think",
    source: { type: "trip", tripId: "t0", tripTitle: "Lisbon, April 2027" },
  },
  {
    topic: "allergies",
    value: "shellfish",
    sureness: "always",
    source: { type: "told" },
  },
];
const brief = briefOf(
  {
    id: "trip-1",
    revision: 3,
    title: "Tokyo in May",
    archived: false,
    facts,
    commitments: [],
    clashes: [],
  } as unknown as TripDetail,
  tasteInUse(personal, {
    interests: { values: ["views"], source: "told" },
  }),
  personal,
  "Markets and views. Not too many temples. Allergic to peanuts",
);
const at = (step: number, view = brief) =>
  renderToStaticMarkup(<BriefSteps initial={view} startAt={step} />);
const pressed = (html: string) =>
  [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map(
    (match) => match[1],
  );

describe("the trip brief on screen", () => {
  it("offers the conversation instead, on every step", () => {
    for (const step of [0, 2, 4]) {
      expect(at(step), `step ${step + 1}`).toContain("Talk it through instead");
    }
  });

  it("names the step it is on, out of five, its name for screen readers only", () => {
    expect(at(0)).toContain(
      'Step 1 of 5, Tokyo in May<span class="sr-only">: Where and when</span>',
    );
    expect(at(4)).toContain('<span class="sr-only">: Review</span>');
  });

  it("puts one headline on each step and says the intro once", () => {
    for (const step of [0, 1, 2, 3, 4]) {
      const html = at(step);
      expect(html.match(/<h1/g), `step ${step + 1}`).toHaveLength(1);
      // A button, not a link: it saves before it leaves.
      expect(html).toContain("Back to the trip</button>");
      expect(html.includes("Only the first step is needed")).toBe(step === 0);
    }
  });

  it("highlights no word of a headline, and shows progress once, in one row", () => {
    for (const step of [0, 1, 2, 3, 4]) {
      const html = at(step);
      expect(html, `step ${step + 1}`).not.toContain("<em>");
      expect(html.match(/Step \d of 5/g), `step ${step + 1}`).toHaveLength(1);
      // A trip with its own name says it here; the default title is no name.
      expect(html).toContain(", Tokyo in May<span");
      // A trip with the default title is named after its cities.
      const unnamed = at(step, { ...brief, title: "New trip" });
      expect(unnamed).not.toContain("New trip");
      expect(unnamed).toContain(", Trip to Tokyo<span");
    }
  });

  it("ends each step with one main action, the papers before the form", () => {
    for (const [step, action] of [
      [0, "Next"],
      [3, "Next"],
      [4, "Build my trip"],
    ] as const) {
      const html = at(step);
      const order = [
        "<h1",
        'data-qa="trip-papers"',
        `>${action}</button>`,
        ">Talk it through instead</button>",
        "Photo: ",
      ].map((part) => html.indexOf(part));
      expect(order, `step ${step + 1}`).toEqual(
        [...order].sort((a, b) => a - b),
      );
      expect(order[0]).toBeGreaterThan(-1);
    }
  });

  it("asks every question of step 4 once, in its order, on three sheets", () => {
    const html = at(3);
    const asked = [...html.matchAll(/<legend[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(asked).toEqual(brief.style.map((answer) => answer.asks));
    expect(html.match(/rounded-paper/g)).toHaveLength(3);
  });

  it("asks where, when and who in step 1, filled in from the trip", () => {
    const html = at(0);
    for (const asks of [
      "Where are you going?",
      "When?",
      "Who is travelling?",
    ]) {
      expect(html, asks).toContain(asks);
    }
    expect(html).toContain("Tokyo");
    expect(html).toContain('value="2027-05-10"');
    expect(html).toContain(">Next<");
    expect(html).not.toContain(">Back<");
  });

  it("lays an answered question on paper and an open one in dashes", () => {
    const answered = /rounded-paper [^"]*border-transparent/g;
    const open = /rounded-paper border-\[1\.5px\] border-dashed/g;
    expect(at(0).match(answered)).toHaveLength(3);
    expect(at(0).match(open)).toBeNull();
    // Step 3 has nothing said about the budget or how firm the dates are.
    expect(at(2).match(answered)).toHaveLength(1);
    expect(at(2).match(open)).toHaveLength(2);
  });

  it("asks for nights and order only where there is something to enter", () => {
    const where = (cities: TripFacts["cities"]) =>
      renderToStaticMarkup(
        <WhereFields facts={{ ...facts, cities }} set={() => {}} />,
      );
    const one = where(facts.cities);
    expect(one).toContain("Japan, 4 nights");
    expect(one).not.toContain('data-field="nights-0"');
    expect(one).not.toContain("Earlier");
    const two = where([...facts.cities, ...facts.cities]);
    expect(two).toContain('data-field="nights-1"');
    // A button that moves a city says which one, in words that read cleanly.
    expect(two).toContain('aria-label="Earlier: move Tokyo"');
    expect(two).not.toContain('sr-only">:');
    expect(two).not.toContain("4 nights");
  });

  it("says nothing is wrong with an untouched step, even an empty one", () => {
    const empty = briefOf(
      {
        id: "trip-2",
        revision: 0,
        title: "New trip",
        archived: false,
        facts: {
          ...facts,
          cities: [],
          startDate: null,
          endDate: null,
          adults: null,
        },
        commitments: [],
        clashes: [],
      } as unknown as TripDetail,
      {},
      [],
    );
    expect(at(0, empty)).not.toContain("Add at least one city.");
  });

  it("lists what is already decided in step 2", () => {
    const html = at(1);
    expect(html).toContain("I plan around these and never");
    expect(html).toContain('data-qa="commitments"');
  });

  it("offers the purposes as chips in step 3, with one given in the traveller's own words", () => {
    const html = at(2);
    expect(pressed(html)).toEqual(["Birdwatching"]);
    expect(html).toContain(">Honeymoon<");
    expect(html).toContain("The budget can stretch");
    expect(html).toContain("The dates can move");
  });

  it("fills in the remembered daily budget in step 3, and says where it comes from", () => {
    const remembered = {
      ...brief,
      rememberedBudget: {
        amount: 90,
        currency: "EUR" as const,
        source: "you told me",
      },
    };
    const html = at(2, remembered);
    expect(html).toContain('value="90"');
    expect(html).toContain(
      "What I remember (you told me). Change it here and only this trip changes.",
    );
    // Without a memory the note says what an empty budget means.
    expect(at(2)).toContain(
      "Leave it empty and I will leave costs for you to judge.",
    );
  });

  it("fills in the style from memory and says where each answer comes from", () => {
    const html = at(3);
    expect(pressed(html)).toEqual(["Relaxed", "Views"]);
    expect(html).toContain(
      "What I remember (from your trip “Lisbon, April 2027”).",
    );
    expect(html).toContain("For this trip.");
    expect(html).toContain(
      "If you leave this: I will mix lively and quiet places.",
    );
    expect(html).toContain("Allergies I respect: shellfish.");
  });

  it("shows the whole brief in sentences in step 5, each part with a way to edit it", () => {
    const html = at(4);
    // Where and when is the tag; what is decided, the tickets beside it.
    expect(html).toContain("10–14 May 2027, 4 nights");
    expect(html).toContain("The trip is for: Birdwatching.");
    expect(html.match(/>Edit</g)).toHaveLength(4);
    expect(html).toContain('Edit<span class="sr-only"> Where and when</span>');
    expect(html).toContain('Edit<span class="sr-only"> Already decided</span>');
    expect(html).toContain('Edit<span class="sr-only"> Your style</span>');
    expect(html).toContain(">Build my trip<");
  });

  it("shows how the “anything else” box was understood, and what awaits a yes", () => {
    const html = at(4);
    expect(html).toContain("Markets and views. Not too many temples.");
    expect(html).toContain("Interests: Markets and shopping");
    expect(html).toContain("Use this");
    expect(html).toContain("In use for this trip");
    expect(html).toContain("“Not too many temples”");
    expect(html).toContain("it belongs on your profile: peanuts.");
  });
});

describe("the field a problem of step 1 leads to", () => {
  const stay = (name: string, nights: number | null) => ({
    city: { ...facts.cities[0].city, name },
    nights,
  });
  const leadsTo = (change: Partial<TripFacts>) => {
    const draft = { ...facts, ...change };
    return step1Problems(draft).map((problem) =>
      problemField(problem.field, draft),
    );
  };

  it("is the city without nights, not the first city", () => {
    expect(
      leadsTo({ cities: [stay("Rome", 3), stay("Florence", null)] }),
    ).toEqual(["nights-1"]);
  });

  it("is the last day when only that is missing, or comes too early", () => {
    expect(leadsTo({ cities: [stay("Rome", null)], endDate: null })).toEqual([
      "last-day",
    ]);
    expect(leadsTo({ endDate: "2027-05-01" })).toEqual(["last-day"]);
  });

  it("is the other half of a rough time, or the first day with neither", () => {
    const noDates = { startDate: null, endDate: null };
    expect(leadsTo({ ...noDates, lengthNights: 7 })).toEqual(["month"]);
    expect(leadsTo({ ...noDates, timeOfYear: 6 })).toEqual(["length"]);
    expect(leadsTo(noDates)).toEqual(["first-day"]);
  });

  it("is the city search and the adults when those are empty", () => {
    expect(leadsTo({ cities: [], adults: null })).toEqual(["city", "adults"]);
  });

  it("has the message as its description, and no other field does", () => {
    const draft = {
      ...facts,
      cities: [stay("Rome", 3), stay("Florence", null)],
      endDate: null,
      adults: null,
    };
    const set = () => {};
    for (const [Fields, at] of [
      [WhereFields, "nights-1"],
      [WhereFields, "city"],
      [WhenFields, "last-day"],
      [WhenFields, "month"],
      [WhenFields, "length"],
      [WhoFields, "adults"],
    ] as const) {
      const html = renderToStaticMarkup(
        <Fields facts={draft} set={set} problem={{ text: "Say this.", at }} />,
      );
      const described = html.match(/<[^>]*aria-describedby[^>]*>/g) ?? [];
      expect(described, at).toHaveLength(1);
      expect(described[0]).toContain(`data-field="${at}"`);
      const id = described[0]!.match(/aria-describedby="([^"]+)"/)![1];
      expect(html).toMatch(new RegExp(`<p id="${id}"[^>]*>Say this\\.</p>`));
    }
  });
});

describe("leaving the brief with dates that cannot be saved (TB-QPL-12)", () => {
  it("is kept back at the last day when it is before the first", () => {
    expect(datesToCorrect({ ...facts, endDate: "2027-05-01" })).toBe(
      "last-day",
    );
  });

  it("is not kept back by anything else, also not by a missing date", () => {
    for (const change of [
      {},
      { endDate: facts.startDate },
      { endDate: null },
      { startDate: null },
      { cities: [], adults: null },
    ]) {
      expect(datesToCorrect({ ...facts, ...change })).toBeNull();
    }
  });
});
