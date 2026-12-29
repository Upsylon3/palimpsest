import type { Subject, SuccessionLaw } from "../history/types";
import type { World } from "../world/types";
import {
  displayName,
  epidemicName,
  faithName,
  houseName,
  innovationName,
  landmarkName,
  placeQualifier,
  routeName,
  yearPart,
} from "./entity";
import { bookTitle } from "./books";
import { treasureName } from "./treasures";
import { roadName } from "./roads";
import type { EntityKind, SentencePart, YearPart } from "./entity";

export type Piece = SentencePart | readonly Piece[];

/** Flattens pieces into parts, joining neighbouring strings. */
export function parts(...pieces: Piece[]): SentencePart[] {
  const out: SentencePart[] = [];
  const push = (piece: Piece): void => {
    if (Array.isArray(piece)) {
      for (const p of piece as readonly Piece[]) push(p);
      return;
    }
    const p = piece as SentencePart;
    const last = out[out.length - 1];
    if (typeof p === "string" && typeof last === "string") out[out.length - 1] = last + p;
    else if (p !== "") out.push(p);
  };
  for (const piece of pieces) push(piece);
  return out;
}

/** What pieces read as, without their links. */
export const plainText = (...pieces: Piece[]): string =>
  parts(...pieces)
    .map((p) => (typeof p === "string" ? p : p.text))
    .join("");

/** A sentence as it reads, with its links in place: say`${w.people(0)} founded ${w.settlement(0)}`. */
export const say = (text: TemplateStringsArray, ...pieces: Piece[]): Piece[] =>
  text.flatMap((words, i) => (i < pieces.length ? [words, pieces[i]!] : [words]));

/** How a law of succession reads in a sentence: "by agnatic seniority". */
export const LAW_WORDS: Record<SuccessionLaw, string> = {
  "agnatic-seniority": "agnatic seniority",
  "agnatic-primogeniture": "agnatic primogeniture",
  "male-preference": "male-preference primogeniture",
  partible: "partible inheritance",
  elective: "election",
};

export const group = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const WORDS =
  "no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const NTH = "first second third fourth fifth sixth seventh eighth ninth tenth".split(" ");

/** A count: in words up to twenty, then in figures. */
export const inWords = (n: number): string => WORDS[n] ?? group(n);

/** "an arena", "a temple". */
export const withArticle = (noun: string): string =>
  `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;

/** "four realms", "one realm". */
export const counted = (n: number, one: string, many: string): string =>
  `${inWords(n)} ${n === 1 ? one : many}`;

/** "one year", "eleven years", "1,100 years". */
export const years = (n: number): string => counted(n, "year", "years");

/** "first", "tenth", then "11th", "22nd". */
export function nth(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14;
  return NTH[n - 1] ?? `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

/** A year as a sentence writes it: "812", and "Year 40" for the first hundred. */
export const yearSaid = (y: number): YearPart => yearPart(y, y < 100 ? `Year ${y}` : String(y));

/** A count to two significant figures, grouped: 123 456 gives "120,000". */
export function roughly(n: number): string {
  let unit = 1;
  while (unit * 100 <= n) unit *= 10;
  return group(Math.round(n / unit) * unit);
}

/** "A", "A and B", "A, B and C" over lists of parts. */
export function joinList(items: readonly SentencePart[][], last = "and"): SentencePart[] {
  const out: Piece[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? ` ${last} ` : ", ");
    out.push(item);
  });
  return parts(...out);
}

/**
 * An event's subject as plain text, named as in `year`: a character's given name, a house, a
 * faith, an epidemic or a landmark as `Linker` names them, a route by the markets at its ends,
 * a treaty by its kind and year, an innovation by its phrase ("the heavy plough").
 */
export function subjectText(world: World, subject: Subject, year: number): string {
  const w = new Linker(world, year);
  const h = world.society.history;
  switch (subject.kind) {
    case "character":
      return w.person(subject.id, "a character");
    case "dynasty":
      return w.house(subject.id);
    case "religion":
      return w.faith(subject.id);
    case "epidemic":
      return w.epidemic(subject.id);
    case "landmark":
      return w.landmark(subject.id);
    case "route":
      return routeName(world, subject.id, year);
    case "treaty": {
      const t = h.treaties[subject.id];
      return t === undefined ? "a treaty" : `the ${t.kind} of ${t.year}`;
    }
    case "innovation":
      return innovationName(subject.id);
    case "volcano":
      return (
        world.society.names[world.society.features.volcano[subject.id] ?? -1]?.text ?? "a volcano"
      );
    case "book":
      return bookTitle(world, subject.id);
    case "treasure":
      return treasureName(world, subject.id);
    case "road":
      return `the ${roadName(world, subject.id)}`;
  }
}

/** Makes links to entities, with the names they have in `year`. */
export class Linker {
  constructor(
    readonly world: World,
    readonly year: number,
    /** When set, realms are named as they stood just before this event. */
    readonly beforeEvent?: number,
    /**
     * When true, a settlement or province whose name another place shares is followed by what
     * tells it apart, in brackets (`placeQualifier`): "Ashford (in Grogrima)".
     */
    readonly qualify = false,
  ) {}

  /** A dynasty's name as plain text (`houseName`), or `fallback`. */
  house(id: number | undefined, fallback = "a house"): string {
    return houseName(this.world, id ?? -1, fallback);
  }

  /** A religion's name as plain text (`faithName`), or `fallback`. */
  faith(id: number | undefined, fallback = "a faith"): string {
    return faithName(this.world, id ?? -1, fallback);
  }

  /** An epidemic as plain text (`epidemicName`), or `fallback`. */
  epidemic(id: number | undefined, fallback = "an epidemic"): string {
    return epidemicName(this.world, id ?? -1, fallback);
  }

  /** A landmark's name as plain text (`landmarkName`), or `fallback`. */
  landmark(id: number | undefined, fallback = "a landmark"): string {
    return landmarkName(this.world, id ?? -1, fallback);
  }

  /** A character's given name as plain text, or `fallback`. */
  person(id: number | undefined, fallback = "a ruler"): string {
    const c =
      id === undefined || id < 0 ? undefined : this.world.society.history.characters.get(id);
    return (c === undefined ? undefined : this.world.society.names[c.nameId]?.text) ?? fallback;
  }

  /** "the <river>", linked, or "the river" while it has no name. */
  river(id: number): SentencePart[] {
    const name = this.world.society.features.river[id] ?? -1;
    const coined = this.world.society.names[name]?.coinedYear ?? Infinity;
    return coined > this.year ? ["the river"] : parts("the ", this.link("river", id, "river"));
  }

  /** A link to a volcano once it has a name, else "the volcano". */
  volcano(id: number): SentencePart[] {
    const name = this.world.society.features.volcano[id] ?? -1;
    const coined = this.world.society.names[name]?.coinedYear ?? Infinity;
    return coined > this.year ? ["the volcano"] : this.link("volcano", id, "the volcano");
  }

  /** A link to an entity named by the record, or `fallback` text when there is none (an id below 0). */
  link(kind: EntityKind, id: number | undefined, fallback: string): SentencePart[] {
    if (id === undefined || id < 0) return [fallback];
    const link = {
      ref: { kind, id },
      text: displayName(this.world, { kind, id }, this.year, this.beforeEvent),
    };
    // In running text a realm always takes the article, outside the link: "the Kingdom of X".
    if (kind === "realm") return ["the ", link];
    const told = this.qualify ? placeQualifier(this.world, { kind, id }, this.year) : null;
    return told === null ? [link] : [link, ` (${told})`];
  }
}
