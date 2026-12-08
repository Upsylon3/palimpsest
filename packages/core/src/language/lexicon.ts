import type { Prng } from "../rng/prng";
import { CONCEPTS } from "./concepts";
import { generateMorphology } from "./morphology";
import type { Morphology } from "./morphology";
import { generateOrthography, spell } from "./orthography";
import type { Orthography } from "./orthography";
import { generatePhonology, makeRoot } from "./phonology";
import type { Phonology } from "./phonology";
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

/** Roots tried to keep every pair at least two edits apart before settling for merely different ones. */
const APART_ATTEMPTS = 100;

/**
 * Builds a language from nothing: a sound layer and one unique root per concept.
 * Roots are kept at least two edits apart where the inventory allows, so a later
 * sound change rarely turns two words into one.
 */
export function generateLanguage(id: number, born: number, rng: Prng): Language {
  const phonology = generatePhonology(rng);
  const orthography = generateOrthography(phonology, rng);
  const morphology = generateMorphology(phonology, rng);

  const lexicon: Record<string, string> = {};
  const seen = new Set<string>();
  const made: string[][] = [];
  const spelled = new Set<string>();
  for (const concept of CONCEPTS) {
    let root: string[] = [];
    for (let attempt = 0; ; attempt++) {
      // After many collisions the root grows by one more root's worth of sounds.
      root = makeRoot(phonology, rng);
      if (attempt >= 200) root = [...root, ...makeRoot(phonology, rng)];
      const key = root.join("+");
      const letters = spell(root, orthography);
      const apart = attempt >= APART_ATTEMPTS || !made.some((m) => withinOneEdit(m, root));
      if (apart && !seen.has(key) && !spelled.has(letters)) {
        made.push(root);
        seen.add(key);
        spelled.add(letters);
        break;
      }
    }
    lexicon[concept.id] = root.join("+");
  }
  return { id, parent: -1, born, nameId: -1, phonology, orthography, morphology, lexicon, changes: [] };
}
