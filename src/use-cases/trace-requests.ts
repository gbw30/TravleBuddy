import { readCardWordings, type CardWording } from "@/features/conversation";
import { readPlanState } from "@/features/itinerary";
import {
  answerTraceRequest,
  deleteOldTraceRequests,
  listOpenTraceRequests,
  saveTraceRequest,
  type TraceRequest,
} from "@/features/memory";
import {
  TRACE_ABOUT_LABELS,
  TRACE_KEPT_DAYS,
  TRACE_OVERDUE_DAYS,
  type TraceChoice,
  type TraceFormData,
  type TraceRequestInput,
} from "@/features/memory/contracts";
import { getPlaces, readPlaceTrace, type PlaceTrace } from "@/features/places";
import type { PlaceKind } from "@/features/places/contracts";
import { mayEatAt } from "@/features/recommendations/contracts";
import { getTrip, listTrips } from "@/features/trips";
import { NEW_TRIP_TITLE } from "@/features/trips/contracts";
import { accountEmail } from "@/lib/authorization-rules";
import { db } from "@/lib/db";
import { fillAll, type Fact, type Sentence } from "@/lib/wording";

// Asking where a fact about a place comes from (TB-TRU-07 to TB-TRU-10). The
// first half is the form on the Profile page. The second is the command the
// developer reads the requests with, and copies each answer from into an
// email: no screen shows a trace.

/** "14 March 2026" */
const dayOf = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);

/** Names that occur more than once get the words that tell them apart, or else a number. */
function distinct(
  choices: (TraceChoice & { aside: string | null })[],
): TraceChoice[] {
  const alike = (name: string, all: TraceChoice[]) =>
    all.filter((other) => other.name === name);
  const named = choices.map(({ id, name, aside }) => ({
    id,
    name:
      aside && alike(name, choices).length > 1 ? `${name} (${aside})` : name,
  }));
  return named.map((choice) => {
    const same = alike(choice.name, named);
    return same.length > 1
      ? { ...choice, name: `${choice.name} ${same.indexOf(choice) + 1}` }
      : choice;
  });
}

/** What the form starts with. It reads no request, so the page needs no table of them. */
export async function loadTraceForm(userId: string): Promise<TraceFormData> {
  const [trips, email] = await Promise.all([
    listTrips(userId),
    accountEmail(db, userId),
  ]);
  return {
    trips: distinct(
      trips.map(({ id, title, cities, startDate }) => ({
        id,
        name: title === NEW_TRIP_TITLE ? (cities[0] ?? title) : title,
        aside: startDate && dayOf(new Date(`${startDate}T00:00:00Z`)),
      })),
    ),
    email,
  };
}

/** Each place in the trip's plan and in Saved for later. Null when the trip is not the traveller's. */
async function placesIn(userId: string, tripId: string) {
  // Archived and finished trips count too.
  const trip = await getTrip(userId, tripId);
  if (!trip) return null;
  const { state } = await readPlanState(db, tripId);
  const where = new Map(
    state.shelf.map((item) => [item.placeId, "saved for later"]),
  );
  // A slot's id counts dates, not the days of the plan: the two part where a
  // date is lived twice. So the date is said, once the trip has one.
  const start = trip.facts.startDate ?? state.provisionalStart;
  const on = (slotId: string) => {
    const number = Number(/^d(\d+)-/.exec(slotId)?.[1]);
    if (!start) return `day ${number}`;
    return dayOf(
      new Date(Date.parse(`${start}T00:00:00Z`) + (number - 1) * 86_400_000),
    );
  };
  // The first day a place stands on is the one that names it.
  for (const [slotId, pick] of Object.entries(state.picks).reverse())
    where.set(pick.placeId, on(slotId));
  const places = await getPlaces([...where.keys()], userId);
  return places.map(({ id, name }) => ({
    id,
    name,
    aside: where.get(id) ?? null,
  }));
}

/** The places the traveller can ask about in one trip, by name. */
export async function tracePlaces(
  userId: string,
  tripId: string,
): Promise<TraceChoice[] | null> {
  const places = await placesIn(userId, tripId);
  return (
    places &&
    distinct(places).sort((a, b) => a.name.localeCompare(b.name, "en"))
  );
}

/**
 * Passes a request on to the developer. Another's trip and a place that is
 * not in the trip answer the same, so nobody can find out which ids exist. A
 * repeat of an open request answers as if it was sent.
 */
export async function askForTrace(
  userId: string,
  input: TraceRequestInput,
): Promise<"sent" | "not_found" | "no_address" | "too_many"> {
  if (!(await accountEmail(db, userId))) return "no_address";
  const places = await placesIn(userId, input.tripId);
  const place = places?.find(({ id }) => id === input.placeId);
  if (!place) return "not_found";
  const saved = await db.$transaction((tx) =>
    saveTraceRequest(tx, { ...input, userId, placeName: place.name }),
  );
  return saved === "refused" ? "too_many" : "sent";
}

// The command.

/** Which database the command reads, by the rule of prisma.config.ts. Only the name is ever printed. */
export function traceDatabase(
  env: Record<string, string | undefined>,
): { name: string; url: string } | { refused: string } {
  const target = env.DB_TARGET;
  if (target && target !== "qa" && target !== "prod") {
    return {
      refused: "DB_TARGET must be qa or prod, or not set for development.",
    };
  }
  const name = target || "development";
  const prefix = target ? `${target.toUpperCase()}_` : "";
  const url = env[`${prefix}DIRECT_URL`] ?? env[`${prefix}DATABASE_URL`];
  return url
    ? { name, url }
    : { refused: `No address is set for the ${name} database.` };
}

/** One sentence for a failure. An error's own words can hold the database's address, so they are left out. */
export function traceFailure(error: unknown, database: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "P2021") {
    return `The table of trace requests does not exist in the ${database} database: its migration is not applied there.`;
  }
  const shown =
    typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : "";
  return `The ${database} database could not be read${shown}.`;
}

/**
 * Text someone else wrote, safe to print on one line of a terminal and to
 * copy into an email: no control characters, and none that turn the
 * direction of the text around.
 */
const clean = (text: string) =>
  text
    .replace(/[\r\n\t\u2028\u2029]+/g, " ")
    .replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "");

const DAY_MS = 86_400_000;
const daysAgo = (date: Date, now: Date) => {
  const days = Math.floor((now.getTime() - date.getTime()) / DAY_MS);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
};
const isOverdue = ({ createdAt }: TraceRequest, now: Date) =>
  now.getTime() - createdAt.getTime() > TRACE_OVERDUE_DAYS * DAY_MS;

/** "14 March 2026, 10:22 UTC" */
function when(date: Date): string {
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
  return `${dayOf(date)}, ${time} UTC`;
}

/** The same words for the answer and, 90 days later, for finding it in the mailbox. */
const subjectOf = ({ id, placeName }: TraceRequest) =>
  `Subject: Where a fact about ${clean(placeName)} comes from (request ${id.slice(0, 8)})`;

/** The kept tags whose name passes, each as the record wrote it. */
const tagLines = (
  tags: Record<string, string>,
  wanted: (tag: string) => boolean = () => true,
) =>
  Object.entries(tags)
    .filter(([tag]) => wanted(tag))
    .map(([tag, value]) => `Tag: ${clean(tag)} = ${clean(value)}`);

function hoursTags({ tags, openingHours }: PlaceTrace): string[] {
  if (!tags) {
    return [
      openingHours
        ? `Tag: not kept. The opening hours stored with the place are: ${clean(openingHours)}`
        : "Tag: not kept. No opening hours are stored with the place.",
    ];
  }
  return [
    ...(tags.opening_hours
      ? []
      : ["Tag: the record had no opening_hours tag when it was fetched."]),
    ...tagLines(tags, (tag) =>
      ["opening_hours", "check_date:opening_hours", "check_date"].includes(tag),
    ),
  ];
}

function foodTags({ tags, serves, servesNot }: PlaceTrace): string[] {
  if (!tags) {
    const stored = [
      serves.length > 0 && `serves ${serves.join(", ")}`,
      servesNot.length > 0 && `does not serve ${servesNot.join(", ")}`,
    ].filter(Boolean);
    return [
      stored.length > 0
        ? `Tag: not kept. The food rules stored with the place are: ${stored.join("; ")}`
        : "Tag: not kept. No food rules are stored with the place.",
    ];
  }
  const lines = tagLines(tags, (tag) => tag.startsWith("diet:"));
  if (lines.length === 0) {
    return [
      "Tag: the record had no diet:* tag when it was fetched, so its food rules are unknown.",
    ];
  }
  const implied =
    serves.includes("vegetarian") &&
    !["yes", "only"].includes(tags["diet:vegetarian"] ?? "");
  return implied
    ? [
        ...lines,
        "A place that serves vegan food counts as serving vegetarian food.",
      ]
    : lines;
}

/** Source, record, tags, last edit and fetch time (TB-TRU-09). What was not kept is said, never guessed. */
function sourceLines(
  place: PlaceTrace | null,
  name: string,
  tags: string[],
): string[] {
  if (!place) {
    return [
      `${name} is no longer stored, so its source, record, tag, last edit and fetch time are not kept.`,
    ];
  }
  const now =
    "This describes the place as it is stored now. It can differ from what you saw.";
  if (place.origin === "USER") {
    return [
      `You added ${name} yourself. Its name and its kind are what you entered, and nothing about it came from a map or a listing.`,
      "",
      now,
    ];
  }
  if (place.origin === "SAMPLE") {
    return [
      `${name} is a sample place, made for tests and demonstrations. Its facts do not come from a real listing, so there is no source to name.`,
      "",
      now,
    ];
  }
  const ref = place.originRef && clean(place.originRef);
  return [
    "Source: OpenStreetMap",
    ref
      ? `Record: ${ref.replace("/", " ")}, https://www.openstreetmap.org/${ref}`
      : "Record: not kept",
    ...tags,
    `Last edit of the record: ${place.lastEditedAt ? when(place.lastEditedAt) : "not kept"}`,
    `Fetched by TravleBuddy: ${place.fetchedAt ? when(place.fetchedAt) : "not kept"}`,
    "",
    now,
  ];
}

/** Where one fact of a sentence came from. Its refs and inputs stay out: the traveller never saw them. */
function originOf({ value, source }: Fact, sample: boolean): string {
  if (source.type === "computation") {
    return "worked out by TravleBuddy from your plan";
  }
  if (source.type === "place") {
    if (sample) return "from the sample data";
    return [
      "from the place's listing",
      source.tag ? `tag ${source.tag}` : "tag not kept",
      source.fetchedAt
        ? `fetched ${when(new Date(source.fetchedAt))}`
        : "fetch time not kept",
    ].join(", ");
  }
  // The card's own words for a question nobody answered (propose.ts).
  if (value.startsWith("You have not told me")) {
    return "there was no answer from you yet";
  }
  // One fact can rest on several refs. A remembered value can be learned, so
  // "you told me" could be untrue.
  const origins = source.ref
    .split(",")
    .map((ref) =>
      ref.startsWith("profile:")
        ? "from your profile, which holds what you told TravleBuddy and what it learned from your trips"
        : "from your answers for this trip",
    );
  return [...new Set(origins)].join(", and ");
}

/** Sentences with no gap for a fact, by their template: what they rest on. */
const WITHOUT_FACTS: Record<string, string> = {
  "hours-listed":
    "worked out by TravleBuddy from the opening hours in the place's listing, tag opening_hours",
  "hours-sample": "worked out by TravleBuddy from made-up sample hours",
  "hours-unknown":
    "TravleBuddy had no opening hours for this place that it could read",
  "too-far": "from what you said when you asked for other places",
};

/** Sentences that record only the place's half as a fact: what the traveller's half rests on. */
const ABOUT_YOU: Record<string, string> = {
  "quiet-said": "from what you told TravleBuddy about the atmosphere you like",
  "lively-said": "from what you told TravleBuddy about the atmosphere you like",
  "less-touristy": "from what you said when you asked for other places",
};

/**
 * The sentences an answer may repeat. A card can also say which food or
 * allergy rule a traveller has: an email never does (TB-TRU-09). So a sentence
 * is repeated only when it is named here, and a new one is left out until it
 * is.
 */
const REPEATED =
  /^(chosen(-(agent|suggested|traveller|moved|unknown|days))?|slot-(city|travel)|told(-and-adds|-but-adds)?|(interest|quiet|lively|on-foot)-(said|recalled)|too-far|less-touristy|hours-(listed|sample|open|unknown))$/;
const aboutFood = ({ template }: Sentence) => /^(diet|allergy)-/.test(template);

/** The sentence without the title of another trip: a traveller can write anything there. */
const withoutTitle = (made: Sentence): Sentence => ({
  ...made,
  facts: made.facts.map((fact) =>
    fact.gap === "trip"
      ? { ...fact, value: "(its title is left out here)" }
      : fact,
  ),
});

/** What an answer says of a food or allergy rule: that one counted and where it stands, never which. */
function foodRuleLines(sentences: Sentence[], sample: boolean): string[] {
  const facts = sentences.filter(aboutFood).flatMap((made) => made.facts);
  const origins = (type: Fact["source"]["type"]) => [
    ...new Set(
      facts
        .filter(({ source }) => source.type === type)
        // Any tag it names would name the rule.
        .map(({ source }) =>
          originOf(
            {
              gap: "",
              value: "",
              source:
                source.type === "place" ? { ...source, tag: "diet:*" } : source,
            },
            sample,
          ),
        ),
    ),
  ];
  const yours = origins("traveller");
  const places = origins("place");
  return [
    `- A food or allergy rule of yours played a part${yours.length > 0 ? `: ${yours.join("; ")}` : ""}. This email does not say which rule. You can see your rules when you are signed in.`,
    ...(places.length > 0
      ? [`- What the card said of the place's food: ${places.join("; ")}`]
      : []),
  ];
}

/** The words once on the card, and where each fact the traveller could read in them came from. */
function wordingLines(
  { shown, sentences, createdAt }: CardWording,
  sample: boolean,
): string[] {
  const repeated = sentences
    .filter(({ template }) => REPEATED.test(template))
    .map(withoutTitle);
  const aside = repeated.length < sentences.length;
  const rests = repeated.flatMap((made: Sentence): [string, string][] => {
    if (made.facts.length > 0) {
      return made.facts.map((fact) => [fact.value, originOf(fact, sample)]);
    }
    const template =
      sample && made.template === "hours-listed"
        ? "hours-sample"
        : made.template;
    return [
      [
        made.text,
        WITHOUT_FACTS[template] ??
          "where this comes from was not kept separately",
      ],
    ];
  });
  return [
    // The sentences are quoted, never the words shown: reworded ones could say more.
    ...(repeated.length > 0
      ? [
          `From ${when(createdAt)}, its card said${aside ? ", among other things" : ""}${shown === fillAll(sentences) ? "" : ", in these or similar words"}:`,
          `"${clean(fillAll(repeated))}"`,
        ]
      : [`From ${when(createdAt)}, its card gave a reason:`]),
    ...rests
      .filter(([words]) => shown.includes(words))
      .map(([words, origin]) => `- "${clean(words)}": ${origin}`),
    ...repeated.flatMap(({ template }) =>
      ABOUT_YOU[template]
        ? [`- What it says about you: ${ABOUT_YOU[template]}`]
        : [],
    ),
    ...(sentences.some(aboutFood) ? foodRuleLines(sentences, sample) : []),
    ...(sentences.some(
      (made) => !REPEATED.test(made.template) && !aboutFood(made),
    )
      ? ["- Something else it said is left out of this email."]
      : []),
    "",
  ];
}

/**
 * The newest words on the card. Once a place is in the plan these may only
 * say who chose it ("chosen" and "chosen-days" before issue 106), so the
 * newest that give a reason come with them. What the card shows now can be
 * older words again, or words that are not on record.
 */
function reasonLines(
  wordings: CardWording[],
  place: PlaceTrace | null,
): string[] {
  const sample = place?.origin === "SAMPLE";
  const givesReason = ({ sentences }: CardWording) =>
    sentences.some(({ template }) => !/^chosen(-|$)/.test(template));
  const shown = [...new Set([wordings[0], wordings.find(givesReason)])].flatMap(
    (wording) => wording ?? [],
  );
  if (shown.length === 0) {
    return ["The words on its card were not kept for this trip.", ""];
  }
  return [
    ...shown.flatMap((wording) => wordingLines(wording, sample)),
    // What a card adds about the rules of today is not kept with its words.
    ...(place &&
    mayEatAt(place.kind as PlaceKind) &&
    !shown.some(({ sentences }) => sentences.some(aboutFood))
      ? [
          "On a place to eat, the card also says what is known about your food and allergy rules, if you gave any. This email does not repeat that.",
          "",
        ]
      : []),
    `These are the newest words kept for its card${shown.length > 1 ? ", and the newest that give a reason" : ""}. The card can show others now.`,
    "",
  ];
}

/** The body of the answer, by the kind of fact asked about. */
function bodyOf(
  request: TraceRequest,
  place: PlaceTrace | null,
  wordings: CardWording[],
): string[] {
  const name = clean(request.placeName);
  const source = (tags: string[] = []) => sourceLines(place, name, tags);
  switch (request.about) {
    case "hours":
      return [
        `You asked where the opening hours of ${name} come from.`,
        "",
        ...source(place ? hoursTags(place) : []),
      ];
    case "food":
      return [
        `You asked where the food rules for ${name} come from.`,
        "",
        ...source(place ? foodTags(place) : []),
      ];
    case "reason":
      return [
        `You asked where the reason on the card of ${name} comes from.`,
        "",
        ...reasonLines(wordings, place),
        ...source(),
      ];
    case "other":
      return [
        `You asked about ${name}.`,
        "",
        "[WRITE YOUR ANSWER HERE]",
        "",
        ...source(),
      ];
  }
}

/** One open request, with its answer ready to copy. */
async function requestLines(
  request: TraceRequest,
  now: Date,
): Promise<string[]> {
  const { userId, tripId, placeId, about, note, createdAt } = request;
  const [email, place, wordings] = await Promise.all([
    accountEmail(db, userId),
    readPlaceTrace(placeId, userId),
    about === "reason" ? readCardWordings(db, tripId, placeId) : [],
  ]);
  const tags = place?.tags ? tagLines(place.tags) : [];
  return [
    `Request ${request.id}`,
    `Asked: ${when(createdAt)} (${daysAgo(createdAt, now)})${isOverdue(request, now) ? " OVERDUE" : ""}`,
    `About: ${TRACE_ABOUT_LABELS[about]}`,
    ...(note
      ? [
          "Their note, in their own words:",
          ...note
            .split(/[\r\n\u2028\u2029]+/)
            .map((line) => `  | ${clean(line)}`),
          "If they ask for their own data, answer it as a request for personal data, not with the text below.",
        ]
      : ["No note."]),
    "",
    email
      ? `To: ${clean(email)}`
      : "To: this account has no email address any more, so it can't be answered",
    subjectOf(request),
    "Body:",
    "Hello,",
    "",
    ...bodyOf(request, place, wordings),
    "",
    "TravleBuddy",
    ...(about === "other"
      ? [
          "",
          "For you, not for the email, the tags kept with the place:",
          ...(tags.length > 0 ? tags : ["None."]),
        ]
      : []),
  ];
}

async function listRequests(database: string, now: Date): Promise<string> {
  const open = await listOpenTraceRequests(db);
  const overdue = open.filter((request) => isOverdue(request, now)).length;
  const blocks = [
    `Database: ${database}. ${open.length} open, ${overdue} overdue.`,
  ];
  for (const request of open) {
    blocks.push((await requestLines(request, now)).join("\n"));
  }
  return blocks.join(`\n\n${"=".repeat(60)}\n\n`);
}

/** Closes a request, and deletes the old ones with it: nothing runs in the background (TB-TRU-10). */
async function closeRequest(id: string, now: Date): Promise<string | null> {
  const deleted = await db.$transaction(async (tx) =>
    (await answerTraceRequest(tx, id, now))
      ? deleteOldTraceRequests(tx, now)
      : null,
  );
  if (!deleted) return null;
  return [
    `Marked as answered: ${clean(id)}`,
    ...(deleted.length > 0
      ? [
          `Deleted, answered more than ${TRACE_KEPT_DAYS} days ago: ${deleted.length}. Delete these in the mailbox too:`,
          ...deleted.map((request) => `  ${subjectOf(request)}`),
        ]
      : ["No older request was due to be deleted."]),
    // A request that went with its trip or account left no subject to print.
    `In the mailbox, also delete every sent answer older than ${TRACE_KEPT_DAYS} days with a subject like "Where a fact about ... comes from (request ...)": a request deleted with its trip is not named here.`,
  ].join("\n");
}

/** What `npm run trace:requests` prints, and the code it ends with. */
export async function runTraceCommand(
  args: string[],
  database: string,
  now = new Date(),
): Promise<{ text: string; code: number }> {
  if (args.length === 0) {
    return { text: await listRequests(database, now), code: 0 };
  }
  const [command, id] = args;
  if (command !== "answered" || !id || args.length > 2) {
    return {
      text: "Use: npm run trace:requests, or npm run trace:requests -- answered <id>",
      code: 1,
    };
  }
  const closed = await closeRequest(id, now);
  return closed === null
    ? {
        text: `No open request has the id ${clean(id)}: it is unknown or already answered. Nothing was changed.`,
        code: 1,
      }
    : { text: `Database: ${database}.\n${closed}`, code: 0 };
}
