import type { Prng } from "../rng/prng";
import type { Orthography } from "./orthography";
import { spell } from "./orthography";
import type { Phonology } from "./phonology";
import {
  MAX_CONSONANT_LETTERS,
  MAX_CONSONANT_RUN,
  MAX_VOWEL_LETTERS,
  MAX_VOWEL_RUN,
  consonantSkeleton,
  leadingRun,
  letterClasses,
  lettersReadable,
  runsReadable,
  split,
  trailingRun,
} from "./readability";

/** The pieces a language builds names from. Phoneme strings are joined by "+". Plain data. */
export interface Morphology {
  order: "modifier-head" | "head-modifier";
  /** Sound between modifier and head; may be "". */
  linker: string;
  peopleSuffix: string;
  placeSuffixes: string[];
}

const SUFFIX_SHAPES = ["V+C", "C+V", "V+C+V", "C+V+C"] as const;

/** Draws of a piece before the language settles for what it has. */
const PIECE_ATTEMPTS = 60;

/**
 * Draws the head order, a linker and the people and place suffixes. Pieces use only readable
 * sounds: no "kw", no "ng" at the start, a final consonant the language allows as a single coda
 * (`isCoda`, so never "h", "w" or "kw"), and `runsReadable` (readability.ts). With an
 * orthography, each piece spelled alone also passes `lettersReadable`; a name that a join makes
 * unreadable ("t" + "wu") is caught when the name is checked. Place suffixes differ from each other and from the people
 * suffix in their consonants ("ne" and "nu" would make near-identical names).
 */
export function generateMorphology(p: Phonology, rng: Prng, o?: Orthography): Morphology {
  const order = rng.chance(0.65) ? "modifier-head" : "head-modifier";
  const cons = new Set(p.consonants);
  const isConsonant = (ph: string): boolean => cons.has(ph);
  const starters = p.consonants.filter((c) => c !== "ng" && c !== "kw");
  const enders = p.codas.filter((c) => c !== "" && !c.includes("+"));
  const readable = (piece: string): boolean => {
    const phonemes = split(piece);
    return (
      runsReadable(phonemes, isConsonant) &&
      (o === undefined || lettersReadable(spell(phonemes, o)))
    );
  };

  const build = (shape: string): string => {
    const tokens = shape.split("+");
    const out: string[] = [];
    tokens.forEach((x, at) => {
      if (x === "V") out.push(rng.pick(p.vowels));
      else out.push(rng.pick(at === tokens.length - 1 ? enders : starters));
    });
    return out.join("+");
  };

  const roll = rng.next();
  const linker = roll < 0.4 ? "" : roll < 0.75 ? rng.pick(p.vowels) : rng.pick(enders);

  let peopleSuffix = "";
  for (let attempt = 0; attempt < PIECE_ATTEMPTS; attempt++) {
    peopleSuffix = build(rng.pick(["V+C", "C+V", "V+C+V"]));
    if (readable(peopleSuffix)) break;
  }
  const skeleton = (piece: string): string => consonantSkeleton(split(piece), isConsonant);
  const skeletons = new Set([skeleton(peopleSuffix)]);
  const placeSuffixes: string[] = [];
  const target = rng.int(2, 4);
  for (let attempt = 0; attempt < PIECE_ATTEMPTS && placeSuffixes.length < target; attempt++) {
    const s = build(rng.pick(SUFFIX_SHAPES));
    if (!readable(s) || skeletons.has(skeleton(s))) continue;
    skeletons.add(skeleton(s));
    placeSuffixes.push(s);
  }
  return { order, linker, peopleSuffix, placeSuffixes };
}

/**
 * Joins roots, a linker and a suffix (each a phoneme list; a linker may be empty) into one
 * name, repairing every junction so the result never has more than 2 vowel phonemes or 3
 * consonant phonemes in a row, and, when an orthography is given, never more than 2 vowel
 * letters or 3 consonant letters in a row (counted on the spellings, as in `lettersReadable`).
 * Repair rule, applied part by part from left to right:
 * 1. A part that is a single consonant (a consonant linker) is dropped if it would make a
 *    consonant run too long.
 * 2. While the vowels at the end of the name so far plus the vowels at the start of the next
 *    part are too many, the next part loses its first vowel.
 * 3. While the consonants at the end of the name so far plus those at the start of the next
 *    part are too many, the next part loses its first consonant.
 * The earlier part is never changed, so an onset such as "kw" keeps its own vowel.
 */
export function joinPhonemes(
  parts: readonly (readonly string[])[],
  p: Phonology,
  o?: Orthography,
): string[] {
  const cons = new Set(p.consonants);
  const vowels = new Set(p.vowels);
  const out: string[] = [];
  const trailing = (set: Set<string>): number => {
    let n = 0;
    while (n < out.length && set.has(out[out.length - 1 - n]!)) n++;
    return n;
  };
  const leading = (part: readonly string[], set: Set<string>): number => {
    let n = 0;
    while (n < part.length && set.has(part[n]!)) n++;
    return n;
  };
  // Letter classes of what is written so far, and of a part ("" without an orthography).
  const classesOf = (seq: readonly string[]): string =>
    o === undefined ? "" : letterClasses(seq.map((ph) => o.spelling[ph] ?? "").join(""));
  const tooManyLetters = (a: string, b: string, cls: "v" | "c"): boolean =>
    trailingRun(a, cls) + leadingRun(b, cls) >
    (cls === "v" ? MAX_VOWEL_LETTERS : MAX_CONSONANT_LETTERS);

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!.slice();
    const done = classesOf(out);
    if (part.length === 1 && cons.has(part[0]!)) {
      const next = parts[i + 1] ?? [];
      const run = trailing(cons) + 1 + leading(next, cons);
      if (run > MAX_CONSONANT_RUN) continue;
      if (tooManyLetters(done, classesOf([...part, ...next]), "c")) continue;
    }
    while (
      part.length > 0 &&
      vowels.has(part[0]!) &&
      (trailing(vowels) + leading(part, vowels) > MAX_VOWEL_RUN ||
        tooManyLetters(done, classesOf(part), "v"))
    ) {
      part.shift();
    }
    while (
      part.length > 0 &&
      cons.has(part[0]!) &&
      (trailing(cons) + leading(part, cons) > MAX_CONSONANT_RUN ||
        tooManyLetters(done, classesOf(part), "c"))
    ) {
      part.shift();
    }
    out.push(...part);
  }
  return out;
}
