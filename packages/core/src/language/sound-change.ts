import type { Prng } from "../rng/prng";
import type { Language } from "./lexicon";
import type { Morphology } from "./morphology";
import { CONSONANT_POOL, VOWEL_SYSTEMS } from "./phonology";
import type { Phonology } from "./phonology";
import { SPELLINGS } from "./orthography";

/** Where in a word a change happens. */
export type SoundContext =
  | "any"
  | "initial"
  | "final"
  | "intervocalic"
  | "before-front-vowel"
  | "after-nasal"
  | "in-cluster";

/** One regular change: every `from` phoneme in `context` becomes `to` ("" deletes it). */
export interface SoundChange {
  from: string;
  to: string;
  context: SoundContext;
}

/** The front vowels "before-front-vowel" looks for. */
export const FRONT_VOWELS: readonly string[] = ["i", "e", "ei"];
/** The nasals "after-nasal" looks for. */
export const NASALS: readonly string[] = ["m", "n", "ny", "ng"];

/** Every vowel symbol there is: the largest authored vowel system. */
const VOWEL_SYMBOLS: readonly string[] = VOWEL_SYSTEMS[VOWEL_SYSTEMS.length - 1]!;
const FRONT = new Set(FRONT_VOWELS);
const NASAL = new Set(NASALS);

const c = (from: string, to: string, context: SoundContext): SoundChange => ({ from, to, context });

/**
 * Authored sound changes of the kinds languages really undergo: lenition between
 * vowels, palatalisation before front vowels, nasal assimilation, final devoicing
 * and loss, simplification of marked sounds, and vowel shifts. Phonemes are the
 * stable symbols of phonology.ts.
 */
export const SOUND_CHANGE_LIBRARY: readonly SoundChange[] = [
  // Lenition between vowels.
  c("p", "f", "intervocalic"),
  c("p", "b", "intervocalic"),
  c("t", "d", "intervocalic"),
  c("t", "dh", "intervocalic"),
  c("k", "g", "intervocalic"),
  c("k", "kh", "intervocalic"),
  c("b", "v", "intervocalic"),
  c("d", "dh", "intervocalic"),
  c("g", "gh", "intervocalic"),
  c("s", "z", "intervocalic"),
  c("s", "h", "intervocalic"),
  c("f", "v", "intervocalic"),
  c("ch", "sh", "intervocalic"),
  c("h", "", "intervocalic"),
  // Palatalisation before front vowels.
  c("k", "ch", "before-front-vowel"),
  c("g", "j", "before-front-vowel"),
  c("t", "ch", "before-front-vowel"),
  c("d", "j", "before-front-vowel"),
  c("s", "sh", "before-front-vowel"),
  c("kh", "sh", "before-front-vowel"),
  c("h", "sh", "before-front-vowel"),
  c("a", "e", "before-front-vowel"),
  c("u", "i", "before-front-vowel"),
  // Word-initial changes.
  c("p", "f", "initial"),
  c("s", "h", "initial"),
  c("h", "", "initial"),
  c("w", "v", "initial"),
  c("y", "j", "initial"),
  c("th", "t", "initial"),
  c("k", "kh", "initial"),
  // After a nasal.
  c("p", "b", "after-nasal"),
  c("t", "d", "after-nasal"),
  c("k", "g", "after-nasal"),
  c("s", "ts", "after-nasal"),
  c("f", "v", "after-nasal"),
  // Word-final changes.
  c("d", "t", "final"),
  c("b", "p", "final"),
  c("g", "k", "final"),
  c("z", "s", "final"),
  c("v", "f", "final"),
  c("ng", "n", "final"),
  c("m", "n", "final"),
  c("r", "", "final"),
  c("l", "", "final"),
  c("s", "h", "final"),
  c("e", "i", "final"),
  c("o", "u", "final"),
  // Inside consonant clusters.
  c("r", "l", "in-cluster"),
  c("t", "th", "in-cluster"),
  c("k", "kh", "in-cluster"),
  c("p", "f", "in-cluster"),
  c("w", "v", "in-cluster"),
  // Simplification of marked sounds anywhere.
  c("th", "t", "any"),
  c("th", "s", "any"),
  c("dh", "d", "any"),
  c("kh", "h", "any"),
  c("kh", "k", "any"),
  c("gh", "g", "any"),
  c("sh", "s", "any"),
  c("ch", "sh", "any"),
  c("ts", "s", "any"),
  c("j", "zh", "any"),
  c("x", "kh", "any"),
  c("rr", "r", "any"),
  c("ny", "n", "any"),
  c("kw", "k", "any"),
  c("w", "v", "any"),
  c("v", "b", "any"),
  c("z", "s", "any"),
  // Vowel shifts and mergers.
  c("a", "o", "any"),
  c("a", "e", "any"),
  c("e", "i", "any"),
  c("e", "a", "any"),
  c("i", "e", "any"),
  c("o", "u", "any"),
  c("o", "a", "any"),
  c("u", "o", "any"),
  c("ai", "e", "any"),
  c("au", "o", "any"),
  c("ei", "i", "any"),
  c("ou", "u", "any"),
];

/** The vowels of a sequence: the language's own plus every authored vowel symbol (an earlier change may have made a new one). */
function vowelSet(vowels: readonly string[]): Set<string> {
  return new Set([...vowels, ...VOWEL_SYMBOLS]);
}

function applies(seq: readonly string[], i: number, ctx: SoundContext, isVowel: Set<string>): boolean {
  const prev = i > 0 ? seq[i - 1] : undefined;
  const next = i < seq.length - 1 ? seq[i + 1] : undefined;
  switch (ctx) {
    case "any":
      return true;
    case "initial":
      return i === 0;
    case "final":
      return i === seq.length - 1;
    case "intervocalic":
      return prev !== undefined && next !== undefined && isVowel.has(prev) && isVowel.has(next);
    case "before-front-vowel":
      return next !== undefined && FRONT.has(next);
    case "after-nasal":
      return prev !== undefined && NASAL.has(prev);
    case "in-cluster":
      return (prev !== undefined && !isVowel.has(prev)) || (next !== undefined && !isVowel.has(next));
  }
}

/**
 * Applies the changes in order. Each change is regular: it looks at the word as
 * it stood before that change and rewrites every match at once.
 */
export function applySoundChanges(
  phonemes: readonly string[],
  changes: readonly SoundChange[],
  vowels: readonly string[],
): string[] {
  const isVowel = vowelSet(vowels);
  let seq = phonemes.slice();
  for (const ch of changes) {
    const out: string[] = [];
    for (let i = 0; i < seq.length; i++) {
      if (seq[i] === ch.from && applies(seq, i, ch.context, isVowel)) {
        if (ch.to !== "") out.push(ch.to);
      } else out.push(seq[i]!);
    }
    seq = out;
  }
  return seq;
}

/** Levenshtein distance over phoneme sequences, divided by the longer length (0 when both are empty). */
export function normalisedDistance(a: readonly string[], b: readonly string[]): number {
  const longer = Math.max(a.length, b.length);
  if (longer === 0) return 0;
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      row.push(Math.min(sub, prev[j]! + 1, row[j - 1]! + 1));
    }
    prev = row;
  }
  return prev[b.length]! / longer;
}

const split = (s: string): string[] => (s === "" ? [] : s.split("+"));

/** Mean normalised distance between two languages' roots, over the concepts both have. */
export function lexiconDistance(a: Language, b: Language): number {
  let total = 0;
  let n = 0;
  for (const id of Object.keys(a.lexicon)) {
    const other = b.lexicon[id];
    if (other === undefined) continue;
    total += normalisedDistance(split(a.lexicon[id]!), split(other));
    n++;
  }
  return n === 0 ? 0 : total / n;
}

/** A word is readable: a consonant and a vowel, at most 2 vowels or 3 consonants in a row, no "w" or "kw" before "u". */
function readable(word: readonly string[], isConsonant: (ph: string) => boolean): boolean {
  let vowelRun = 0;
  let consonantRun = 0;
  let hasConsonant = false;
  let hasVowel = false;
  for (let i = 0; i < word.length; i++) {
    const ph = word[i]!;
    if (isConsonant(ph)) {
      hasConsonant = true;
      vowelRun = 0;
      if (++consonantRun > 3) return false;
      if ((ph === "w" || ph === "kw") && word[i + 1] === "u") return false;
    } else {
      hasVowel = true;
      consonantRun = 0;
      if (++vowelRun > 2) return false;
    }
  }
  return hasConsonant && hasVowel;
}

/** A piece (linker, suffix) only needs to avoid long runs. */
function pieceReadable(piece: readonly string[], isConsonant: (ph: string) => boolean): boolean {
  let vowelRun = 0;
  let consonantRun = 0;
  for (let i = 0; i < piece.length; i++) {
    const ph = piece[i]!;
    if (isConsonant(ph)) {
      vowelRun = 0;
      if (++consonantRun > 3) return false;
      if ((ph === "w" || ph === "kw") && piece[i + 1] === "u") return false;
    } else {
      consonantRun = 0;
      if (++vowelRun > 2) return false;
    }
  }
  return true;
}

const CONSONANT_SET = new Set(CONSONANT_POOL);
const isConsonant = (ph: string): boolean => CONSONANT_SET.has(ph);

/** How many daughter languages to try for a mean distance in range before taking the nearest. */
const DERIVE_ATTEMPTS = 40;
const MIN_DISTANCE = 0.1;
const MAX_DISTANCE = 0.5;
const MAX_CHANGES = 4;

interface Trial {
  changes: SoundChange[];
  roots: Map<string, string[]>;
  pieces: string[][];
}

function startTrial(parent: Language, pieces: readonly string[][]): Trial {
  const roots = new Map<string, string[]>();
  for (const id of Object.keys(parent.lexicon)) roots.set(id, split(parent.lexicon[id]!));
  return { changes: [], roots, pieces: pieces.map((p) => p.slice()) };
}

/** The trial after one more change, applied to the words as the trial left them. */
function extend(parent: Language, t: Trial, change: SoundChange): Trial {
  const vowels = parent.phonology.vowels;
  const roots = new Map<string, string[]>();
  for (const [id, root] of t.roots) roots.set(id, applySoundChanges(root, [change], vowels));
  return {
    changes: [...t.changes, change],
    roots,
    pieces: t.pieces.map((p) => applySoundChanges(p, [change], vowels)),
  };
}

function morphologyPieces(m: Morphology): string[][] {
  return [split(m.linker), split(m.peopleSuffix), ...m.placeSuffixes.map(split)];
}

/** Every root readable and unique, every suffix kept non-empty and distinct. */
function trialValid(t: Trial): boolean {
  const seen = new Set<string>();
  for (const root of t.roots.values()) {
    if (!readable(root, isConsonant)) return false;
    const key = root.join("+");
    if (seen.has(key)) return false;
    seen.add(key);
  }
  const suffixes = t.pieces.slice(1).map((p) => p.join("+"));
  if (suffixes.some((s) => s === "") || new Set(suffixes).size !== suffixes.length) return false;
  return t.pieces.every((p) => pieceReadable(p, isConsonant));
}

function trialDistance(parent: Language, t: Trial): number {
  let total = 0;
  for (const id of Object.keys(parent.lexicon)) {
    total += normalisedDistance(split(parent.lexicon[id]!), t.roots.get(id)!);
  }
  return total / Object.keys(parent.lexicon).length;
}

/** How many of the parent's roots a trial changed, relative to the one before it. */
function changedRoots(before: Trial, after: Trial): number {
  let n = 0;
  for (const [id, root] of before.roots) if (root.join("+") !== after.roots.get(id)!.join("+")) n++;
  return n;
}

/**
 * Derives a daughter language. Draws 2 to 4 changes from SOUND_CHANGE_LIBRARY,
 * each weighted by the square of how many roots it alters (more if the daughter is still too close, up to 4), and keeps a change only if it
 * alters at least one root and leaves every root readable and unique and every
 * suffix non-empty. Up to 40 whole draws are tried for a mean root distance in
 * [0.1, 0.5]; if none lands there the nearest is used. The daughter's
 * inventory is the phonemes its lexicon and word pieces use; a phoneme the
 * parent did not have is spelled with the first SPELLINGS alternative no other
 * phoneme uses (the default if all are taken).
 */
export function deriveLanguage(parent: Language, id: number, born: number, rng: Prng): Language {
  const base = morphologyPieces(parent.morphology);
  let best: Trial | null = null;
  let bestMiss = Infinity;

  for (let attempt = 0; attempt < DERIVE_ATTEMPTS; attempt++) {
    let trial = startTrial(parent, base);
    const count = rng.int(2, 4);
    for (let k = 0; k < MAX_CHANGES; k++) {
      // After the drawn count, keep adding changes only while the daughter is still too close.
      if (k >= count && trialDistance(parent, trial) >= MIN_DISTANCE) break;
      const options: { trial: Trial; weight: number }[] = [];
      for (const change of SOUND_CHANGE_LIBRARY) {
        if (trial.changes.includes(change)) continue;
        const next = extend(parent, trial, change);
        const n = changedRoots(trial, next);
        if (n > 0 && trialValid(next)) options.push({ trial: next, weight: n * n });
      }
      if (options.length === 0) break;
      trial = options[rng.weightedIndex(options.map((o) => o.weight))]!.trial;
    }
    if (trial.changes.length < 2) continue;
    const d = trialDistance(parent, trial);
    const miss = d < MIN_DISTANCE ? MIN_DISTANCE - d : d > MAX_DISTANCE ? d - MAX_DISTANCE : 0;
    if (miss < bestMiss) {
      best = trial;
      bestMiss = miss;
    }
    if (miss === 0) break;
  }
  if (best === null) throw new Error("deriveLanguage: no sound change applies to this language");
  return assemble(parent, id, born, best);
}

/** Builds the daughter from the winning trial: lexicon, morphology, inventory, clusters and spelling. */
function assemble(parent: Language, id: number, born: number, t: Trial): Language {
  const lexicon: Record<string, string> = {};
  for (const [concept, root] of t.roots) lexicon[concept] = root.join("+");
  const [linker, peopleSuffix, ...placeSuffixes] = t.pieces.map((p) => p.join("+"));
  const morphology: Morphology = {
    order: parent.morphology.order,
    linker: linker!,
    peopleSuffix: peopleSuffix!,
    placeSuffixes,
  };

  const used = new Set<string>();
  for (const root of t.roots.values()) for (const ph of root) used.add(ph);
  for (const piece of t.pieces) for (const ph of piece) used.add(ph);
  const consonants = CONSONANT_POOL.filter((ph) => used.has(ph));
  const vowels = VOWEL_SYMBOLS.filter((ph) => used.has(ph));

  const { onsets, codas } = clustersOf(t, parent.phonology);
  const phonology: Phonology = {
    consonants,
    vowels,
    syllables: parent.phonology.syllables.map((s) => ({ ...s })),
    onsets,
    codas,
    rootSyllables: [parent.phonology.rootSyllables[0], parent.phonology.rootSyllables[1]],
  };

  const spelling: Record<string, string> = {};
  const taken = new Set<string>();
  const fresh: string[] = [];
  for (const ph of [...consonants, ...vowels]) {
    const old = parent.orthography.spelling[ph];
    if (old !== undefined) {
      spelling[ph] = old;
      taken.add(old);
    } else fresh.push(ph);
  }
  for (const ph of fresh) {
    const alts = SPELLINGS[ph]!;
    const pick = alts.find((a) => !taken.has(a)) ?? alts[0]!;
    spelling[ph] = pick;
    taken.add(pick);
  }

  return {
    id,
    parent: parent.id,
    born,
    nameId: -1,
    phonology,
    orthography: { spelling },
    morphology,
    lexicon,
    changes: t.changes.map((ch) => ({ ...ch })),
  };
}

/**
 * The onsets and codas the daughter's roots use. A word's first consonant run is
 * an onset and its last a coda; a run between vowels gives its longest end that
 * the parent allowed as an onset to the next syllable and the rest to the last.
 */
function clustersOf(t: Trial, parent: Phonology): { onsets: string[]; codas: string[] } {
  const allowed = new Set(parent.onsets.filter((o) => o !== ""));
  for (const ph of CONSONANT_POOL) allowed.add(ph);
  const onsets = new Set<string>([""]);
  const codas = new Set<string>([""]);
  for (const root of t.roots.values()) {
    let i = 0;
    while (i < root.length) {
      if (!isConsonant(root[i]!)) {
        i++;
        continue;
      }
      let j = i;
      while (j < root.length && isConsonant(root[j]!)) j++;
      const run = root.slice(i, j);
      if (i === 0) onsets.add(run.join("+"));
      else if (j === root.length) codas.add(run.join("+"));
      else {
        let cut = 0;
        for (let size = Math.min(2, run.length); size >= 1; size--) {
          if (allowed.has(run.slice(run.length - size).join("+"))) {
            cut = run.length - size;
            break;
          }
        }
        if (cut > 0) codas.add(run.slice(0, cut).join("+"));
        onsets.add(run.slice(cut).join("+"));
      }
      i = j;
    }
  }
  return { onsets: [...onsets].sort(), codas: [...codas].sort() };
}
