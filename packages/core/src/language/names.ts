import type { Prng } from "../rng/prng";
import { JARRING, OFFENSIVE } from "./blocklist";
import { CONCEPTS, conceptById } from "./concepts";
import type { Concept } from "./concepts";
import type { Language } from "./lexicon";
import { joinPhonemes } from "./morphology";
import { makeRoot } from "./phonology";
import { spell } from "./orthography";
import { lettersReadable, split, startReadable } from "./readability";

export type NameKind =
  | "people"
  | "language"
  | "settlement"
  | "province"
  | "realm"
  | "landmass"
  | "sea"
  | "lake"
  | "river"
  | "person"
  | "dynasty";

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

/**
 * Plain: `used` is keyed by the folded text and `skeletons` by the name's skeleton
 * (`nameSkeleton`); both hold the record id.
 */
export interface NameBook {
  records: NameRecord[];
  used: Record<string, number>;
  skeletons: Record<string, number>;
}

/** Most letters in a spelled name (apostrophes and spaces are not counted). */
export const MAX_NAME_LETTERS = 14;

// prettier-ignore
const ACCENT_TABLE: Readonly<Record<string, string>> = {
  á: "a", é: "e", í: "i", ó: "o", ú: "u", â: "a", ê: "e", ô: "o", ä: "a", ë: "e", ö: "o", ü: "u",
};

/** Lowercases and removes the diacritics of the name alphabet (an explicit table, no normalisation). */
export function foldName(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) out += ACCENT_TABLE[ch] ?? ch;
  return out;
}

/** The folded text with doubled letters collapsed: "Gliina" reads like "Glina". */
const collapse = (folded: string): string => folded.replace(/(.)\1+/g, "$1");

/**
 * What a name looks like at a glance: the folded text with doubled letters collapsed and
 * trailing vowels (a e i o u, and a final y) removed. "Glina", "Glini" and "Gliina" all give
 * "glin", so a book holds only one of them.
 */
export function nameSkeleton(text: string): string {
  return collapse(foldName(text)).replace(/[aeiouy]+$/, "");
}

const ALPHABET = /^[a-záéíóúâêôäëöü' ]+$/;
const JARRING_SET: ReadonlySet<string> = new Set(JARRING);
const has = (record: Record<string, number>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

/**
 * True if the text uses only the name alphabet, reads easily (`lettersReadable` and
 * `startReadable` from readability.ts: letter runs, an allowed onset, no doubled first letter),
 * is not taken (by its folded text or its skeleton), has no offensive part and is not a jarring
 * name. The blocklists are checked on the folded text and on it with doubled letters collapsed
 * ("Paaki").
 */
export function isNameFree(book: NameBook, text: string): boolean {
  if (!ALPHABET.test(text.toLowerCase())) return false;
  const folded = foldName(text);
  if (!lettersReadable(folded) || !startReadable(folded)) return false;
  if (has(book.used, folded) || has(book.skeletons, nameSkeleton(text))) return false;
  const collapsed = collapse(folded);
  if (JARRING_SET.has(folded) || JARRING_SET.has(collapsed)) return false;
  return !OFFENSIVE.some((bad) => folded.includes(bad) || collapsed.includes(bad));
}

/** Adds a record for a name that was not coined (a language's name, say). Throws if the text is not free. */
export function registerName(book: NameBook, fields: Omit<NameRecord, "id">): NameRecord {
  if (!isNameFree(book, fields.text)) throw new Error(`registerName: "${fields.text}" is not free`);
  const record: NameRecord = { ...fields, id: book.records.length };
  book.records.push(record);
  book.used[foldName(record.text)] = record.id;
  book.skeletons[nameSkeleton(record.text)] = record.id;
  return record;
}

/** Concepts in English order: adjectives first, otherwise as given. */
function englishOrder(ids: readonly string[]): Concept[] {
  const all = ids.map(conceptById);
  return [...all.filter((c) => c.kind === "adjective"), ...all.filter((c) => c.kind === "noun")];
}

/**
 * The English meaning. For a people: "the X" when the head noun is itself a word for a people
 * ("the long host"), "people of the X" for another noun, and "the X people" with no noun.
 */
function glossOf(ordered: readonly Concept[], kind: NameKind): string {
  const words = ordered.map((c) => c.gloss).join(" ");
  if (kind !== "people") return words;
  const head = ordered[ordered.length - 1];
  if (head === undefined || head.kind !== "noun") return `the ${words} people`;
  return head.tags.includes("people") ? `the ${words}` : `people of the ${words}`;
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const letterCount = (s: string): number => s.replace(/[' ]/g, "").length;

/** What a name is joined to: peoples and dynasties, settlements and provinces take a suffix. */
function suffixesFor(lang: Language, kind: NameKind, start: number): string[] {
  if (kind === "people" || kind === "dynasty") return [lang.morphology.peopleSuffix];
  if (kind === "settlement" || kind === "province") {
    const s = lang.morphology.placeSuffixes;
    return s.map((_, i) => s[(start + i) % s.length]!);
  }
  return [""];
}

/** Joins phoneme parts with the junction repair, then spells and capitalises them. */
function write(lang: Language, parts: readonly (readonly string[])[]): string {
  return capitalise(spell(joinPhonemes(parts, lang.phonology, lang.orthography), lang.orthography));
}

/**
 * How the roots of a name are joined. 0: the morphology's linker. 1: the last vowel of the
 * first root repeated. 2 and up: one of the language's vowels as the linker. Joiners above 0
 * only ever go between two roots.
 */
function build(lang: Language, ids: readonly string[], suffix: string, joiner: number): string {
  const ordered = englishOrder(ids);
  if (lang.morphology.order === "head-modifier") ordered.reverse();
  const roots = ordered.map((c) => {
    const root = lang.lexicon[c.id];
    if (root === undefined) {
      throw new Error(`coinName: language ${lang.id} has no word for "${c.id}"`);
    }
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
    if (i > 0 && link.length > 0) parts.push(link);
    parts.push(r);
  });
  if (suffix !== "") parts.push(split(suffix));
  return write(lang, parts);
}

/** How a name was reached: the first candidate, a retry in the fixed order, an rng substitution, or syllable appending. */
export type NameStage = "first" | "retry" | "substitution" | "fallback";

/** The number of rng-drawn substitutions tried before syllables are appended. */
const SUBSTITUTIONS = 20;
/** Rounds of appended syllables before coining gives up. */
const FALLBACK_ROUNDS = 500;

/** `coinName`, also telling which stage found the name. */
export function coinNameTraced(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
  suffix?: string,
): { record: NameRecord; stage: NameStage } {
  const tuples = concepts.filter((t) => t.length > 0);
  if (tuples.length === 0) {
    throw new Error(`coinName: no concept tuple to build a ${kind} name from`);
  }
  const start =
    kind === "settlement" || kind === "province"
      ? rng.int(0, lang.morphology.placeSuffixes.length - 1)
      : 0;
  const suffixes = suffix === undefined ? suffixesFor(lang, kind, start) : [suffix];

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
  // A name already in the book, by its text or its skeleton.
  const taken = (text: string): boolean =>
    has(book.used, foldName(text)) || has(book.skeletons, nameSkeleton(text));

  // 1. Each tuple with the first suffix, in order; 2. the other suffixes; 3. other joiners,
  // only between two roots, and only where the plain join was refused for a reason other than
  // being taken (a vowel added to a taken name would make a near-copy of it).
  const joiners = [0, 1, ...lang.phonology.vowels.map((_, i) => i + 2)];
  let first = true;
  for (const joiner of joiners) {
    for (const ending of suffixes) {
      for (const tuple of tuples) {
        if (joiner > 0 && (tuple.length < 2 || taken(build(lang, tuple, ending, 0)))) continue;
        const found = accept(tuple, build(lang, tuple, ending, joiner), first ? "first" : "retry");
        first = false;
        if (found !== null) return found;
      }
    }
  }

  // 4. Replace one concept by another with a shared tag, drawn from the rng.
  for (let k = 0; k < SUBSTITUTIONS; k++) {
    const tuple = tuples[rng.int(0, tuples.length - 1)]!;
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
  const ordered = englishOrder(tuples[0]!);
  if (lang.morphology.order === "head-modifier") ordered.reverse();
  const base = ordered.map((c) => split(lang.lexicon[c.id]!));
  const tail = suffixes[0] === "" ? [] : [split(suffixes[0]!)];
  for (let k = 0; k < FALLBACK_ROUNDS; k++) {
    const extra = Array.from({ length: 1 + (k % 2) }, () => makeRoot(lang.phonology, rng));
    for (let drop = 0; drop <= base.length + 1; drop++) {
      const keepTail = drop <= base.length;
      const parts = [
        ...base.slice(Math.min(drop, base.length)),
        ...extra,
        ...(keepTail ? tail : []),
      ];
      // Appended syllables mean nothing: the gloss lists only the roots that remain.
      const kept = ordered.slice(Math.min(drop, base.length)).map((c) => c.id);
      const found = accept(kept, write(lang, parts), "fallback");
      if (found !== null) return found;
    }
  }
  throw new Error(
    `coinName: no free ${kind} name in language ${lang.id} after ${FALLBACK_ROUNDS} rounds of appended syllables`,
  );
}

/**
 * Coins a name for `concepts`, a list of alternative concept tuples tried in order (empty
 * tuples are skipped; it throws if every tuple is empty), and records it in the book. The
 * roots follow the language's head order, are joined by its linker and take the kind's
 * suffix; the result is spelled and capitalised. A name that is taken (by its text or its
 * skeleton), blocked, hard to read or longer than 14 letters is retried: the next tuple, the
 * other suffixes, a repeated vowel or another vowel as the linker (between two roots, where
 * the plain join was refused for a reason other than being taken), then up to 20 draws from
 * the rng that swap a concept for one sharing a tag, and finally extra syllables are appended
 * (dropping leading roots or the suffix when the name would be too long; the gloss then lists
 * only the concepts whose roots remain, or "a river" and the like). It throws only if 500
 * rounds of appended syllables all fail, which a world never comes near. `suffix` (phonemes
 * joined by "+", "" for none) replaces the kind's suffixes: a woman's given name takes her
 * people's feminine ending this way.
 */
export function coinName(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
  suffix?: string,
): NameRecord {
  return coinNameTraced(book, lang, kind, concepts, year, coinedBy, rng, suffix).record;
}

const ADJECTIVE_SUFFIXES = ["ic", "ian", "ish", "ese", "i", "an"] as const;

/**
 * The stem a language adjective is built on: the people's name without its final vowel
 * letters (a e i o u, accented or not, and y; the "u" of "qu" stays), if a letter remains
 * ("Kela" -> "Kel", "Famuairrsau" -> "Famuairrs", "Sequa" -> "Sequ", "Tess" -> "Tess").
 */
export function adjectiveStem(peopleName: string): string {
  const folded = foldName(peopleName);
  let end = folded.length;
  while (end > 0 && "aeiouy".includes(folded[end - 1]!)) {
    if (folded[end - 1] === "u" && folded[end - 2] === "q") break;
    end--;
  }
  return end >= 1 ? peopleName.slice(0, end) : peopleName;
}

/**
 * The English adjective for a people ("Tess" -> "Tessian", "Kela" -> "Kelan"): the stem
 * (`adjectiveStem`) plus a suffix. Variant 0 is chosen from the name's ending (a vowel or y,
 * dropped from the stem, takes "an"; an s, x or z takes "ian"; an n or m takes "ish";
 * anything else "ian"); each later variant moves on to the next of the six suffixes, so a
 * caller can find a free word.
 */
export function languageAdjective(peopleName: string, variant = 0): string {
  const stem = adjectiveStem(peopleName);
  const last = foldName(stem).slice(-1);
  let first: (typeof ADJECTIVE_SUFFIXES)[number];
  if (stem !== peopleName) first = "an";
  else if ("nm".includes(last)) first = "ish";
  else first = "ian";
  const start = ADJECTIVE_SUFFIXES.indexOf(first);
  const n = ADJECTIVE_SUFFIXES.length;
  return stem + ADJECTIVE_SUFFIXES[(((start + variant) % n) + n) % n]!;
}
