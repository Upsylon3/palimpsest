import type { Prng } from "../rng/prng";
import { JARRING, OFFENSIVE } from "./blocklist";
import { CONCEPTS, conceptById } from "./concepts";
import type { Concept } from "./concepts";
import type { Language } from "./lexicon";
import { joinPhonemes } from "./morphology";
import { spell } from "./orthography";
import { lettersReadable, split, startReadable } from "./readability";
import { capitalise } from "../text/capitalise";

export type NameKind =
  | "people"
  | "language"
  | "settlement"
  | "province"
  | "realm"
  | "landmass"
  | "continent"
  | "sea"
  | "ocean"
  | "lake"
  | "river"
  | "given"
  | "dynasty"
  | "religion"
  | "landmark"
  | "range"
  | "volcano"
  | "treasure";

export interface NameRecord {
  id: number;
  text: string;
  /**
   * Syllables, counted on the name's sounds when it is coined (a diphthong or a long vowel counts
   * once), or on its letters for a name that was registered rather than coined.
   */
  syllables: number;
  /** English meaning, e.g. "white ford". */
  gloss: string;
  languageId: number;
  /** The concepts the name was built from, in English order. */
  concepts: string[];
  kind: NameKind;
  coinedYear: number;
  /** Id of the people who coined it, -1 for none. */
  coinedBy: number;
  /**
   * Where a place name stands, km (a local name may repeat far from it); -1 and -1 for others. `z`
   * is there on a planet only.
   */
  x: number;
  y: number;
  z?: number;
}

/**
 * Plain: `used` is keyed by the folded text and `skeletons` by the name's skeleton
 * (`nameSkeleton`); both hold the ids of the records that have it (a place name may repeat).
 */
export interface NameBook {
  records: NameRecord[];
  used: Record<string, number[]>;
  skeletons: Record<string, number[]>;
}

/** An empty name book. */
export function createNameBook(): NameBook {
  return { records: [], used: {}, skeletons: {} };
}

/**
 * How long a name may be. Every coined name has 1 to `maxSyllables` syllables and at most
 * `maxLetters` letters; people, language and given names have at most `usualMaxSyllables`. A
 * name of its kind's longest length (4 syllables, or 3 for peoples and languages) is kept with
 * chance `fourAccept`, otherwise it is retried shorter; a given name of 3 is always kept, and so is
 * that of a continent or an ocean, which has 2 or 3.
 */
export const NAME_LENGTH = {
  maxSyllables: 4,
  usualMaxSyllables: 3,
  maxLetters: 12,
  fourAccept: 0.15,
} as const;

/**
 * Who a name must differ from. "world": every other name in the world (the names a reader must
 * tell apart). "local": a place name, which may repeat far away (`LOCAL_NAMES`), as Earth
 * has many Newports. "none": no check beyond readability (a given name, which many people carry);
 * such a name is not entered in the book's index either, so it never keeps another name out.
 */
export type Uniqueness = "world" | "local" | "none";

export const NAME_UNIQUENESS: Readonly<Record<NameKind, Uniqueness>> = {
  people: "world",
  language: "world",
  realm: "world",
  settlement: "local",
  province: "local",
  landmass: "local",
  continent: "world",
  sea: "local",
  ocean: "world",
  lake: "local",
  river: "local",
  given: "none",
  dynasty: "world",
  religion: "world",
  landmark: "local",
  range: "world",
  volcano: "world",
  treasure: "world",
};

/**
 * How place names may repeat: only where every other place with the same text is `repeat` km away
 * and every near-copy (the same skeleton) `skeleton` km, and in `most` places of a world. A planet
 * has some thirty times the places of a map, and its languages run out of short names; there they
 * may return sooner, though never where one look at the map shows both. `related`: after so many
 * draws for a name, a swap may take any concept of the same kind, not only one sharing a tag.
 */
export const LOCAL_NAMES = {
  flat: { repeat: 1000, skeleton: 300, most: 3, related: 250 },
  round: { repeat: 500, skeleton: 150, most: Infinity, related: 50 },
} as const;

/** Kinds whose names never have 4 syllables. */
const SHORT_KINDS: ReadonlySet<NameKind> = new Set([
  ...(["people", "language", "given", "treasure"] as const),
  ...(["continent", "ocean"] as const),
]);
/** The parts of a planet: their names have 2 syllables or 3, never one. */
const WIDE_KINDS: ReadonlySet<NameKind> = new Set(["continent", "ocean"]);

/** The most syllables a name of `kind` may have. */
export function maxSyllablesOf(kind: NameKind): number {
  return SHORT_KINDS.has(kind) ? NAME_LENGTH.usualMaxSyllables : NAME_LENGTH.maxSyllables;
}

/**
 * Syllables of a sequence of phonemes: each run of vowel phonemes is one (a diphthong is one
 * phoneme, and two vowels side by side are read as one long vowel or glide).
 */
export function countSyllables(phonemes: readonly string[], vowels: readonly string[]): number {
  const isVowel = new Set(vowels);
  let n = 0;
  let inVowel = false;
  for (const ph of phonemes) {
    const v = isVowel.has(ph);
    if (v && !inVowel) n++;
    inVowel = v;
  }
  return n;
}

const VOWEL_LETTERS = "aeiou";

/**
 * Syllables of a written name, for a name that was not coined from sounds: each run of vowel
 * letters is one, and a "y" counts as a vowel when no vowel letter is next to it ("Kyra", "Tessy").
 */
export function countLetterSyllables(text: string): number {
  const f = foldName(text);
  const vowelAt = (i: number): boolean => {
    const ch = f[i];
    if (ch === undefined) return false;
    if (VOWEL_LETTERS.includes(ch)) return true;
    return (
      ch === "y" &&
      !VOWEL_LETTERS.includes(f[i - 1] ?? "") &&
      !VOWEL_LETTERS.includes(f[i + 1] ?? "")
    );
  };
  let n = 0;
  for (let i = 0; i < f.length; i++) if (vowelAt(i) && !vowelAt(i - 1)) n++;
  return n;
}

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
/** That without the vowels at its end. */
const skeletonOf = (collapsed: string): string => collapsed.replace(/[aeiouy]+$/, "");

/**
 * What a name looks like at a glance: the folded text with doubled letters collapsed and
 * trailing vowels (a e i o u, and a final y) removed. "Glina", "Glini" and "Gliina" all give
 * "glin", so a book holds only one of them.
 */
export function nameSkeleton(text: string): string {
  return skeletonOf(collapse(foldName(text)));
}

const ALPHABET = /^[a-záéíóúâêôäëöü' ]+$/;
const JARRING_SET: ReadonlySet<string> = new Set(JARRING);
const idsAt = (record: Record<string, number[]>, key: string): readonly number[] =>
  Object.prototype.hasOwnProperty.call(record, key) ? record[key]! : [];

/** What has to be known of a text to see whether a name may take it. */
interface Look {
  /** As `foldName` and `nameSkeleton` give it. */
  folded: string;
  skeleton: string;
  /** Whether it reads well and says nothing that it should not (`isNameFree`). */
  reads: boolean;
}

function lookOf(text: string): Look {
  const folded = foldName(text);
  const collapsed = collapse(folded);
  const reads =
    ALPHABET.test(text.toLowerCase()) &&
    lettersReadable(folded) &&
    startReadable(folded) &&
    !JARRING_SET.has(folded) &&
    !JARRING_SET.has(collapsed) &&
    !OFFENSIVE.some((bad) => folded.includes(bad) || collapsed.includes(bad));
  return { folded, skeleton: skeletonOf(collapsed), reads };
}

/** Where a place name stands, km. */
export type NamePlace = Pick<NameRecord, "x" | "y" | "z">;

/** How names may repeat around a place: by the rule of a flat map, where `z` is 0, or of a planet. */
export const localNamesAt = ({
  z = 0,
}: Pick<NamePlace, "z">): (typeof LOCAL_NAMES)["flat" | "round"] =>
  LOCAL_NAMES[z === 0 ? "flat" : "round"];

/** Whether a name stands somewhere. */
export const isPlaced = (n: NamePlace): boolean => n.x !== -1 || n.y !== -1;

/** Straight from one name to another, km. */
export function namesApart(a: NamePlace, b: NamePlace): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Whether the book lets a name of `kind` (at `at`, for a place) look so, by `NAME_UNIQUENESS`.
 * A world-unique name must differ, by its folded text and its skeleton, from every name in the
 * book. A place name must differ from every world-unique name; it may share its text and its
 * skeleton with other places that are far enough away (`LOCAL_NAMES`). A place name given without a
 * place is held to the world rule.
 */
function uniqueEnough(book: NameBook, look: Look, kind: NameKind, at?: NamePlace): boolean {
  const rule = NAME_UNIQUENESS[kind];
  if (rule === "none") return true;
  const sameText = idsAt(book.used, look.folded);
  const sameSkeleton = idsAt(book.skeletons, look.skeleton);
  if (rule === "world" || at === undefined)
    return sameText.length === 0 && sameSkeleton.length === 0;
  const { repeat, skeleton, most } = localNamesAt(at);
  if (sameText.length >= most) return false;
  const near = (ids: readonly number[], km: number): boolean =>
    ids.some((id) => {
      const r = book.records[id]!;
      return NAME_UNIQUENESS[r.kind] !== "local" || !isPlaced(r) || namesApart(r, at) < km;
    });
  return !near(sameText, repeat) && !near(sameSkeleton, skeleton);
}

/**
 * True if the text uses only the name alphabet, reads easily (`lettersReadable` and
 * `startReadable` from readability.ts: letter runs, an allowed onset, no doubled first letter),
 * may be taken by a name of `kind` at `at` (`NAME_UNIQUENESS`: by default the strict world rule),
 * has no offensive part and is not a jarring name. The blocklists are checked on the folded text
 * and on it with doubled letters collapsed ("Paaki").
 */
export function isNameFree(
  book: NameBook,
  text: string,
  kind: NameKind = "realm",
  at?: NamePlace,
): boolean {
  const look = lookOf(text);
  return look.reads && uniqueEnough(book, look, kind, at);
}

/**
 * Adds a record for a name that was not coined (a language's name, say), its syllables counted
 * on its letters unless given. Throws if the text is not free for its kind.
 */
export function registerName(
  book: NameBook,
  fields: Omit<NameRecord, "id" | "syllables" | keyof NamePlace> &
    Partial<NamePlace> & { syllables?: number },
): NameRecord {
  const { x = -1, y = -1, z = 0 } = fields;
  const place: NamePlace = z === 0 ? { x, y } : { x, y, z };
  if (!isNameFree(book, fields.text, fields.kind, isPlaced(place) ? place : undefined)) {
    throw new Error(`registerName: "${fields.text}" is not free`);
  }
  const record: NameRecord = {
    id: book.records.length,
    text: fields.text,
    syllables: fields.syllables ?? countLetterSyllables(fields.text),
    gloss: fields.gloss,
    languageId: fields.languageId,
    concepts: fields.concepts,
    kind: fields.kind,
    coinedYear: fields.coinedYear,
    coinedBy: fields.coinedBy,
    ...place,
  };
  book.records.push(record);
  if (NAME_UNIQUENESS[record.kind] !== "none") {
    (book.used[foldName(record.text)] ??= []).push(record.id);
    (book.skeletons[nameSkeleton(record.text)] ??= []).push(record.id);
  }
  return record;
}

/**
 * Takes back `record`, the last name coined, as if it had never been: a calque that could not keep
 * every concept of the name it replaces. Throws if it is not the last record.
 */
export function withdrawName(book: NameBook, record: NameRecord): void {
  if (book.records[book.records.length - 1] !== record) {
    throw new Error(`withdrawName: "${record.text}" is not the last name coined`);
  }
  book.records.pop();
  if (NAME_UNIQUENESS[record.kind] === "none") return;
  for (const [map, key] of [
    [book.used, foldName(record.text)],
    [book.skeletons, nameSkeleton(record.text)],
  ] as const) {
    const list = map[key]!;
    list.pop();
    if (list.length === 0) delete map[key];
  }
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

const letterCount = (s: string): number => s.replace(/[' ]/g, "").length;

/**
 * What a name is joined to: a people takes its suffix; a settlement or province one of the place
 * suffixes or none (a compound needs none, as "Oxford"), in turn from `start`.
 */
function suffixesFor(lang: Language, kind: NameKind, start: number): string[] {
  if (kind === "people") return [lang.morphology.peopleSuffix];
  if (kind === "settlement" || kind === "province") {
    const s = placeEndings(lang);
    return s.map((_, i) => s[(start + i) % s.length]!);
  }
  return [""];
}

/** The chance a settlement or province name is first tried with no suffix. */
const COMPOUND_CHANCE = 0.5;

/** The place suffixes of a language, then no suffix. */
const placeEndings = (lang: Language): string[] => [...lang.morphology.placeSuffixes, ""];

/** A spelled name, its letters, and its syllables, counted on its sounds. */
interface Candidate {
  text: string;
  letters: number;
  syllables: number;
  /** Filled in when it is short enough for somebody to ask. */
  look?: Look;
  /** The last pass of the search that tried it (`passes`). */
  tried: number;
}

const lookAt = (c: Candidate): Look => (c.look ??= lookOf(c.text));

/** Joins phoneme parts with the junction repair, then spells and capitalises them. */
function write(lang: Language, parts: readonly (readonly string[])[]): Candidate {
  const phonemes = joinPhonemes(parts, lang.phonology, lang.orthography);
  const text = capitalise(spell(phonemes, lang.orthography));
  const syllables = countSyllables(phonemes, lang.phonology.vowels);
  return { text, letters: letterCount(text), syllables, tried: 0 };
}

/** No sound between the roots. */
const NO_LINKER = -1;

/**
 * How the roots of a name are joined. -1: nothing. 0: the morphology's linker. 1: the last
 * vowel of the first root repeated. 2 and up: one of the language's vowels as the linker.
 * Joiners above 0 only ever go between two roots.
 */
function build(lang: Language, ids: readonly string[], suffix: string, joiner: number): Candidate {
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
  if (joiner === NO_LINKER) link = [];
  else if (joiner === 0) link = split(lang.morphology.linker);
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

/** The candidates of a language that were built already, by their ending and `keyOf`. */
type Built = Map<string, Map<number, Candidate>>;
/** How many candidates are kept, over all languages, for the next names. */
const KEPT_CANDIDATES = 100_000;
let kept = new WeakMap<Language, Built>();
let keptCount = 0;
/** Counts the passes over the candidates of a name, so that none is tried twice in one of them. */
let passes = 0;

const PLACE_OF_CONCEPT: ReadonlyMap<string, number> = new Map(CONCEPTS.map((c, i) => [c.id, i]));

/** One number for the concepts of a name, up to four of them, and how they are joined. */
const keyOf = (ids: readonly string[], joiner: number): number =>
  ids.reduce((key, id) => key * (CONCEPTS.length + 1) + PLACE_OF_CONCEPT.get(id)! + 1, 0) * 64 +
  (joiner + 1);

/** What was built in a language so far: its words never change. */
function builtIn(lang: Language): Built {
  if (keptCount > KEPT_CANDIDATES) {
    kept = new WeakMap();
    keptCount = 0;
  }
  let built = kept.get(lang);
  if (built === undefined) kept.set(lang, (built = new Map()));
  return built;
}

/**
 * How a name was reached: the first candidate, a retry in the fixed order, a shorter form of a
 * candidate that was too long, or an rng draw that swaps concepts.
 */
export type NameStage = "first" | "retry" | "shortened" | "substitution";

/** Rounds of concept-swapping draws before coining gives up. */
const SUBSTITUTION_ROUNDS = 500;

/**
 * True if a people's name leaves room for its language's name (its adjective, "Kelan" for
 * "Kela"): at most `usualMaxSyllables` syllables and `maxLetters` letters.
 */
function adjectiveFits(peopleName: string): boolean {
  const adjective = languageAdjective(peopleName);
  return (
    countLetterSyllables(adjective) <= NAME_LENGTH.usualMaxSyllables &&
    letterCount(adjective) <= NAME_LENGTH.maxLetters
  );
}

/**
 * True if the language of a people called `peopleName` can be named after it: one of the forms is
 * free, and is not taken by the people's own name.
 */
function languageCanBeNamed(book: NameBook, peopleName: string): boolean {
  const own = nameSkeleton(peopleName);
  return languageForms(peopleName).some(
    (text) => nameSkeleton(text) !== own && isNameFree(book, text, "language"),
  );
}

/** `coinName`, also telling which stage found the name. */
export function coinNameTraced(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
  at?: NamePlace,
): { record: NameRecord; stage: NameStage } {
  const tuples = concepts.filter((t) => t.length > 0);
  if (tuples.length === 0) {
    throw new Error(`coinName: no concept tuple to build a ${kind} name from`);
  }
  const start =
    kind === "settlement" || kind === "province"
      ? rng.chance(COMPOUND_CHANCE)
        ? lang.morphology.placeSuffixes.length
        : rng.int(0, lang.morphology.placeSuffixes.length - 1)
      : 0;
  const suffixes = suffixesFor(lang, kind, start);
  const shortest = suffixes
    .filter((x) => x !== "")
    .reduce((a, b) => (split(b).length < split(a).length ? b : a), "");
  const maxSyllables = maxSyllablesOf(kind);
  const local = NAME_UNIQUENESS[kind] === "local";
  // A place name first looks for a text no other place has; it repeats one only after that.
  let place: NamePlace | undefined;
  // Whether a result of the kind's longest length (4 syllables, 3 for a people) is kept:
  // drawn once, the first time one is found. A given name is only capped at 3 syllables: kept
  // short as well, it would average about 1.6. So is that of a continent or an ocean.
  const shortestAllowed = WIDE_KINDS.has(kind) ? 2 : 1;
  let longest: boolean | null = kind === "given" || WIDE_KINDS.has(kind) ? true : null;

  type Found = { record: NameRecord; stage: NameStage };
  // A record, "long" for a name too long for its kind (or one of its longest length not kept), or null.
  const accept = (
    ids: readonly string[],
    c: Candidate,
    stage: NameStage,
  ): Found | "long" | null => {
    if (c.letters > NAME_LENGTH.maxLetters || c.syllables > maxSyllables) return "long";
    if (kind === "people" && !adjectiveFits(c.text)) return "long";
    if (c.syllables < shortestAllowed || !lookAt(c).reads) return null;
    if (!uniqueEnough(book, lookAt(c), kind, place)) return null;
    if (kind === "people" && !languageCanBeNamed(book, c.text)) return null;
    // Once the fixed order is spent, a people's name of 3 syllables is kept: a daughter people
    // whose name could not be shorter would lose the concept it shares with its parent's.
    const keep = stage === "substitution" && maxSyllables < NAME_LENGTH.maxSyllables;
    if (c.syllables === maxSyllables && !keep) {
      longest ??= rng.chance(NAME_LENGTH.fourAccept);
      if (!longest) return "long";
    }
    const record = registerName(book, {
      text: c.text,
      syllables: c.syllables,
      gloss: glossOf(englishOrder(ids), kind),
      languageId: lang.id,
      concepts: englishOrder(ids).map((x) => x.id),
      kind,
      coinedYear: year,
      coinedBy,
      ...(local ? at : undefined),
    });
    return { record, stage };
  };

  // A candidate that is too long is retried shorter, in this order: the head of the tuple
  // alone, with its suffix, the kind's other endings, then none (a name is never a bare
  // modifier, "the great"); the whole tuple with the shortest suffix, then none; then the
  // whole tuple with no linker.
  const shorter = (ids: readonly string[], suffix: string): [string[], string, number][] => {
    const head = englishOrder(ids)[ids.length - 1]!;
    const out: [string[], string, number][] = [];
    if (ids.length > 1 && head.kind === "noun") {
      for (const sfx of new Set([suffix, ...suffixes, ""])) out.push([[head.id], sfx, 0]);
    }
    for (const sfx of new Set([shortest, ""])) if (sfx !== suffix) out.push([[...ids], sfx, 0]);
    if (ids.length > 1) out.push([[...ids], suffix, NO_LINKER], [[...ids], "", NO_LINKER]);
    return out;
  };
  // A candidate already tried in this pass is not tried again (it would be refused again: the
  // book has not changed, and the rng is drawn only once).
  const built = builtIn(lang);
  let pass = ++passes;
  const candidate = (ids: readonly string[], suffix: string, joiner: number): Candidate => {
    let ending = built.get(suffix);
    if (ending === undefined) built.set(suffix, (ending = new Map()));
    const key = keyOf(ids, joiner);
    let c = ending.get(key);
    if (c === undefined) {
      ending.set(key, (c = build(lang, ids, suffix, joiner)));
      keptCount++;
    }
    return c;
  };
  const once = (ids: readonly string[], suffix: string, joiner: number, stage: NameStage) => {
    const c = candidate(ids, suffix, joiner);
    if (c.tried === pass) return null;
    c.tried = pass;
    return accept(ids, c, stage);
  };
  const attempt = (ids: readonly string[], suffix: string, joiner: number, stage: NameStage) => {
    const found = once(ids, suffix, joiner, stage);
    if (found !== "long") return found;
    const later = stage === "substitution" ? stage : "shortened";
    for (const [ids2, sfx, j] of shorter(ids, suffix)) {
      const again = once(ids2, sfx, j, later);
      if (again !== null && again !== "long") return again;
    }
    return null;
  };

  // 1. Each tuple with the first suffix, in order; 2. the other suffixes; 3. other joiners,
  // only between two roots, and only where the plain join was refused for a reason other than
  // being taken (a vowel added to a taken name would make a near-copy of it). A place name
  // runs this twice: held to the world rule, then free to repeat far away.
  const joiners = [0, 1, ...lang.phonology.vowels.map((_, i) => i + 2)];
  let first = true;
  for (const held of local && at !== undefined ? [undefined, at] : [undefined]) {
    place = held;
    pass = ++passes;
    for (const joiner of joiners) {
      for (const suffix of suffixes) {
        for (const tuple of tuples) {
          if (
            joiner > 0 &&
            (tuple.length < 2 ||
              !uniqueEnough(book, lookAt(candidate(tuple, suffix, 0)), kind, place))
          ) {
            continue;
          }
          const found = attempt(tuple, suffix, joiner, first ? "first" : "retry");
          first = false;
          if (found !== null) return found;
        }
      }
    }
  }

  // 4. Concepts drawn from the rng, among those the language has a word for: one concept of a
  // pair swapped for one of its kind sharing a tag, or a single concept given a concept of the
  // other kind (so the name keeps a concept it was asked for); then any adjective with any noun.
  const { related } = localNamesAt(at ?? {});
  const pool = (kind: Concept["kind"], not: readonly string[], like?: Concept): Concept[] =>
    CONCEPTS.filter(
      (c) =>
        c.kind === kind &&
        !not.includes(c.id) &&
        lang.lexicon[c.id] !== undefined &&
        (like === undefined || c.tags.some((t) => like.tags.includes(t))),
    );
  for (let k = 0; k < SUBSTITUTION_ROUNDS; k++) {
    const tuple = tuples[rng.int(0, tuples.length - 1)]!;
    let drawn: string[];
    if (k >= related) {
      drawn = [rng.pick(pool("adjective", [])).id, rng.pick(pool("noun", [])).id];
    } else if (tuple.length === 1) {
      const only = conceptById(tuple[0]!);
      drawn = [rng.pick(pool(only.kind === "noun" ? "adjective" : "noun", tuple)).id, only.id];
    } else {
      const i = rng.int(0, tuple.length - 1);
      const old = conceptById(tuple[i]!);
      const like = pool(old.kind, tuple, old);
      if (like.length === 0) continue;
      drawn = tuple.map((id, j) => (j === i ? rng.pick(like).id : id));
    }
    const found = attempt(drawn, rng.pick(suffixes), 0, "substitution");
    if (found !== null) return found;
  }
  throw new Error(
    `coinName: no free ${kind} name in language ${lang.id} after ${SUBSTITUTION_ROUNDS} rounds of drawn concepts`,
  );
}

/**
 * Coins a name for `concepts`, a list of alternative concept tuples tried in order (empty
 * tuples are skipped; it throws if every tuple is empty), and records it in the book. The
 * roots follow the language's head order, are joined by its linker and take the kind's
 * suffix; the result is spelled and capitalised.
 *
 * A name has 1 to 4 syllables (3 for a people, `maxSyllablesOf`) and at most 12 letters; one of
 * its kind's longest length is kept with chance `NAME_LENGTH.fourAccept`. A candidate that is
 * too long is retried shorter: one concept of the tuple, the shortest suffix or none, then no
 * linker. A name that is not free for its kind (`isNameFree` with `NAME_UNIQUENESS`: a place
 * name, at `at`, may repeat far away), blocked or hard to read is retried: the next tuple, the
 * other suffixes, a repeated vowel or another vowel as the linker (between two roots, where the
 * plain join was refused for a reason other than being taken), then up to 500 draws from the
 * rng that swap a concept of a pair or give a single concept a partner (after `related` of them,
 * any adjective with any noun). Every name is built from its language's roots: nothing is appended.
 * It throws only if every draw fails, which a world never comes near.
 */
export function coinName(
  book: NameBook,
  lang: Language,
  kind: NameKind,
  concepts: readonly (readonly string[])[],
  year: number,
  coinedBy: number,
  rng: Prng,
  at?: NamePlace,
): NameRecord {
  return coinNameTraced(book, lang, kind, concepts, year, coinedBy, rng, at).record;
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

/** Every form of `languageAdjective`, the most natural first. */
export const languageForms = (peopleName: string): string[] =>
  ADJECTIVE_SUFFIXES.map((_, variant) => languageAdjective(peopleName, variant));
