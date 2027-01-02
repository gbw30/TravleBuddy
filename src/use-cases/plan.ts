import {
  applyPlanAction,
  buildPlanView,
  forgetPlace,
  holdsPlace,
  morningStayOf,
  pickPreview,
  kindSuitsSlot,
  provisionalStart,
  readPlanState,
  settle,
  undoPlan,
  writePlanVersion,
  type PlanContext,
} from "@/features/itinerary";
import {
  appendMessages,
  labelsOf,
  QUESTIONS,
  readWordings,
  type ShownWording,
} from "@/features/conversation";
import {
  isMeal,
  PACES,
  SLOT_WORDS,
  type PlanAction,
  type PlanDay,
  type PlanEntry,
  type PlanState,
  type PlanView,
} from "@/features/itinerary/contracts";
import {
  readProfile,
  readTripTaste,
  limitsInUse,
  tasteInUse,
  type RememberedEntry,
  type TasteInUse,
} from "@/features/memory";
import {
  addOwnPlace,
  findPlacesByName,
  gatherFoodNear,
  gatherSights,
  getPlaces,
  listFoodNear,
  listSights,
  placesFor,
  readCityPlaces,
  removeOwnPlace,
  usesSamplePlaces,
  type CityPlaces,
  type GatherOutcome,
  type Point,
} from "@/features/places";
import {
  cityKeyOf,
  TRAVEL_MEANS,
  type City,
  type Deadline,
  type PlaceDto,
  type PlaceKind,
  type TravelMeans,
} from "@/features/places/contracts";
import {
  deniedRules,
  eatenAt,
  mayEatAt,
  OWN_SEARCH,
  proposeCards,
  readCardRecord,
  readDiscards,
  readPresented,
  recordCard,
  recordDiscards,
  recordPresented,
  toOwnCard,
  whoChose,
  type CardHistory,
  type CardTaste,
  type HardLimits,
  type WhoChose,
} from "@/features/recommendations";
import {
  discardReason,
  type CardDto,
  type CardSet,
  type DiscardReason,
} from "@/features/recommendations/contracts";
import {
  advanceTripRevision,
  findEditable,
  getTrip,
  listTrips,
  saveTripFacts,
} from "@/features/trips";
import type { CommitmentDto, TripDetail } from "@/features/trips/contracts";
import { db } from "@/lib/db";
import {
  computed,
  fillAll,
  fixedSentence,
  sentence,
  type Sentence,
} from "@/lib/wording";

import { shownWords, wordingOf, wordMessage } from "./wording";

import { briefOf, list } from "./brief";
import { buildReportOf, reportShown } from "./build-report";
import { restoresSchema, undoFacts } from "./facts-undo";
import type { BuildReport, PlanSnapshot } from "./plan-snapshot";
import { Refusal, runTripAction, type TripActionOutcome } from "./trip-action";

// Reading and changing a trip's plan spans four services: Trips holds the
// facts and commitments, Places the saved places, Itinerary the choices and
// the rules that lay them out, and Recommendations the cards.

export type SlotEntry = Extract<PlanEntry, { type: "open" | "place" }>;

const today = () => new Date().toISOString().slice(0, 10);
export const isSlot = (entry: PlanEntry): entry is SlotEntry =>
  entry.type === "open" || entry.type === "place";

/** A trip with no dates is laid out from provisional ones (PRD 9.7). */
export function withProvisionalStart(
  state: PlanState,
  trip: TripDetail,
): PlanState {
  if (trip.facts.startDate || state.provisionalStart) return state;
  return { ...state, provisionalStart: provisionalStart(trip.facts, today()) };
}

/**
 * The choices a plan is laid out from. A plan nobody has changed yet starts
 * at the pace the trip goes by, a remembered one included (TB-MEM-02); once
 * a version is saved, the plan's own pace stands. A trip with no dates gets
 * provisional ones.
 */
export function startingState(
  saved: { state: PlanState; fresh?: boolean },
  trip: TripDetail,
  taste: TasteInUse,
): PlanState {
  const pace = PACES.find((item) => item === taste.pace?.values[0]);
  return withProvisionalStart(
    saved.fresh && pace ? { ...saved.state, pace } : saved.state,
    trip,
  );
}

/** How far the "shape of the day" moves the whole day (PRD 9.4). */
const DAY_SHIFT: Record<string, number> = { early: -60, late: 60 };
const BREAKFASTS = ["included", "suggest", "none"] as const;

/** The taste a trip goes by: the personal profile, with what was said for this trip on top. */
export async function tasteOf(
  userId: string,
  tripId: string,
): Promise<TasteInUse> {
  const [profile, said] = await Promise.all([
    readProfile(db, userId),
    readTripTaste(db, tripId),
  ]);
  return tasteInUse(profile.entries, said);
}

/**
 * The commitments as the plan may place them: a sample address is no
 * position once the sample places are off, so it gives no legs.
 */
const positioned = (commitments: CommitmentDto[]): CommitmentDto[] =>
  usesSamplePlaces()
    ? commitments
    : commitments.map((c) =>
        c.located?.ref.startsWith("sample/") ? { ...c, located: null } : c,
      );

/** The way of getting around the traveller named, if they named one. */
const meansOf = (taste: TasteInUse): TravelMeans | undefined =>
  TRAVEL_MEANS.find((means) => means === taste.getting_around?.values[0]);

/** What a plan is laid out from, but for its places. */
const layoutOf = (trip: TripDetail, taste: TasteInUse): PlanContext => ({
  facts: trip.facts,
  commitments: positioned(trip.commitments),
  places: {},
  dayShift: DAY_SHIFT[taste.day_shape?.values[0] ?? ""] ?? 0,
  means: meansOf(taste),
  breakfast: BREAKFASTS.find((choice) => choice === taste.breakfast?.values[0]),
});

/**
 * What a plan is laid out from. `taste` is passed by a caller that has
 * already read it; otherwise it is read here. `reads` is passed by one that
 * keeps the places it has read in hand.
 */
export async function contextFor(
  trip: TripDetail,
  state: PlanState,
  userId: string,
  alsoPlaceIds: string[] = [],
  taste?: TasteInUse,
  reads: { getPlaces: typeof getPlaces } = { getPlaces },
): Promise<PlanContext> {
  const ids = [
    ...Object.values(state.picks).map((pick) => pick.placeId),
    ...state.shelf.map((item) => item.placeId),
    ...alsoPlaceIds,
  ];
  const places = await reads.getPlaces([...new Set(ids)], userId);
  const inUse = taste ?? (await tasteOf(userId, trip.id));
  return {
    ...layoutOf(trip, inUse),
    places: Object.fromEntries(places.map((place) => [place.id, place])),
  };
}

type Slot = { day: PlanDay; entry: SlotEntry };

/**
 * The slot proposals are made for: the one asked for, or else the next to
 * fill. Sights and activities come before meals (PRD 7.5). `picks` are slots
 * to take as filled in a view laid out without its places.
 */
function focusSlot(
  view: PlanView,
  wanted: string | undefined,
  picks: PlanState["picks"] = {},
): Slot | null {
  const slots = view.days.flatMap((day) =>
    day.entries.filter(isSlot).map((entry) => ({ day, entry })),
  );
  const asked = slots.find(({ entry }) => entry.slotId === wanted);
  if (asked) return asked;
  const open = slots.filter(
    ({ entry }) => entry.type === "open" && !picks[entry.slotId],
  );
  return open.find(({ entry }) => !isMeal(entry.kind)) ?? open[0] ?? null;
}

const isSlotOf = (view: PlanView, slotId: string | undefined): boolean =>
  view.days.some((day) =>
    day.entries.some((entry) => isSlot(entry) && entry.slotId === slotId),
  );

/** The trip's taste in the form the ranking understands (TB-RSN-02). */
export type Limits = ReturnType<typeof limitsInUse>;

/** The hard limits in force on a trip: the remembered ones, and those told for it (TB-MEM-05). */
const limitsFor = (
  personal: RememberedEntry[],
  said: Awaited<ReturnType<typeof readTripTaste>>,
): Limits =>
  limitsInUse(personal, said.food?.source === "told" ? said.food.values : []);

const hardLimits = (limits: Limits) =>
  ({
    food: limits.dietaryRules,
    allergies: limits.allergies,
    limitEntries: {
      food: limits.entryIds.dietaryRules,
      allergies: limits.entryIds.allergies,
    },
  }) satisfies HardLimits;

function cardTaste(taste: TasteInUse, limits: Limits): CardTaste {
  // The trip a remembered value was learned from, so a reason can name it (TB-MEM-06).
  const entryOf = (entries: RememberedEntry[] = [], value?: string) =>
    entries.find(
      (item) =>
        item.source.type === "trip" &&
        (value === undefined || item.value === value),
    );
  const tripOf = (entries?: RememberedEntry[], value?: string) => {
    const entry = entryOf(entries, value);
    return entry?.source.type === "trip" ? entry.source.tripTitle : undefined;
  };
  const atmosphere = taste.atmosphere?.values[0];
  return {
    interests: taste.interests
      ? taste.interests.values.map((value) => ({
          value,
          label: labelsOf(QUESTIONS.interests, [value])[0].toLowerCase(),
          from: tripOf(taste.interests?.entries, value),
          entry: taste.interests?.entries.find((item) => item.value === value)
            ?.id,
        }))
      : null,
    atmosphere:
      atmosphere === "lively" || atmosphere === "quiet" ? atmosphere : null,
    onFoot: taste.getting_around?.values[0] === "walk",
    means: meansOf(taste),
    ...hardLimits(limits),
    // Null while the food question is open.
    food: taste.food ? limits.dietaryRules : null,
    rememberedFrom: {
      atmosphere: tripOf(taste.atmosphere?.entries),
      onFoot: tripOf(taste.getting_around?.entries),
    },
    rememberedEntry: {
      atmosphere: entryOf(taste.atmosphere?.entries)?.id,
      onFoot: entryOf(taste.getting_around?.entries)?.id,
    },
  };
}

type Discards = Awaited<ReturnType<typeof readDiscards>>;

/** What the traveller's discards on this trip say about what to offer next (TB-CRD-08). */
export async function historyFor(
  tripId: string,
  userId: string,
  /** The trip's discards, from a caller that has already read them. */
  read?: Discards,
): Promise<CardHistory> {
  const discards = read ?? (await readDiscards(db, tripId));
  const strength = (reason: DiscardReason) =>
    // A set is three cards, so three entries make one "said it once".
    Math.min(
      3,
      Math.ceil(discards.filter((d) => d.reason === reason).length / 3),
    );
  const disliked = await getPlaces(
    [
      ...new Set(
        discards
          .filter((d) => d.reason === "not_my_taste")
          .map((d) => d.placeId),
      ),
    ],
    userId,
  );
  return {
    discarded: [...new Set(discards.map((d) => d.placeId))],
    tooFar: strength("too_far"),
    lessTouristy: strength("too_touristy"),
    dislikedKinds: [...new Set(disliked.map((place) => place.kind))],
  };
}

/** Rules a plan breaks, each as its slot and rule. Unknown opening hours are an uncertainty, not a broken rule. */
const brokenRules = (view: PlanView) =>
  new Set(
    view.days
      .flatMap((day) => day.entries)
      .flatMap((entry) =>
        entry.type === "place"
          ? entry.flags
              .filter((flag) => flag.rule !== "hours-unknown")
              .map((flag) => `${entry.slotId} ${flag.rule}`)
          : [],
      ),
  );

/**
 * Whether `after` breaks a rule, at a slot, that `before` does not. Counting
 * them is not enough: a pick can trade one broken rule for another.
 */
export const breaksMore = (after: PlanView, before: PlanView) => {
  const known = brokenRules(before);
  return [...brokenRules(after)].some((broken) => !known.has(broken));
};

const cityOf = (trip: TripDetail, entry: SlotEntry): City | undefined =>
  trip.facts.cities.find(({ city }) => cityKeyOf(city) === entry.cityKey)?.city;

/**
 * What a slot's cards are made from, and the places already shown there, read
 * while it is only the likely slot in focus.
 */
type Ahead = {
  slotId: string;
  saved: CityPlaces;
  history: CardHistory;
  presented: string[];
};

async function readAhead(
  trip: TripDetail,
  { entry }: Slot,
  userId: string,
  gather: boolean,
  discards: Discards,
): Promise<Ahead | null> {
  const city = cityOf(trip, entry);
  if (!city) return null;
  const [saved, history, presented] = await Promise.all([
    readCityPlaces(city, isMeal(entry.kind), userId, gather),
    historyFor(trip.id, userId, discards),
    readPresented(db, trip.id, entry.slotId),
  ]);
  return { slotId: entry.slotId, saved, history, presented };
}

/**
 * The ranked cards for one slot, from the saved places of its city. With
 * `gather`, the provider is asked first: one request at most, and a failure
 * leaves the saved places usable. Null when the slot's city is not known.
 */
export async function cardsFor(
  trip: TripDetail,
  view: PlanView,
  places: Record<string, PlaceDto>,
  userId: string,
  { day, entry }: Slot,
  taste: TasteInUse,
  limits: Limits,
  gather: boolean,
  history: CardHistory | undefined,
  /**
   * The plan the cards are for. With it, a place is offered only if picking
   * it leaves no rule newly broken anywhere in the plan.
   */
  plan: { state: PlanState; context: PlanContext } | undefined,
  /** Used when it fits this slot after all, with nothing to gather. */
  ahead: Ahead | null,
  /** As for contextFor. The gathers keep to the deadline of the caller's request. */
  reads: {
    gatherFoodNear: (city: City, point: Point) => Promise<GatherOutcome>;
    gatherSights: (city: City) => Promise<GatherOutcome>;
    listFoodNear: typeof listFoodNear;
    listSights: typeof listSights;
  },
): Promise<{
  set: CardSet & { sentences: Record<string, Sentence[]> };
  cityName: string;
  gathered: GatherOutcome | null;
  /** The stop the travel on each card is measured from. */
  from: string | null;
  /** The places on the cards. */
  shown: PlaceDto[];
  /** True when the places are the ones read ahead. */
  asRead: boolean;
} | null> {
  const city = cityOf(trip, entry);
  if (!city) return null;

  // The stop just before the slot, when it has a known position. A booking
  // or a transfer in between means there is no stop to measure from. The
  // first slot of a day starts from where the traveller slept, and the slot
  // after a check-in from the stay, when its position is confirmed.
  const earlier = day.entries
    .slice(0, day.entries.indexOf(entry))
    .filter(
      (e) =>
        e.type !== "open" &&
        e.type !== "wander" &&
        e.type !== "breakfast-at-stay" &&
        !(e.type === "commitment" && e.slotId === null && e.start === null),
    );
  const last = earlier.at(-1);
  const stayAt = (stay: CommitmentDto | null | undefined) =>
    stay?.located
      ? {
          name: stay.title,
          latitude: stay.located.latitude,
          longitude: stay.located.longitude,
        }
      : null;
  const before = last?.type === "place" ? places[last.placeId] : undefined;
  const from =
    before && before.latitude !== null && before.longitude !== null
      ? {
          name: before.name,
          latitude: before.latitude,
          longitude: before.longitude,
        }
      : last === undefined
        ? stayAt(morningStayOf(positioned(trip.commitments), day.date, city))
        : last.type === "commitment" && last.travelIn !== undefined
          ? stayAt(trip.commitments.find((c) => c.id === last.commitmentId))
          : null;
  const centre =
    city.latitude === null || city.longitude === null
      ? null
      : { latitude: city.latitude, longitude: city.longitude };
  const near = isMeal(entry.kind) ? (from ?? centre) : null;

  const ready = ahead && placesFor(ahead.saved, city, near);
  const gathered: GatherOutcome | null = !gather
    ? null
    : ready
      ? { status: "ready" }
      : near
        ? await reads.gatherFoodNear(city, near)
        : await reads.gatherSights(city);
  const saved =
    ready ??
    (near
      ? await reads.listFoodNear(city, near, userId)
      : await reads.listSights(city, userId));

  const set = proposeCards({
    slot: {
      id: entry.slotId,
      kind: entry.kind,
      date: day.date,
      start: entry.start,
    },
    cityName: city.name,
    from,
    // A place the traveller has already decided, by name, is not offered again.
    candidates: saved.filter(
      (place) =>
        kindSuitsSlot(place.kind, entry.kind) &&
        !trip.commitments.some(
          (commitment) =>
            commitment.title.trim().toLowerCase() ===
            place.name.trim().toLowerCase(),
        ),
    ),
    taken: [
      ...view.days.flatMap((d) =>
        d.entries.flatMap((e) =>
          // A breakfast place may be chosen again on another day (TB-ITN-21).
          e.type === "place" &&
          !(
            entry.kind === "breakfast" &&
            e.kind === "breakfast" &&
            d.day !== day.day
          )
            ? [e.placeId]
            : [],
        ),
      ),
      ...view.shelf.map((item) => item.placeId),
    ],
    kindsInDay: day.entries.flatMap((e) =>
      e.type === "place" && places[e.placeId] ? [places[e.placeId].kind] : [],
    ),
    namesInPlan: view.days.flatMap((d) =>
      d.entries.flatMap((e) =>
        e.type === "place" && places[e.placeId] ? [places[e.placeId].name] : [],
      ),
    ),
    history:
      history ?? (ready ? ahead.history : await historyFor(trip.id, userId)),
    taste: cardTaste(taste, limits),
    fits: plan
      ? (place) => {
          const applied = applyPlanAction(plan.state, view, {
            type: "pick",
            slotId: entry.slotId,
            placeId: place.id,
          });
          if ("refused" in applied) return false;
          const after = buildPlanView(applied.state, {
            ...plan.context,
            places: { ...plan.context.places, [place.id]: place },
          });
          return !breaksMore(after, view);
        }
      : undefined,
  });
  const shown = saved.filter((place) =>
    set.cards.some((card) => card.placeId === place.id),
  );
  return {
    set,
    cityName: city.name,
    gathered,
    from: from?.name ?? null,
    shown,
    asRead: Boolean(ready),
  };
}

async function proposalFor(
  trip: TripDetail,
  view: PlanView,
  places: Record<string, PlaceDto>,
  userId: string,
  slot: Slot,
  taste: TasteInUse,
  limits: Limits,
  gather: boolean,
  plan: { state: PlanState; context: PlanContext },
  ahead: Ahead | null,
  { word, known, deadline }: Words,
  onProposal: (() => void) | undefined,
): Promise<PlanSnapshot["proposal"]> {
  const found = await cardsFor(
    trip,
    view,
    places,
    userId,
    slot,
    taste,
    limits,
    gather,
    undefined,
    plan,
    ahead,
    {
      gatherFoodNear: (city, point) => gatherFoodNear(city, point, deadline),
      gatherSights: (city) => gatherSights(city, deadline),
      listFoodNear,
      listSights,
    },
  );
  if (!found) return null;
  const { sentences, ...set } = found.set;
  const { cityName, gathered } = found;
  const { day, entry } = slot;
  // What picking each card would mean for its day, from the plan laid out
  // with it (M2): the screen shows it in the slot while a card is pointed at.
  const previews = Object.fromEntries(
    found.shown.flatMap((place) => {
      const applied = applyPlanAction(plan.state, view, {
        type: "pick",
        slotId: entry.slotId,
        placeId: place.id,
      });
      if ("refused" in applied) return [];
      const after = buildPlanView(applied.state, {
        ...plan.context,
        places: { ...plan.context.places, [place.id]: place },
      });
      const preview = pickPreview(after, entry.slotId);
      return preview ? [[place.id, preview] as const] : [];
    }),
  );
  // What is shown is recorded with its sentences (outside any transaction).
  // The records were read for the likely slot only, and before any gathering:
  // another read may have worded the same cards during that.
  const read = ahead?.slotId === entry.slotId ? ahead : null;
  const shown = await shownWords(
    trip.id,
    set.cards.map((card) => ({
      subject: `card:${entry.slotId}:${card.placeId}`,
      sentences: sentences[card.placeId],
    })),
    { word, known: read && found.asRead ? known : undefined, deadline },
  );
  // After the words, never beside them: cards on record as presented bring no
  // proposal message on the next read, so a failure above must come first.
  const fresh = await recordPresented(
    db,
    trip.id,
    entry.slotId,
    set.cards
      .map((card) => card.placeId)
      .filter((id) => !read?.presented.includes(id)),
  );
  set.cards = set.cards.map((card, i) => ({ ...card, reason: shown[i] }));
  // In guided planning a new proposal joins the conversation, naming its
  // slot with the day and the time (TB-AGT-09, TB-AGT-13).
  if (trip.planningMode === "GUIDED" && fresh.length > 0) {
    const slot = { slot: entry.slotId };
    const offer = [
      sentence(
        "proposal-offer",
        "For day {day}, {part} at {start}, I suggest {choice}.",
        [
          computed("day", String(day.day), "slot-of-plan", slot),
          computed(
            "part",
            SLOT_WORDS[entry.kind].toLowerCase(),
            "slot-of-plan",
            slot,
          ),
          computed("start", entry.start, "slot-of-plan", slot),
          computed(
            "choice",
            set.cards.length === 1 ? "this" : "one of these",
            "cards-offered",
            { count: set.cards.length },
          ),
        ],
      ),
    ];
    // Worded on read, as the reasons are, and only when the proposal is new,
    // so a repeat read never pays for it again.
    const worded = word
      ? await wordMessage(offer, deadline).catch(() => ({ fallback: "error" }))
      : { fallback: "off" };
    await appendMessages(db, trip.id, [
      {
        from: "agent",
        body: {
          kind: "proposal",
          slotId: entry.slotId,
          text: "shown" in worded ? worded.shown : fillAll(offer),
          placeNames: set.cards.map((card) => card.name.slice(0, 160)),
        },
        sentences: offer,
        wording: wordingOf(worded),
      },
    ]);
    onProposal?.();
  }
  return {
    ...set,
    cityName,
    previews,
    from: found.from,
    // Without gathering, an empty set may only mean nobody has asked yet.
    status: gathered?.status ?? (set.cards.length === 0 ? "pending" : "ready"),
  };
}

/** How what a plan shows is worded, what is on record already, and until when the model may be waited for. */
type Words = { word: boolean; known?: ShownWording[]; deadline?: Deadline };

/**
 * What is said of who chose a place, before its days (TB-RSN-05). Fixed text:
 * a rewording could turn "I" and "you" around.
 */
const WAYS_CHOSEN: [WhoChose, string][] = [
  ["agent", "I chose this for"],
  ["suggested", "I suggested this and you picked it for"],
  ["traveller", "You chose this for"],
  ["moved", "I chose this place, and you put it on"],
  ["unknown", "This is in your plan for"],
];

/**
 * A card for each place already chosen, so the traveller can look at it
 * again. A place chosen on several days has one card, true of every day:
 * who chose it for which day, and its leg only when every day shares it.
 */
async function chosenCards(
  view: PlanView,
  places: Record<string, PlaceDto>,
  trip: TripDetail,
  /** Who chose the place in each filled slot. */
  who: Record<string, WhoChose>,
  /** The traveller's limits as they are now: what a card says of them is never kept. */
  limits: HardLimits,
  options: Words,
): Promise<Record<string, CardDto>> {
  const cityName = (key: string) =>
    trip.facts.cities.find(({ city }) => cityKeyOf(city) === key)?.city.name ??
    "the city";
  const cards: Record<string, CardDto> = {};
  const words: Record<string, { subject: string; sentences: Sentence[] }> = {};
  const rows = new Map<
    string,
    { day: number; entry: Extract<PlanEntry, { type: "place" }> }[]
  >();
  for (const day of view.days)
    for (const entry of day.entries)
      if (entry.type === "place" && places[entry.placeId])
        rows.set(entry.placeId, [
          ...(rows.get(entry.placeId) ?? []),
          { day: day.day, entry },
        ]);
  for (const [placeId, chosen] of rows) {
    // One sentence for each way it was chosen, with its days.
    const sentences = WAYS_CHOSEN.flatMap(([way, text]) => {
      const mine = chosen.filter(({ entry }) => who[entry.slotId] === way);
      if (mine.length === 0) return [];
      const days = [...new Set(mine.map(({ day }) => String(day)))];
      return [
        fixedSentence(
          `chosen-${way}`,
          `${text} ${days.length > 1 ? "days" : "day"} {day}.`,
          [
            computed("day", list(days), "plan-day", {
              slotId: mine.map(({ entry }) => entry.slotId).join(","),
            }),
          ],
        ),
      ];
    });
    words[placeId] = {
      subject: `card:${chosen[0].entry.slotId}:${placeId}`,
      sentences,
    };
  }
  const ids = Object.keys(words);
  const shown = await shownWords(
    trip.id,
    ids.map((id) => words[id]),
    options,
  );
  ids.forEach((id, i) => {
    const entries = rows.get(id)!.map(({ entry }) => entry);
    const legs = entries.map((entry) => entry.travelIn);
    const { kind } = places[id];
    cards[id] = toOwnCard(
      places[id],
      cityName(places[id].cityKey),
      shown[i],
      limits,
      eatenAt(
        kind,
        entries.some((entry) => isMeal(entry.kind)),
      ),
      new Set(legs.map((leg) => JSON.stringify(leg))).size === 1
        ? legs[0]
        : null,
    );
  });
  for (const item of view.shelf) {
    const place = places[item.placeId];
    if (!place) continue;
    cards[place.id] = toOwnCard(
      place,
      cityName(place.cityKey),
      item.reason ?? "You saved this for later.",
      limits,
      mayEatAt(place.kind),
    );
  }
  return cards;
}

/** The plan's days as they stand, without proposals. Empty while a fact is missing. */
export async function planDays(
  userId: string,
  trip: TripDetail,
  /** Passed by a caller that has already read it. */
  read?: TasteInUse,
): Promise<PlanDay[]> {
  const [saved, taste] = await Promise.all([
    readPlanState(db, trip.id),
    read ?? tasteOf(userId, trip.id),
  ]);
  const state = startingState(saved, trip, taste);
  return buildPlanView(state, await contextFor(trip, state, userId, [], taste))
    .days;
}

/** What a page that shows more than the plan shares with its read. */
type PageRead = {
  /** The trip, when it is already read. */
  trip?: TripDetail;
  /** Called when the read has added a proposal to the conversation. */
  onProposal?: () => void;
  /** When the read stops waiting for the provider and the model. */
  deadline?: Deadline;
};

/**
 * The plan as it stands, with the cards for one slot, or null when the trip
 * is not the traveller's. Reading can gather a city's places (one provider
 * request at most) and records the cards it shows.
 */
export async function loadPlan(
  userId: string,
  tripId: string,
  wanted?: string,
  /** False keeps the provider out of a page load; the screen then asks again. */
  gather = true,
  /** False for a read that shows no reasons, so the model is never asked. */
  word = true,
  page: PageRead = {},
): Promise<PlanSnapshot | null> {
  try {
    return await readPlan(userId, tripId, wanted, gather, word, page);
  } catch (error) {
    // Reading a plan records the cards it shows against the trip. A trip
    // deleted while it is being read is gone, not broken: answer as for
    // any trip that does not exist.
    if (await getTrip(userId, tripId)) throw error;
    return null;
  }
}

/**
 * Reads in two steps, lays the plan out, then records what is shown. A slot
 * whose places have to be gathered, or another than the likely one, adds to
 * that.
 */
async function readPlan(
  userId: string,
  tripId: string,
  wanted: string | undefined,
  gather: boolean,
  word: boolean,
  { trip: read, onProposal, deadline }: PageRead,
): Promise<PlanSnapshot | null> {
  // First what hangs on the trip and the traveller alone. None of it is used
  // before the trip is known to be the traveller's.
  const [trip, saved, personal, said, discards] = await Promise.all([
    read ?? getTrip(userId, tripId),
    readPlanState(db, tripId),
    readProfile(db, userId).then((profile) => profile.entries),
    readTripTaste(db, tripId),
    readDiscards(db, tripId),
  ]);
  if (!trip) return null;
  // The taste a trip goes by starts from the personal profile; what was
  // said for this trip wins (TB-MEM-02). The layout needs it too: the
  // shape of the day moves the day (TB-ITN-08).
  const taste: TasteInUse = tasteInUse(personal, said);
  const state = startingState(saved, trip, taste);
  // Guided planning proposes meals once the food question is answered or
  // skipped (TB-AGT-07). Until then the agent says what it is waiting for.
  const waitsForFood = ({ entry }: Slot) =>
    isMeal(entry.kind) &&
    trip.planningMode === "GUIDED" &&
    taste.food === undefined;

  // A finished build is looked at, not filled: its cards are made only for a
  // slot that was asked for, or they would count as shown unseen (TB-CRD-12).
  const inFocus = (view: PlanView, picks?: PlanState["picks"]) =>
    trip.archived ||
    (saved.build &&
      saved.build.nextDay > view.days.length &&
      !isSlotOf(view, wanted))
      ? null
      : focusSlot(view, wanted, picks);

  // Then what hangs on the choices: the places in the plan, those its cards
  // would be made from, and what is on record for both. Which slot is in
  // focus is known before the places are, unless one in the plan is gone.
  const likely = inFocus(
    buildPlanView(state, layoutOf(trip, taste)),
    state.picks,
  );
  const offering = likely && !waitsForFood(likely) ? likely : null;
  const [context, ahead, known, record] = await Promise.all([
    contextFor(trip, state, userId, [], taste),
    offering && readAhead(trip, offering, userId, gather, discards),
    readWordings(db, tripId, [
      ...Object.entries(state.picks).map(
        ([slotId, { placeId }]) => `card:${slotId}:${placeId}`,
      ),
      ...(offering ? [`card:${offering.entry.slotId}:`] : []),
      ...(saved.build ? ["report:"] : []),
    ]),
    readCardRecord(db, tripId, [
      ...new Set([
        ...Object.values(state.picks).map(({ placeId }) => placeId),
        ...Object.values(saved.build?.built ?? {}),
      ]),
    ]),
  ]);
  const who = Object.fromEntries(
    Object.entries(state.picks).map(([slotId, { placeId }]) => [
      slotId,
      whoChose(
        {
          slotId,
          placeId,
          own: context.places[placeId]?.origin === "USER",
          standsIn: Object.keys(state.picks).filter(
            (slot) => state.picks[slot].placeId === placeId,
          ),
        },
        saved.build?.built ?? null,
        record,
      ),
    ]),
  );

  const view = buildPlanView(state, context);
  const focus = inFocus(view);
  const progress = view.days.length > 0 ? saved.build : null;
  const limits = limitsFor(personal, said);
  const holding = focus !== null && waitsForFood(focus);
  const proposing = focus !== null && !holding;
  const words: Words = { word, known, deadline };
  // The text groups (reasons of chosen places, the proposal's cards and
  // message, the report) each make their own model call, so they are read
  // together: the read waits for the slowest, not their sum.
  const [chosen, proposal, build] = await Promise.all([
    chosenCards(view, context.places, trip, who, hardLimits(limits), words),
    proposing
      ? proposalFor(
          trip,
          view,
          context.places,
          userId,
          focus,
          taste,
          limits,
          gather,
          { state, context },
          ahead,
          words,
          onProposal,
        )
      : null,
    progress
      ? recordedReport(
          trip.id,
          buildReportOf({
            view,
            places: context.places,
            progress,
            who,
            style: briefOf(trip, taste, personal).style,
            dietaryRules: limits.dietaryRules,
            dietaryEntries: limits.entryIds.dietaryRules,
            allergies: limits.allergies,
            allergyEntries: limits.entryIds.allergies,
            cities: trip.facts.cities.map(({ city }) => city.name),
            decided: trip.commitments.length,
          }),
          words,
        )
      : null,
  ]);
  return {
    view,
    chosen,
    proposal,
    holding: holding ? "food" : null,
    shelfOffer: proposing
      ? shelfOffer(view, context.places, focus.entry, limits.dietaryRules)
      : null,
    canUndo: saved.canUndo,
    build,
  };
}

/** The report, once what it says is recorded with its sentences, line by line. */
async function recordedReport(
  tripId: string,
  { report, sentences }: ReturnType<typeof buildReportOf>,
  words: Words,
): Promise<BuildReport> {
  const shown = await shownWords(
    tripId,
    sentences.map((made, i) => ({
      subject: `report:${i + 1}`,
      sentences: made,
    })),
    words,
  );
  return reportShown(report, shown);
}

/** A shelved place that fits the open slot in focus, for the agent to offer (TB-ITN-14). */
function shelfOffer(
  view: PlanView,
  places: Record<string, PlaceDto>,
  entry: SlotEntry,
  /** A place whose listing breaks one is never offered for a meal (TB-MEM-05). */
  rules: string[],
): PlanSnapshot["shelfOffer"] {
  if (entry.type !== "open") return null;
  const place = view.shelf
    .map((item) => places[item.placeId])
    .find(
      (place) =>
        place &&
        place.cityKey === entry.cityKey &&
        kindSuitsSlot(place.kind, entry.kind) &&
        !(isMeal(entry.kind) && deniedRules(place, rules).length > 0),
    );
  return place
    ? { placeId: place.id, name: place.name, slotId: entry.slotId }
    : null;
}

/**
 * One change to a plan, through the replay ledger. The plan is laid out
 * before and after: the action is checked against the first layout, and picks
 * the second has no slot for are moved to the shelf.
 */
export async function runPlanAction(input: {
  userId: string;
  tripId: string;
  control: { operationId: string; expectedRevision: number };
  action: PlanAction;
}): Promise<TripActionOutcome<{ summary: string }>> {
  const { userId, tripId, action } = input;
  // Read while the ledger checks the request, which may answer without it.
  const reading = getTrip(userId, tripId);
  reading.catch(() => undefined);

  return runTripAction({
    userId,
    tripId,
    kind: `plan_${action.type}`,
    control: input.control,
    request: action,
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
    editable: true,
    apply: async (tx) => {
      if (action.type === "undo") {
        // A facts save keeps the facts it replaced: they come back with its
        // picks, in this one step (finding 8), unless the traveller changed
        // them again since. Checked before anything is written, so an undo
        // never happens by half. `trip` is current: the revision matched.
        const [trip, { canUndo, restores }] = await Promise.all([
          reading,
          readPlanState(tx, tripId),
        ]);
        if (!trip) return "not_found";
        if (!canUndo) return new Refusal("There is nothing to undo.");
        let summary = "Undid the last change";
        if (restores !== null) {
          const stored = restoresSchema.safeParse(restores);
          if (!stored.success) {
            return new Refusal("The last change cannot be undone.");
          }
          const undone = undoFacts(trip.facts, stored.data);
          if (Object.keys(undone.facts).length > 0) {
            const saved = await saveTripFacts(tx, userId, tripId, undone.facts);
            if (typeof saved === "string") return saved;
          }
          summary = undone.summary;
        }
        await undoPlan(tx, tripId);
        return { summary };
      }

      if (action.type === "others") {
        // Only real places the traveller was shown can be turned down.
        const known = await getPlaces(action.placeIds, userId);
        if (known.length !== new Set(action.placeIds).size) {
          return new Refusal("Those places are not available.");
        }
        const reasons = [
          ...new Set(
            action.reasons.flatMap((text) => discardReason(text) ?? []),
          ),
        ];
        await recordDiscards(
          tx,
          tripId,
          action.slotId,
          action.placeIds,
          reasons,
          action.note,
        );
        return { summary: "Asked for other places" };
      }

      const [trip, saved, taste] = await Promise.all([
        reading,
        readPlanState(tx, tripId),
        tasteOf(userId, tripId),
      ]);
      if (!trip) return "not_found";
      const state = startingState(saved, trip, taste);
      const adding = "placeId" in action ? [action.placeId] : [];
      const context = await contextFor(trip, state, userId, adding, taste);
      // Only a saved place the traveller may see can join a plan (TB-TRU-01).
      if (adding.some((id) => !context.places[id])) {
        return new Refusal("That place is not available.");
      }

      const applied = applyPlanAction(
        state,
        buildPlanView(state, context),
        action,
      );
      if ("refused" in applied) return new Refusal(applied.refused);
      const settled = settle(
        applied.state,
        buildPlanView(applied.state, context),
      );
      await writePlanVersion(tx, tripId, settled, applied.summary);
      if (action.type === "pick") {
        await recordCard(tx, tripId, action.slotId, action.placeId, "PICKED");
      }
      if (action.type === "save") {
        await recordCard(tx, tripId, "shelf", action.placeId, "SAVED");
      }
      return { summary: applied.summary };
    },
  });
}

/**
 * The city a slot is in, or the trip's first city when no slot is named, with
 * the traveller's hard limits as they are now: what a card outside a plan's
 * read needs.
 */
async function cityAndLimits(
  userId: string,
  tripId: string,
  slotId: string | undefined,
): Promise<{ city: City; limits: HardLimits } | null> {
  const trip = await getTrip(userId, tripId);
  if (!trip) return null;
  const [{ entries }, said] = await Promise.all([
    readProfile(db, userId),
    readTripTaste(db, tripId),
  ]);
  // The days alone: a full read would record proposals nobody is shown here.
  const entry = (await planDays(userId, trip, tasteInUse(entries, said)))
    .flatMap((day) => day.entries)
    .filter(isSlot)
    .find((e) => e.slotId === slotId);
  const cities = trip.facts.cities.map(({ city }) => city);
  const city =
    cities.find((city) => entry && cityKeyOf(city) === entry.cityKey) ??
    cities[0];
  return city ? { city, limits: hardLimits(limitsFor(entries, said)) } : null;
}

/**
 * Records places that came up by the traveller's own search or entry, so a
 * pick of one is told from a pick of a proposed card (TB-RSN-05). A failure
 * is logged and the places are still shown: the plan then claims less.
 */
async function recordFound(tripId: string, places: PlaceDto[]) {
  try {
    await recordPresented(
      db,
      tripId,
      OWN_SEARCH,
      places.map((place) => place.id),
    );
  } catch (error) {
    console.error("Found places could not be recorded", error);
  }
}

export type PlaceSearch =
  | { status: "ok"; cards: CardDto[] }
  | { status: "not_found" | "unavailable" | "capped" };

/**
 * Places by name in the city of a slot, as cards the traveller can pick or
 * save (TB-CRD-10). One provider request, made when the traveller submits.
 */
export async function findTripPlaces(
  userId: string,
  tripId: string,
  slotId: string | undefined,
  text: string,
  deadline?: Deadline,
): Promise<PlaceSearch> {
  const at = await cityAndLimits(userId, tripId, slotId);
  if (!at) return { status: "not_found" };
  const { city, limits } = at;
  const found = await findPlacesByName(city, text, deadline);
  if (found.status !== "ok") return found;
  await recordFound(tripId, found.places);
  return {
    status: "ok",
    cards: found.places.map((place) =>
      toOwnCard(
        place,
        city.name,
        "You searched for this place by name.",
        limits,
        mayEatAt(place.kind),
      ),
    ),
  };
}

/** A place the provider does not know, entered by hand and marked as the traveller's own (TB-CRD-11). */
export async function addTripPlace(
  userId: string,
  tripId: string,
  slotId: string | undefined,
  input: { name: string; kind: PlaceKind },
): Promise<CardDto | null> {
  // The limits come first: a failed read after the place is saved would have
  // a retry add it twice.
  const at = await cityAndLimits(userId, tripId, slotId);
  if (!at) return null;
  const { city, limits } = at;
  const place = await addOwnPlace(userId, city, input);
  await recordFound(tripId, [place]);
  return toOwnCard(
    place,
    city.name,
    "You added this place yourself.",
    limits,
    mayEatAt(place.kind),
  );
}

type OtherTrip = { id: string; title: string };

/** The traveller's other trips that can still change: an archived plan reads a missing place as open. */
const otherTrips = async (userId: string, tripId: string) =>
  (await listTrips(userId)).filter((t) => t.id !== tripId && !t.archived);

/** The traveller's other trips whose plans hold the place, in a slot or on the shelf. */
async function otherTripsHolding(
  client: Parameters<typeof readPlanState>[0],
  trips: { id: string; title: string }[],
  placeId: string,
): Promise<OtherTrip[]> {
  const held: OtherTrip[] = [];
  for (const { id, title } of trips) {
    const { state } = await readPlanState(client, id);
    if (holdsPlace(state, placeId)) held.push({ id, title });
  }
  return held;
}

/**
 * The other trips of this traveller that hold a place they added by hand, so
 * the confirm step can say removing it opens those slots too (TB-CRD-13).
 */
export async function tripsAlsoHolding(
  userId: string,
  tripId: string,
  placeId: string,
): Promise<OtherTrip[] | null> {
  if (!(await getTrip(userId, tripId))) return null;
  const [place] = await getPlaces([placeId], userId);
  if (place?.origin !== "USER") return [];
  const others = await otherTrips(userId, tripId);
  return otherTripsHolding(db, others, placeId);
}

/**
 * Removes a place the traveller added by hand. Any slot holding it reopens
 * and it leaves the shelf, in the same change that deletes it, so the plan
 * never holds a place that is gone (TB-CRD-13).
 */
export async function removeTripPlace(input: {
  userId: string;
  tripId: string;
  placeId: string;
  control: { operationId: string; expectedRevision: number };
}): Promise<TripActionOutcome<{ summary: string }>> {
  const { userId, tripId, placeId } = input;
  const trip = await getTrip(userId, tripId);
  if (!trip) return { status: "not_found" };
  // The place belongs to the traveller and the city, not to one trip.
  const others = await otherTrips(userId, tripId);

  return runTripAction({
    userId,
    tripId,
    kind: "place_remove",
    control: input.control,
    request: { placeId },
    alsoChanges: others.map(({ id }) => id),
    apply: async (tx) => {
      const refused = await findEditable(tx, userId, tripId);
      if (refused) return refused;
      const name = await removeOwnPlace(tx, userId, placeId);
      if (!name) return new Refusal("That place is not one you added.");

      const [saved, taste] = await Promise.all([
        readPlanState(tx, tripId),
        tasteOf(userId, tripId),
      ]);
      const state = startingState(saved, trip, taste);
      const next = forgetPlace(state, placeId);
      const summary = `${name} was removed.`;
      // Every other trip holding it reopens the slot, says so, and moves on a
      // revision so a screen already open on it is brought up to date.
      for (const other of await otherTripsHolding(tx, others, placeId)) {
        const { state: theirs } = await readPlanState(tx, other.id);
        await writePlanVersion(
          tx,
          other.id,
          forgetPlace(theirs, placeId),
          summary,
        );
        await appendMessages(tx, other.id, [
          { from: "agent", body: { kind: "text", text: summary } },
        ]);
        await advanceTripRevision(tx, userId, other.id, undefined);
      }
      const held =
        Object.keys(next.picks).length !== Object.keys(state.picks).length ||
        next.shelf.length !== state.shelf.length;
      if (held) await writePlanVersion(tx, tripId, next, summary);
      return { summary };
    },
  });
}
