import type { EntityKind, EntityRef } from "../text/entity";

/** What a finding is about in the broadest sense: a tour never tells two of the same family. */
export type StoryFamily =
  | "sieges"
  | "holy-places"
  | "rise"
  | "fall"
  | "greatness"
  | "endurance"
  | "peace"
  | "wars"
  | "rivals"
  | "thrones"
  | "rulers"
  | "conquerors"
  | "houses"
  | "peoples"
  | "stateless"
  | "lost-peoples"
  | "faiths"
  | "lost-faiths"
  | "plague"
  | "hunger"
  | "trade"
  | "cities"
  | "works"
  | "knowledge"
  | "hordes"
  | "leagues"
  | "priests"
  | "havens"
  | "raids"
  | "colonies"
  | "soldiers"
  | "unbowed"
  | "feuds"
  | "divided"
  | "masters"
  | "volcanoes"
  | "weather"
  | "books"
  | "libraries"
  | "schools"
  | "roads"
  | "secrets"
  | "crafts"
  | "riches"
  | "markets"
  | "captives"
  | "ends"
  | "treasures"
  | "asks"
  | "prizes"
  | "statues"
  | "water";

/** The numbers a finding's sentences need, by name. */
export type Facts = Readonly<Record<string, number>>;

/** One thing a detector found about one subject. Plain data, no text. */
export interface RawFinding<F extends Facts = Facts> {
  subject: EntityRef;
  /** How far it goes: a count, a number of years, a share. The larger, the more unusual. */
  value: number;
  /** The years it took, first to last. */
  from: number;
  to: number;
  /** The year by which everything its sentences tell has happened: `to`, or later. */
  known: number;
  /** The events that make it, in order. */
  events: number[];
  /** Who and what else it is about: a rival, a parent realm, a faith. */
  others: EntityRef[];
  facts: F;
}

/** A finding with how rare it is. */
export interface Finding<F extends Facts = Facts> extends RawFinding<F> {
  /** The detector that found it (`Detector.id`). */
  detector: string;
  family: StoryFamily;
  /** The share of the baseline's worlds that hold something at least as extreme, 0 for none. */
  worlds: number;
  /** The share of all subjects of its kind, in all those worlds, that go as far; 0 for none. */
  subjects: number;
  /** Whether no other subject of this world goes further. */
  most: boolean;
}

/** A subject and the one to three most unusual things about it, the first the one it is told for. */
export interface Story {
  subject: EntityRef;
  findings: Finding[];
  /** The years of its first finding, the ones the map plays. */
  from: number;
  to: number;
  /** The provinces it is about, the most important first. */
  provinces: number[];
}

/** What a world has to tell. */
export interface Stories {
  /** The stops of the guided opening, from the earliest to the latest. */
  tour: Story[];
  /** Every finding rare enough for the page of its subject, the rarest first. */
  findings: Finding[];
}

export type { EntityKind, EntityRef };
