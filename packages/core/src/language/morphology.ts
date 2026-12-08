import type { Prng } from "../rng/prng";
import type { Phonology } from "./phonology";

/** The pieces a language builds names from. Phoneme strings are joined by "+". Plain data. */
export interface Morphology {
  order: "modifier-head" | "head-modifier";
  /** Sound between modifier and head; may be "". */
  linker: string;
  peopleSuffix: string;
  placeSuffixes: string[];
}

const SUFFIX_SHAPES = ["V+C", "C+V", "V+C+V", "C+V+C"] as const;

/** Most vowel phonemes in a row, and most consonant phonemes in a row, in a built name. */
const MAX_VOWELS = 2;
const MAX_CONSONANTS = 3;

/**
 * Pieces use only readable sounds: no "kw", no "ng" at the start, a final
 * consonant the language allows as a single coda (never "h", "w" or "kw"),
 * and no "u" after "w". A linker consonant is also a single coda.
 */
export function generateMorphology(p: Phonology, rng: Prng): Morphology {
  const order = rng.chance(0.65) ? "modifier-head" : "head-modifier";
  const starters = p.consonants.filter((c) => c !== "ng" && c !== "kw");
  const enders = p.codas.filter((c) => c !== "" && !c.includes("+"));
  const vowelAfter = (c: string): string => {
    const ok = c === "w" ? p.vowels.filter((v) => v !== "u") : p.vowels;
    return rng.pick(ok);
  };

  const build = (shape: string): string => {
    const tokens = shape.split("+");
    const out: string[] = [];
    tokens.forEach((x, at) => {
      const prev = out[out.length - 1];
      if (x === "V") out.push(prev === undefined ? rng.pick(p.vowels) : vowelAfter(prev));
      else out.push(rng.pick(at === tokens.length - 1 ? enders : starters));
    });
    return out.join("+");
  };

  const roll = rng.next();
  const linker = roll < 0.4 ? "" : roll < 0.75 ? rng.pick(p.vowels) : rng.pick(enders);

  const peopleSuffix = build(rng.pick(["V+C", "C+V", "V+C+V"]));
  const placeSuffixes: string[] = [];
  const target = rng.int(2, 4);
  for (let attempt = 0; attempt < 60 && placeSuffixes.length < target; attempt++) {
    const s = build(rng.pick(SUFFIX_SHAPES));
    if (s !== peopleSuffix && !placeSuffixes.includes(s)) placeSuffixes.push(s);
  }
  return { order, linker, peopleSuffix, placeSuffixes };
}

/**
 * Joins roots, a linker and a suffix (each a phoneme list; a linker may be
 * empty) into one name, repairing every junction so the result never has more
 * than 2 vowel phonemes or 3 consonant phonemes in a row. Repair rule, applied
 * part by part from left to right:
 * 1. A part that is a single consonant (a consonant linker) is dropped if it
 *    would make the consonant run longer than 3.
 * 2. While the vowels at the end of the name so far plus the vowels at the start
 *    of the next part number more than 2, the next part loses its first vowel.
 * 3. While the consonants at the end of the name so far plus those at the start
 *    of the next part number more than 3, the next part loses its first consonant.
 * The earlier part is never changed, so an onset such as "kw" keeps its own vowel.
 */
export function joinPhonemes(parts: readonly (readonly string[])[], p: Phonology): string[] {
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

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!.slice();
    if (part.length === 1 && cons.has(part[0]!)) {
      const run = trailing(cons) + 1 + leading(parts[i + 1] ?? [], cons);
      if (run > MAX_CONSONANTS) continue;
    }
    while (part.length > 0 && vowels.has(part[0]!) && trailing(vowels) + leading(part, vowels) > MAX_VOWELS) {
      part.shift();
    }
    while (part.length > 0 && cons.has(part[0]!) && trailing(cons) + leading(part, cons) > MAX_CONSONANTS) {
      part.shift();
    }
    out.push(...part);
  }
  return out;
}
