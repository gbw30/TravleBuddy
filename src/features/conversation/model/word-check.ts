// The check a reworded sentence passes before it is shown (TB-TRU-04). The
// model is given a template with its gaps still open, so a fact can only
// change through the fixed text around the gaps. A version is shown only when
// it is the template itself: the same words and gaps in the same order, with
// the same characters between them, apart from the changes listed here
// (REPLACEMENTS, CONTRACTIONS and the comma of `sameBetween`).
//
// Why so strict. A looser rule lets untrue sentences through: a dropped
// "about" makes an estimate exact, "to" for "from" turns a journey around, an
// added "are" makes "you asked" into "you are asked", another tense moves a
// fact in time, and the same words in another order say something else ("I
// know enough places ..."). A refusal costs no more than the
// call: the template is shown.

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

/** Why a version is refused. Only `sameSentence` lets one through; the rest name what is wrong with it. */
export type WordingCheck =
  /** A gap missing, added, repeated, or in another order. */
  | "gaps"
  | "digit"
  | "number"
  /** A "not" added, dropped or moved to another word. */
  | "negation"
  | "url"
  | "email"
  /** A capital inside the sentence that the template lacks, or a small first letter. */
  | "capital"
  | "claim"
  | "length"
  | "alphabet"
  /** A character that is not a Latin letter, a space or plain punctuation, and not the template's. */
  | "character"
  /** A word that is neither the template's nor a listed replacement: added, swapped, or in another form. */
  | "unlisted"
  /** A word of the template is gone. */
  | "missing"
  /** No new word, but another order, or a word used more often. */
  | "order"
  /** The right words, with other punctuation or spacing between them. */
  | "punctuation";

const GAP = /\{(\w+)\}/g;
const MAX_LENGTH_RATIO = 1.5;

/**
 * What a version may say instead, one way only: the template's words on the
 * left, in lower case but for "I", and what may stand in their place. A
 * phrase holds as much of the sentence as its sense needs: "is about" may
 * become "is roughly", but "about" alone may not. Nothing else may be added,
 * dropped or put in another form. The developer reviews this list.
 */
export const REPLACEMENTS: readonly (readonly [string, readonly string[]])[] = [
  ["is about", ["is around", "is roughly", "is approximately"]],
  ["fits", ["suits"]],
  ["chose", ["picked", "selected"]],
  ["I chose", ["I have chosen", "I have picked", "I have selected"]],
  ["suggest", ["recommend", "propose"]],
  ["suggesting", ["recommending", "proposing"]],
  ["I suggest", ["I would suggest", "I would recommend", "I would propose"]],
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
];

/** Spelled-out amounts. A version may use one only when the fixed text has it. */
const NUMBER_WORDS = new Set(
  (
    "zero one two three four five six seven eight nine ten eleven twelve " +
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty " +
    "thirty forty fifty sixty seventy eighty ninety hundred thousand dozen " +
    "half once twice couple"
  ).split(" "),
);
const NEGATIONS = new Set(["not", "no", "none", "nothing", "never", "without"]);

/**
 * Contractions read as the words they stand for. Only after these words:
 * "{city}'s" may be a possessive. And only before a space: "Day {day} it's." is
 * no sentence.
 */
const CONTRACTIONS =
  /^(I|you|it|that|there|they|we)'(s|m|re|ll|ve|d)$|^(is|are|was|were|do|does|did|has|have|had|would|could|should)n't$/;
const ENDINGS: Record<string, string> = {
  s: "is",
  m: "am",
  re: "are",
  ll: "will",
  ve: "have",
  d: "would",
};

/**
 * A text as its words and gaps, and what stands between them: `between[i]` is
 * everything before `words[i]`, and the last one everything after the words.
 * A word is plain Latin letters, so any other character, a look-alike letter
 * included, is part of what stands between and is compared exactly.
 */
type Parts = { words: string[]; between: string[] };
const partsOf = (text: string): Parts => {
  const words: string[] = [];
  const between: string[] = [];
  let end = 0;
  for (const { 0: token, index } of text.matchAll(
    /\{\w+\}|[a-z]+(?:['’][a-z]+)*/gi,
  )) {
    between.push(text.slice(end, index));
    end = index + token.length;
    const plain = token.replace(/’/g, "'");
    // The first word is read in lower case, so a phrase is found there too.
    const word =
      words.length === 0 && !/^I\b/.test(plain)
        ? plain[0].toLowerCase() + plain.slice(1)
        : plain;
    const match = CONTRACTIONS.exec(word);
    const found = match?.[1] && text[end] !== " " ? null : match;
    const spelled = found
      ? found[1]
        ? [found[1], ENDINGS[found[2]]]
        : [found[3], "not"]
      : word === "cannot"
        ? ["can", "not"]
        : [word];
    words.push(...spelled);
    if (spelled.length > 1) between.push(" ");
  }
  between.push(text.slice(end));
  return { words, between };
};

const isGap = (word: string | undefined) => word?.startsWith("{") ?? false;

/**
 * Whether what stands before word `i` of the template may become `to`. It
 * stays as it is, but for a comma before one word that joins two gaps
 * ("{days}, in {cities}"). Anywhere else a comma can cut a phrase in two:
 * "{places}, you chose yourself ...".
 */
const sameBetween = (
  { words, between }: Parts,
  i: number,
  to: string,
): boolean =>
  between[i] === to ||
  (between[i] === " " &&
    to === ", " &&
    isGap(words[i - 1]) &&
    !isGap(words[i]) &&
    isGap(words[i + 1]));

/** Whether the words of `phrase` stand in `parts` from `at` on, a space apart. */
const standsAt = (phrase: string[], parts: Parts, at: number) =>
  phrase.every(
    (word, k) =>
      parts.words[at + k] === word &&
      (k === 0 || parts.between[at + k] === " "),
  );

/** Whether the version is the template, apart from the listed changes. `loose` leaves out what stands between. */
function sameSentence(template: Parts, version: Parts, loose = false): boolean {
  const from = (i: number, j: number): boolean => {
    if (!loose && !sameBetween(template, i, version.between[j])) return false;
    if (i === template.words.length) return j === version.words.length;
    if (template.words[i] === version.words[j] && from(i + 1, j + 1))
      return true;
    return REPLACEMENTS.some(([said, others]) => {
      const phrase = said.split(" ");
      return (
        standsAt(phrase, template, i) &&
        others.some((other) => {
          const instead = other.split(" ");
          return (
            standsAt(instead, version, j) &&
            from(i + phrase.length, j + instead.length)
          );
        })
      );
    });
  };
  return from(0, 0);
}

/** Each negation with the word after it. */
const negationsOf = ({ words }: Parts) =>
  words
    .flatMap((word, i) =>
      NEGATIONS.has(word) ? [`${word}:${words[i + 1] ?? ""}`] : [],
    )
    .join();

/** The words a version may hold: the template's, and the replacements they open. */
const knownWords = ({ words }: Parts) => {
  const known = new Set(words.map((word) => word.toLowerCase()));
  for (const [said, others] of REPLACEMENTS)
    if (
      said
        .toLowerCase()
        .split(" ")
        .every((word) => known.has(word))
    )
      for (const word of others.join(" ").split(" ")) known.add(word);
  return known;
};

/** The gaps of a text, in order. */
const gapsOf = (text: string) => (text.match(GAP) ?? []).join();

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

/** Why the version is refused, or null when it may be shown. */
export function checkWording(
  template: string,
  version: string,
): WordingCheck | null {
  // Far too long: refused before the patterns below, which are slow on it.
  if (version.length > template.length * 10) return "length";
  // The same gaps, each as often as in the template, and in the same order.
  if (gapsOf(template) !== gapsOf(version)) return "gaps";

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

  const said = partsOf(template);
  const says = partsOf(version);
  const tooLong = version.length > template.length * MAX_LENGTH_RATIO;
  const capital = (text: string) => /^[A-Z]/.test(text);
  const sameStart = capital(template) === capital(version);
  if (!tooLong && sameStart && sameSentence(said, says)) return null;

  // Refused. What follows only finds the name for it.
  if (negationsOf(said) !== negationsOf(says)) return "negation";
  if (tooLong) return "length";
  if (/[^\P{L}\p{Script=Latin}]/u.test(words)) return "alphabet";
  const plain = /[a-z .,:;!?'’"“”()…\u0001-]/i;
  if ([...words].some((char) => !plain.test(char) && !fixed.includes(char)))
    return "character";
  const known = knownWords(said);
  if (says.words.some((word) => !known.has(word.toLowerCase())))
    return "unlisted";
  if (!sameStart) return "capital";
  if (sameSentence(said, says, true)) return "punctuation";
  return says.words.length < said.words.length ? "missing" : "order";
}
