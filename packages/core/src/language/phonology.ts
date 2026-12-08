import type { Prng } from "../rng/prng";

/** A language's sound inventory and the shapes its words can take. Plain data. */
export interface Phonology {
  /** Phoneme symbols from CONSONANT_POOL, in pool order. */
  consonants: string[];
  /** One authored vowel system. */
  vowels: string[];
  /** Syllable patterns over C and V, with relative weights. */
  syllables: { pattern: string; weight: number }[];
  /** Allowed word-initial and syllable-initial clusters, phonemes joined by "+". "" is allowed. */
  onsets: string[];
  /** Allowed syllable-final clusters, phonemes joined by "+". "" is allowed. */
  codas: string[];
  /** Fewest and most syllables of a root. */
  rootSyllables: [number, number];
}

type Kind = "stop" | "nasal" | "fricative" | "affricate" | "liquid" | "glide";

/**
 * Authored consonants: symbol, kind, and how common the sound is across the
 * world's languages. The symbols are stable names that the sound-change
 * library refers to; only the spelling ever reaches the reader.
 */
const CONSONANTS: readonly { ph: string; kind: Kind; weight: number }[] = [
  { ph: "p", kind: "stop", weight: 6 },
  { ph: "b", kind: "stop", weight: 4 },
  { ph: "t", kind: "stop", weight: 7 },
  { ph: "d", kind: "stop", weight: 5 },
  { ph: "k", kind: "stop", weight: 7 },
  { ph: "g", kind: "stop", weight: 4 },
  { ph: "kw", kind: "stop", weight: 0.5 },
  { ph: "m", kind: "nasal", weight: 7 },
  { ph: "n", kind: "nasal", weight: 8 },
  { ph: "ny", kind: "nasal", weight: 2 },
  { ph: "ng", kind: "nasal", weight: 3 },
  { ph: "f", kind: "fricative", weight: 3 },
  { ph: "v", kind: "fricative", weight: 3 },
  { ph: "s", kind: "fricative", weight: 7 },
  { ph: "z", kind: "fricative", weight: 3 },
  { ph: "sh", kind: "fricative", weight: 4 },
  { ph: "zh", kind: "fricative", weight: 1.5 },
  { ph: "h", kind: "fricative", weight: 5 },
  { ph: "kh", kind: "fricative", weight: 2 },
  { ph: "gh", kind: "fricative", weight: 1.5 },
  { ph: "th", kind: "fricative", weight: 2 },
  { ph: "dh", kind: "fricative", weight: 1.5 },
  { ph: "x", kind: "fricative", weight: 1 },
  { ph: "ch", kind: "affricate", weight: 3.5 },
  { ph: "j", kind: "affricate", weight: 2.5 },
  { ph: "ts", kind: "affricate", weight: 1.5 },
  { ph: "l", kind: "liquid", weight: 7 },
  { ph: "r", kind: "liquid", weight: 7 },
  { ph: "rr", kind: "liquid", weight: 1.5 },
  { ph: "w", kind: "glide", weight: 3.5 },
  { ph: "y", kind: "glide", weight: 3.5 },
];

export const CONSONANT_POOL: readonly string[] = CONSONANTS.map((c) => c.ph);

/** Authored vowel systems of 3, 5, 6, 7 and 9 vowels (diphthongs count as vowels). */
export const VOWEL_SYSTEMS: readonly (readonly string[])[] = [
  ["a", "i", "u"],
  ["a", "e", "i", "o", "u"],
  ["a", "e", "i", "o", "u", "au"],
  ["a", "e", "i", "o", "u", "ai", "au"],
  ["a", "e", "i", "o", "u", "ai", "au", "ei", "ou"],
];
const VOWEL_SYSTEM_WEIGHTS = [1, 5, 2, 2, 1];

/** Optional syllable patterns: [pattern, chance of being in a language]. CV is always there. */
const OPTIONAL_PATTERNS: readonly (readonly [string, number])[] = [
  ["CVC", 0.6],
  ["V", 0.25],
  ["VC", 0.2],
  ["CCV", 0.3],
  ["CVCC", 0.15],
  ["CCVC", 0.15],
];

/** Two-consonant onsets a language may use: only clusters an English reader can say. */
const ONSET_CLUSTERS: readonly string[] = [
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

/** Two-consonant codas a language may use: only clusters an English reader can say. */
const CODA_CLUSTERS: readonly string[] = [
  "n+t", "n+d", "n+k", "m+p", "l+t", "l+d", "l+k", "l+p", "l+f", "l+m", "l+s",
  "r+t", "r+d", "r+k", "r+n", "r+m", "r+s", "s+t", "s+k", "s+p", "f+t", "k+t", "k+s",
];

/** Consonants that never end a syllable on their own ("qu" would meet a following "u"). */
const NO_CODA = new Set(["h", "w", "kw"]);

/** Most consonant phonemes where one syllable's coda meets the next one's onset. */
const MAX_JOIN = 3;

/** Draws `count` indices without replacement, in proportion to the weights. */
function drawWithoutReplacement(weights: number[], count: number, rng: Prng): number[] {
  const w = weights.slice();
  const out: number[] = [];
  for (let n = 0; n < count; n++) {
    const i = rng.weightedIndex(w);
    out.push(i);
    w[i] = 0;
  }
  return out;
}

function clusters(table: readonly string[], have: Set<string>, keep: number, rng: Prng): string[] {
  return table.filter((c) => c.split("+").every((x) => have.has(x)) && rng.chance(keep));
}

export function generatePhonology(rng: Prng): Phonology {
  // Consonants: one stop, one nasal and one liquid are guaranteed, the rest are drawn.
  const jitter = CONSONANTS.map((c) => c.weight * (0.25 + rng.next() * 1.5));
  const count = rng.int(12, 24);
  const chosen = new Set<number>();
  for (const kind of ["stop", "nasal", "liquid"] as const) {
    const w = jitter.map((x, i) => (CONSONANTS[i]!.kind === kind && !chosen.has(i) ? x : 0));
    chosen.add(rng.weightedIndex(w));
  }
  const rest = jitter.map((x, i) => (chosen.has(i) ? 0 : x));
  for (const i of drawWithoutReplacement(rest, count - chosen.size, rng)) chosen.add(i);
  const consonants = CONSONANT_POOL.filter((_, i) => chosen.has(i));
  const have = new Set(consonants);

  const vowels = [...VOWEL_SYSTEMS[rng.weightedIndex(VOWEL_SYSTEM_WEIGHTS)]!];

  // Clusters.
  const singleOnsets = consonants.filter((c) => c !== "ng");
  const onsets2 = clusters(ONSET_CLUSTERS, have, 0.6, rng);
  const codaSingles = consonants.filter((c) => !NO_CODA.has(c) && rng.chance(0.55));
  if (codaSingles.length === 0) codaSingles.push(consonants.find((c) => !NO_CODA.has(c))!);
  const codas2 = clusters(CODA_CLUSTERS, have, 0.5, rng);
  const onsets = ["", ...singleOnsets, ...onsets2];
  const codas = ["", ...codaSingles, ...codas2];

  // Syllable patterns, dropping any whose clusters the language cannot form.
  const syllables = [{ pattern: "CV", weight: rng.int(3, 6) }];
  for (const [pattern, chance] of OPTIONAL_PATTERNS) {
    if (!rng.chance(chance)) continue;
    const lead = pattern.indexOf("V");
    const trail = pattern.length - 1 - pattern.lastIndexOf("V");
    if (lead >= 2 && onsets2.length === 0) continue;
    if (trail >= 2 && codas2.length === 0) continue;
    syllables.push({ pattern, weight: rng.int(1, 4) });
  }

  const shapes: [number, number][] = [
    [1, 2],
    [1, 3],
    [2, 2],
    [2, 3],
  ];
  const rootSyllables = shapes[rng.weightedIndex([2, 3, 3, 2])]!;

  return { consonants, vowels, syllables, onsets, codas, rootSyllables };
}

/** Sum of symbol lengths: an upper bound on the spelled length. */
function symbolLength(phonemes: readonly string[]): number {
  let n = 0;
  for (const ph of phonemes) n += ph.length;
  return n;
}

/** Builds one random word root as phonemes, short enough to spell in at most 10 letters. */
export function makeRoot(p: Phonology, rng: Prng): string[] {
  const patternWeights = p.syllables.map((s) => s.weight);
  const vowelWeights = p.vowels.map((_, i) => p.vowels.length - i + 1);
  const cons = new Set(p.consonants);
  const bySize = (clusters: string[], size: number): string[] =>
    clusters.filter((c) => (c === "" ? 0 : c.split("+").length) === size);
  const onsetBySize = [1, 2].map((n) => bySize(p.onsets, n));
  const codaBySize = [1, 2].map((n) => bySize(p.codas, n));

  // A root needs a consonant and never more than two vowels in a row.
  const readable = (root: string[]): boolean => {
    let vowelRun = 0;
    let hasConsonant = false;
    for (const ph of root) {
      if (cons.has(ph)) {
        hasConsonant = true;
        vowelRun = 0;
      } else if (++vowelRun > 2) return false;
    }
    return hasConsonant && root.length >= 2 && symbolLength(root) <= 10;
  };

  // Plain tries first; later tries force a single-consonant onset onto every onsetless syllable.
  for (let attempt = 0; attempt < 60; attempt++) {
    const force = attempt >= 30;
    const n = rng.int(p.rootSyllables[0], p.rootSyllables[1]);
    const root: string[] = [];
    for (let s = 0; s < n; s++) {
      const pattern = p.syllables[rng.weightedIndex(patternWeights)]!.pattern;
      const lead = force ? Math.max(1, pattern.indexOf("V")) : pattern.indexOf("V");
      const trail = pattern.length - 1 - pattern.lastIndexOf("V");
      let afterW = false;
      if (lead > 0) {
        let codaLen = 0;
        while (codaLen < root.length && cons.has(root[root.length - 1 - codaLen]!)) codaLen++;
        // The join with the previous coda may hold at most MAX_JOIN consonants.
        let size = lead;
        let fits = onsetBySize[size - 1]!;
        if (codaLen + size > MAX_JOIN) {
          size = MAX_JOIN - codaLen;
          fits = onsetBySize[size - 1]!;
        }
        const onset = rng.pick(fits);
        root.push(...onset.split("+"));
        // "qu", "kw", "sw" and the like are never followed by a "u" sound.
        afterW = onset === "kw" || onset.endsWith("+w");
      }
      const vw = p.vowels.map((v, i) => (afterW && v === "u" ? 0 : vowelWeights[i]!));
      root.push(p.vowels[rng.weightedIndex(vw)]!);
      if (trail > 0) root.push(...rng.pick(codaBySize[trail - 1]!).split("+"));
    }
    if (readable(root)) return root;
  }
  return [p.consonants[0]!, p.vowels[0]!];
}
