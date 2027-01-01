import { describe, expect, it } from "vitest";

import { checkWording, REPLACEMENTS, type WordingCheck } from "./word-check";

// The free sentences the app really builds, as they stand in the code. The
// fixed ones (cautions, doubts, diets) never reach the model.
const T = {
  // Card reasons: src/features/recommendations/propose.ts
  travel:
    "It is about a {minutes}-minute {means} from {from}, so it fits your {slot}.",
  city: "It fits your {slot} in {city}.",
  interest: "You said you like {interest}.",
  interestRecalled:
    "I remember from your trip “{trip}” that you like {interest}.",
  tooFar: "You said the last places were too far.",
  lessTouristy: "You asked for somewhere less touristy, and {notability}.",
  quiet: "You asked for quiet places, and {notability}.",
  lively: "You like lively places, and {notability}.",
  onFoot: "You like to get around on foot, and this is a walk away.",
  toldAnd: "{told}, and {adds}.",
  toldBut: "{told}, but {adds}.",
  // Replies: turn.ts here, and src/use-cases/conversation.ts
  allBooked: "Every night has a booked stay.",
  skip: "I will go with what I remember: {answers}.",
  saved: "Got it: {summary}.",
  commitment: "Added to what is already decided: {title} on {day} at {time}.",
  goTo: "Day {day} it is.",
  goToPart: "Day {day} it is, {part}.",
  noted: "Noted: {answers}.",
  readySights: "I know enough to start suggesting places for your days.",
  readyMeals: "I think I know enough to suggest places to eat.",
  pace: "The plan now follows a {pace} pace.",
  remembered: "I will remember that for every trip ({entries}).",
  // The proposal message: src/use-cases/plan.ts
  offer: "For day {day}, {part} at {start}, I suggest {choice}.",
  // The Quick plan report: src/use-cases/build-report.ts
  daysDecided: "{days} in {cities}, planned around {things} already decided.",
  days: "{days} in {cities}.",
  see: "I chose {places} to see.",
  eat: "I chose {places} to eat at.",
  both: "I chose {places}: {see} to see and {eat} to eat at.",
  own: "{places} you chose yourself stayed where {were}.",
  other: "{places} in your plan stayed where {were}.",
  shelf: "{place} is on your shelf.",
  shelfSaved: "You saved it for later.",
  close: "I chose {place}.",
};

/** One of the evaluation's own templates, not one the app builds. */
const NOT_NAMED = "It is not one of the interests you named.";

describe("what a version may change", () => {
  it.each(Object.entries(T))("accepts the template itself: %s", (_, text) => {
    expect(checkWording(text, text)).toBeNull();
  });

  it.each([
    [T.travel, T.travel.replace("It is about", "It's roughly")],
    [T.travel, T.travel.replace("about", "around").replace("fits", "suits")],
    [T.city, "It suits your {slot} in {city}."],
    [T.city, "It fits your {slot}, in {city}."],
    [T.interest, "You said that you like {interest}."],
    [
      T.interestRecalled,
      "I recall from your journey “{trip}” that you like {interest}.",
    ],
    [T.tooFar, "You said the last spots were too far."],
    [T.quiet, "You requested quiet spots, and {notability}."],
    [T.skip, "I'll go with what I recall: {answers}."],
    [T.saved, "Noted: {summary}."],
    [T.noted, "Got it: {answers}."],
    [
      T.readySights,
      "I know enough to begin recommending places for your days.",
    ],
    [T.readyMeals, "I believe I know enough to recommend spots to eat."],
    [T.remembered, "I’ll remember that for every trip ({entries})."],
    [T.offer, "For day {day}, {part} at {start}, I'd recommend {choice}."],
    [
      T.daysDecided,
      "{days} in {cities}, arranged around {things} already settled.",
    ],
    [T.days, "{days}, in {cities}."],
    [T.see, "I have picked {places} to see."],
    [T.own, "{places} you picked yourself stayed where {were}."],
    [T.shelfSaved, "You kept it for later."],
    [T.close, "I picked {place}."],
    [NOT_NAMED, "It isn't one of the interests you named."],
  ])("accepts %s / %s", (template, version) => {
    expect(checkWording(template, version)).toBeNull();
  });

  it("pins the replacements, each opened only by its own words", () => {
    expect(REPLACEMENTS).toEqual([
      ["is about", ["is around", "is roughly", "is approximately"]],
      ["fits", ["suits"]],
      ["chose", ["picked", "selected"]],
      ["I chose", ["I have chosen", "I have picked", "I have selected"]],
      ["suggest", ["recommend", "propose"]],
      ["suggesting", ["recommending", "proposing"]],
      [
        "I suggest",
        ["I would suggest", "I would recommend", "I would propose"],
      ],
      ["I remember", ["I recall"]],
      ["I think", ["I believe"]],
      ["to start", ["to begin"]],
      ["got it", ["noted"]],
      ["noted", ["got it"]],
      ["places", ["spots"]],
      ["you saved", ["you kept"]],
      ["already decided", ["already settled"]],
      ["planned around", ["arranged around"]],
      ["trip", ["journey"]],
      ["you said", ["you said that"]],
      ["asked for", ["requested"]],
    ]);
    for (const [from, tos] of REPLACEMENTS)
      for (const to of tos) {
        expect(checkWording(`{x} ${from} {y}.`, `{x} ${to} {y}.`)).toBeNull();
        expect(checkWording("{x} {y}.", `{x} ${to} {y}.`)).not.toBeNull();
      }
  });
});

describe("gap 1: characters outside the gaps", () => {
  const spoiled = (mark: string) => T.close.replace(".", ` ${mark}.`);
  it.each([
    ["a full-width digit", "５"],
    ["an Arabic digit", "٣"],
    ["a superscript digit", "²"],
    ["a circled digit", "⑤"],
    ["a Roman numeral character", "Ⅳ"],
    ["a fraction", "½"],
    ["a percent sign", "%"],
    ["a euro sign", "€"],
    ["a dollar sign", "$"],
    ["a pound sign", "£"],
    ["a star", "★"],
    ["an asterisk", "*"],
    ["an emoji", "🔥"],
    ["a keycap", "\u20E3"],
    ["an arrow", "→"],
    ["a check mark", "✓"],
    ["a plus", "+"],
    ["a minus", "-"],
    ["a tilde", "~"],
    ["less than", "<"],
    ["greater than", ">"],
    ["an equals sign", "="],
    ["a slash", "/"],
    ["an ampersand", "&"],
    ["a hash", "#"],
    ["a brace", "{"],
    ["a question mark", "?"],
    ["an ellipsis", "…"],
    ["a dash", "—"],
    ["a control character", "\u0007"],
    ["the check's old gap mark", "\u0001"],
    ["a line break", "\n"],
    ["a no-break space", "\u00A0"],
    ["a zero-width space", "\u200B"],
    ["a zero-width joiner", "\u200D"],
    ["a right-to-left mark", "\u200F"],
    ["a right-to-left override", "\u202E"],
    ["a combining stroke", "\u0336"],
    ["a soft hyphen", "\u00AD"],
  ])("refuses %s", (_, mark) => {
    expect(checkWording(T.close, spoiled(mark))).not.toBeNull();
  });

  it.each([
    // "I chose Castle" would become "I chose -Castle", "about a -12-minute".
    [T.travel, T.travel.replace("{minutes}", "-{minutes}")],
    [T.travel, T.travel.replace("{minutes}", ".{minutes}")],
    [T.travel, T.travel.replace("{minutes}", "<{minutes}")],
    [T.travel, T.travel.replace("{minutes}", "{minutes}+")],
    [T.both, T.both.replace("{eat}", "{eat}½")],
    [T.city, T.city.replace("fits", "“fits”")],
    [T.city, T.city.replace(".", "?")],
    // Look-alikes: a Cyrillic "і", a full-width "ｆ", a dotless "ı".
    [T.city, T.city.replace("fits", "fіts")],
    [T.city, T.city.replace("fits", "ｆits")],
    [T.city, T.city.replace("fits", "fıts")],
    [T.city, T.city.replace("fits", "fi\u0336ts")],
  ])("refuses %s / %s", (template, version) => {
    expect(checkWording(template, version)).not.toBeNull();
  });

  it("names the reason", () => {
    expect(checkWording(T.close, spoiled("€"))).toBe("character");
    expect(checkWording(T.close, spoiled("５"))).toBe("character");
    expect(checkWording(T.close, "I, chose {place}.")).toBe("punctuation");
  });

  it("keeps the template's own characters, in their place", () => {
    expect(checkWording("Open 9–17 · {x}.", "Open 9–17 · {x}.")).toBeNull();
    expect(checkWording("Open 9–17 · {x}.", "Open · 9–17 {x}.")).not.toBeNull();
  });
});

describe("gap 2: words dropped, swapped, moved or added", () => {
  it.each<[string, string, string]>([
    // A dropped qualifier: an estimate or a belief said as a fact.
    [
      "an estimate said as exact",
      T.travel,
      "It is a {minutes}-minute {means} from {from}, so it fits your {slot}.",
    ],
    [
      "a belief said as certain",
      T.readyMeals,
      "I know enough to suggest places to eat.",
    ],
    ["what you said, said as true", T.tooFar, "The last places were too far."],
    [
      "one wish turned into its opposite",
      T.lessTouristy,
      "You asked for somewhere touristy, and {notability}.",
    ],
    [
      "a choice no longer the traveller's own",
      T.own,
      "{places} chose yourself stayed where {were}.",
    ],
    ["every night or only one", T.allBooked, "A night has a booked stay."],
    ["a stay that is not booked", T.allBooked, "Every night has a stay."],
    [
      "things no longer said to be decided",
      T.daysDecided,
      "{days} in {cities}, planned around {things}.",
    ],
    [
      "a lasting memory made a single one",
      T.remembered,
      "I will remember that ({entries}).",
    ],
    // A swapped function word before a gap.
    ["from or to", T.travel, T.travel.replace("from {from}", "to {from}")],
    ["at or by", T.offer, T.offer.replace("at {start}", "by {start}")],
    ["at or from", T.offer, T.offer.replace("at {start}", "from {start}")],
    ["in or from", T.city, "It fits your {slot} from {city}."],
    ["in or to", T.days, "{days} to {cities}."],
    ["on or by", T.commitment, T.commitment.replace("on {day}", "by {day}")],
    [
      "at or from",
      T.commitment,
      T.commitment.replace("at {time}", "from {time}"),
    ],
    ["and or or", T.both, T.both.replace("and {eat}", "or {eat}")],
    ["with or without an agent", T.close, "I chose for {place}."],
    // A condition, an alternative or a contrast added, dropped or swapped.
    ["but dropped", T.toldBut, "{told}, and {adds}."],
    ["because added", T.toldAnd, "{told}, because {adds}."],
    ["so made because", T.travel, T.travel.replace("so it", "because it")],
    ["if added", T.city, "If it fits your {slot} in {city}."],
    ["if added", T.allBooked, "If every night has a booked stay."],
    // A small word that turns who did what around, or when.
    [
      "who chose",
      "{who} chose this for day {day}.",
      "This was picked for {who} on day {day}.",
    ],
    ["who asked", T.quiet, "You are asked for quiet places, and {notability}."],
    [
      "who remembers",
      T.remembered,
      "I will have that remembered for every trip ({entries}).",
    ],
    ["was, not is", T.shelf, "{place} was on your shelf."],
    ["would, not has", T.allBooked, "Every night would have a booked stay."],
    ["had, not has", T.allBooked, "Every night had a booked stay."],
    ["will, not now", T.pace, "The plan will now follow a {pace} pace."],
    [
      "would, not will",
      T.remembered,
      "I would remember that for every trip ({entries}).",
    ],
    [
      "an order, not a report",
      T.commitment,
      T.commitment.replace("Added", "Add"),
    ],
    // The same words in another order.
    [
      "enough places",
      T.readySights,
      "I know enough places for your days to start suggesting.",
    ],
    ["a booked night", T.allBooked, "Every booked night has a stay."],
    ["a shelf on a place", T.shelf, "Your shelf is on {place}."],
    [
      "somewhere said to be less",
      T.lessTouristy,
      "You asked less for somewhere touristy, and {notability}.",
    ],
    // A synonym in a sense the template does not have.
    [
      "around is not about",
      T.daysDecided,
      T.daysDecided.replace("around", "roughly"),
    ],
    [
      "around is not about",
      T.onFoot,
      T.onFoot.replace("around", "approximately"),
    ],
  ])("refuses %s: %s / %s", (_, template, version) => {
    expect(checkWording(template, version)).not.toBeNull();
  });

  it.each<[WordingCheck, string, string]>([
    ["missing", T.readyMeals, "I know enough to suggest places to eat."],
    ["unlisted", T.days, "{days} to {cities}."],
    ["order", T.goTo, "It is day {day}."],
    ["order", T.allBooked, "Every booked night has a stay."],
  ])("names the reason: %s", (check, template, version) => {
    expect(checkWording(template, version)).toBe(check);
  });
});

// Accepted by the first form of this rule, and found by an attack on it
// (2027-01-01): none plainly untrue, all closed.
describe("what the attack found", () => {
  it.each([
    [
      "the places, or who chose",
      T.own,
      "{places}, you chose yourself stayed where {were}.",
    ],
    ["a comma inside a phrase", T.shelf, "{place}, is on your shelf."],
    ["a comma inside a phrase", T.pace, "The plan now follows a {pace}, pace."],
    [
      "a remark made a complaint",
      T.tooFar,
      "You said the last places were too far!",
    ],
    ["a stranded contraction", T.goTo, "Day {day} it's."],
    ["a stranded contraction", T.goToPart, "Day {day} it’s, {part}."],
    [
      "a phrase that does not hold",
      T.onFoot,
      T.onFoot.replace("like", "enjoy"),
    ],
    ["a small first letter", T.city, "it fits your {slot} in {city}."],
    ["a small i", T.close, "i chose {place}."],
    ["a small i", T.offer, T.offer.replace("I ", "i ")],
    ["a large ending", T.travel, T.travel.replace("It is", "It'S")],
    ["a large ending", T.offer, T.offer.replace("I suggest", "I'D suggest")],
  ])("refuses %s: %s / %s", (_, template, version) => {
    expect(checkWording(template, version)).not.toBeNull();
  });

  it("refuses a very long answer at once", () => {
    const started = Date.now();
    expect(checkWording(T.close, "a.".repeat(40_000))).toBe("length");
    expect(checkWording(T.close, "{a".repeat(40_000))).toBe("length");
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe("the named refusals", () => {
  it.each<[WordingCheck, string, string]>([
    ["gaps", T.travel, "It is a {minutes}-minute {means}."],
    ["gaps", T.city, "It fits your {slot} in {slot} {city}."],
    ["gaps", T.city, "It fits your {slot} in {where}."],
    ["gaps", T.city, "In {city}, it fits your {slot}."],
    ["digit", T.city, "It fits your {slot} in {city}, 5 stops."],
    ["url", T.city, "It fits your {slot} in {city}, see example.com."],
    ["email", T.city, "It fits your {slot} in {city}, mail a@b.org."],
    ["capital", T.city, "It fits your {slot} in {city} near Monmartre."],
    ["capital", T.city, "It fits Your {slot} in {city}."],
    ["claim", T.city, "A quiet fit for your {slot} in {city}."],
    ["number", T.see, "I chose {places} to see, twelve."],
    ["negation", T.shelf, "{place} is not on your shelf."],
    ["negation", NOT_NAMED, "It is one of the interests you named."],
    ["negation", NOT_NAMED, "It is one of the interests you did not name."],
    ["length", T.close, "I chose {place}, which is a fair way to go."],
    ["gaps", T.close, ""],
    ["alphabet", T.city, "Это fits your {slot} in {city}."],
    ["unlisted", T.city, "It fits your {slot} in {city}, by the river."],
    ["unlisted", T.see, "You chose {places} to see."],
  ])("rejects %s: %s / %s", (check, template, version) => {
    expect(checkWording(template, version)).toBe(check);
  });

  it("compares digits, capitals, claims and addresses as whole tokens", () => {
    expect(checkWording("Open from 12 on.", "Open from 12 on, 2 days.")).toBe(
      "digit",
    );
    expect(checkWording("See Rome now.", "See Ro now.")).toBe("capital");
    expect(checkWording("A bestseller read.", "A best read.")).toBe("claim");
    expect(checkWording("Mail a@b.org now.", "Mail xa@b.org now.")).toBe(
      "email",
    );
    expect(checkWording("See ex.com now.", "See ex.com.au now.")).toBe("url");
  });
});
