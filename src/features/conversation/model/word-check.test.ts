import { describe, expect, it } from "vitest";

import {
  checkWording,
  FUNCTION_WORDS,
  SYNONYMS,
  type WordingCheck,
} from "./word-check";

const TEMPLATE = "It is about a {minutes}-minute {means} from {from}.";

describe("checkWording", () => {
  it("accepts a version that keeps the gaps and adds no fact", () => {
    expect(
      checkWording(TEMPLATE, "Roughly a {minutes}-minute {means} from {from}."),
    ).toBeNull();
  });

  it.each<[WordingCheck, string]>([
    ["gaps", "It is a {minutes}-minute {means}."],
    ["gaps", "About {minutes}-minute {minutes} {means} from {from}."],
    ["gaps", "It is a {minutes}-minute {means} from {where}."],
    ["digit", "It is about a {minutes}-minute {means} from {from}, 5 stops."],
    ["url", "It is a {minutes}-minute {means} from {from}, see example.com."],
    ["email", "A {minutes}-minute {means} from {from}, mail a@b.org."],
    ["capital", "A {minutes}-minute {means} from {from} near Monmartre."],
    ["claim", "A quiet {minutes}-minute {means} from {from}."],
    [
      "length",
      "It is about a {minutes}-minute {means} from {from}, which is a fair way to go if you like.",
    ],
    ["alphabet", "Это {minutes}-minute {means} from {from}."],
  ])("rejects %s", (check, version) => {
    expect(checkWording(TEMPLATE, version)).toBe(check);
  });

  it("allows a sentence start and I, and what the template already says", () => {
    expect(
      checkWording(
        "I chose this quiet place, and Day 2 is free for {who}.",
        "Day 2 is free for {who}. I chose this quiet place.",
      ),
    ).toBeNull();
  });

  it("rejects a negation added or dropped", () => {
    expect(
      checkWording(
        "It is open for the whole visit.",
        "It is not open for the whole visit.",
      ),
    ).toBe("negation");
    expect(
      checkWording(
        "Its opening hours are not known, so check.",
        "Its opening hours are known, so check.",
      ),
    ).toBe("negation");
    expect(
      checkWording(
        "Its opening hours are not known, so check.",
        "Its opening hours are unknown, so check.",
      ),
    ).toBeNull();
    expect(
      checkWording(
        "It does not say whether it opens.",
        "It doesn't say whether it opens.",
      ),
    ).toBeNull();
  });

  it("rejects gaps in another order", () => {
    const from = "A walk from {a} to {b}.";
    expect(checkWording(from, "A walk to {a} from {b}.")).toBe("gaps");
    expect(checkWording(from, "Walk from {a} to {b}.")).toBeNull();
  });

  it("rejects a spelled-out number the template lacks", () => {
    expect(
      checkWording(
        "It is open for the whole visit.",
        "It is open for the whole visit, twenty minutes.",
      ),
    ).toBe("number");
    expect(
      checkWording("It is open once a day.", "Once a day it is open."),
    ).toBeNull();
  });

  it("compares digits, capitals and claims as whole tokens", () => {
    expect(checkWording("Open from 12 on.", "Open from 12 on, 2 days.")).toBe(
      "digit",
    );
    expect(checkWording("Open from 12 on.", "Open on from 12.")).toBeNull();
    expect(checkWording("See Rome now.", "Now see Rome and Ro.")).toBe(
      "capital",
    );
    expect(checkWording("A bestseller read.", "A best read.")).toBe("claim");
    expect(checkWording("Mail a@b.org now.", "Mail xa@b.org now.")).toBe(
      "email",
    );
    expect(checkWording("See ex.com now.", "See ex.com.au now.")).toBe("url");
  });

  it("compares negations by the word they negate, not only by count", () => {
    expect(
      checkWording(
        "It does not say whether it opens.",
        "It says whether it does not open.",
      ),
    ).toBe("negation");
    expect(
      checkWording(
        "{nights} no booked stay yet.",
        "{nights} not a booked stay yet.",
      ),
    ).toBeNull();
  });
});

describe("the allow-list", () => {
  it.each([
    [
      "It fits your {slot} in {city}.",
      "It fits your {slot} in {city}, by the river.",
    ],
    [
      "It is about a {minutes}-minute {means} from {from}, so it fits your {slot}.",
      "It is a short {minutes}-minute {means} away from {from}, so it fits your {slot}.",
    ],
    ["{nights} no booked stay yet.", "You still have {nights} no booked stay."],
    [
      "Its listed hours cover the whole visit.",
      "It will be open when you visit.",
    ],
    ["I chose {places} to see.", "You chose {places} to see."],
    ["It fits your {slot} in {city}.", "It fits your {slot} in {city} nearby."],
  ])(
    "rejects a word the template does not open: %s / %s",
    (template, version) => {
      expect(checkWording(template, version)).toBe("unlisted");
    },
  );

  it.each([
    // A pure reorder.
    ["It fits your {slot} in {city}.", "For your {slot} in {city}, it fits."],
    // A function word changed or added.
    ["It fits your {slot} in {city}.", "This fits your {slot} in {city}."],
    ["Day {day} it is.", "Day {day} it is, then."],
    // An inflection, a contraction and a listed synonym.
    ["I chose {places} to see.", "I have picked {places} to see."],
    [
      "It is about a {minutes}-minute {means} from {from}, so it fits your {slot}.",
      "It's roughly a {minutes}-minute {means} from {from}, so it suits your {slot}.",
    ],
    [
      "For day {day}, {part} at {start}, I suggest {choice}.",
      "On day {day}, for {part} at {start}, I'd recommend {choice}.",
    ],
    ["Got it: {summary}.", "Noted: {summary}."],
    ["{city} is a fine {slot}.", "{city}'s a fine {slot}."],
  ])("accepts %s / %s", (template, version) => {
    expect(checkWording(template, version)).toBeNull();
  });

  it("pins the function words", () => {
    expect(FUNCTION_WORDS).toEqual(
      (
        "a an the it its this that these those there which what " +
        "is are was were be been being am do does did have has had will would " +
        "of in on at for to from with by as into " +
        "and or but so because if then also"
      ).split(" "),
    );
    for (const word of FUNCTION_WORDS)
      expect(
        checkWording("It fits your {slot}.", `It fits your {slot} ${word}.`),
      ).toBeNull();
  });

  it("pins the synonym sets, each opened only by a word of its own", () => {
    expect(SYNONYMS).toEqual([
      ["about", "around", "roughly", "approximately"],
      ["fit", "suit"],
      ["choose", "chose", "chosen", "pick", "select"],
      ["suggest", "recommend", "propose"],
      ["remember", "recall"],
      ["think", "believe"],
      ["start", "begin"],
      ["got", "noted"],
      ["place", "spot"],
      ["save", "keep", "kept"],
      ["decide", "settle"],
      ["plan", "arrange"],
      ["trip", "journey"],
      ["say", "said", "tell", "told"],
      ["like", "enjoy"],
      ["ask", "request"],
      ["you", "your", "yours", "yourself"],
      ["i", "me", "my", "mine", "myself"],
      ["they", "them", "their"],
    ]);
    const base = "The {x} is what it is, and that is";
    for (const set of SYNONYMS)
      for (const word of set) {
        for (const other of set)
          expect(
            checkWording(`${base} ${other}.`, `${base} ${word}.`),
          ).toBeNull();
        expect(checkWording(`${base} it.`, `${base} ${word}.`)).toBe(
          "unlisted",
        );
      }
  });
});
