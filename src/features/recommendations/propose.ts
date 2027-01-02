import {
  isMeal,
  SLOT_WORDS,
  type SlotKind,
} from "@/features/itinerary/contracts";
import {
  distanceKm,
  isOpenFor,
  kindLabel,
  legOf,
  parseOpeningHours,
  placeLinks,
  travelEstimate,
  visitMinutes,
  walkWords,
  type PlaceDto,
  type PlaceKind,
  type TravelMeans,
} from "@/features/places/contracts";

import {
  computed,
  fillAll,
  type Fact,
  fromPlace,
  fromTraveller,
  refOf,
  refsOf,
  fixedSentence,
  sentence,
  type Sentence,
} from "@/lib/wording";

import {
  deniedRules,
  noOptions,
  saidNo,
  type CardDto,
  type CardSet,
  type LimitMark,
} from "./contracts";

// Which places are offered for a slot, in what order, and why. Fixed rules
// only: no randomness and no clock, and ties are broken by place id, so the
// same inputs always give the same cards (TB-TRU-04).

/** What the traveller's earlier answers on this trip say about their taste. */
export type CardHistory = {
  /** Places turned down. They are not offered again in this trip (TB-CRD-09). */
  discarded: string[];
  /** How strongly "too far" has been said: 0 to 3. */
  tooFar: number;
  /** How strongly "too touristy" has been said: 0 to 3. */
  lessTouristy: number;
  /** Kinds of place turned down as "not my taste". */
  dislikedKinds: PlaceKind[];
};

export const noHistory: CardHistory = {
  discarded: [],
  tooFar: 0,
  lessTouristy: 0,
  dislikedKinds: [],
};

/**
 * What the traveller said about their taste for this trip, in the form the
 * ranking understands. Price and rating are absent: the place data has neither.
 */
export type CardTaste = {
  /**
   * The interests named, with the words to say them. Empty when left open,
   * null when not asked yet. `from` is the trip an interest is remembered
   * from, when it was not said for this trip.
   */
  interests:
    | { value: string; label: string; from?: string; entry?: string }[]
    | null;
  atmosphere: "lively" | "quiet" | null;
  /** The traveller likes to get around on foot. */
  onFoot: boolean;
  /** The way of getting around the traveller named; travel is timed by it. */
  means?: TravelMeans;
  /** The trips the atmosphere and the way of getting around are remembered from (TB-MEM-06). */
  rememberedFrom?: { atmosphere?: string; onFoot?: string };
  /** The ids of the profile entries those trips were remembered through. */
  rememberedEntry?: { atmosphere?: string; onFoot?: string };
  /**
   * The profile entry each dietary rule or allergy came from, by value. A
   * value missing here was given for this trip.
   */
  limitEntries?: {
    food?: Record<string, string>;
    allergies?: Record<string, string>;
  };
  /**
   * The dietary rules proposals must respect, such as "vegetarian": those
   * given for this trip and those remembered. Empty when there are none,
   * null when not asked yet. They are hard limits (TB-MEM-05).
   */
  food: string[] | null;
  /** Allergies, in the traveller's words. No listing can confirm these. */
  allergies?: string[];
};

export const noTaste: CardTaste = {
  interests: null,
  atmosphere: null,
  onFoot: false,
  food: null,
};

/** The kinds of place each interest means. */
export const INTEREST_KINDS: Record<string, PlaceKind[]> = {
  museums: ["museum"],
  history: ["temple", "sight"],
  nature: ["park"],
  views: ["viewpoint"],
  markets: ["market"],
  activities: ["activity"],
};

export type ProposeInput = {
  slot: { id: string; kind: SlotKind; date: string; start: string };
  cityName: string;
  /** The stop just before the slot, when its position is known. */
  from: { name: string; latitude: number; longitude: number } | null;
  /** Saved places of the slot's city that suit the slot's kind. */
  candidates: PlaceDto[];
  /** Places already in the plan or on the shelf. */
  taken: string[];
  /** Kinds of place already in this day. */
  kindsInDay: PlaceKind[];
  /** Names of the places already in the plan: another branch of one is not a new idea. */
  namesInPlan?: string[];
  /**
   * Whether putting the place in the slot leaves the plan with no newly
   * broken rule. A place that would push another past its hours, or land
   * on something decided, is not offered (PRD 9.3).
   */
  fits?: (place: PlaceDto) => boolean;
  history: CardHistory;
  taste: CardTaste;
};

const meansWord = { walk: "walk", transit: "ride", drive: "drive" } as const;

type Ranked = {
  place: PlaceDto;
  score: number;
  open: "open" | "unknown";
  travel: ReturnType<typeof travelEstimate> | null;
  fresh: boolean;
  /** Whether its listing says it serves every dietary rule of the traveller's. */
  dietConfirmed: boolean;
  /** The interest of the traveller's this place answers, if any. */
  interest:
    | { value: string; label: string; from?: string; entry?: string }
    | undefined;
};

function rank(input: ProposeInput): Ranked[] {
  const { slot, from, history, taste } = input;
  const out = new Set([...input.taken, ...history.discarded]);
  const sameNames = new Set(
    (input.namesInPlan ?? []).map((name) => name.toLowerCase()),
  );

  return input.candidates
    .flatMap((place): Ranked[] => {
      if (out.has(place.id)) return [];
      const minutes = visitMinutes(place.kind);
      const open = isOpenFor(
        parseOpeningHours(place.openingHours),
        slot.date,
        slot.start,
        minutes,
      );
      // A place known to be closed for the visit is never offered (TB-ITN-05).
      if (open === "closed") return [];
      // Nor is a place to eat whose listing says it does not serve one of
      // the traveller's dietary rules (TB-MEM-05).
      const rules = isMeal(slot.kind) ? (taste.food ?? []) : [];
      if (deniedRules(place, rules).length > 0) return [];
      const dietConfirmed = confirmsDiet(place, rules);

      const point =
        place.latitude === null || place.longitude === null
          ? null
          : { latitude: place.latitude, longitude: place.longitude };
      const fresh = !input.kindsInDay.includes(place.kind);
      const interest = taste.interests?.find((item) =>
        INTEREST_KINDS[item.value]?.includes(place.kind),
      );
      let score = 0;
      if (from && point) {
        // Nearer is better, and more so once the traveller has said "too far"
        // or that they like to walk.
        score -=
          distanceKm(from, point) *
          (1 + history.tooFar + (taste.onFoot ? 0.5 : 0));
      }
      if (interest) score += 2.5;
      if (place.notable) {
        score += 2 - 1.5 * history.lessTouristy;
        if (taste.atmosphere === "lively") score += 1;
        if (taste.atmosphere === "quiet") score -= 1.5;
      }
      if (open === "open") score += 0.5;
      // A listing that confirms the rules beats one that says nothing.
      if (dietConfirmed) score += 2;
      if (!fresh) score -= 1.5;
      if (history.dislikedKinds.includes(place.kind)) score -= 3;
      // Less than a confirmed dietary rule is worth: eating twice at a
      // place known to serve the rule beats a new place that says nothing.
      if (sameNames.has(place.name.toLowerCase())) score -= 1.5;

      return [
        {
          place,
          score,
          open,
          travel:
            from && point ? travelEstimate(from, point, taste.means) : null,
          fresh,
          dietConfirmed,
          interest,
        },
      ];
    })
    .sort((a, b) => b.score - a.score || (a.place.id < b.place.id ? -1 : 1));
}

/** Whether the place is a sample, whose data is not a real listing. */
const isSample = (place: PlaceDto) => place.origin === "SAMPLE";

/** What a real place's tags say about notability; nothing for a sample or own place. */
const notability = (place: PlaceDto) =>
  place.origin !== "OSM"
    ? null
    : place.notable
      ? "it has a Wikipedia or Wikidata entry"
      : "it has no Wikipedia or Wikidata entry";

/** The tag's own word for each rule: a vegan tag is what implied vegetarian. */
function listedWords(place: PlaceDto, rules: string[]): string[] {
  const says = (diet: string) =>
    ["yes", "only"].includes(
      place.tags[`diet:${diet.replace("-", "_")}`] ?? "",
    );
  return rules.map((rule) =>
    rule === "vegetarian" && !says("vegetarian") && says("vegan")
      ? "vegan"
      : rule,
  );
}

const words = (items: string[]) =>
  items.length < 3
    ? items.join(" and ")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** The traveller's hard limits on a place to eat, in the form the ranking has them. */
export type HardLimits = Pick<CardTaste, "food" | "allergies" | "limitEntries">;

/** Whether the listing says it serves every rule. A traveller's own place has no listing. */
const confirmsDiet = (place: PlaceDto, rules: string[]) =>
  place.origin !== "USER" &&
  rules.length > 0 &&
  rules.every((rule) => place.serves.includes(rule));

/**
 * What is known of a place to eat against the traveller's hard limits; null
 * when they have none. A listing can confirm a dietary rule; nothing can
 * confirm an allergy, and no card says a place is safe for one (PRD 12.2,
 * TB-MEM-05).
 */
function limitSentence(place: PlaceDto, given: HardLimits): Sentence | null {
  const rules = given.food ?? [];
  const allergies = given.allergies ?? [];
  const limits = given.limitEntries ?? {};
  const confirmed = confirmsDiet(place, rules);
  const ruleFact = fromTraveller(
    "rules",
    words(rules),
    refsOf(
      rules.map((rule) => limits.food?.[rule]),
      "food",
    ),
  );
  const allergyFact = fromTraveller(
    "allergy",
    `${words(allergies)} allergy`,
    refsOf(
      allergies.map((item) => limits.allergies?.[item]),
      "allergies",
    ),
  );
  const listedFact = () =>
    fromPlace("listed", words(listedWords(place, rules)), place, "diet:*");
  if (rules.length > 0 && allergies.length > 0) {
    return confirmed
      ? isSample(place)
        ? fixedSentence(
            "diet-allergy-confirmed-sample",
            "The sample data says it serves {rules} food, but place data cannot tell whether it is safe for your {allergy}, so check with the venue.",
            [ruleFact, allergyFact],
          )
        : fixedSentence(
            "diet-allergy-confirmed-listing",
            "Its listing says it has {listed} options, but place data cannot tell whether it is safe for your {allergy}, so check with the venue.",
            [listedFact(), allergyFact],
          )
      : fixedSentence(
          "diet-allergy-unconfirmed",
          "You eat {rules} food and have a {allergy}, and the place data confirms neither, so check with the venue.",
          [ruleFact, allergyFact],
        );
  }
  if (rules.length > 0) {
    return confirmed
      ? isSample(place)
        ? fixedSentence(
            "diet-confirmed-sample",
            "You eat {rules} food, and the sample data says it serves it.",
            [ruleFact],
          )
        : fixedSentence(
            "diet-confirmed-listing",
            "You eat {rules} food, and its listing says it has {listed} options.",
            [ruleFact, listedFact()],
          )
      : fixedSentence(
          "diet-unconfirmed",
          "You eat {rules} food, and the place data does not say whether this place serves it, so check with the venue.",
          [ruleFact],
        );
  }
  if (allergies.length > 0) {
    return fixedSentence(
      "allergy-only",
      "You have a {allergy}, and place data cannot tell whether a place is safe for it, so check with the venue.",
      [allergyFact],
    );
  }
  return null;
}

/**
 * The same for a place whose listing says no to a dietary rule: each rule as
 * the listing has it, and an allergy apart, since no listing can tell. Null
 * when it says no to none. Such a place is never suggested, but it can be
 * found by name or picked before the rule was told.
 */
function refusalSentences(
  place: PlaceDto,
  given: HardLimits,
): Sentence[] | null {
  const rules = given.food ?? [];
  const allergies = given.allergies ?? [];
  const limits = given.limitEntries ?? {};
  const denied = deniedRules(place, rules);
  if (denied.length === 0) return null;
  const served = rules.filter((rule) => confirmsDiet(place, [rule]));
  const unsaid = rules.filter(
    (rule) => !denied.includes(rule) && !served.includes(rule),
  );
  const told = (gap: string, some: string[]) =>
    fromTraveller(
      gap,
      words(some),
      refsOf(
        some.map((rule) => limits.food?.[rule]),
        "food",
      ),
    );
  const source = isSample(place) ? "The sample data" : "Its listing";
  const suffix = isSample(place) ? "sample" : "listing";
  const none = fromPlace(
    "none",
    noOptions(saidNo(place, denied)),
    place,
    "diet:*",
  );
  return [
    fixedSentence("diet-told", "You eat {rules} food.", [told("rules", rules)]),
    served.length > 0
      ? fixedSentence(
          `diet-part-refused-${suffix}`,
          `${source} says it has {listed} options but {none}.`,
          [
            fromPlace(
              "listed",
              words([...new Set(listedWords(place, served))]),
              place,
              "diet:*",
            ),
            none,
          ],
        )
      : fixedSentence(
          `diet-refused-${suffix}`,
          `${source} says it has {none}.`,
          [none],
        ),
    ...(unsaid.length > 0
      ? [
          fixedSentence(
            "diet-rest-unsaid",
            "It does not say whether {unsaid} food is served.",
            [told("unsaid", unsaid)],
          ),
        ]
      : []),
    ...(allergies.length > 0
      ? [
          fixedSentence(
            "allergy-beside-refusal",
            "Place data cannot tell whether it is safe for your {allergy}.",
            [
              fromTraveller(
                "allergy",
                `${words(allergies)} allergy`,
                refsOf(
                  allergies.map((item) => limits.allergies?.[item]),
                  "allergies",
                ),
              ),
            ],
          ),
        ]
      : []),
    fixedSentence("check-venue", "Check with the venue."),
  ];
}

/**
 * What about the traveller the place rests on (TB-RSN-02). It comes from a
 * factor that ranked the place when one applies; otherwise it says plainly
 * what the traveller has or has not told, with what the place adds.
 */
function travellerSentence(ranked: Ranked, input: ProposeInput): Sentence {
  const { place, travel } = ranked;
  const { history, taste } = input;
  const meal = isMeal(input.slot.kind);

  // A hard limit is always named on a place to eat.
  const limit = meal ? limitSentence(place, taste) : null;
  if (limit) return limit;
  // A memory from another trip names that trip (TB-MEM-06).
  const recalled = (
    trip: string | undefined,
    template: string,
    said: string,
    liked: string,
    facts: Fact[],
    topic: string,
    entry: string | undefined,
  ) =>
    trip
      ? sentence(
          `${template}-recalled`,
          `I remember from your trip “{trip}” that you ${liked}`,
          [fromTraveller("trip", trip, refOf(entry, topic)), ...facts],
        )
      : sentence(`${template}-said`, said, facts);
  const from = taste.rememberedFrom ?? {};
  if (ranked.interest) {
    const s = recalled(
      ranked.interest.from,
      "interest",
      "You said you like {interest}",
      "like {interest}",
      [
        fromTraveller(
          "interest",
          ranked.interest.label,
          refOf(ranked.interest.entry, "interests"),
        ),
      ],
      "interests",
      ranked.interest.entry,
    );
    return { ...s, text: `${s.text}.` };
  }
  if (history.tooFar > 0 && travel) {
    return sentence("too-far", "You said the last places were too far.");
  }
  const known = notability(place);
  const knownFact = () =>
    fromPlace("notability", known ?? "", place, "wikipedia/wikidata");
  const andKnown = (s: Sentence): Sentence => ({
    ...s,
    text: `${s.text}, and {notability}.`,
    facts: [...s.facts, knownFact()],
  });
  if (known && history.lessTouristy > 0 && !place.notable) {
    return sentence(
      "less-touristy",
      "You asked for somewhere less touristy, and {notability}.",
      [knownFact()],
    );
  }
  if (known && taste.atmosphere === "quiet" && !place.notable) {
    return andKnown(
      recalled(
        from.atmosphere,
        "quiet",
        "You asked for quiet places",
        "like quiet places",
        [],
        "atmosphere",
        taste.rememberedEntry?.atmosphere,
      ),
    );
  }
  if (known && taste.atmosphere === "lively" && place.notable) {
    return andKnown(
      recalled(
        from.atmosphere,
        "lively",
        "You like lively places",
        "like lively places",
        [],
        "atmosphere",
        taste.rememberedEntry?.atmosphere,
      ),
    );
  }
  if (taste.onFoot && travel?.means === "walk") {
    const s = recalled(
      from.onFoot,
      "on-foot",
      "You like to get around on foot",
      "like to get around on foot",
      [],
      "getting_around",
      taste.rememberedEntry?.onFoot,
    );
    return { ...s, text: `${s.text}, and this is a walk away.` };
  }

  const adds: Fact | null =
    ranked.fresh && input.kindsInDay.length > 0
      ? computed(
          "adds",
          `you have no ${kindLabel(place.kind).toLowerCase()} in this day yet`,
          "kind-not-in-day",
          { kind: place.kind },
        )
      : place.notable && known
        ? { ...knownFact(), gap: "adds" }
        : null;
  const [told, joiner, topic] = meal
    ? taste.food === null
      ? ["You have not told me about food yet", "and", "food"]
      : ["You have no food rules", "and", "food"]
    : taste.interests === null
      ? ["You have not told me what you like to see yet", "and", "interests"]
      : taste.interests.length === 0
        ? ["You left what to see open", "and", "interests"]
        : ["It is not one of the interests you named", "but", "interests"];
  // The interests named may be remembered ones; the food answer has no entry of its own.
  const toldRef =
    topic === "interests" && taste.interests
      ? refsOf(
          taste.interests.map((item) => item.entry),
          "interests",
        )
      : `trip-taste:${topic}`;
  const toldFact = fromTraveller("told", told, toldRef);
  return adds
    ? sentence(`told-${joiner}-adds`, `{told}, ${joiner} {adds}.`, [
        toldFact,
        adds,
      ])
    : sentence("told", "{told}.", [toldFact]);
}

/**
 * One to three sentences from the factors that ranked the place: what about
 * the slot, what about the traveller, and what is known of its hours (PRD 13).
 */
function reasonFor(ranked: Ranked, input: ProposeInput): Sentence[] {
  const { travel, place } = ranked;
  const slot = computed(
    "slot",
    SLOT_WORDS[input.slot.kind].toLowerCase(),
    "slot-word",
    { kind: input.slot.kind },
  );
  return [
    travel && input.from
      ? sentence(
          "slot-travel",
          "It is about a {minutes}-minute {means} from {from}, so it fits your {slot}.",
          [
            computed("minutes", String(travel.minutes), "travel-estimate", {
              means: travel.means,
            }),
            computed("means", meansWord[travel.means], "travel-estimate", {
              means: travel.means,
            }),
            computed("from", input.from.name, "previous-stop"),
            slot,
          ],
        )
      : sentence("slot-city", "It fits your {slot} in {city}.", [
          slot,
          computed("city", input.cityName, "slot-city"),
        ]),
    travellerSentence(ranked, input),
    ranked.open === "open"
      ? place.origin === "OSM"
        ? fixedSentence(
            "hours-listed",
            "Its listed hours cover the whole visit.",
          )
        : place.origin === "SAMPLE"
          ? fixedSentence(
              "hours-sample",
              "Its sample hours cover the whole visit.",
            )
          : fixedSentence("hours-open", "It is open for the whole visit.")
      : fixedSentence(
          "hours-unknown",
          "Its opening hours are not known, so check before you go.",
        ),
  ];
}

/**
 * The doubt about a place's hours, without the trace behind it: when and
 * where they were last edited is kept inside (TB-TRU-07). Hours that are
 * missing or unreadable are said as they are.
 */
const doubtShown = (place: PlaceDto): string | null =>
  place.hoursDoubt && parseOpeningHours(place.openingHours)
    ? "These hours may be out of date. Check before you go."
    : place.hoursDoubt;

/** A place as a card, with a reason. */
export function toCard(
  place: PlaceDto,
  cityName: string,
  reason: string,
  travel: CardDto["travel"] = null,
  /** How its listing stands against the traveller's hard limits. */
  { saysNo = [], unconfirmed = [] }: LimitMark = {},
): CardDto {
  const kind = kindLabel(place.kind);
  const marked =
    place.origin === "SAMPLE"
      ? " Sample data, not a real listing."
      : place.origin === "USER"
        ? " Added by you."
        : "";
  return {
    placeId: place.id,
    name: place.name,
    origin: place.origin,
    kind: place.kind,
    // The mark is on the front of the card, where it is seen before picking.
    essentials: [
      travel
        ? `${kind} · about ${travel.minutes} min ${meansWord[travel.means]}${travel.walk ? ` · or ${walkWords(travel.walk)} on foot` : ""}`
        : kind,
      ...(saysNo.length > 0
        ? [
            `${isSample(place) ? "sample data" : "listing"} says ${noOptions(saysNo)}`,
          ]
        : []),
      ...(unconfirmed.length > 0
        ? [`not confirmed: ${unconfirmed.join(", ")}`]
        : []),
    ].join(" · "),
    summary: `${kind} in ${cityName}. ${place.openingHours ? `Open ${place.openingHours}.` : "Opening hours unknown."}${marked}`,
    reason,
    address: place.address,
    hours: place.openingHours,
    visitMinutes: visitMinutes(place.kind),
    travel,
    links: placeLinks(place, cityName),
    hoursDoubt: doubtShown(place),
    ...(saysNo.length > 0 ? { saysNo } : {}),
    ...(unconfirmed.length > 0 ? { unconfirmed } : {}),
  };
}

/** How a place to eat stands against the traveller's hard limits: a no is not a doubt. */
function markOf(place: PlaceDto, limits: HardLimits): LimitMark {
  const rules = limits.food ?? [];
  const denied = deniedRules(place, rules);
  return {
    saysNo: saidNo(place, denied),
    unconfirmed: [
      ...rules.filter(
        (rule) => !denied.includes(rule) && !confirmsDiet(place, [rule]),
      ),
      ...(limits.allergies ?? []).map((item) => `${item} allergy`),
    ],
  };
}

/**
 * A card for a place the traveller found, saved or has in the plan. On a place
 * to eat it says what is known against their limits as they are now, as a
 * suggestion does (TB-MEM-05). `eating` is whether it counts as one.
 */
export function toOwnCard(
  place: PlaceDto,
  cityName: string,
  reason: string,
  limits: HardLimits,
  eating: boolean,
  travel: CardDto["travel"] = null,
): CardDto {
  const known = eating ? limitSentence(place, limits) : null;
  if (!known) return toCard(place, cityName, reason, travel);
  const ruleNote = fillAll(refusalSentences(place, limits) ?? [known]);
  return {
    ...toCard(
      place,
      cityName,
      `${reason} ${ruleNote}`,
      travel,
      markOf(place, limits),
    ),
    ruleNote,
  };
}

/**
 * Two places this near in score are as good as each other: alike in every
 * way that counts and within about a hundred metres in distance. A wider
 * margin marked nearly every choice of a built trip as close.
 */
const CLOSE_SCORE = 0.1;

/**
 * The proposal for a slot: the three best places that fit, or fewer when
 * fewer fit. It is never padded (TB-CRD-01).
 */
export function proposeCards(
  input: ProposeInput,
): CardSet & { sentences: Record<string, Sentence[]> } {
  // The best three that fit. Only as many are tried as it takes to find them.
  const best: Ranked[] = [];
  for (const ranked of rank(input)) {
    if (best.length === 3) break;
    if (!input.fits || input.fits(ranked.place)) best.push(ranked);
  }
  const sentences = Object.fromEntries(
    best.map((ranked) => [ranked.place.id, reasonFor(ranked, input)]),
  );
  return {
    slotId: input.slot.id,
    sentences,
    cards: best.map((ranked) =>
      toCard(
        ranked.place,
        input.cityName,
        fillAll(sentences[ranked.place.id]),
        ranked.travel ? legOf(ranked.travel) : null,
        isMeal(input.slot.kind) ? markOf(ranked.place, input.taste) : {},
      ),
    ),
    short: best.length < 3,
    close: best.length > 1 && best[0].score - best[1].score <= CLOSE_SCORE,
  };
}
