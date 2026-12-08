import type { Prng } from "../rng/prng";
import { CONCEPTS } from "./concepts";
import { generateMorphology, joinPhonemes } from "./morphology";
import type { Morphology } from "./morphology";
import { generateOrthography, spell } from "./orthography";
import type { Orthography } from "./orthography";
import { ADJECTIVE_SYLLABLES, generatePhonology, makeRoot } from "./phonology";
import type { Phonology } from "./phonology";
import { lettersReadable, startReadable, wordReadable } from "./readability";
import { libraryImages } from "./sound-change";
import type { SoundChange } from "./sound-change";

/** One language: its sounds, spelling, word pieces and a root for every concept. Plain data. */
export interface Language {
  id: number;
  /** Parent language id, -1 for a founder. */
  parent: number;
  /** Year the language began. */
  born: number;
  /** Id of its NameRecord, -1 until named. */
  nameId: number;
  phonology: Phonology;
  orthography: Orthography;
  morphology: Morphology;
  /** Concept id -> root phonemes joined by "+". */
  lexicon: Record<string, string>;
  /** Sound changes applied to the parent's lexicon, in order; [] for a founder. */
  changes: SoundChange[];
}

/** True if the two phoneme lists are equal or differ by one substitution, insertion or deletion. */
function withinOneEdit(a: readonly string[], b: readonly string[]): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    let rest = i + 1;
    while (rest < a.length && a[rest] === b[rest]) rest++;
    return rest >= a.length;
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  let k = i;
  while (k < short.length && long[k + 1] === short[k]) k++;
  return k >= short.length;
}

/** Draws of a root that must be at least two edits from every earlier root of its kind. */
const APART_ATTEMPTS = 60;
/** Draws of an adjective's root at one syllable before it may take two (a small inventory has few). */
const WIDEN_AFTER = 60;
/** Draws of a root that must not merge with an earlier root under any single library change. */
const STRICT_ATTEMPTS = 160;
/** Draws after which a root is two roots joined. */
const GROW_AFTER = 260;
/** Draws before generation gives up. */
const ROOT_ATTEMPTS = 400;

/**
 * Builds a language from nothing: a sound layer and one unique root per concept, drawn in
 * CONCEPTS order. Adjectives take one syllable (two if the inventory runs out of short roots)
 * and nouns at most two, so compound names stay short. A root is drawn again if its spelling
 * breaks the letter rules (`lettersReadable`, `startReadable`: a root can start a name), if it
 * or its spelling is taken, or if a single change of SOUND_CHANGE_LIBRARY would turn it and an
 * earlier root into one word (short roots are close together, and a daughter language may not
 * merge two roots). Where the inventory allows, two adjectives or two nouns are also at least
 * two edits apart, so names built from them do not look alike. CONCEPTS is append-only: a
 * concept inserted in the middle would shift every later draw and reshuffle every lexicon.
 */
export function generateLanguage(id: number, born: number, rng: Prng): Language {
  const phonology = generatePhonology(rng);
  const orthography = generateOrthography(phonology, rng);
  const morphology = generateMorphology(phonology, rng, orthography);
  const consonants = new Set(phonology.consonants);
  const isConsonant = (ph: string): boolean => consonants.has(ph);

  const lexicon: Record<string, string> = {};
  const seen = new Set<string>();
  const spelled = new Set<string>();
  // Per library change, what the roots so far become under it.
  const images: Set<string>[] = [];
  // Earlier roots of each kind: two adjectives or two nouns one edit apart make near-identical names.
  const ofKind: Record<string, string[][]> = { adjective: [], noun: [] };
  const merges = (root: readonly string[]): boolean =>
    libraryImages(root, phonology.vowels).some((im, k) => images[k]?.has(im) === true);

  for (const concept of CONCEPTS) {
    const adjective = concept.kind === "adjective";
    let root: string[] | null = null;
    for (let attempt = 0; attempt < ROOT_ATTEMPTS && root === null; attempt++) {
      const syllables = !adjective
        ? phonology.rootSyllables
        : attempt < WIDEN_AFTER
          ? ADJECTIVE_SYLLABLES
          : ([1, 2] as const);
      let candidate = makeRoot(phonology, rng, syllables);
      // After many collisions the root grows by one more root's worth of sounds.
      if (attempt >= GROW_AFTER) {
        candidate = joinPhonemes([candidate, makeRoot(phonology, rng)], phonology, orthography);
        if (!wordReadable(candidate, isConsonant)) continue;
      }
      const letters = spell(candidate, orthography);
      if (!lettersReadable(letters) || !startReadable(letters)) continue;
      if (seen.has(candidate.join("+")) || spelled.has(letters)) continue;
      if (attempt < STRICT_ATTEMPTS && merges(candidate)) continue;
      const kin = ofKind[concept.kind]!;
      if (attempt < APART_ATTEMPTS && kin.some((m) => withinOneEdit(m, candidate))) continue;
      root = candidate;
    }
    if (root === null) {
      throw new Error(
        `generateLanguage: no readable, unused root for "${concept.id}" after ${ROOT_ATTEMPTS} draws`,
      );
    }
    ofKind[concept.kind]!.push(root);
    libraryImages(root, phonology.vowels).forEach((im, k) => (images[k] ??= new Set()).add(im));
    seen.add(root.join("+"));
    spelled.add(spell(root, orthography));
    lexicon[concept.id] = root.join("+");
  }
  return {
    id,
    parent: -1,
    born,
    nameId: -1,
    phonology,
    orthography,
    morphology,
    lexicon,
    changes: [],
  };
}
