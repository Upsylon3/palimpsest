import type { Language } from "../language/lexicon";
import type { NameRecord } from "../language/names";

export type EventType =
  | "people-founded"
  | "province-settled"
  | "settlement-founded"
  | "settlement-grew"
  | "settlement-declined"
  | "settlement-abandoned"
  | "famine"
  | "people-split"
  | "realm-founded"
  | "province-joined"
  | "government-changed"
  | "capital-moved"
  | "war-declared"
  | "battle"
  | "peace"
  | "province-conquered"
  | "revolt"
  | "realm-fell";

export type ConditionCode =
  | "fertile-land"
  | "population-pressure"
  | "sea-crossing"
  | "growth"
  | "decline"
  | "bad-harvest"
  | "distance-from-kin"
  | "separated-by-sea"
  | "kinship"
  | "claim-on-kin"
  | "border-dispute"
  | "strength-advantage"
  | "grievance"
  | "foreign-rule"
  | "overextension"
  | "lost-capital";

/**
 * Why an event happened: an earlier event (a smaller id), or a condition that held at the time.
 * A condition names the province, realm and people it concerns (-1 when unused) and a number
 * whose meaning depends on the code (a ratio, a distance in km, a count).
 */
export type Cause =
  | { kind: "event"; event: number }
  | {
      kind: "condition";
      code: ConditionCode;
      province: number;
      realm: number;
      people: number;
      value: number;
    };

/** Village, town, city. */
export type SettlementRole = 0 | 1 | 2;
/** Chiefdom, kingdom, empire, city-state. */
export type GovernmentForm = 0 | 1 | 2 | 3;

/** One change to the discrete state of the world; replaying them in order rebuilds `stateAt`. */
export type Effect =
  | { kind: "owner"; province: number; realm: number }
  | { kind: "people"; province: number; people: number }
  | { kind: "settlement-alive"; settlement: number; alive: boolean }
  | { kind: "settlement-role"; settlement: number; role: SettlementRole }
  | { kind: "realm-alive"; realm: number; alive: boolean }
  | { kind: "capital"; realm: number; settlement: number }
  | { kind: "government"; realm: number; form: GovernmentForm }
  | { kind: "war-active"; war: number; active: boolean }
  | { kind: "people-alive"; people: number; alive: boolean };

export interface HistoryEvent {
  id: number;
  year: number;
  type: EventType;
  /** Where it happened, -1 if nowhere in particular. */
  province: number;
  cell: number;
  realms: number[];
  peoples: number[];
  settlements: number[];
  wars: number[];
  provinces: number[];
  causes: Cause[];
  effects: Effect[];
  notable: boolean;
}

export interface Settlement {
  id: number;
  nameId: number;
  province: number;
  cell: number;
  founded: number;
  /** Year it was abandoned, -1 while it stands. */
  abandoned: number;
  /**
   * The people who founded it, whose language its name was coined in. It never changes: after a
   * split the people living there now is `provincePeople` of its province (`stateAt`).
   */
  people: number;
}

export interface Realm {
  id: number;
  nameId: number;
  founded: number;
  /** Year it fell, -1 while it stands. */
  ended: number;
  people: number;
  foundingEvent: number;
}

export interface War {
  id: number;
  attacker: number;
  defender: number;
  started: number;
  /** Year it ended, -1 while it goes on. */
  ended: number;
  /** The provinces the attacker wants. */
  goal: number[];
  outcome: "attacker" | "defender" | "white-peace" | "ongoing";
}

/** How a people lives, each trait from 0 to 1 except the subsistence kind. */
export interface Culture {
  subsistence: "farming" | "herding" | "fishing";
  seafaring: number;
  martial: number;
  mercantile: number;
} // 0..1

export interface People {
  id: number;
  nameId: number;
  languageId: number;
  /** The people it split from, -1 for a founder. */
  parent: number;
  originProvince: number;
  founded: number;
  /** Year it died out, -1 while it lives. */
  ended: number;
  culture: Culture;
}

/**
 * The state of the world at the end of one year. Entity arrays are sized to the final entity
 * counts; entities not yet created are 0 (or -1 for a capital).
 */
export interface Snapshot {
  year: number;
  provincePopulation: Float32Array;
  provincePeople: Int32Array;
  provinceOwner: Int32Array;
  settlementPopulation: Float32Array;
  settlementAlive: Uint8Array;
  settlementRole: Uint8Array;
  realmAlive: Uint8Array;
  realmCapital: Int32Array;
  realmGovernment: Uint8Array;
  warActive: Uint8Array;
  peopleAlive: Uint8Array;
}

export interface History {
  /** The present: years run from 0 to this. */
  years: number;
  events: HistoryEvent[];
  snapshots: Snapshot[];
  settlements: Settlement[];
  realms: Realm[];
  wars: War[];
}

/** Name ids (indices into `Society.names`) per geographic feature, -1 for none. */
export interface FeatureNames {
  landmass: Int32Array;
  waterBody: Int32Array;
  river: Int32Array;
  lake: Int32Array;
  province: Int32Array;
}

export interface Society {
  languages: Language[];
  peoples: People[];
  names: NameRecord[];
  features: FeatureNames;
  history: History;
}
