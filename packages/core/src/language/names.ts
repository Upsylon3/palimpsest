import type { Prng } from "../rng/prng";
import { JARRING, OFFENSIVE } from "./blocklist";
import { CONCEPTS, conceptById } from "./concepts";
import type { Concept } from "./concepts";
import type { Language } from "./lexicon";
import { joinPhonemes } from "./morphology";
import { makeRoot } from "./phonology";
import { spell } from "./orthography";

export type NameKind =
  | "people"
  | "language"
  | "settlement"
  | "province"
  | "realm"
  | "landmass"
  | "sea"
  | "lake"
  | "river";

export interface NameRecord {
  id: number;
  text: string;
  /** English meaning, e.g. "white ford". */
  gloss: string;
  languageId: number;
  /** The concepts the name was built from, in English order. */
  concepts: string[];
  kind: NameKind;
  coinedYear: number;
  /** Id of the people who coined it, -1 for none. */
  coinedBy: number;
}

/** Plain: `used` is keyed by the folded text and holds the record id. */
export interface NameBook {
  records: NameRecord[];
  used: Record<string, number>;
}

/** Most letters in a spelled name (apostrophes and spaces are not counted). */
export const MAX_NAME_LETTERS = 14;

const ACCENT_TABLE: Readonly<Record<string, string>> = {
  á: "a", é: "e", í: "i", ó: "o", ú: "u", â: "a", ê: "e", ô: "o", ä: "a", ë: "e", ö: "o", ü: "u",
};

/** Lowercases and removes the diacritics of the name alphabet (an explicit table, no normalisation). */
export function foldName(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) out += ACCENT_TABLE[ch] ?? ch;
  return out;
}

const ALPHABET = /^[a-záéíóúâêôäëöü' ]+$/;
const JARRING_SET: ReadonlySet<string> = new Set(JARRING);

const CONSONANT_RUN = /[^aeiouy' ]{4}/;

/**
 * True if the text uses only the name alphabet, reads easily (no run of more than
 * 3 consonant letters, where a e i o u y and the accented vowels are vowels and an
 * apostrophe or space breaks a run; no doubled first letter), is not taken
 * (folded), has no offensive part and is not a jarring name.
 */
export function isNameFree(book: NameBook, text: string): boolean {
  const lower = text.toLowerCase();
  if (!ALPHABET.test(lower)) return false;
  const folded = foldName(text);
  if (CONSONANT_RUN.test(folded)) return false;
  if (folded.length > 1 && folded[0] === folded[1]) return false;
  if (Object.prototype.hasOwnProperty.call(book.used, folded)) return false;
  if (JARRING_SET.has(folded)) return false;
  return !OFFENSIVE.some((bad) => folded.includes(bad));
}

/** Adds a record for a name that was not coined (a language's name, say). Throws if the text is not free. */
export function registerName(book: NameBook, fields: Omit<NameRecord, "id">): NameRecord {
  if (!isNameFree(book, fields.text)) throw new Error(`registerName: "${fields.text}" is not free`);
  const record: NameRecord = { ...fields, id: book.records.length };
  book.records.push(record);
  book.used[foldName(record.text)] = record.id;
  return record;
}

/** Concepts in English order: adjectives first, otherwise as given. */
function englishOrder(ids: readonly string[]): Concept[] {
  const all = ids.map(conceptById);
  return [...all.filter((c) => c.kind === "adjective"), ...all.filter((c) => c.kind === "noun")];
}

function glossOf(ordered: readonly Concept[], kind: NameKind): string {
  const words = ordered.map((c) => c.gloss).join(" ");
  if (kind !== "people") return words;
  return ordered.some((c) => c.kind === "noun") ? `people of the ${words}` : `the ${words} people`;
}

const split = (s: string): string[] => (s === "" ? [] : s.split("+"));
const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const letterCount = (s: string): number => s.replace(/[' ]/g, "").length;

/** What a name is joined to: peoples, settlements and provinces take a suffix. */
function suffixesFor(lang: Language, kind: NameKind, start: number): string[] {
  if (kind === "people") return [lang.morphology.peopleSuffix];
  if (kind === "settlement" || kind === "province") {
    const s = lang.morphology.placeSuffixes;
    return s.map((_, i) => s[(start + i) % s.length]!);
  }
  return [""];
}

/**
 * How the roots of a name are joined. 0: the morphology's linker. 1: the last
 * vowel of the first root repeated. 2 and up: one of the language's vowels as the linker.
 */
function build(lang: Language, ids: readonly string[], suffix: string, joiner: number): string {
  const ordered = englishOrder(ids);
  if (lang.morphology.order === "head-modifier") ordered.reverse();
  const roots = ordered.map((c) => {
    const root = lang.lexicon[c.id];
    if (root === undefined) throw new Error(`coinName: language ${lang.id} has no word for "${c.id}"`);
    return split(root);
  });
  const vowels = new Set(lang.phonology.vowels);
  let link: string[];
  if (joiner === 0) link = split(lang.morphology.linker);
  else if (joiner === 1) {
    const last = [...roots[0]!].reverse().find((ph) => vowels.has(ph));
    link = last === undefined ? [] : [last];
  } else link = [lang.phonology.vowels[(joiner - 2) % lang.phonology.vowels.length]!];

  const parts: string[][] = [];
  roots.forEach((r, i) => {
    if (i > 0 && link.length > 0 && joiner === 0) parts.push(link);
    parts.push(r);
    if (joiner > 0 && link.length > 0 && (i < roots.length - 1 || (i === 0 && roots.length === 1))) parts.push(link);
  });
  if (suffix !== "") parts.push(split(suffix));
  return capitalise(spell(joinPhonemes(parts, lang.phonology), lang.orthography));
}

/** How a name was reached: the first candidate, a retry in the fixed order, an rng substitution, or syllable appending. */
export type NameStage = "first" | "retry" | "substitution" | "fallback";

/** The number of rng-drawn substitutions tried before syllables are appended. */
const SUBSTITUTIONS = 20;

/** `coinName`, also telling which stage found the name. */
export function coinNameTraced(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
): { record: NameRecord; stage: NameStage } {
  if (concepts.length === 0) throw new Error("coinName: no concept tuples");
  const start = kind === "settlement" || kind === "province" ? rng.int(0, lang.morphology.placeSuffixes.length - 1) : 0;
  const suffixes = suffixesFor(lang, kind, start);

  const accept = (ids: readonly string[], text: string, stage: NameStage) => {
    if (letterCount(text) > MAX_NAME_LETTERS) return null;
    if (!isNameFree(book, text)) return null;
    const record = registerName(book, {
      text,
      gloss: ids.length === 0 ? `a ${kind}` : glossOf(englishOrder(ids), kind),
      languageId: lang.id,
      concepts: englishOrder(ids).map((c) => c.id),
      kind,
      coinedYear: year,
      coinedBy,
    });
    return { record, stage };
  };

  // 1. Each tuple with the first suffix, in order; 2. the other suffixes; 3. other joiners.
  const joiners = [0, 1, ...lang.phonology.vowels.map((_, i) => i + 2)];
  let first = true;
  for (const joiner of joiners) {
    for (const suffix of suffixes) {
      for (const tuple of concepts) {
        const found = accept(tuple, build(lang, tuple, suffix, joiner), first ? "first" : "retry");
        first = false;
        if (found !== null) return found;
      }
    }
  }

  // 4. Replace one concept by another with a shared tag, drawn from the rng.
  for (let k = 0; k < SUBSTITUTIONS; k++) {
    const tuple = concepts[rng.int(0, concepts.length - 1)]!;
    const at = rng.int(0, tuple.length - 1);
    const old = conceptById(tuple[at]!);
    const pool = CONCEPTS.filter(
      (c) =>
        c.id !== old.id &&
        c.kind === old.kind &&
        lang.lexicon[c.id] !== undefined &&
        c.tags.some((t) => old.tags.includes(t)),
    );
    if (pool.length === 0) continue;
    const swapped = tuple.map((id, i) => (i === at ? rng.pick(pool).id : id));
    const found = accept(swapped, build(lang, swapped, rng.pick(suffixes), 0), "substitution");
    if (found !== null) return found;
  }

  // 5. Append syllables of the language until the name is free. A name that would be
  // too long first loses its leading roots, then its suffix, so the limit always holds.
  const ordered = englishOrder(concepts[0]!);
  if (lang.morphology.order === "head-modifier") ordered.reverse();
  const base = ordered.map((c) => split(lang.lexicon[c.id]!));
  const tail = suffixes[0] === "" ? [] : [split(suffixes[0]!)];
  for (let k = 0; ; k++) {
    const extra = Array.from({ length: 1 + (k % 2) }, () => makeRoot(lang.phonology, rng));
    for (let drop = 0; drop <= base.length + 1; drop++) {
      const keepTail = drop <= base.length;
      const parts = [...base.slice(Math.min(drop, base.length)), ...extra, ...(keepTail ? tail : [])];
      const text = capitalise(spell(joinPhonemes(parts, lang.phonology), lang.orthography));
      // Appended syllables mean nothing: the gloss lists only the roots that remain.
      const kept = ordered.slice(Math.min(drop, base.length)).map((c) => c.id);
      const found = accept(kept, text, "fallback");
      if (found !== null) return found;
    }
  }
}

/**
 * Coins a name for `concepts`, a list of alternative concept tuples tried in
 * order, and records it in the book. The roots follow the language's head
 * order, are joined by its linker and take the kind's suffix; the result is
 * spelled and capitalised. A name that is taken, blocked or longer than 14
 * letters is retried: the next tuple, the other suffixes, a repeated vowel or
 * another vowel as the linker, then up to 20 draws from the rng that swap a
 * concept for one sharing a tag, and finally extra syllables are appended
 * (dropping leading roots or the suffix when the name would be too long; the gloss then lists only the concepts whose roots remain, or "a river" and the like), so the
 * call always succeeds.
 */
export function coinName(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
): NameRecord {
  return coinNameTraced(book, lang, kind, concepts, year, coinedBy, rng).record;
}

const ADJECTIVE_SUFFIXES = ["ic", "ian", "ish", "ese", "i", "an"] as const;

/**
 * The English adjective for a people ("Tess" -> "Tessian"): the name plus a
 * suffix. Variant 0 is chosen from the name's ending (a vowel takes "ic", an
 * "i" takes "an", an s, x or z takes "ian", an n or m takes "ish", anything
 * else "ian"); each later variant moves on to the next of the six suffixes, so
 * a caller can find a free word.
 */
export function languageAdjective(peopleName: string, variant = 0): string {
  const last = foldName(peopleName).slice(-1);
  let first: (typeof ADJECTIVE_SUFFIXES)[number];
  if (last === "i") first = "an";
  else if ("aeou".includes(last)) first = "ic";
  else if ("nm".includes(last)) first = "ish";
  else first = "ian";
  const start = ADJECTIVE_SUFFIXES.indexOf(first);
  const n = ADJECTIVE_SUFFIXES.length;
  return peopleName + ADJECTIVE_SUFFIXES[(((start + variant) % n) + n) % n]!;
}
