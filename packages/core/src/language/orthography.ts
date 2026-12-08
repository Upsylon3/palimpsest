import type { Prng } from "../rng/prng";
import type { Phonology } from "./phonology";

/** How a language writes its phonemes. Plain data. */
export interface Orthography {
  spelling: Record<string, string>;
}

/**
 * Authored spellings: phoneme -> alternatives, the first being the default.
 * Every alternative uses only the name alphabet and is no longer than the
 * phoneme symbol. Accented forms come last and are used by few languages.
 */
export const SPELLINGS: Readonly<Record<string, readonly string[]>> = {
  p: ["p"],
  b: ["b"],
  t: ["t"],
  d: ["d"],
  k: ["k", "c"],
  g: ["g"],
  kw: ["qu"],
  m: ["m"],
  n: ["n"],
  ny: ["ny"],
  ng: ["ng"],
  f: ["f"],
  v: ["v"],
  s: ["s"],
  z: ["z"],
  sh: ["sh"],
  zh: ["zh", "j"],
  h: ["h"],
  kh: ["kh", "h"],
  gh: ["gh", "g"],
  th: ["th"],
  dh: ["dh", "d"],
  x: ["x"],
  ch: ["ch"],
  j: ["j"],
  ts: ["ts", "tz"],
  l: ["l"],
  r: ["r"],
  rr: ["rr", "r"],
  w: ["w"],
  y: ["y"],
  a: ["a", "á", "â", "ä"],
  e: ["e", "é", "ê", "ë"],
  i: ["i", "í"],
  o: ["o", "ó", "ô", "ö"],
  u: ["u", "ú", "ü"],
  ai: ["ai"],
  au: ["au"],
  ei: ["ei"],
  ou: ["ou"],
};

const ACCENTED = /[áéíóúâêôäëöü]/;

/** Chance that a language writes some of its vowels with accents. */
const ACCENT_CHANCE = 0.12;
/** Chance that a phoneme takes a non-default plain alternative. */
const ALTERNATIVE_CHANCE = 0.3;

export function generateOrthography(p: Phonology, rng: Prng): Orthography {
  const phonemes = [...p.consonants, ...p.vowels];
  const spelling: Record<string, string> = {};
  // Defaults are reserved first, so no alternative can take another phoneme's spelling.
  const used = new Set<string>();
  for (const ph of phonemes) {
    const def = SPELLINGS[ph]![0]!;
    spelling[ph] = def;
    used.add(def);
  }

  const accentable = p.vowels.filter((v) => SPELLINGS[v]!.some((a) => ACCENTED.test(a)));
  const accented = new Set<string>();
  if (accentable.length > 0 && rng.chance(ACCENT_CHANCE)) {
    const n = rng.int(1, Math.min(2, accentable.length));
    const pool = accentable.slice();
    for (let k = 0; k < n; k++) accented.add(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  }

  for (const ph of phonemes) {
    const alts = SPELLINGS[ph]!;
    const wanted = accented.has(ph)
      ? alts.filter((a) => ACCENTED.test(a))
      : alts.slice(1).filter((a) => !ACCENTED.test(a));
    if (wanted.length === 0 || (!accented.has(ph) && !rng.chance(ALTERNATIVE_CHANCE))) continue;
    const pick = wanted[rng.int(0, wanted.length - 1)]!;
    if (used.has(pick)) continue;
    used.delete(spelling[ph]!);
    used.add(pick);
    spelling[ph] = pick;
  }
  return { spelling };
}

/**
 * Writes phonemes as letters. A "c" before a front vowel becomes "k", and a
 * letter that would appear three times in a row is written twice.
 */
export function spell(phonemes: readonly string[], o: Orthography): string {
  let raw = "";
  for (const ph of phonemes) {
    const s = o.spelling[ph];
    if (s === undefined) throw new Error(`spell: no spelling for phoneme "${ph}"`);
    raw += s;
  }
  raw = raw.replace(/c(?=[eiyéíêë])/g, "k");
  let out = "";
  for (const ch of raw) {
    const n = out.length;
    if (n >= 2 && out[n - 1] === ch && out[n - 2] === ch) continue;
    out += ch;
  }
  return out;
}
