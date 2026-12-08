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

export function generateMorphology(p: Phonology, rng: Prng): Morphology {
  const order = rng.chance(0.65) ? "modifier-head" : "head-modifier";
  // "ng" cannot start a piece or be a bridge consonant.
  const starters = p.consonants.filter((c) => c !== "ng");
  const vowel = (): string => rng.pick(p.vowels);
  const consonant = (): string => rng.pick(starters);

  const build = (shape: string): string =>
    shape
      .split("+")
      .map((x) => (x === "V" ? vowel() : consonant()))
      .join("+");

  const roll = rng.next();
  const linker = roll < 0.4 ? "" : roll < 0.75 ? vowel() : consonant();

  const peopleSuffix = build(rng.pick(["V+C", "C+V", "V+C+V"]));
  const placeSuffixes: string[] = [];
  const target = rng.int(2, 4);
  for (let attempt = 0; attempt < 60 && placeSuffixes.length < target; attempt++) {
    const s = build(rng.pick(SUFFIX_SHAPES));
    if (s !== peopleSuffix && !placeSuffixes.includes(s)) placeSuffixes.push(s);
  }
  return { order, linker, peopleSuffix, placeSuffixes };
}
