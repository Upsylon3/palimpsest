import type { Prng } from "../rng/prng";
import type { Language } from "./lexicon";
import type { Morphology } from "./morphology";
import { CONSONANT_POOL, VOWEL_SYSTEMS } from "./phonology";
import type { Phonology } from "./phonology";
import { SPELLINGS, spell } from "./orthography";
import {
  consonantSkeleton,
  isCoda,
  isOnset,
  lettersReadable,
  runsReadable,
  split,
  startReadable,
  wordReadable,
} from "./readability";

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

function applies(
  seq: readonly string[],
  i: number,
  ctx: SoundContext,
  isVowel: Set<string>,
): boolean {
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
      return (
        (prev !== undefined && !isVowel.has(prev)) || (next !== undefined && !isVowel.has(next))
      );
  }
}

/** One change applied regularly: every match in the word as it stood before the change. */
function applyChange(seq: readonly string[], ch: SoundChange, isVowel: Set<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] === ch.from && applies(seq, i, ch.context, isVowel)) {
      if (ch.to !== "") out.push(ch.to);
    } else out.push(seq[i]!);
  }
  return out;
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
  for (const ch of changes) seq = applyChange(seq, ch, isVowel);
  return seq;
}

/**
 * What a root becomes under each change of SOUND_CHANGE_LIBRARY on its own, in library order
 * (phonemes joined by "+"). Two roots of one language with the same image under some change
 * would merge in a daughter that took it.
 */
export function libraryImages(root: readonly string[], vowels: readonly string[]): string[] {
  const isVowel = vowelSet(vowels);
  return SOUND_CHANGE_LIBRARY.map((ch) => applyChange(root, ch, isVowel).join("+"));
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

const CONSONANT_SET = new Set(CONSONANT_POOL);
const isConsonant = (ph: string): boolean => CONSONANT_SET.has(ph);

/** How many daughter languages to try for a mean distance in range before taking the nearest. */
const DERIVE_ATTEMPTS = 40;
/** The mean root distance a daughter must land in, from its parent. */
export const DERIVE_DISTANCE: readonly [number, number] = [0.1, 0.5];
const [MIN_DISTANCE, MAX_DISTANCE] = DERIVE_DISTANCE;
/** Changes drawn at first: 2 to this many. */
const MAX_CHANGES = 4;
/** More changes are added, one at a time, only while the daughter is still too close, up to this many. */
const MAX_EXTENDED_CHANGES = 8;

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
  const isVowel = vowelSet(parent.phonology.vowels);
  const roots = new Map<string, string[]>();
  for (const [id, root] of t.roots) roots.set(id, applyChange(root, change, isVowel));
  return {
    changes: [...t.changes, change],
    roots,
    pieces: t.pieces.map((p) => applyChange(p, change, isVowel)),
  };
}

function morphologyPieces(m: Morphology): string[][] {
  return [split(m.linker), split(m.peopleSuffix), ...m.placeSuffixes.map(split)];
}

/** The phonemes a trial's roots and pieces use: consonants in pool order, then vowels. */
function usedPhonemes(t: Trial): { consonants: string[]; vowels: string[] } {
  const used = new Set<string>();
  for (const root of t.roots.values()) for (const ph of root) used.add(ph);
  for (const piece of t.pieces) for (const ph of piece) used.add(ph);
  return {
    consonants: CONSONANT_POOL.filter((ph) => used.has(ph)),
    vowels: VOWEL_SYMBOLS.filter((ph) => used.has(ph)),
  };
}

/**
 * How the daughter writes its phonemes (`used`, in pool order): the parent's spelling, or for a
 * phoneme new to the daughter the first SPELLINGS alternative that no other phoneme it uses
 * already writes (the default if all are taken).
 */
function daughterSpelling(parent: Language, used: readonly string[]): Record<string, string> {
  const spelling: Record<string, string> = {};
  const taken = new Set<string>();
  const fresh: string[] = [];
  for (const ph of used) {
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
  return spelling;
}

/**
 * Every root readable (`wordReadable`, so its onsets are allowed) and unique; every suffix kept
 * non-empty and distinct, the place suffixes with distinct consonants; every piece
 * `runsReadable`; and every root and piece, spelled alone as the daughter would spell it,
 * `lettersReadable` (roots also `startReadable`).
 */
function trialValid(parent: Language, t: Trial): boolean {
  const seen = new Set<string>();
  for (const root of t.roots.values()) {
    if (!wordReadable(root, isConsonant)) return false;
    const key = root.join("+");
    if (seen.has(key)) return false;
    seen.add(key);
  }
  const suffixes = t.pieces.slice(1).map((p) => p.join("+"));
  if (suffixes.some((s) => s === "") || new Set(suffixes).size !== suffixes.length) return false;
  const places = t.pieces.slice(2).map((p) => consonantSkeleton(p, isConsonant));
  if (new Set(places).size !== places.length) return false;
  if (!t.pieces.every((p) => runsReadable(p, isConsonant))) return false;

  const { consonants, vowels } = usedPhonemes(t);
  const o = { spelling: daughterSpelling(parent, [...consonants, ...vowels]) };
  for (const root of t.roots.values()) {
    const letters = spell(root, o);
    if (!lettersReadable(letters) || !startReadable(letters)) return false;
  }
  return t.pieces.every((p) => lettersReadable(spell(p, o)));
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
  for (const [id, root] of before.roots) {
    const now = after.roots.get(id)!;
    if (root.length !== now.length || root.some((ph, i) => ph !== now[i])) n++;
  }
  return n;
}

/** Contexts a generated change may have. */
const GENERATED_CONTEXTS: readonly SoundContext[] = [
  "any",
  "any",
  "intervocalic",
  "initial",
  "final",
  "before-front-vowel",
  "after-nasal",
  "in-cluster",
];
/** Generated changes proposed per step. */
const GENERATED_PER_STEP = 24;

/**
 * Changes beyond the library, for a language it can no longer move: a phoneme the trial's roots
 * use becomes another phoneme of its class (consonant or vowel) in a context of the authored list.
 * Duplicates and changes already in the trial are left out.
 */
function generatedChanges(t: Trial, rng: Prng): SoundChange[] {
  const used = new Set<string>();
  for (const root of t.roots.values()) for (const ph of root) used.add(ph);
  const consonants = CONSONANT_POOL.filter((ph) => used.has(ph));
  const vowels = VOWEL_SYMBOLS.filter((ph) => used.has(ph));
  const sources = [...consonants, ...vowels];
  const out: SoundChange[] = [];
  const key = (ch: SoundChange): string => `${ch.from}>${ch.to}/${ch.context}`;
  const taken = new Set(t.changes.map(key));
  for (let i = 0; i < GENERATED_PER_STEP; i++) {
    const from = rng.pick(sources);
    const pool = (isConsonant(from) ? CONSONANT_POOL : VOWEL_SYMBOLS).filter((ph) => ph !== from);
    const change: SoundChange = {
      from,
      to: rng.pick(pool),
      context: rng.pick(GENERATED_CONTEXTS),
    };
    if (taken.has(key(change))) continue;
    taken.add(key(change));
    out.push(change);
  }
  return out;
}

/** How far a mean distance lies outside [0.1, 0.5]; 0 inside. */
function missOf(d: number): number {
  return d < MIN_DISTANCE ? MIN_DISTANCE - d : d > MAX_DISTANCE ? d - MAX_DISTANCE : 0;
}

/** Thrown by `deriveLanguage` when none of the sound changes applies to the parent. */
export class NoSoundChangeError extends Error {
  constructor() {
    super("deriveLanguage: no sound change applies to this language");
    this.name = "NoSoundChangeError";
  }
}

/**
 * Derives a daughter language. Draws 2 to 4 changes from SOUND_CHANGE_LIBRARY, each weighted by
 * the square of how many roots it alters, and keeps a change only if it alters at least one root
 * and the trial stays valid (`trialValid`: readable and unique roots with allowed onsets,
 * readable pieces, distinct suffixes, and readable spelling). While the daughter is still too
 * close (mean root distance under 0.1) more changes are added, up to 8 in all, so a parent
 * whose few applicable changes each touch few roots still gets far enough. Each whole draw is
 * judged at its full length and, if that overshoots 0.5, at each shorter length down to 2
 * changes (dropping the last changes); the first length with a mean root distance in [0.1, 0.5]
 * wins. Up to 40 whole draws are tried; only if none lands in range is the nearest used (the
 * caller can tell by `lexiconDistance`). The daughter's inventory is the phonemes its lexicon
 * and word pieces use; a phoneme the parent did not have is spelled with the first SPELLINGS
 * alternative no other phoneme uses (the default if all are taken).
 */
export function deriveLanguage(parent: Language, id: number, born: number, rng: Prng): Language {
  const base = morphologyPieces(parent.morphology);
  let best: Trial | null = null;
  let bestMiss = Infinity;

  for (let attempt = 0; attempt < DERIVE_ATTEMPTS; attempt++) {
    let trial = startTrial(parent, base);
    const prefixes: Trial[] = [trial];
    const count = rng.int(2, MAX_CHANGES);
    for (let k = 0; k < MAX_EXTENDED_CHANGES; k++) {
      // After the drawn count, keep adding changes only while the daughter is still too close.
      if (k >= count && trialDistance(parent, trial) >= MIN_DISTANCE) break;
      // Draw by weight among the changes that alter a root, and drop a draw that makes the
      // trial invalid: the same as drawing among the valid ones, without checking them all.
      const draw = (changes: readonly SoundChange[]): Trial | undefined => {
        const options: { trial: Trial; weight: number }[] = [];
        for (const change of changes) {
          if (trial.changes.includes(change)) continue;
          const next = extend(parent, trial, change);
          const n = changedRoots(trial, next);
          if (n > 0) options.push({ trial: next, weight: n * n });
        }
        while (options.length > 0) {
          const i = rng.weightedIndex(options.map((o) => o.weight));
          const picked = options.splice(i, 1)[0]!;
          if (trialValid(parent, picked.trial)) return picked.trial;
        }
        return undefined;
      };
      // A daughter still too close after its drawn changes (or with none left in the library to
      // add) also considers generated changes: a language far down a chain has merged many
      // phonemes, so the library alone may no longer reach 0.1.
      const library =
        k >= count
          ? [...SOUND_CHANGE_LIBRARY, ...generatedChanges(trial, rng)]
          : SOUND_CHANGE_LIBRARY;
      let next = draw(library);
      if (next === undefined && k < count) next = draw(generatedChanges(trial, rng));
      if (next === undefined) break;
      trial = next;
      prefixes.push(trial);
    }
    // The full draw first, then shorter ones: the first in range wins.
    for (let len = prefixes.length - 1; len >= 2; len--) {
      const candidate = prefixes[len]!;
      const miss = missOf(trialDistance(parent, candidate));
      if (miss < bestMiss) {
        best = candidate;
        bestMiss = miss;
      }
      if (miss === 0) break;
    }
    if (bestMiss === 0) break;
  }
  if (best === null) throw new NoSoundChangeError();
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

  const { consonants, vowels } = usedPhonemes(t);
  const { onsets, codas } = clustersOf(t);
  const phonology: Phonology = {
    consonants,
    vowels,
    syllables: parent.phonology.syllables.map((s) => ({ ...s })),
    onsets,
    codas,
    oneSyllableShare: parent.phonology.oneSyllableShare,
  };
  const spelling = daughterSpelling(parent, [...consonants, ...vowels]);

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
 * The onsets and codas the daughter's roots use. A word's first consonant run is an onset and
 * its last a coda; a run between vowels is split where the onset (the end of the run) is as
 * long as possible while both parts are allowed (`isOnset`, `isCoda`).
 */
function clustersOf(t: Trial): { onsets: string[]; codas: string[] } {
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
        while (cut < run.length && !(isCoda(run.slice(0, cut)) && isOnset(run.slice(cut)))) cut++;
        if (cut > 0) codas.add(run.slice(0, cut).join("+"));
        if (cut < run.length) onsets.add(run.slice(cut).join("+"));
      }
      i = j;
    }
  }
  return { onsets: [...onsets].sort(), codas: [...codas].sort() };
}
