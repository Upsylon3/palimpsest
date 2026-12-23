import type { EntityKind, EntityRef } from "../../text/entity";
import type { Piece } from "../../text/parts";
import type { Chronicle } from "../chronicle";
import type { Teller, Told } from "../teller";
import type { Facts, Finding, RawFinding, StoryFamily } from "../types";

/** What a rule hands over for one subject. */
export interface Found<F extends Facts> {
  /** The subject, of the detector's kind. */
  id: number;
  value: number;
  from: number;
  to: number;
  /** The last year its sentences speak of, when they go on past `to` ("fifty years later"). */
  known?: number;
  events?: number[];
  others?: EntityRef[];
  facts: F;
}

/** What both a detector and its definition say about it. */
interface About {
  /** "place.taken". */
  id: string;
  family: StoryFamily;
  /** What its subjects are. */
  kind: EntityKind;
  /** The smallest value worth a sentence: anything less is no finding at all. */
  least: number;
  /** Whether its value grows with the length of the history: a count, a duration, the size of a faith. */
  perHistory?: boolean;
  /**
   * Set for a fact too dull to be told a story for: it may "support" one that is told for something
   * else, or only stand on the "page" of its subject.
   */
  role?: "support" | "page";
  /** Rules that tell much the same thing of a subject share a topic: a story has one of them. */
  topic?: string;
  /** True when its sentences say how the subject ended or what is left of it. */
  ends?: boolean;
  /** What the line on its rarity calls it ("a rivalry"), when its kind of subject does not do. */
  like?: string;
}

/** One rule that finds one unusual thing, with the words that tell it. */
export interface Detector extends About {
  /** Every subject of the world that goes far enough, in the order of their ids. */
  find(c: Chronicle): RawFinding[];
  /** A few words, without a full stop: "Ashford, taken fourteen times". */
  title(t: Teller, f: Finding): Piece;
  /** One or two sentences, without the last full stop. */
  tell(t: Teller, f: Finding, s: Told): Piece;
  /** Whether a page can do without it, few as its like may be. */
  plain?(f: Finding): boolean;
}

interface Definition<F extends Facts> extends About {
  find(c: Chronicle): Found<F>[];
  title(t: Teller, f: Finding<F>): Piece;
  tell(t: Teller, f: Finding<F>, s: Told): Piece;
  plain?(f: Finding<F>): boolean;
}

/** Makes a detector of a rule and its words, which share the facts `F`. */
export function define<F extends Facts>(d: Definition<F>): Detector {
  return {
    ...(d as unknown as Detector),
    find: (c) =>
      d
        .find(c)
        .filter((x) => x.value >= d.least)
        .map(({ id, events = [], others = [], known, ...rest }) => ({
          subject: { kind: d.kind, id },
          events,
          others,
          known: known ?? rest.to,
          ...rest,
        })),
  };
}

export const refs = (kind: EntityKind, ids: Iterable<number>): EntityRef[] =>
  [...ids].map((id) => ({ kind, id }));
