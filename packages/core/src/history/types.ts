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
  | "realm-fell"
  | "character-born"
  | "character-died"
  | "marriage"
  | "succession"
  | "usurpation"
  | "dynasty-extinct";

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
  | "lost-capital"
  | "old-age"
  | "illness"
  | "childhood-illness"
  | "childbirth"
  | "match"
  | "succession-law"
  | "minor-heir"
  | "line-ended"
  | "ruler-ambition"
  | "inept-rule"
  | "cruel-rule"
  | "commander-valour"
  | "famous-general"
  | "passed-over";

/**
 * Why an event happened: an earlier event (a smaller id), or a condition that held at the time.
 * A condition names the province, realm and people it concerns (-1 when unused) and a number
 * whose meaning depends on the code (a ratio, a distance in km, a count). A condition about a
 * person also names the character; the field is absent (not -1) otherwise, so conditions that
 * name nobody are stored exactly as before.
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
      character?: number;
    };

/** Village, town, city. */
export type SettlementRole = 0 | 1 | 2;
/** Chiefdom, kingdom, empire, city-state. */
export type GovernmentForm = 0 | 1 | 2 | 3;
/** Primogeniture, seniority, elective. */
export type SuccessionLaw = 0 | 1 | 2;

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
  | { kind: "people-alive"; people: number; alive: boolean }
  /** The realm's ruler from now on; -1 for none (a fallen realm). */
  | { kind: "ruler"; realm: number; character: number }
  | { kind: "law"; realm: number; law: SuccessionLaw };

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
  /** The characters it concerns, the subject first. */
  characters: number[];
  dynasties: number[];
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
  /** A city-state's own arms, drawn from its capital's name; null for other forms. */
  arms: Arms | null;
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

/** A character's traits: bits, two pairs set out of four (ambitious/content, capable/inept, brave/craven, just/cruel). */
export const TRAIT = {
  ambitious: 1,
  content: 2,
  capable: 4,
  inept: 8,
  brave: 16,
  craven: 32,
  just: 64,
  cruel: 128,
} as const;

/** A person the history follows: rulers, their families, leaders and generals. */
export interface Character {
  id: number;
  /** The given name (an index into `Society.names`). */
  nameId: number;
  female: boolean;
  /** Regnal number among the rulers of the realm they rule, 0 for none. */
  regnal: number;
  /** Index into EPITHETS (characters.ts), -1 for none; set at death. */
  epithet: number;
  dynasty: number;
  /** Parents, -1 when unknown (a founder, a leader or a spouse from a minor house). */
  father: number;
  mother: number;
  people: number;
  /** Year of birth; earlier than 0 for those already adult when the history starts. */
  born: number;
  /** Year of death, -1 while alive. */
  died: number;
  /** The `character-died` event, -1 while alive. */
  deathEvent: number;
  /** TRAIT bits, exactly two. */
  traits: number;
}

/**
 * A coat of arms as data. Tinctures, divisions, ordinaries and charges are indices into the
 * lists in heraldry.ts; -1 for no ordinary or no charge.
 */
export interface Arms {
  division: number;
  /** The field's tinctures; for a plain field the second equals the first. */
  tinctures: [number, number];
  ordinary: number;
  ordinaryTincture: number;
  charge: number;
  chargeCount: 1 | 3;
  chargeTincture: number;
  /** A cadet branch's mark of difference. */
  difference: "none" | "label" | "bordure";
  differenceTincture: number;
}

export interface Dynasty {
  id: number;
  nameId: number;
  founder: number;
  foundingEvent: number;
  people: number;
  /** The dynasty a cadet branch split from, -1. */
  parent: number;
  arms: Arms;
  /** Year the last member died, -1 while one lives. */
  extinct: number;
}

export interface Marriage {
  id: number;
  husband: number;
  wife: number;
  year: number;
  /** Year a spouse died, -1 while both live. */
  ended: number;
  /** The `marriage` event. */
  event: number;
}

/** How a people lives, each trait from 0 to 1 except the subsistence kind. */
export interface Culture {
  subsistence: "farming" | "herding" | "fishing";
  seafaring: number;
  martial: number;
  mercantile: number;
} // 0..1

/** How a people rules, inherits and names its children (peoples/customs.ts). */
export interface Customs {
  /** The people's own succession law (a chiefdom's). */
  succession: SuccessionLaw;
  /** Whether women inherit: never, after every eligible man, or as men do. */
  women: "never" | "lacking-sons" | "equal";
  /** Given names of two roots (a quality or colour and an animal or ruler), or of one root. */
  naming: "compound" | "single";
  /** Phonemes ("+"-joined) of the ending of women's names, shape V+C or C+V+C. */
  femaleEnding: string;
  /** Phonemes of the ending of men's names under the single-root custom, shape V+C or C+V. */
  maleEnding: string;
}

/** A people's stock of given names: record ids in `Society.names`. */
export interface GivenNames {
  male: number[];
  female: number[];
}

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
  customs: Customs;
  givenNames: GivenNames;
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
  /** Per realm, the reigning character, -1 for none. */
  realmRuler: Int32Array;
  /** Per realm, its SuccessionLaw. */
  realmLaw: Uint8Array;
}

export interface History {
  /** The present: years run from 0 to this. */
  years: number;
  events: HistoryEvent[];
  snapshots: Snapshot[];
  settlements: Settlement[];
  realms: Realm[];
  wars: War[];
  characters: Character[];
  dynasties: Dynasty[];
  marriages: Marriage[];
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
