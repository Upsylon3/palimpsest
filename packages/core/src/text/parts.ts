import { INNOVATIONS } from "../history/innovations";
import { LANDMARK_TITLE } from "../history/landmarks";
import type { Subject, SuccessionLaw } from "../history/types";
import type { World } from "../world/types";
import { displayName, settlementNameAt } from "./entity";
import type { EntityKind, SentencePart } from "./entity";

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
export const plural = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;

/** A count to two significant figures, grouped: 123 456 gives "120,000". */
export function roughly(n: number): string {
  let unit = 1;
  while (unit * 100 <= n) unit *= 10;
  return group(Math.round(n / unit) * unit);
}

/** "A", "A and B", "A, B and C" over lists of parts. */
export function joinList(items: readonly SentencePart[][]): SentencePart[] {
  const out: Piece[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? " and " : ", ");
    out.push(item);
  });
  return parts(...out);
}

/** Makes links to entities, with the names they have in `year`. */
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
    case "route": {
      const r = h.routes[subject.id];
      if (r === undefined) return "a route";
      const end = (s: number) => displayName(world, { kind: "settlement", id: s }, year);
      return `the ${r.mode} route from ${end(r.from)} to ${end(r.to)}`;
    }
    case "treaty": {
      const t = h.treaties[subject.id];
      return t === undefined ? "a treaty" : `the ${t.kind} of ${t.year}`;
    }
    case "innovation":
      return INNOVATIONS[subject.id]?.phrase ?? "an innovation";
  }
}

export class Linker {
  constructor(
    readonly world: World,
    readonly year: number,
    /** When set, realms are named as they stood just before this event. */
    readonly beforeEvent?: number,
  ) {}

  /**
   * A dynasty's name as plain text (houses get pages later): "the House of <seat>" for one named
   * after its seat, "House <name>" for a coined one, or `fallback`.
   */
  house(id: number | undefined, fallback = "a house"): string {
    const d = id === undefined || id < 0 ? undefined : this.world.society.history.dynasties[id];
    if (d === undefined) return fallback;
    const names = this.world.society.names;
    if (d.nameId >= 0) return `House ${names[d.nameId]?.text ?? "?"}`;
    const seat = this.world.society.history.settlements[d.seat];
    const name =
      seat === undefined
        ? undefined
        : names[settlementNameAt(this.world.society.history, seat.id, d.founded)]?.text;
    return name === undefined ? fallback : `the House of ${name}`;
  }

  /**
   * A religion's name as plain text (religions get pages later): "the old faith of the <people>"
   * for a folk faith, "the <name> faith" for one with a name of its own, or `fallback`.
   */
  faith(id: number | undefined, fallback = "a faith"): string {
    const r = id === undefined || id < 0 ? undefined : this.world.society.history.religions[id];
    if (r === undefined) return fallback;
    const names = this.world.society.names;
    if (r.nameId >= 0) return `the ${names[r.nameId]?.text ?? "?"} faith`;
    const people = this.world.society.peoples[r.people];
    const name = people === undefined ? undefined : names[people.nameId]?.text;
    return name === undefined ? fallback : `the old faith of the ${name}`;
  }

  /**
   * An epidemic as plain text (epidemics get pages later): "the great plague of <year>" or "the
   * sickness of <year>", by the year it broke out, or `fallback`.
   */
  epidemic(id: number | undefined, fallback = "an epidemic"): string {
    const e = id === undefined || id < 0 ? undefined : this.world.society.history.epidemics[id];
    if (e === undefined) return fallback;
    return `${e.kind === "great" ? "the great plague" : "the sickness"} of ${e.began}`;
  }

  /**
   * A landmark's name as plain text (landmarks get pages later): "the Temple of Ashavel", or
   * `fallback`.
   */
  landmark(id: number | undefined, fallback = "a landmark"): string {
    const l = id === undefined || id < 0 ? undefined : this.world.society.history.landmarks[id];
    const name = l === undefined ? undefined : this.world.society.names[l.nameId]?.text;
    return l === undefined || name === undefined
      ? fallback
      : `the ${LANDMARK_TITLE[l.kind]} of ${name}`;
  }

  /** A character's given name as plain text (characters get pages later), or `fallback`. */
  person(id: number | undefined, fallback = "a ruler"): string {
    const c = id === undefined || id < 0 ? undefined : this.world.society.history.characters[id];
    return (c === undefined ? undefined : this.world.society.names[c.nameId]?.text) ?? fallback;
  }

  /** A link to an entity named by the record, or `fallback` text when there is none (an id below 0). */
  link(kind: EntityKind, id: number | undefined, fallback: string): SentencePart[] {
    if (id === undefined || id < 0) return [fallback];
    const link = {
      ref: { kind, id },
      text: displayName(this.world, { kind, id }, this.year, this.beforeEvent),
    };
    // In running text a realm always takes the article, outside the link: "the Kingdom of X".
    return kind === "realm" ? ["the ", link] : [link];
  }
}
