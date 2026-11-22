// The check a reworded sentence passes before it is shown (TB-TRU-04). The
// model is given a template with its gaps still open, so a fact can only
// change by being written into the fixed text or by moving a gap. This
// rejects both. Outside the gaps a version may use only the template's own
// words, a few reviewed synonyms of them, and function words (developer,
// 2026-11-22): any other word could say something the code never decided.

/**
 * Words that claim something about a place the data does not say. A claim
 * word is rejected only when the template's own fixed text lacks it.
 * The developer reviews this list.
 */
export const CLAIM_WORDS = [
  "quiet",
  "lively",
  "popular",
  "famous",
  "best",
  "top",
  "hidden",
  "authentic",
  "local",
  "cheap",
  "expensive",
  "romantic",
  "family",
  "busy",
  "crowded",
  "must",
  "guaranteed",
  "always",
  "never",
] as const;

export type WordingCheck =
  | "gaps"
  | "digit"
  | "number"
  | "negation"
  | "url"
  | "email"
  | "capital"
  | "claim"
  | "length"
  | "alphabet"
  /** A word that is not the template's, a listed synonym of one, or a function word. */
  | "unlisted";

const GAP = /\{(\w+)\}/g;
const MAX_LENGTH_RATIO = 1.5;

/**
 * Words a version may use anywhere: articles, the pronouns for a thing,
 * plain auxiliaries, prepositions and conjunctions. None of them says
 * anything about a place, a time, an amount, a degree or a person, so "near",
 * "only", "still", "can" and "you" are not here. The developer reviews this list.
 */
export const FUNCTION_WORDS = [
  "a",
  "an",
  "the",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "there",
  "which",
  "what",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "am",
  "do",
  "does",
  "did",
  "have",
  "has",
  "had",
  "will",
  "would",
  "of",
  "in",
  "on",
  "at",
  "for",
  "to",
  "from",
  "with",
  "by",
  "as",
  "into",
  "and",
  "or",
  "but",
  "so",
  "because",
  "if",
  "then",
  "also",
] as const;

/**
 * Words a version may use in place of each other. A set opens only where the
 * template itself has one of its words (or a form of one): "roughly" may
 * stand for "about", never be added to a sentence without it. The person
 * sets keep "you" and "I" from being swapped or added. The developer reviews
 * these sets.
 */
export const SYNONYMS = [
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
] as const;

/** Spelled-out amounts. A version may use one only when the fixed text has it. */
const NUMBER_WORDS = new Set(
  (
    "zero one two three four five six seven eight nine ten eleven twelve " +
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty " +
    "thirty forty fifty sixty seventy eighty ninety hundred thousand dozen " +
    "half once twice couple"
  ).split(" "),
);
/** Each negation, as the one it means. "n't", "cannot" and "unknown" are spelled out first. */
const NEGATIONS = new Map([
  ["not", "not"],
  ["no", "not"],
  ["none", "not"],
  ["nothing", "not"],
  ["never", "never"],
  ["without", "without"],
]);

/** A word cut to the form it shares with its inflections: s, es, ed and ing. */
const stem = (word: string): string => {
  let base = word;
  for (const ending of ["ing", "ed", "es", "s"])
    if (base.endsWith(ending) && base.length - ending.length >= 3) {
      base = base.slice(0, -ending.length);
      break;
    }
  // "planned" and "plan", "saved" and "save": one form for each.
  if (base.length >= 4 && /([^aeiou])\1$/.test(base)) base = base.slice(0, -1);
  if (base.length >= 4 && base.endsWith("e")) base = base.slice(0, -1);
  return base;
};

const CLITICS = new Map([
  ["s", "is"],
  ["ll", "will"],
  ["re", "are"],
  ["ve", "have"],
  ["d", "would"],
  ["m", "am"],
]);
const IRREGULAR_NOT = new Map([
  ["wo", "will"],
  ["ca", "can"],
  ["sha", "shall"],
]);
const FUNCTION = new Set<string>(FUNCTION_WORDS);

/**
 * The words of a text, in lower case and in order, with contractions spelled
 * out ("doesn't" is "does not", "I'd" is "I would"), "cannot" and "unknown"
 * as "can not" and "not known", and each gap as "{}".
 */
const wordsOf = (text: string): string[] =>
  (text.match(/\u0001|['’]?\p{L}+(?:['’]\p{L}+)*/gu) ?? []).flatMap((token) => {
    if (token === "\u0001") return ["{}"];
    const word = token.toLowerCase().replace(/’/g, "'");
    if (word === "cannot") return ["can", "not"];
    if (word === "unknown") return ["not", "known"];
    const [base, clitic] = word.split("'");
    if (clitic === undefined) return [word];
    if (clitic === "t" && base.endsWith("n"))
      return [IRREGULAR_NOT.get(base.slice(0, -1)) ?? base.slice(0, -1), "not"];
    // A possessive ("{city}'s") reads as "is": both are allowed.
    const spelled = CLITICS.get(clitic) ?? clitic;
    return base === "" ? [spelled] : [base, spelled];
  });

/** The stems the template's own words open: theirs, and their synonym sets'. */
function allowedStems(template: string[]): Set<string> {
  const allowed = new Set(
    template
      .filter((word) => !NEGATIONS.has(word) && !FUNCTION.has(word))
      .map(stem),
  );
  for (const set of SYNONYMS) {
    const stems = set.map(stem);
    if (stems.some((one) => allowed.has(one)))
      for (const one of stems) allowed.add(one);
  }
  return allowed;
}

/** The same word for every synonym of a set the template opened. */
const canonical = (word: string): string => {
  const base = stem(word);
  const set = SYNONYMS.find((one) => one.some((w) => stem(w) === base));
  return set ? stem(set[0]) : base;
};

/**
 * Each negation with the word it negates: the next word that is not a
 * function word, or a gap. "does not say" and "says ... does not open" differ.
 */
const negationsOf = (words: string[]): string =>
  words
    .flatMap((word, i) => {
      const kind = NEGATIONS.get(word);
      if (!kind) return [];
      const scope = words
        .slice(i + 1)
        .find((next) => !NEGATIONS.has(next) && !FUNCTION.has(next));
      return [`${kind}:${scope === undefined ? "" : canonical(scope)}`];
    })
    .sort()
    .join();

/** A word that says what a gap is to the sentence; swapping it swaps the facts. */
const DIRECTION = /\b(from|to|into|towards|before|after)\s+$/i;

/** Each gap with the direction word right before it, if any, in order. */
const gapRoles = (text: string): string =>
  [...text.matchAll(GAP)]
    .map(
      ({ 1: gap, index }) =>
        `${DIRECTION.exec(text.slice(0, index))?.[1].toLowerCase() ?? ""}:${gap}`,
    )
    .join();

/** The text with each gap replaced by a mark that is neither a letter nor a digit. */
const fixedText = (text: string) => text.replace(GAP, "\u0001");

/** The whole tokens `pattern` finds, without trailing punctuation. */
const tokens = (pattern: RegExp, text: string, fold = false): Set<string> =>
  new Set(
    (text.match(pattern) ?? []).map((hit) => {
      const bare = hit.replace(/[.,;:!?)"'’]+$/, "");
      return fold ? bare.toLowerCase() : bare;
    }),
  );

/** Whether `version` has a whole token that `template` lacks. */
const adds = (
  pattern: RegExp,
  version: string,
  template: string,
  fold = false,
  allowed: (token: string) => boolean = () => true,
) => {
  const known = tokens(pattern, template, fold);
  return [...tokens(pattern, version, fold)].some(
    (token) => allowed(token) && !known.has(token),
  );
};

const URL_PATTERN =
  /(?:https?:\/\/|www\.)\S+|\b(?:[\w-]+\.)+(?:com|net|org|io|co|uk|app|me)\b(?:\.[a-z]{2,})*/gi;

/** The first check the version fails, or null when it may be shown. */
export function checkWording(
  template: string,
  version: string,
): WordingCheck | null {
  // The same gaps, each as often as in the template, and in the same order.
  if (gapRoles(template) !== gapRoles(version)) return "gaps";

  const fixed = fixedText(template);
  const words = fixedText(version);
  if (adds(/\d+(?:[.,:]\d+)*/g, words, fixed)) return "digit";
  if (adds(/[^\s@]+@[^\s@]+/g, words, fixed, true)) return "email";
  if (adds(URL_PATTERN, words, fixed, true)) return "url";

  const letters = /\p{L}+(?:['’]\p{L}+)?/gu;
  if (adds(letters, words, fixed, true, (word) => NUMBER_WORDS.has(word)))
    return "number";

  for (const { 0: word, index } of words.matchAll(/\p{Lu}[\p{L}'’-]*/gu)) {
    const before = words.slice(0, index).trimEnd();
    const startsSentence = before === "" || /[.!?]$/.test(before);
    if (
      !startsSentence &&
      !/^I(?:['’]\w+)?$/.test(word) &&
      !tokens(/\p{Lu}[\p{L}'’-]*/gu, fixed).has(word)
    )
      return "capital";
  }

  if (
    adds(letters, words, fixed, true, (word) =>
      (CLAIM_WORDS as readonly string[]).includes(word),
    )
  )
    return "claim";
  // Adding a "not", dropping one or moving it turns a fact into its opposite.
  const said = wordsOf(fixed);
  const versionWords = wordsOf(words);
  if (negationsOf(said) !== negationsOf(versionWords)) return "negation";

  if (
    version.trim() === "" ||
    version.length > template.length * MAX_LENGTH_RATIO
  )
    return "length";
  if (/[^\P{L}\p{Script=Latin}]/u.test(words)) return "alphabet";

  const allowed = allowedStems(said);
  if (
    versionWords.some(
      (word) =>
        word !== "{}" &&
        !NEGATIONS.has(word) &&
        !FUNCTION.has(word) &&
        !allowed.has(stem(word)),
    )
  )
    return "unlisted";
  return null;
}
