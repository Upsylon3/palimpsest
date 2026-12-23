import { capitalise } from "../text/capitalise";
import {
  FORM_NOUNS,
  displayName,
  governmentAt,
  yearPart,
  type EntityKind,
  type EntityRef,
  type SentencePart,
  type YearPart,
} from "../text/entity";
import { group, joinList, parts, roughly, type Piece } from "../text/parts";
import { endOf, type Chronicle } from "./chronicle";
import type { Finding } from "./types";

const WORDS =
  "no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

/** A count: in words up to twenty, then in figures. */
export const inWords = (n: number): string => WORDS[n] ?? group(n);

/** "four realms", "one realm". */
export const counted = (n: number, one: string, many: string): string =>
  `${inWords(n)} ${n === 1 ? one : many}`;

/** "once", "twice", "five times". */
export const times = (n: number): string =>
  n === 1 ? "once" : n === 2 ? "twice" : `${inWords(n)} times`;

/** "one year", "eleven years", "1,100 years". */
export const years = (n: number): string => counted(n, "year", "years");

/** "one province", "43 provinces". */
export const provinces = (n: number): string => counted(n, "province", "provinces");

/** A rough count of people: "87", "7,600", "1.4 million", "51 million". */
export function crowd(n: number): string {
  if (n < 1_000_000) return roughly(n);
  const millions = n / 1_000_000;
  return `${millions < 10 ? Math.round(millions * 10) / 10 : Math.round(millions)} million`;
}

const FRACTIONS: readonly (readonly [number, string])[] = [
  [3 / 4, "three quarters of"],
  [2 / 3, "two thirds of"],
  [1 / 2, "half of"],
  [1 / 3, "a third of"],
  [1 / 4, "a quarter of"],
];

/** A share, ready to stand before what it is a share of: "two thirds of", "41 % of". */
export function shareOf(x: number): string {
  if (x >= 0.9) return x >= 0.995 ? "all of" : "nearly all of";
  const near = FRACTIONS.find(([share]) => Math.abs(x - share) < 0.015);
  return near === undefined ? `${Math.round(100 * x)} % of` : near[1];
}

/** What a sentence calls something it has just named. */
export interface Pronouns {
  it: string;
  them: string;
  its: string;
}

/** What a sentence calls its subject: by its name, "the town", or only "it". */
export type Naming = "name" | "noun" | "it";

/** What a finding calls its subject: its name, or "the town" when the reader knows which. */
export interface Told {
  /** "the Kingdom of X", "the town", "she". */
  it: Piece;
  /** The same as an object: "her". */
  them: Piece;
  /** The subject by the name it had in another year. */
  at(year: number): Piece;
  /** Something of the subject's: "the throne of the Kingdom of X", "her throne". */
  of(what: string): Piece;
  /** For the same subject later in the finding. */
  again: Pronouns;
  /** What the story told right before this. */
  last: Finding | undefined;
  /** Whether this stands on the subject's own page, below what it is. */
  page: boolean;
}

/** Names the entities of a story, each as it was called in the year the sentence speaks of. */
export class Teller {
  constructor(
    readonly c: Chronicle,
    /** The year the reader looks at the world: what a sentence gives no year for is named as of it. */
    readonly now = c.years,
  ) {}

  /** A link to an entity by its name in `year`, with the article a sentence needs. */
  name(kind: EntityKind, id: number, year = this.now): Piece {
    const ref = { kind, id };
    const link = { ref, text: displayName(this.c.world, ref, year) };
    return kind === "realm" || kind === "people" ? ["the ", link] : link;
  }

  /** A realm by the government it had in `year`, or in its last years when it had ended by then. */
  realm(id: number, year = this.now): Piece {
    const r = this.c.history.realms[id]!;
    return this.name("realm", id, Math.max(r.founded, Math.min(year, endOf(this.c, r.ended))));
  }

  place = (id: number, year?: number): Piece => this.name("settlement", id, year);
  person = (id: number): Piece => this.name("character", id);
  people = (id: number): Piece => this.name("people", id);
  faith = (id: number): Piece => this.name("religion", id);
  house = (id: number): Piece => this.name("dynasty", id);

  /** A year as a sentence writes it: "812", and "Year 40" for the first hundred. */
  year(y: number): YearPart {
    return yearPart(y, y < 100 ? `Year ${y}` : String(y));
  }

  /** "from 812 to 840". */
  span(from: number, to: number): Piece {
    return ["from ", this.year(from), " to ", this.year(to)];
  }

  /** "A, B and C"; past `most` items, "A, B and four other realms". */
  list(items: readonly Piece[], other: string, others: string, most = 5): Piece {
    const cut = items.length > most;
    const shown = (cut ? items.slice(0, most - 1) : items).map((x) => parts(x));
    if (cut)
      shown.push([counted(items.length - shown.length, `other ${other}`, `other ${others}`)]);
    return joinList(shown);
  }

  /** What a settlement was at its height: "city", "town" or "village". */
  townWord(id: number): string {
    return ["village", "town", "city"][this.c.heights[id]!.role]!;
  }

  /** What a realm was in `year`: "kingdom", "empire". */
  formWord(id: number, year: number): string {
    return FORM_NOUNS[governmentAt(this.c.history, id, year)]!;
  }

  /** Whether the subject takes a plural verb: a people, the Walls or the Standing Stones of X. */
  isPlural({ kind, id }: EntityRef): boolean {
    if (kind === "people") return true;
    const work = kind === "landmark" ? this.c.history.landmarks[id]!.kind : "";
    return work === "walls" || work === "standing-stones";
  }

  /** "she", "they", "it". */
  private pronouns(subject: EntityRef): Pronouns {
    if (subject.kind === "character") {
      const woman = this.c.history.characters[subject.id]!.sex === "female";
      return woman ? { it: "she", them: "her", its: "her" } : { it: "he", them: "him", its: "his" };
    }
    return this.isPlural(subject)
      ? { it: "they", them: "them", its: "their" }
      : { it: "it", them: "it", its: "its" };
  }

  /** What to call `subject`: by its name in `year`, or by a word once it has been named. */
  told(subject: EntityRef, year: number, as: Naming, last?: Finding): Told {
    const { kind, id } = subject;
    const again = this.pronouns(subject);
    if (as === "name") {
      const at = (y: number): Piece =>
        kind === "realm" ? this.realm(id, y) : this.name(kind, id, y);
      const it = at(year);
      return { it, them: it, at, of: (what) => [`the ${what} of `, it], again, last, page: false };
    }
    const noun =
      as === "it"
        ? undefined
        : kind === "settlement"
          ? `the ${this.townWord(id)}`
          : kind === "realm"
            ? "the realm"
            : kind === "dynasty"
              ? "the family"
              : kind === "religion"
                ? "the faith"
                : undefined;
    const of = (what: string): Piece => `${again.its} ${what}`;
    const it = noun ?? again.it;
    return { it, them: noun ?? again.them, at: () => it, of, again, last, page: as === "it" };
  }
}

/** Pieces as whole sentences: a capital at the start of each, a full stop at the end of the last. */
export function sentence(...pieces: Piece[]): SentencePart[] {
  const flat = parts(...pieces);
  const last = flat.at(-1);
  const out = typeof last === "string" && /[.!?]$/.test(last) ? flat : parts(flat, ".");
  let opens = true;
  return out.map((part) => {
    const text = typeof part === "string" ? part : part.text;
    const capital = (opens ? capitalise(text) : text).replace(/([.!?] )(\S)/g, (_, stop, first) => {
      return stop + capitalise(first);
    });
    opens = /[.!?] $/.test(text);
    return typeof part === "string" ? capital : { ...part, text: capital };
  });
}
