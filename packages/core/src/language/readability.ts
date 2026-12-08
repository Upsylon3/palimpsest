import { SPELLINGS } from "./orthography";

/**
 * The readability rules for words and names, in one place so that root building
 * (phonology.ts), word pieces (morphology.ts), sound change (sound-change.ts), the lexicon and
 * the name check (names.ts) cannot drift apart.
 *
 * Phoneme rules, over the symbols of phonology.ts:
 * - at most 2 vowels and 3 consonants in a row;
 * - no "u" right after "kw", or after a "w" that ends a cluster ("sw", "tw", "dw", "kw", "gw");
 *   a single "w" before "u" ("wu") is fine;
 * - a word's first consonant run is an onset (`isOnset`), and every consonant run between two
 *   vowels splits into a coda (`isCoda`) and an onset.
 *
 * Letter rules, over spelled text (`lettersReadable`):
 * - at most 2 vowel letters in a row (a e i o u and the accented vowels; a "u" right after "q"
 *   is part of "qu" and not a vowel);
 * - at most 3 consonant letters in a row; "y", the apostrophe and the space end both kinds of run;
 * - no "quu", and no "wu" after s, t, d, k, c or g;
 * - no doubled h, j, q, v, w, x or y, which English never writes.
 * And at the start of a word or name (`startReadable`): the letters before the first vowel spell
 * an allowed onset, and the first letter is not doubled.
 */

/** Splits a phoneme string ("k+a+r") into phonemes; "" gives none. */
export const split = (s: string): string[] => (s === "" ? [] : s.split("+"));

/** Most vowel phonemes, and most consonant phonemes, in a row. */
export const MAX_VOWEL_RUN = 2;
export const MAX_CONSONANT_RUN = 3;

/** Most vowel letters, and most consonant letters, in a row. */
export const MAX_VOWEL_LETTERS = 2;
export const MAX_CONSONANT_LETTERS = 3;

/**
 * Two-consonant onsets: only clusters an English reader can say. A stop and a liquid (but
 * not "tl" or "dl"), "fr", "thr", "shr", "fl", "s" before p t k m n l w, and "tw", "dw", "kw", "gw".
 */
export const ONSET_PAIRS: readonly string[] = [
  ...["pl", "pr", "bl", "br", "tr", "dr", "kl", "kr", "gl", "gr"].map((c) => `${c[0]}+${c[1]}`),
  "f+r",
  "th+r",
  "sh+r",
  "f+l",
  ...["p", "t", "k", "m", "n", "l", "w"].map((c) => `s+${c}`),
  "t+w",
  "d+w",
  "k+w",
  "g+w",
];

/** Three-consonant onsets: "s" before a pair that starts with p, t or k ("spr", "str", "skw"). */
const ONSET_TRIPLES: readonly string[] = ONSET_PAIRS.filter((c) => /^[ptk]\+/.test(c)).map(
  (c) => `s+${c}`,
);

/** Two-consonant codas: only clusters an English reader can say. */
// prettier-ignore
export const CODA_PAIRS: readonly string[] = [
  "n+t", "n+d", "n+k", "m+p", "l+t", "l+d", "l+k", "l+p", "l+f", "l+m", "l+s",
  "r+t", "r+d", "r+k", "r+n", "r+m", "r+s", "s+t", "s+k", "s+p", "f+t", "k+t", "k+s",
];

/**
 * Consonants that never end a syllable on their own: "h" and "w" read as part of the vowel,
 * "kw" would meet a following "u" as "quu", "ny" and "y" read as a vowel before another
 * consonant ("Tazdinypa", "Wiybek"), and "zh", "gh" and "dh" make clusters no English word has
 * ("Saizhgax", "Gighbou", "Todhbiz"). "kh" and "x" stay ("Akhtar", "Maxmu").
 */
export const NO_CODA: ReadonlySet<string> = new Set(["h", "w", "kw", "ny", "y", "zh", "gh", "dh"]);

/** Consonants that a following "w" turns into an onset cluster: "u" never follows that "w". */
export const W_CLUSTER: ReadonlySet<string> = new Set(
  ONSET_PAIRS.filter((c) => c.endsWith("+w")).map((c) => c.split("+")[0]!),
);

const ONSETS: ReadonlySet<string> = new Set([...ONSET_PAIRS, ...ONSET_TRIPLES]);
const CODAS: ReadonlySet<string> = new Set(CODA_PAIRS);

/** True if the consonants can start a syllable: none, a single consonant other than "ng", or an allowed cluster. */
export function isOnset(run: readonly string[]): boolean {
  if (run.length === 0) return true;
  if (run.length === 1) return run[0] !== "ng";
  return ONSETS.has(run.join("+"));
}

/** True if the consonants can end a syllable: none, a single consonant not in NO_CODA, or an allowed cluster. */
export function isCoda(run: readonly string[]): boolean {
  if (run.length === 0) return true;
  if (run.length === 1) return !NO_CODA.has(run[0]!);
  return CODAS.has(run.join("+"));
}

/** True if a consonant run between two vowels splits into a coda and an onset. */
export function splitsMedially(run: readonly string[]): boolean {
  for (let cut = 0; cut <= run.length; cut++) {
    if (isCoda(run.slice(0, cut)) && isOnset(run.slice(cut))) return true;
  }
  return false;
}

/** The consonants of a phoneme list, in order: place suffixes of one language never share one ("ne" and "nu" do). */
export function consonantSkeleton(
  phonemes: readonly string[],
  isConsonant: (ph: string) => boolean,
): string {
  return phonemes.filter(isConsonant).join("+");
}

/** True if the "u" at `i` follows "kw", or a "w" that ends a cluster with s, t, d, k or g. */
function barredU(word: readonly string[], i: number): boolean {
  if (word[i] !== "u" || i === 0) return false;
  const prev = word[i - 1];
  if (prev === "kw") return true;
  return prev === "w" && i >= 2 && W_CLUSTER.has(word[i - 2]!);
}

/** At most 2 vowels and 3 consonants in a row, and no barred "u". The rule for word pieces. */
export function runsReadable(
  word: readonly string[],
  isConsonant: (ph: string) => boolean,
): boolean {
  let vowelRun = 0;
  let consonantRun = 0;
  for (let i = 0; i < word.length; i++) {
    if (isConsonant(word[i]!)) {
      vowelRun = 0;
      if (++consonantRun > MAX_CONSONANT_RUN) return false;
    } else {
      consonantRun = 0;
      if (++vowelRun > MAX_VOWEL_RUN) return false;
      if (barredU(word, i)) return false;
    }
  }
  return true;
}

/**
 * The rule for a whole word (a root): a consonant and a vowel, `runsReadable`, a first
 * consonant run that is an onset, and every run between two vowels split into a coda and an
 * onset. The last run (a final coda) is not checked.
 */
export function wordReadable(
  word: readonly string[],
  isConsonant: (ph: string) => boolean,
): boolean {
  if (!runsReadable(word, isConsonant)) return false;
  let hasVowel = false;
  let hasConsonant = false;
  let i = 0;
  while (i < word.length) {
    if (!isConsonant(word[i]!)) {
      hasVowel = true;
      i++;
      continue;
    }
    hasConsonant = true;
    let j = i;
    while (j < word.length && isConsonant(word[j]!)) j++;
    const run = word.slice(i, j);
    if (i === 0) {
      if (!isOnset(run)) return false;
    } else if (j < word.length && !splitsMedially(run)) return false;
    i = j;
  }
  return hasVowel && hasConsonant;
}

const VOWEL_LETTERS: ReadonlySet<string> = new Set("aeiouáéíóúâêôäëöü");
const BREAK_LETTERS: ReadonlySet<string> = new Set("y' ");

/**
 * The letters of a spelled text as classes: "v" a vowel letter, "c" a consonant letter, "-"
 * a letter that ends both kinds of run (y, apostrophe, space). A "u" right after "q" is part
 * of "qu" and is left out.
 */
export function letterClasses(text: string): string {
  const lower = text.toLowerCase();
  let out = "";
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i]!;
    if (i > 0 && lower[i - 1] === "q" && (ch === "u" || ch === "ú" || ch === "ü")) continue;
    out += VOWEL_LETTERS.has(ch) ? "v" : BREAK_LETTERS.has(ch) ? "-" : "c";
  }
  return out;
}

/** How many of the last classes of `classes` are `cls`. */
export function trailingRun(classes: string, cls: "v" | "c"): number {
  let n = 0;
  while (n < classes.length && classes[classes.length - 1 - n] === cls) n++;
  return n;
}

/** How many of the first classes of `classes` are `cls`. */
export function leadingRun(classes: string, cls: "v" | "c"): number {
  let n = 0;
  while (n < classes.length && classes[n] === cls) n++;
  return n;
}

const BARRED_U_LETTERS = /q[uúü][uúü]|[stdkcg]w[uúü]/;
/** Letters English never writes twice in a row ("Pishhe", "Doravvi"). */
const BARRED_DOUBLES = /([hjqvwxy])\1/;

/**
 * The letter rules: at most 2 vowel and 3 consonant letters in a row, no "quu", no "wu" after
 * s t d k c g, and no doubled h, j, q, v, w, x or y.
 */
export function lettersReadable(text: string): boolean {
  const classes = letterClasses(text);
  if (classes.includes("v".repeat(MAX_VOWEL_LETTERS + 1))) return false;
  if (classes.includes("c".repeat(MAX_CONSONANT_LETTERS + 1))) return false;
  const lower = text.toLowerCase();
  return !BARRED_U_LETTERS.test(lower) && !BARRED_DOUBLES.test(lower);
}

const ACCENT_FOLD: Readonly<Record<string, string>> = {
  á: "a",
  é: "e",
  í: "i",
  ó: "o",
  ú: "u",
  â: "a",
  ê: "e",
  ô: "o",
  ä: "a",
  ë: "e",
  ö: "o",
  ü: "u",
};

/** The letters before a text's first vowel letter, lowercased, unaccented, with "qu" read as "q". */
function initialLetters(text: string): string {
  let out = "";
  const lower = text.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = ACCENT_FOLD[lower[i]!] ?? lower[i]!;
    if (ch === "u" && i > 0 && out.endsWith("q")) continue;
    if ("aeiou".includes(ch)) break;
    out += ch;
  }
  return out;
}

/** Every allowed onset (singles other than "ng", pairs, triples) as phoneme lists. */
const ALL_ONSETS: readonly (readonly string[])[] = [
  ...Object.keys(SPELLINGS)
    .filter((ph) => !"aeiou".includes(ph[0]!) && ph !== "ng")
    .map((ph) => [ph]),
  ...[...ONSET_PAIRS, ...ONSET_TRIPLES].map(split),
];

/** Every way an allowed onset can be spelled with the SPELLINGS alternatives, as `initialLetters` reads it. */
const SPELLED_ONSETS: ReadonlySet<string> = (() => {
  const out = new Set<string>([""]);
  for (const onset of ALL_ONSETS) {
    let forms = [""];
    for (const ph of onset) forms = forms.flatMap((f) => SPELLINGS[ph]!.map((s) => f + s));
    for (const f of forms) out.add(initialLetters(`${f}a`));
  }
  return out;
})();

/** True if the letters before a word's first vowel are a spelling of an allowed onset. */
export function onsetLettersReadable(text: string): boolean {
  return SPELLED_ONSETS.has(initialLetters(text));
}

/**
 * The rules for the start of a word or name: its first letters spell an allowed onset
 * (`onsetLettersReadable`) and its first letter is not doubled ("Rrom", "Ssana").
 */
export function startReadable(text: string): boolean {
  const lower = text.toLowerCase();
  const a = ACCENT_FOLD[lower[0] ?? ""] ?? lower[0];
  const b = ACCENT_FOLD[lower[1] ?? ""] ?? lower[1];
  return onsetLettersReadable(text) && (lower.length < 2 || a !== b);
}
