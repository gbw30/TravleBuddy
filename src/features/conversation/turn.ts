import {
  computed,
  fillAll,
  fixedSentence,
  fromTraveller,
  sentence,
  type Fact,
  type Sentence,
} from "@/lib/wording";
import {
  extraNightWords,
  nightsOf,
  nightsUnbooked,
  nightsToSave,
  type PlanDay,
} from "@/features/itinerary/contracts";
import { cityLabel, type City } from "@/features/places/contracts";
import {
  commitmentInputSchema,
  tripFactsSchema,
  type CommitmentInput,
  type TripDetail,
  type TripFacts,
  type TripFactsInput,
} from "@/features/trips/contracts";

import {
  shareNights,
  type FactTopic,
  type Intent,
  type Question,
  type TasteTopic,
  type TripAnswer,
} from "./contracts";
import { PREVIOUS } from "./conversation-store";
import { readAnswerByRule } from "./read-answer";
import {
  allowedValues,
  QUESTIONS,
  TASTE_DEFAULTS,
  type Readiness,
  type ScriptState,
} from "./script";

// What a turn of the conversation leads to. Pure: it decides the one change
// to make and what the agent says back; the use case makes the change through
// the same service functions the forms use (TB-AGT-14, TB-TRU-03).

type Trip = Pick<TripDetail, "facts" | "commitments">;

export type Change =
  | { type: "facts"; facts: TripFactsInput }
  | { type: "taste"; topic: TasteTopic; answer: TripAnswer }
  | { type: "skip_fact"; topic: FactTopic }
  | { type: "commitment"; commitment: CommitmentInput }
  | { type: "go_to"; slotId: string }
  /** The answer to "is this trip different?". `because` is null for an ordinary trip. */
  | { type: "difference"; because: string | null }
  /** Yes to an offer: these go into the personal profile (TB-MEM-07). */
  | { type: "remember"; texts: string[]; hard: boolean }
  | null;

export type Decision = {
  change: Change;
  /** What the agent says back: the filled sentences. */
  says: string;
  /** The named templates `says` is made of, with the facts in their gaps. */
  sentences: Sentence[];
  /**
   * Something worth remembering for every trip. The agent asks, and it is
   * saved only when the traveller says yes (TB-MEM-07).
   */
  offer?: { texts: string[]; hard: boolean };
};

export type DecideInput = {
  intent: Intent;
  waiting: Question | null;
  trip: Trip;
  /**
   * The cities a facts intent names, looked up in order: null for one that
   * was not found, "unavailable" when the lookup could not be reached.
   */
  cities: (City | null)[] | "unavailable";
  /** The plan's days, for "let's do day 4". */
  days: PlanDay[];
  /** The AI model is not reading this turn. */
  limited: boolean;
  /** The dietary rules the personal profile already holds. */
  knownRules?: string[];
};

/** A value the traveller gave in the message this turn answers. */
const told = (gap: string, value: string): Fact =>
  fromTraveller(gap, value, PREVIOUS);
/** An answer saved to the trip's taste. */
const tasteOf = (gap: string, value: string, topic: string): Fact =>
  fromTraveller(gap, value, `trip-taste:${topic}`);
const reply = (...sentences: Sentence[]) => ({
  says: fillAll(sentences),
  sentences,
});
// Refusals, questions, instructions that name a label and the traveller's own
// words are never reworded: they are fixed sentences. Acknowledgements are free.
/** A sentence with no fact in it, shown word for word. */
const fixed = (template: string, text: string) => fixedSentence(template, text);
const problem = (template: string, text: string, why: string, issue: string) =>
  fixedSentence(template, text, [
    computed("reason", why, "validation", { issue }),
  ]);

const list = (items: string[]) =>
  items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
const month = (number: number) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, number - 1, 1)),
  );
const nextDay = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);

/** The labels of a question's choices, for showing what was tapped. */
export function labelsOf(question: Question, values: string[]): string[] {
  return values.map(
    (value) =>
      question.choices.find((choice) => choice.value === value)?.label ?? value,
  );
}

/** What tapped choices mean. Only the question's own choices count. */
export function intentOfTap(question: Question, values: string[]): Intent {
  if (question.stage === "facts") {
    // The nights slip sends one value per city: "4 in Lisbon", "2 in Porto".
    return readAnswerByRule(
      question,
      question.topic === "nights" ? values.join(", ") : values[0],
    );
  }
  const topic = question.topic as TasteTopic;
  const kept = [...new Set(values)].filter((value) =>
    allowedValues(topic).includes(value),
  );
  if (kept.length === 0) return { type: "none" };
  return {
    type: "taste",
    topic,
    values: question.form === "pick_several" ? kept : kept.slice(0, 1),
  };
}

/**
 * Nights of the trip with no booked stay, or null when that cannot be told
 * (PRD 7.5: where to stay comes right after fixed commitments).
 */
export function nightsWithoutStay(trip: Trip): number | null {
  const { startDate, endDate } = trip.facts;
  const stays = trip.commitments.filter((item) => item.kind === "STAY");
  if (!startDate || !endDate) {
    return stays.length === 0
      ? nightsOf(trip.facts, trip.commitments).total
      : null;
  }
  // A date lived twice has a night in each city.
  const twice = nightsUnbooked(trip.facts, trip.commitments);
  if (twice !== null) return twice;
  const booked = new Set<string>();
  for (const stay of stays) {
    if (!stay.date || !stay.endDate) continue;
    for (let night = stay.date; night < stay.endDate; night = nextDay(night)) {
      booked.add(night);
    }
  }
  let open = 0;
  for (let night = startDate; night < endDate; night = nextDay(night)) {
    if (!booked.has(night)) open += 1;
  }
  return open;
}

/** Why there is a night more than between the dates, wherever the nights are said. */
function dateLineNote({ facts, commitments }: Trip): Sentence[] {
  const words = extraNightWords(nightsOf(facts, commitments));
  return words
    ? [
        fixedSentence("nights-date-line", "{why} {more}", [
          computed("why", words.why, "nights-slept"),
          computed("more", words.more, "nights-slept"),
        ]),
      ]
    : [];
}

function stayNote(trip: Trip): Sentence[] {
  const open = nightsWithoutStay(trip);
  if (open === null) return [];
  return open === 0
    ? [sentence("stay-all-booked", "Every night has a booked stay.")]
    : [
        fixedSentence("stay-nights-open", "{nights} no booked stay yet.", [
          computed(
            "nights",
            count(open, "night has", "nights have"),
            "nights-without-stay",
            { open },
          ),
        ]),
        ...dateLineNote(trip),
        fixed(
          "stay-add",
          "Add a stay under Already decided when you book one.",
        ),
      ];
}

const nothing = (...sentences: Sentence[]): Decision => ({
  change: null,
  ...reply(...sentences),
});

function skip(waiting: Question | null): Decision {
  if (!waiting) {
    return nothing(
      fixed("skip-none", "There is no question waiting just now."),
    );
  }
  // The question's own words for a skip are fixed text.
  const skipped = fixed(`skip-${waiting.topic}`, waiting.skipSays);
  if (waiting.stage === "facts") {
    return {
      change: { type: "skip_fact", topic: waiting.topic as FactTopic },
      ...reply(skipped),
    };
  }
  const topic = waiting.topic as TasteTopic;
  // A skipped question the profile can answer goes by what is remembered
  // (TB-AGT-02). It is kept as a default: skipping is not saying it again.
  if (waiting.remembered?.length) {
    return {
      change: {
        type: "taste",
        topic,
        answer: { values: waiting.remembered, source: "default" },
      },
      ...reply(
        sentence(
          "skip-remembered",
          "I will go with what I remember: {answers}.",
          [
            tasteOf(
              "answers",
              list(
                labelsOf(QUESTIONS[topic], waiting.remembered),
              ).toLowerCase(),
              topic,
            ),
          ],
        ),
      ),
    };
  }
  return {
    change: {
      type: "taste",
      topic,
      answer: { values: TASTE_DEFAULTS[topic], source: "default" },
    },
    ...reply(skipped),
  };
}

/**
 * A skipped nights question shares the trip's nights evenly, the earlier
 * cities taking any extra, and keeps nights a city already has (2B).
 */
function skipNights(trip: Trip): Decision {
  const { cities } = trip.facts;
  const nights = nightsOf(trip.facts, trip.commitments);
  const { total } = nights;
  // A flight back over the date line says itself which nights come before it.
  const flown = nights.twice.length > 0;
  const split = flown
    ? (nights.saved as number[])
    : total === null
      ? null
      : shareNights(
          cities.map((stay) => stay.nights),
          total,
        );
  const checked =
    split &&
    tripFactsSchema.safeParse({
      cities: cities.map((stay, index) => ({ ...stay, nights: split[index] })),
    });
  // Nothing is split when it cannot be (a city would pass 90 nights): the
  // question is set aside and the agent says so, not that it split them.
  if (!split || !checked?.success) {
    return {
      change: { type: "skip_fact", topic: "nights" },
      ...reply(
        fixed(
          "skip-nights-unsplit",
          "I could not split the nights between the cities, so I left them unset. Set them under the facts.",
        ),
      ),
    };
  }
  const set = cities.filter((stay) => stay.nights !== null);
  const how = flown
    ? "ticket"
    : set.length === 0
      ? "even"
      : cities.every(
            (stay, index) =>
              stay.nights === null || stay.nights === split[index],
          )
        ? "kept"
        : "afresh";
  const says = {
    ticket:
      "I shared the nights by your ticket: {split}. Change it under the facts.",
    even: "I split the nights evenly: {split}. Change it under the facts.",
    kept: "I kept the nights you set and split the rest evenly: {split}. Change it under the facts.",
    afresh:
      "The nights you set did not fit the trip, so I split them all evenly: {split}. Change it under the facts.",
  }[how];
  const after = {
    ...trip,
    facts: { ...trip.facts, ...checked.data } as TripFacts,
  };
  const slept = nightsOf(after.facts, trip.commitments).cities;
  return {
    change: { type: "facts", facts: checked.data },
    ...reply(
      // Names the facts label, so it is never reworded.
      fixedSentence(
        how === "even" ? "skip-nights" : `skip-nights-${how}`,
        says,
        [
          computed(
            "split",
            list(
              cities.map(
                (stay, index) => `${slept[index]} in ${stay.city.name}`,
              ),
            ),
            "nights-split",
            { total: total! },
          ),
        ],
      ),
      ...dateLineNote(after),
    ),
  };
}

const isCities = (
  nights: TripFacts["cities"] | Sentence[],
): nights is TripFacts["cities"] => "city" in nights[0];

/**
 * The nights told for each city, set on the trip's cities in order, or what
 * is wrong with them. A city named twice takes its numbers in order.
 */
function matched(given: { city: string; nights: number }[], facts: TripFacts) {
  const left = [...given];
  const cities = facts.cities.map(({ city }) => {
    const at = left.findIndex(
      (item) => item.city.toLowerCase() === city.name.toLowerCase(),
    );
    return { city, nights: at < 0 ? null : left.splice(at, 1)[0].nights };
  });
  return { cities, left };
}

function nightsFor(
  given: { city: string; nights: number }[],
  facts: TripFacts,
  commitments: Trip["commitments"],
): TripFacts["cities"] | Sentence[] {
  const { cities, left } = matched(given, facts);
  const missing = cities.filter((stay) => stay.nights === null);
  if (missing.length > 0) {
    return [
      fixedSentence(
        "nights-missing",
        "I need the nights in {names} as well. Please give a number for every city.",
        [
          computed(
            "names",
            list(missing.map(({ city }) => city.name)),
            "nights-missing",
            { count: missing.length },
          ),
        ],
      ),
    ];
  }
  if (left.length > 0) {
    return [
      fixedSentence(
        "nights-unknown-city",
        "I could not match {names} to a city of this trip. Please give the nights again.",
        [told("names", list(left.map((item) => item.city)))],
      ),
    ];
  }
  if (cities.some((stay) => stay.nights! < 1)) {
    return [
      fixed(
        "nights-at-least-one",
        "Every city needs at least one night. Please give them again.",
      ),
    ];
  }
  const { total } = nightsOf(facts, commitments);
  const sum = cities.reduce((all, stay) => all + stay.nights!, 0);
  const shared = nightsToSave(
    facts,
    commitments,
    cities.map((stay) => stay.nights!),
  );
  if (!shared) {
    return [
      fixedSentence(
        "nights-total",
        "Those add up to {sum}, but the trip has {total}. Please give them again.",
        [
          told("sum", count(sum, "night")),
          computed("total", count(total!, "night"), "trip-nights", {
            total: total!,
          }),
        ],
      ),
      ...dateLineNote({ facts, commitments }),
    ];
  }
  return cities.map((stay, at) => ({ ...stay, nights: shared[at] }));
}

/** The facts as saved, in words. `slept`: the nights slept in each city, not as they are saved. */
function summary(facts: TripFactsInput, slept: (number | null)[]): string {
  const parts: string[] = [];
  if (facts.cities?.length) {
    parts.push(
      facts.cities
        .map(
          ({ city }, at) =>
            cityLabel(city) +
            (slept[at] ? ` (${count(slept[at], "night")})` : ""),
        )
        .join(", then "),
    );
  }
  if (facts.startDate && facts.endDate) {
    parts.push(`${day(facts.startDate)} to ${day(facts.endDate)}`);
  } else if (facts.startDate) {
    parts.push(`from ${day(facts.startDate)}`);
  } else if (facts.endDate) {
    parts.push(`until ${day(facts.endDate)}`);
  }
  if (facts.lengthNights) {
    parts.push(
      count(facts.lengthNights, "night") +
        (facts.timeOfYear ? ` in ${month(facts.timeOfYear)}` : ""),
    );
  } else if (facts.timeOfYear) {
    parts.push(`in ${month(facts.timeOfYear)}`);
  }
  if (facts.adults != null) {
    parts.push(
      count(facts.adults, "adult") +
        (facts.children
          ? ` and ${count(facts.children, "child", "children")}`
          : ""),
    );
  }
  if (facts.budgetAmount != null) {
    parts.push(
      `a budget of ${facts.budgetAmount.toLocaleString("en-GB")} ${facts.budgetCurrency ?? ""} ${facts.budgetBasis === "DAY" ? "a day" : "for the trip"}`.replace(
        /\s+/g,
        " ",
      ),
    );
  }
  if (facts.datesFirmness) {
    parts.push(`dates ${facts.datesFirmness.toLowerCase()}`);
  }
  if (facts.budgetFirmness) {
    parts.push(`budget ${facts.budgetFirmness.toLowerCase()}`);
  }
  if (facts.purpose) parts.push(`the trip is for: ${facts.purpose}`);
  return parts.join("; ");
}

function facts(
  intent: Extract<Intent, { type: "facts" }>,
  { trip, cities }: DecideInput,
): Decision {
  const named = intent.cities;
  const input: TripFactsInput = Object.fromEntries(
    Object.entries(intent).filter(
      ([key]) => key !== "type" && key !== "cities" && key !== "nights",
    ),
  );
  const notes: Sentence[] = [];

  if (named?.length) {
    // The conversation only sets the cities of a trip that has none: saving
    // them replaces the whole list, and a typed "also Kyoto" must not do that.
    if (trip.facts.cities.length > 0) {
      notes.push(
        fixed(
          "facts-cities-set",
          "The cities are already set. You can change them under the facts.",
        ),
      );
    } else if (cities === "unavailable") {
      notes.push(
        fixed(
          "facts-cities-unavailable",
          "I cannot look up cities right now. Please add them under the facts.",
        ),
      );
    } else {
      const missing = named.filter((_, index) => !cities[index]);
      if (missing.length > 0) {
        notes.push(
          fixedSentence(
            "facts-cities-not-found",
            "I could not find {names}. Please pick {them} under the facts.",
            [
              told("names", list(missing.map((name) => `"${name}"`))),
              computed("them", missing.length > 1 ? "them" : "it", "plural", {
                count: missing.length,
              }),
            ],
          ),
        );
      } else {
        // Several cities: the nights question follows once the length is known.
        input.cities = cities.map((city) => ({ city: city!, nights: null }));
      }
    }
  }

  // The nights go on the cities this message sets, or else the trip's, and
  // add up to the total this message and the trip give together.
  if (intent.nights?.length) {
    const on = { ...trip.facts, ...input } as TripFacts;
    if (on.cities.length === 0) {
      notes.push(
        fixed(
          "nights-no-cities",
          "The trip has no cities yet, so I did not set the nights. Give them again once it has its cities.",
        ),
      );
    } else {
      const shared = nightsFor(intent.nights, on, trip.commitments);
      // Wrong nights are said and asked again; nothing is guessed.
      if (!isCities(shared)) return nothing(...shared);
      input.cities = shared;
    }
  }

  if (input.budgetAmount != null) {
    if (!(input.budgetCurrency ?? trip.facts.budgetCurrency)) {
      delete input.budgetAmount;
      delete input.budgetBasis;
      notes.push(fixed("facts-currency", "Which currency is that budget in?"));
    } else {
      input.budgetBasis ??= trip.facts.budgetBasis ?? "TRIP";
    }
  }

  // A save names only some facts, so the dates are checked against the ones
  // the trip already has.
  const start = input.startDate ?? trip.facts.startDate;
  const end = input.endDate ?? trip.facts.endDate;
  if ((input.startDate || input.endDate) && start && end && end < start) {
    delete input.startDate;
    delete input.endDate;
    notes.push(
      fixed(
        "facts-dates-backwards",
        "Those dates would end the trip before it starts. Please give me both dates.",
      ),
    );
  }

  if (Object.keys(input).length === 0) {
    return nothing(
      ...(notes.length > 0
        ? notes
        : [fixed("facts-none", "I did not find a fact in that.")]),
    );
  }
  const checked = tripFactsSchema.safeParse(input);
  if (!checked.success) {
    const [issue] = checked.error.issues;
    return nothing(
      problem(
        "facts-invalid",
        "That does not fit: {reason} You can set it under the facts.",
        issue.message,
        issue.path.join("."),
      ),
    );
  }
  const after = { ...trip.facts, ...checked.data } as TripFacts;
  const slept = nightsOf(after, trip.commitments);
  const given = intent.nights?.reduce((all, { nights }) => all + nights, 0);
  // Nights that fill the calendar are right as they are: one is slept twice.
  const changed =
    slept.twice.length > 0 &&
    intent.nights?.length &&
    given !== slept.total! - slept.twice.length / 2 &&
    matched(intent.nights, after).cities.some(
      ({ nights }, at) => nights !== slept.cities[at],
    );
  return {
    change: { type: "facts", facts: checked.data },
    ...reply(
      sentence("facts-saved", "Got it: {summary}.", [
        told("summary", summary(checked.data, slept.cities)),
      ]),
      ...(given === undefined
        ? []
        : slept.twice.length === 0 &&
            slept.total !== null &&
            given > slept.total
          ? [
              fixedSentence(
                "nights-off-the-ticket",
                "Your ticket back over the date line is not on the day you move on now, so the trip has {total}.",
                [
                  computed(
                    "total",
                    count(slept.total, "night"),
                    "nights-slept",
                  ),
                ],
              ),
            ]
          : [
              ...(changed
                ? [
                    fixed(
                      "nights-changed",
                      "The nights you gave do not go with your ticket back over the date line, so I changed them.",
                    ),
                  ]
                : []),
              ...dateLineNote({ facts: after, commitments: trip.commitments }),
            ]),
      ...notes,
    ),
  };
}

function commitment(intent: Extract<Intent, { type: "commitment" }>): Decision {
  // The schema drops the intent's own "type" field.
  const checked = commitmentInputSchema.safeParse(intent);
  if (!checked.success) {
    const [issue] = checked.error.issues;
    return nothing(
      problem(
        "commitment-invalid",
        "I could not add that: {reason} You can add it under Already decided.",
        issue.message,
        issue.path.join("."),
      ),
    );
  }
  const { title, date, startTime } = checked.data;
  return {
    change: { type: "commitment", commitment: checked.data },
    ...reply(
      sentence(
        `commitment-added${date ? "-day" : ""}${startTime ? "-time" : ""}`,
        `Added to what is already decided: {title}${date ? " on {day}" : ""}${startTime ? " at {time}" : ""}.`,
        [
          told("title", title),
          ...(date ? [told("day", day(date))] : []),
          ...(startTime ? [told("time", startTime)] : []),
        ],
      ),
      ...(date
        ? []
        : [
            fixed(
              "commitment-no-day",
              "It has no day yet. Set one under Already decided.",
            ),
          ]),
    ),
  };
}

function goTo(
  intent: Extract<Intent, { type: "go_to" }>,
  days: PlanDay[],
): Decision {
  if (days.length === 0) {
    return nothing(
      fixed(
        "go-to-no-days",
        "I cannot lay out the days yet. I need to know where you are going and when.",
      ),
    );
  }
  const wanted = days.find((item) => item.day === intent.day);
  if (!wanted) {
    return nothing(
      fixedSentence("go-to-no-such-day", "This trip has {days}.", [
        computed("days", count(days.length, "day"), "days-in-plan", {
          days: days.length,
        }),
      ]),
    );
  }
  const slots = wanted.entries.filter(
    (entry) => entry.type === "open" || entry.type === "place",
  );
  const slot =
    (intent.part && slots.find((entry) => entry.kind === intent.part)) ||
    slots.find((entry) => entry.type === "open") ||
    slots[0];
  const dayFact = computed("day", String(wanted.day), "day-of-plan", {
    day: wanted.day,
  });
  if (!slot) {
    return nothing(
      fixedSentence("go-to-full", "Day {day} has no slot to fill.", [dayFact]),
    );
  }
  return {
    change: { type: "go_to", slotId: slot.slotId },
    ...reply(
      intent.part
        ? sentence("go-to-part", "Day {day} it is, {part}.", [
            dayFact,
            told("part", intent.part),
          ])
        : sentence("go-to", "Day {day} it is.", [dayFact]),
    ),
  };
}

export function decide(input: DecideInput): Decision {
  const { intent, waiting, trip, limited } = input;
  switch (intent.type) {
    case "skip":
      return waiting?.topic === "nights" ? skipNights(trip) : skip(waiting);
    case "taste": {
      // A dietary rule given for one trip is offered for every trip, unless
      // the personal profile already holds it.
      const rules =
        intent.topic === "food"
          ? intent.values.filter(
              (value) =>
                value !== "none" && !(input.knownRules ?? []).includes(value),
            )
          : [];
      return {
        change: {
          type: "taste",
          topic: intent.topic,
          answer: { values: intent.values, source: "told" },
        },
        ...reply(
          sentence("taste-noted", "Noted: {answers}.", [
            tasteOf(
              "answers",
              list(
                labelsOf(QUESTIONS[intent.topic], intent.values),
              ).toLowerCase(),
              intent.topic,
            ),
          ]),
          ...(intent.topic === "stay" ? stayNote(trip) : []),
        ),
        ...(rules.length > 0
          ? {
              offer: { texts: labelsOf(QUESTIONS.food, rules), hard: true },
            }
          : {}),
      };
    }
    case "statement":
      return {
        change: null,
        ...reply(
          fixedSentence("statement-said", "You said: “{text}”.", [
            told("text", intent.text),
          ]),
        ),
        offer: { texts: [intent.text], hard: intent.rule ?? false },
      };
    case "facts":
      return facts(intent, input);
    case "commitment":
      return commitment(intent);
    case "go_to":
      return goTo(intent, input.days);
    case "none": {
      const ways = waiting
        ? fixed(
            "ways-waiting",
            "You can tap a choice, type a short answer, or skip the question.",
          )
        : fixed(
            "ways-free",
            "You can change the facts, what is already decided and the plan on this page.",
          );
      if (limited) {
        return nothing(
          fixed(
            "limited-mode",
            "I am in a limited mode and can only read simple answers.",
          ),
          ways,
        );
      }
      return nothing(
        fixed("not-understood", "I did not catch that."),
        waiting
          ? ways
          : fixed(
              "ways-tell",
              "You can tell me a fact about the trip, something you have booked, or a day to work on.",
            ),
      );
    }
  }
}

/** The question that goes with an offer, said last in the agent's reply. */
export const OFFER_ASKS = "Should I remember that for every trip?";
export const OFFER_ASK = fixed("offer-ask", OFFER_ASKS);

const NOT_DIFFERENT =
  /^(no|nope|not really|it is not|it isn'?t|same as usual|as usual|just this once|ordinary)\b/i;

/**
 * What an answer to "is this trip different?" leads to (TB-AGT-12). A tapped
 * choice is a purpose or "no"; typed words are the traveller's own reason. A
 * skip, or a plain no, leaves it an ordinary trip. Null when a tapped value
 * is not one of the choices.
 */
export function decideDifference(
  question: Question,
  answer:
    | { type: "answer"; values: string[] }
    | { type: "skip" }
    | { type: "say"; text: string },
): (Decision & { said: string }) | null {
  let because: string | null;
  let said: string;
  if (answer.type === "skip") {
    because = null;
    said = "Skip";
  } else if (answer.type === "say") {
    const text = answer.text.trim();
    because = NOT_DIFFERENT.test(text) ? null : text.slice(0, 120);
    said = text;
  } else {
    const choice = question.choices.find(
      (item) => item.value === answer.values[0],
    );
    if (!choice) return null;
    because = choice.value === "ordinary" ? null : choice.value;
    said = choice.label;
  }
  return {
    said,
    change: { type: "difference", because },
    ...reply(
      because === null
        ? fixed(
            "difference-ordinary",
            "Understood. I will treat it as an ordinary trip.",
          )
        : fixed(
            "difference-different",
            "Understood: this trip is different. I will plan it your way, and I will not take it as your usual.",
          ),
    ),
  };
}

/** The script's state once a change is made, to see whether a topic became ready. */
export function stateAfter(state: ScriptState, change: Change): ScriptState {
  switch (change?.type) {
    case "facts":
      return {
        ...state,
        facts: { ...state.facts, ...change.facts } as TripFacts,
      };
    case "taste":
      return {
        ...state,
        profile: {
          ...state.profile,
          taste: { ...state.profile.taste, [change.topic]: change.answer },
        },
      };
    case "skip_fact":
      return {
        ...state,
        profile: {
          ...state.profile,
          skippedFacts: [...state.profile.skippedFacts, change.topic],
        },
      };
    case "commitment":
      return {
        ...state,
        commitments: {
          ...state.commitments,
          count: state.commitments.count + 1,
        },
      };
    case "difference":
      return { ...state, differs: change.because !== null };
    default:
      return state;
  }
}

/** What the agent says when a topic becomes ready, or what it still needs (PRD 7.4). */
export function readinessNote(
  before: Readiness,
  after: Readiness,
  change: Change,
): Sentence[] {
  if (!before.sights && after.sights) {
    return [
      sentence(
        "ready-sights",
        "I know enough to start suggesting places for your days.",
      ),
    ];
  }
  if (!before.meals && after.meals) {
    return [
      sentence(
        "ready-meals",
        "I think I know enough to suggest places to eat.",
      ),
    ];
  }
  if (!after.sights && change?.type === "facts") {
    return [
      fixedSentence(
        "needs-more",
        "Before I can suggest places I still need {needs}.",
        [
          computed("needs", list(after.needs), "readiness", {
            needs: after.needs.join(","),
          }),
        ],
      ),
    ];
  }
  return [];
}
