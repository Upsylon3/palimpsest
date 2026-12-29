import type { Language } from "../language/lexicon";
import type { List } from "../list/list";
import type { Events } from "./events";
import type { Good } from "./goods";
import type { Arms } from "./heraldry";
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
  | "succession"
  | "regency"
  | "usurpation"
  | "dynasty-founded"
  | "cadet-branch-founded"
  | "dynasty-extinct"
  | "law-changed"
  | "royal-marriage"
  | "realm-inherited"
  | "realm-partitioned"
  | "province-transferred"
  | "route-opened"
  | "route-closed"
  | "route-turned"
  | "source-found"
  | "source-spent"
  | "craft-begun"
  | "craft-ended"
  | "secret-out"
  | "road-rose"
  | "road-moved"
  | "road-fell"
  | "alliance-formed"
  | "alliance-ended"
  | "vassal-sworn"
  | "vassal-freed"
  | "treaty-signed"
  | "treaty-ended"
  | "religion-founded"
  | "religion-schism"
  | "council-held"
  | "realm-converted"
  | "province-converted"
  | "epidemic-began"
  | "epidemic-reached"
  | "epidemic-ended"
  | "culture-shifted"
  | "province-assimilated"
  | "settlement-renamed"
  | "innovation-appeared"
  | "innovation-adopted"
  | "landmark-begun"
  | "landmark-built"
  | "landmark-damaged"
  | "landmark-rebuilt"
  | "landmark-ruined"
  | "siege"
  | "settlement-sacked"
  | "fire"
  | "flood"
  | "earthquake"
  | "quarter-founded"
  | "market-granted"
  | "walls-raised"
  | "raid"
  | "colony-founded"
  | "colony-freed"
  | "soldiers-hired"
  | "feud"
  | "drought"
  | "great-winter"
  | "eruption"
  | "league-formed"
  | "league-joined"
  | "league-parted"
  | "head-chosen"
  | "temple-founded"
  | "book-written"
  | "treasure-made"
  | "treasure-taken"
  | "treasure-given"
  | "treasure-sold"
  | "treasure-stolen"
  | "treasure-lost"
  | "treasure-found"
  | "library-burned"
  | "accident"
  | "ruler-captured"
  | "ruler-freed"
  | "murder"
  | "abdication";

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
  | "ruler-died"
  | "no-heir"
  | "minor-ruler"
  | "ruler-trait"
  | "unrest"
  | "defeat"
  | "law"
  | "ambition"
  | "last-of-line"
  | "royal-marriage"
  | "dowry"
  | "inheritance"
  | "partible-law"
  | "surplus"
  | "need"
  | "trade-ties"
  | "war-closed-route"
  | "trade-fell"
  | "alliance"
  | "protection"
  | "tribute"
  | "debt"
  | "succession-claim"
  | "plague-years"
  | "famine-years"
  | "conquest"
  | "mission"
  | "ruler-faith"
  | "zeal"
  | "distance-from-holy-site"
  | "rule-wanted"
  | "rule-refused"
  | "faith-asks"
  | "good-wanted"
  | "dry-wells"
  | "portage"
  | "faith-majority"
  | "trade-route"
  | "crowding"
  | "long-rule"
  | "coast"
  | "wars-fought"
  | "contact"
  | "suitable-land"
  | "holy-site"
  | "border-threat"
  | "prestige"
  | "river-crossing"
  | "port-traffic"
  | "great-reign"
  | "remote-piety"
  | "sacked"
  | "neglect"
  | "timber-houses"
  | "dry-season"
  | "crowded-streets"
  | "high-water"
  | "storm"
  | "restless-ground"
  | "other-way-of-life"
  | "clan-leader"
  | "clans-part"
  | "plunder"
  | "raid-by-sea"
  | "rule-over-sea"
  | "quarrel"
  | "dry-land"
  | "cold-land"
  | "sinking-plate"
  | "war-weary"
  | "common-trade"
  | "term-over"
  | "long-peace"
  | "hegemony"
  | "other-faith"
  | "lives-by-plunder"
  | "raids-over"
  | "piracy"
  | "raiders-nest"
  | "rich-city"
  | "school"
  | "learned-from-book"
  | "masters"
  | "rich-source"
  | "thieves"
  | "rare-land"
  | "worked-out"
  | "market-moved"
  | "by-way-of"
  | "craft-land"
  | "craftsmen-came"
  | "craftsmen-called"
  | "craftsmen-taken"
  | "craftsmen-fled"
  | "undersold"
  | "woods-burned"
  | "secret-married"
  | "good-gone"
  | "hunting"
  | "riding"
  | "ford"
  | "thin-ice"
  | "steep-paths"
  | "feasting"
  | "palace-stairs"
  | "court-enemies"
  | "old-age"
  | "mourning"
  | "storm-at-sea"
  | "ransom"
  | "ransom-land"
  | "escape"
  | "long-captivity"
  | "crowds"
  | "great-road"
  | "stargazers";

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
/** Chiefdom, kingdom, empire, city-state, horde, league, temple state, raiders' haven. */
export type GovernmentForm = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** A landmark's states, as `landmarkState` holds them. */
export const LANDMARK_STATE = { none: 0, building: 1, standing: 2, damaged: 3, ruined: 4 } as const;

/** The government forms by name (the numbers of `GovernmentForm`). */
export const GOVERNMENT = {
  chiefdom: 0,
  kingdom: 1,
  empire: 2,
  cityState: 3,
  horde: 4,
  league: 5,
  temple: 6,
  haven: 7,
} as const;

/**
 * Whether the head of a realm of this form is chosen, and founds no house: the cities of a league
 * choose one for some years, the priests of a temple state one for life.
 */
export const headChosen = (form: number | undefined): boolean =>
  form === GOVERNMENT.league || form === GOVERNMENT.temple;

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
  /** The realm's ruler from now on, -1 for none (a fallen realm). */
  | { kind: "ruler"; realm: number; character: number }
  /** Who governs for the realm's ruler while the ruler is a minor, -1 for nobody. */
  | { kind: "regent"; realm: number; character: number }
  /** The realm's law of succession from now on. */
  | { kind: "law"; realm: number; law: SuccessionLaw }
  /** Whether the trade route is open from now on. */
  | { kind: "route-active"; route: number; active: boolean }
  /** The realm's overlord from now on, -1 for none. */
  | { kind: "overlord"; realm: number; overlord: number }
  /** Whether the treaty is in force from now on. */
  | { kind: "treaty-active"; treaty: number; active: boolean }
  /** The religion the province holds from now on, -1 for none (an empty province). */
  | { kind: "province-religion"; province: number; religion: number }
  /** The realm's religion from now on. */
  | { kind: "realm-religion"; realm: number; religion: number }
  /** Whether the epidemic is raging from now on. */
  | { kind: "epidemic-active"; epidemic: number; active: boolean }
  /**
   * A people's trait as the event saw it. Culture drifts a little every 10 years without events,
   * so `stateAt` interpolates it between snapshots like populations and does not replay this.
   */
  | { kind: "culture"; people: number; trait: CultureTrait; value: number }
  /** The name the settlement goes by from now on. */
  | { kind: "settlement-name"; settlement: number; name: number }
  /** The realm knows innovation `innovation` (an index into `INNOVATIONS`) from now on. */
  | { kind: "innovation"; realm: number; innovation: number }
  | { kind: "landmark"; landmark: number; state: LandmarkStateCode }
  /**
   * What an event destroyed of a settlement: the share of its houses, and how many people lived
   * there just before and just after. Populations are only recorded at snapshots, so `stateAt`
   * reads the two numbers here: the loss falls in its own year.
   */
  | { kind: "damage"; settlement: number; share: number; before: number; after: number }
  /** How a siege went: whether the settlement held out, and after how many months it ended. */
  | { kind: "siege"; settlement: number; held: boolean; months: number }
  /**
   * A quarter a settlement gained. `of` is the realm whose court moved in, the good (an index of
   * `GOODS`) its craftsmen work with, or the settlement at the other end of the route a harbour or a
   * crossing serves, or that the newcomers left; -1 for settlers of the people that took the land.
   */
  | { kind: "quarter"; settlement: number; quarter: QuarterKind; of: number }
  /** The settlement holds the market of its province from now on. */
  | { kind: "market"; settlement: number }
  /**
   * Walls raised round a settlement: what they are, the how manieth ring from the inside, and
   * whether they stand on the line of the last ones, which they replaced.
   */
  | { kind: "walls"; settlement: number; wall: WallKind; ring: number; replaces: boolean }
  /**
   * What the raiders of `realm` carried off, a good (an index of `GOODS`) or -1 for captives, and
   * how many people died or were led away.
   */
  | { kind: "loot"; realm: number; good: number; lost: number }
  /** So many men of `realm` fight for the pay of another realm in its war. */
  | { kind: "hired"; realm: number; men: number }
  /** How long a feud between two clans lasted, and how many people died in it. */
  | { kind: "feud"; years: number; lost: number }
  /** How many years the hunger lasts, and how many people it costs in all. */
  | { kind: "hunger"; years: number; lost: number }
  /** How far the ash of an eruption falls, km. */
  | { kind: "eruption"; ash: number }
  /** The copies of books that a settlement lost, and those of them that were the last (their ids). */
  | { kind: "books"; settlement: number; burned: number; lost: number[] }
  /** The lands of `source` give their good from now on, or no more. */
  | { kind: "source"; source: number }
  /** The town of `craft` lives from it from now on, or no more. */
  | { kind: "craft"; craft: number }
  /** What was known of `innovation` in a few realms alone is a secret no more. */
  | { kind: "secret"; innovation: number }
  /** The great road that an event is about. */
  | { kind: "road"; road: number };

/** Why a quarter was built: for a court, a harbour, the far bank of a river, a craft, people from elsewhere. */
export const QUARTER_KINDS = ["court", "harbour", "crossing", "craft", "newcomers"] as const;
export type QuarterKind = (typeof QUARTER_KINDS)[number];

/** What a town is walled with, from the weakest to the strongest. */
export const WALL_KINDS = ["palisade", "stone", "bastion"] as const;
export type WallKind = (typeof WALL_KINDS)[number];

/** The traits of a culture that drift, in the order `Snapshot.peopleCulture` holds them. */
export const CULTURE_TRAITS = ["seafaring", "martial", "mercantile"] as const;
export type CultureTrait = (typeof CULTURE_TRAITS)[number];

/** How a realm chooses its next ruler. */
export type SuccessionLaw =
  "agnatic-seniority" | "agnatic-primogeniture" | "male-preference" | "partible" | "elective";

/** Every law, in the order `Snapshot.realmLaw` indexes them. */
export const SUCCESSION_LAWS: readonly SuccessionLaw[] = [
  "agnatic-seniority",
  "agnatic-primogeniture",
  "male-preference",
  "partible",
  "elective",
];

/** A ruling house. */
export interface Dynasty {
  id: number;
  /** Its coined name, -1 when it is named after its seat ("the House of <seat>"). */
  nameId: number;
  /** The settlement it was founded at. */
  seat: number;
  founder: number;
  founded: number;
  /** The senior dynasty of a cadet branch, -1 for a dynasty of its own. */
  parent: number;
  /** Year its last member died, -1 while it lasts. */
  extinct: number;
  arms: Arms;
}

/** What a subject of an event is: an entity that is neither a place nor a realm, people or war. */
export type SubjectKind =
  | "character"
  | "dynasty"
  | "religion"
  | "landmark"
  | "route"
  | "treaty"
  | "epidemic"
  | "innovation"
  | "volcano"
  | "book"
  | "treasure"
  | "road";

export interface Subject {
  kind: SubjectKind;
  id: number;
}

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
  /** The characters and other entities the event is about, beyond its places, realms and peoples. */
  subjects: Subject[];
  /** The character who decided it (a realm's ruler, or the regent), -1 for none. */
  actor: number;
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
  /**
   * Every name it has gone by, from the year each was taken: the first is its founding name
   * (`nameId`), the later ones calques in the languages of later peoples.
   */
  names: { year: number; nameId: number }[];
}

export interface Realm {
  id: number;
  nameId: number;
  founded: number;
  /** Year it fell, -1 while it stands. */
  ended: number;
  people: number;
  foundingEvent: number;
  /** Its law of succession now; the changes are `law-changed` events with a `law` effect. */
  law: SuccessionLaw;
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
  /** What the war is about. */
  goalKind: WarGoalKind;
  /** The realms that joined each side when it was declared, allies and vassals, by id. */
  attackerAllies: number[];
  defenderAllies: number[];
  /** In a war of succession, the character claiming the defender's throne; else -1. */
  claimant: number;
  /** In a war for goods, what the attacker wants of the lands of its goal, by its place in `GOODS`; else -1. */
  good: number;
}

/** How a people lives, each trait from 0 to 1 except the subsistence kind. */
export interface Culture {
  subsistence: "farming" | "herding" | "fishing" | "hills" | "forest";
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

export type Trait =
  | "ambitious"
  | "content"
  | "brave"
  | "cautious"
  | "pious"
  | "worldly"
  | "just"
  | "harsh"
  | "generous"
  | "greedy"
  | "diligent"
  | "idle";

export type CharacterRole =
  "ruler" | "consort" | "kin" | "regent" | "general" | "prophet" | "scholar";

/**
 * A person of the history. Birth years may come before year 0 for someone already grown when the
 * history first needs them (a realm's founder, say).
 */
export interface Character {
  id: number;
  /** The given name, a `"given"` record shared by everyone who carries it. */
  nameId: number;
  sex: "male" | "female";
  born: number;
  /** Year of death, -1 while alive at the present. */
  died: number;
  /** -1 when unknown (someone who enters the history grown). */
  father: number;
  mother: number;
  /** -1 for none. */
  dynasty: number;
  people: number;
  birthProvince: number;
  traits: Trait[];
  /** Every role the character has held, in the order first held. */
  roles: CharacterRole[];
}

/** A marriage, from its year until the first death of the two (`ended`, -1 while both live). */
export interface Marriage {
  id: number;
  husband: number;
  wife: number;
  year: number;
  ended: number;
  /** The treaty it sealed (a royal marriage), -1 for none. */
  treaty: number;
}

/** How goods mostly travel along a route. */
export type RouteMode = "land" | "river" | "sea";

/** The events that found a realm: they give it its form of government and what it knows. */
export const REALM_FOUNDINGS = [
  "realm-founded",
  "realm-partitioned",
  "league-formed",
  "temple-founded",
] as const satisfies readonly EventType[];

/** Whether an event is a part of a realm breaking away from it: a revolt, or a colony that frees itself. */
export const isUprising = (e: { type: EventType } | undefined): boolean =>
  e?.type === "revolt" || e?.type === "colony-freed";

/** What a war is fought for. */
export const WAR_GOAL_KINDS = [
  "claim",
  "conquest",
  "succession",
  "holy-war",
  "independence",
  "revolt",
  "goods",
] as const;
export type WarGoalKind = (typeof WAR_GOAL_KINDS)[number];

/** Each side of war `w`: the leader first, then the realms that joined it. */
export function warSides(w: War): [number[], number[]] {
  return [
    [w.attacker, ...w.attackerAllies],
    [w.defender, ...w.defenderAllies],
  ];
}

export const TREATY_KINDS = [
  "peace",
  "alliance",
  "vassalage",
  "tribute",
  "marriage",
  "sale",
] as const;
export type TreatyKind = (typeof TREATY_KINDS)[number];

/**
 * An agreement between two realms. Alliances, vassalages and tributes are in force from `year`
 * until `ended` (`treatyActive`, changed by `treaty-active` effects); a peace, a marriage and a
 * sale are made at once, never in force, with `ended` their year.
 */
export interface Treaty {
  id: number;
  kind: TreatyKind;
  year: number;
  /** Year it ended, -1 while in force. */
  ended: number;
  /** For a vassalage the vassal then the overlord; for a tribute the payer then the receiver; for a sale the seller then the buyer. */
  parties: [number, number];
  /** The war it ended or came out of, -1 for none. */
  war: number;
  /** The provinces it passed on. */
  provinces: number[];
  /** The share of the payer's income paid each year, 0 for none. */
  tribute: number;
}

export const DRIVER_CODES = [
  "border",
  "claim",
  "religion",
  "trade",
  "marriage",
  "grievance",
  "personality",
  "overlord",
] as const;
export type DriverCode = (typeof DRIVER_CODES)[number];

/** How two realms stand towards each other: the sum of its drivers, each nonzero one listed. */
export interface Relation {
  score: number;
  drivers: { code: DriverCode; value: number }[];
}

/** What a route carried from a year on, the most first. */
export interface Cargo {
  year: number;
  goods: Good[];
}

/** A trade route between two markets, from its opening to its closing. */
export interface Route {
  id: number;
  /** The market settlements at its ends, `from` < `to`. */
  from: number;
  to: number;
  mode: RouteMode;
  /** The provinces it runs through when it opened, from `from`'s to `to`'s. */
  provinces: number[];
  /** What it carried, from its opening on and from each year in which that changed. */
  cargo: Cargo[];
  opened: number;
  /** Year it closed, -1 while it is open. */
  closed: number;
  /** Units a year carried, per trade interval (`year / TRADE_INTERVAL`); 0 before it opened. */
  volume: Float32Array;
}

/** What a religion holds sacred; a folk faith's come from its people's cradle. */
export const ASPECTS = [
  "sky",
  "sun",
  "moon",
  "sea",
  "river",
  "earth",
  "harvest",
  "forest",
  "mountain",
  "storm",
  "ancestors",
  "fire",
  "light",
  "law",
  "mercy",
] as const;
export type Aspect = (typeof ASPECTS)[number];

/**
 * What a faith may ask of its people: to drink no wine, eat no meat, burn incense at prayers, burn
 * their dead, leave them to the birds or raise mounds over them, make no images of gods or rulers,
 * learn to read, and go to the holy city once. New ones go at the end: events hold their numbers.
 */
export const ASKS = [
  "no-wine",
  "no-meat",
  "incense",
  "burned",
  "birds",
  "mounds",
  "no-images",
  "reading",
  "journey",
] as const;
export type Ask = (typeof ASKS)[number];

/**
 * A faith, from its founding until no province and no realm holds it (`ended`). A folk faith is
 * its people's (`people`, no name of its own: "the faith of the <people>"); a prophet's or a
 * schism's has a coined name and `people` -1.
 */
export interface Religion {
  id: number;
  /** Its coined name, -1 for a folk faith. */
  nameId: number;
  /** The people whose folk faith it is, -1 for an organised religion. */
  people: number;
  origin: "folk" | "prophet" | "schism";
  /** The religion it split from (a schism), -1 otherwise. */
  parent: number;
  /** Its prophet (a character), -1 for a folk faith or a schism. */
  founder: number;
  founded: number;
  /** Year no province and no realm held it any more, -1 while it lasts. */
  ended: number;
  aspects: Aspect[];
  /** What it asks of its people, from each year until another (-1 while it does). Empty where nobody recorded it. */
  asks: { ask: Ask; from: number; until: number }[];
  /** Whether it seeks converts beyond its own realms. */
  proselytizing: boolean;
  /** The settlements it holds sacred: the first where it began, then those of its great temples. */
  holySites: number[];
}

/**
 * An outbreak, from the year it began until no province was infected any more (`ended`). A great
 * one is a plague that travels the trade routes; a lesser one a local sickness.
 */
export interface Epidemic {
  id: number;
  kind: "great" | "lesser";
  /** The settlement it began at. */
  origin: number;
  began: number;
  /** Year its last province recovered, -1 while it rages. */
  ended: number;
  /** The people it killed (each province-year's toll rounded). */
  deaths: number;
  /** The people of the known world, rounded, in the year it broke out (before its toll). */
  population: number;
  /** The realms it reached, in the order reached. */
  realms: number[];
  /** Every province it infected, in the order infected, and the year each fell sick. */
  provinces: number[];
  infected: number[];
}

/**
 * How a reign ended. The ruler died: of age or illness, of a plague, by an accident, by murder, in
 * battle, at sea on the way to a war, or a prisoner. The ruler lived on: laid down the crown, lost it to a usurper, was over the years of an office, or
 * made way for a head that cities or priests chose. Or the realm went with the reign: its crown was
 * joined to another, or it fell. Worlds made before 1.5.0 did not record it.
 */
export const REIGN_ENDS = [
  "unknown",
  "died",
  "plague",
  "accident",
  "murder",
  "abdication",
  "deposed",
  "term",
  "office",
  "union",
  "fall",
  "battle",
  "sea",
  "captivity",
] as const;
export type ReignEnd = (typeof REIGN_ENDS)[number];

/** One ruler's time on one realm's throne. */
export interface Reign {
  id: number;
  realm: number;
  ruler: number;
  start: number;
  /** Year it ended, -1 while it lasts. */
  end: number;
  how: "founding" | "inheritance" | "election" | "usurpation" | "partition" | "union";
  /** How it ended, empty while it lasts. */
  out: ReignEnd | "";
  /** The first regent of a ruler who came to the throne a minor, -1 for none. */
  regent: number;
  /** Year the regency ended (the ruler came of age, or the reign ended), -1 for none or while it lasts. */
  regencyEnd: number;
  /** The dynasty the ruler reigned for (their house when the reign began). */
  dynasty: number;
}

/** The age from which a character counts as an adult. */
export const ADULT_AGE = 16;

/** Age in `year`: `year - born`. */
export function ageAt(c: Pick<Character, "born">, year: number): number {
  return year - c.born;
}

/** Whether `c` was alive in `year`: born by then and not dead before it (the year of death counts). */
export function aliveAt(c: Pick<Character, "born" | "died">, year: number): boolean {
  return c.born <= year && (c.died < 0 || c.died >= year);
}

/**
 * The state of the world at the end of one year. Entity arrays are sized to the final entity
 * counts; entities not yet created are 0 (or -1 for a capital, a ruler or a regent).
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
  /** Per realm, its ruler, -1 for none. */
  realmRuler: Int32Array;
  /** Per realm, the regent governing for a minor ruler, -1 for none. */
  realmRegent: Int32Array;
  /** Per realm, its law of succession as an index into `SUCCESSION_LAWS`. */
  realmLaw: Uint8Array;
  /** Per realm, its wealth (continuous, like the populations: `stateAt` interpolates it). */
  realmWealth: Float32Array;
  /** Per route, 1 while it is open. */
  routeActive: Uint8Array;
  /** Per realm, its overlord, -1 for none. */
  realmOverlord: Int32Array;
  /** Per treaty, 1 while it is in force. */
  treatyActive: Uint8Array;
  /** Per province, the religion it holds, -1 for none (an empty province). */
  provinceReligion: Int32Array;
  /** Per realm, its religion, -1 before the realm exists. */
  realmReligion: Int32Array;
  /** Per epidemic, 1 while it rages. */
  epidemicActive: Uint8Array;
  /** Per people, its seafaring, martial and mercantile (`CULTURE_TRAITS`), 3 values each. */
  peopleCulture: Float32Array;
  /** Per settlement, the name it goes by (its founding name until it is renamed). */
  settlementName: Int32Array;
  /** Per realm, the innovations it knows, one bit per index of `INNOVATIONS`. */
  realmInnovations: Uint32Array;
  /** Per landmark, its state (`LANDMARK_STATE`): 0 none yet, 1 building, 2 standing, 3 damaged, 4 ruined. */
  landmarkState: Uint8Array;
}

/** What a landmark is. */
export type LandmarkKind =
  | "standing-stones"
  | "shrine"
  | "temple"
  | "monastery"
  | "hillfort"
  | "castle"
  | "palace"
  | "walls"
  | "bridge"
  | "lighthouse"
  | "tomb"
  | "school"
  | "statue"
  | "arena"
  | "observatory"
  | "inn"
  | "dike"
  | "aqueduct"
  | "canal";

/** A landmark's state as an effect sets it: 1 building, 2 standing, 3 damaged, 4 ruined. */
export type LandmarkStateCode = 1 | 2 | 3 | 4;

/** Something a realm built: a temple, a castle, a bridge. Years are -1 when not (yet). */
export interface Landmark {
  id: number;
  kind: LandmarkKind;
  /** Its name (kind `"landmark"`); the text adds the English kind ("the Temple of Ashavel"). */
  nameId: number;
  province: number;
  cell: number;
  /** The settlement it stands in, -1 for one in open country (a hillfort, a bridge). */
  settlement: number;
  /** The realm that built it and its ruler when the work began. */
  builder: number;
  builderCharacter: number;
  /** The faith it serves (shrines, temples, monasteries, standing stones), else -1. */
  religion: number;
  begun: number;
  built: number;
  ruined: number;
  /**
   * The cells a canal runs through, from a water of `province` to one of its neighbour; empty for
   * any other kind.
   */
  course: number[];
}

/** Where and when an innovation first appeared; `year` -1 while it never has. */
export interface InnovationRecord {
  /** Its index in `INNOVATIONS`. */
  innovation: number;
  year: number;
  realm: number;
  province: number;
  /** The year from which it was a secret no more, -1 if it still is one or never was. */
  out: number;
}

export interface History {
  /** The present: years run from 0 to this. */
  years: number;
  events: Events;
  snapshots: Snapshot[];
  settlements: Settlement[];
  realms: Realm[];
  wars: War[];
  characters: List<Character>;
  reigns: Reign[];
  dynasties: Dynasty[];
  marriages: Marriage[];
  routes: Route[];
  treaties: Treaty[];
  religions: Religion[];
  epidemics: Epidemic[];
  /** One record per innovation, in catalogue order. */
  innovations: InnovationRecord[];
  landmarks: Landmark[];
  /** Every book ever written, in order. */
  books: Book[];
  /** Every treasure ever made, in order. */
  treasures: Treasure[];
  /** How many of `GOODS` this world knows of: a later version knows of more, at the end of the list. */
  goods: number;
  /** Where the rare goods were found, in order. */
  sources: Source[];
  /** What towns came to make for others, in order. */
  crafts: Craft[];
  /** The ways of one good over many markets that people had a name for, in order. */
  roads: Road[];
}

/** A great road: the way of one good from market to market, over 1 500 km or more. */
export interface Road {
  id: number;
  good: Good;
  begun: number;
  /** The year it fell silent, -1 while it has not. */
  ended: number;
  /** The markets on it, from the end its good comes from, and from when on it led that way. */
  courses: { year: number; stops: number[] }[];
}

/** What a town makes for others to buy: the glass of one, the silk of another. */
export interface Craft {
  id: number;
  good: Good;
  settlement: number;
  /** The year it began, and the year it ended, -1 while it has not. */
  since: number;
  until: number;
  /** The craft of another town that its first masters came from, -1 for none. */
  from: number;
}

/** A part of the world that gives a rare good: the shore where amber lies, the hills of the gems. */
export interface Source {
  id: number;
  good: Good;
  /** Its provinces, ascending. */
  provinces: number[];
  /** The year people found it, and the year it was spent, -1 while it is not. */
  found: number;
  spent: number;
}

/** What a book is. A saved world points into this list, so it only grows, at its end. */
export const BOOK_KINDS = ["chronicle", "life", "teaching", "craft", "travels", "songs"] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

/** What a book is about: a thing of the history, by its kind and id. */
export interface BookTopic {
  kind: "war" | "realm" | "character" | "religion" | "epidemic" | "innovation" | "settlement";
  id: number;
}

/** A copy of a book: the place that has it, from when, and the year it was lost there (-1). */
export interface BookCopy {
  settlement: number;
  from: number;
  until: number;
}

export interface Book {
  id: number;
  kind: BookKind;
  author: number;
  /** The year and the place it was written in. */
  year: number;
  settlement: number;
  /** What it is about, null for songs. */
  about: BookTopic | null;
  /** Which pattern of its kind the title follows, and the concepts in it, for songs (`bookTitle`). */
  form: number;
  words: string[];
  /** The first is the author's own. */
  copies: BookCopy[];
  /** The event that destroyed the last copy, -1 while there is one. */
  lost: number;
}

/** What a treasure is. A saved world points into this list, so it only grows, at its end. */
export const TREASURE_KINDS = ["crown", "sword", "jewel", "staff", "robe", "vase"] as const;
export type TreasureKind = (typeof TREASURE_KINDS)[number];

/** How a treasure came to a place: the first way is the work of whoever made it. */
export type TreasureWay =
  | "made"
  | "plunder"
  | "raid"
  | "spoils"
  | "carried"
  | "bride"
  | "ransom"
  | "temple"
  | "rescued"
  | "seized"
  | "sale"
  | "found";

/** A time a treasure lay in one place. */
export interface TreasureStay {
  settlement: number;
  how: TreasureWay;
  /** The event that brought it there. */
  event: number;
  from: number;
  /** The year it left, was lost or was stolen, -1 while it lies there. */
  until: number;
  /** The faith whose house of worship keeps it, -1 where the lord of the place has it. */
  religion: number;
}

export interface Treasure {
  id: number;
  kind: TreasureKind;
  nameId: number;
  /** The good it is made of (an index of `GOODS`), -1 for a crown, a staff or a ruler's sword. */
  good: number;
  /** The year and the place it was made in, or found in for a stone. */
  made: number;
  settlement: number;
  /** The ruler whose sword or the prophet whose staff it is. */
  about: Subject | null;
  /** Where it lay, in order; between two stays it was lost. Whose it was follows from the place. */
  stays: TreasureStay[];
  /** The event that destroyed it, -1 while it lies somewhere or may still be found. */
  ended: number;
}

/** Name ids (indices into `Society.names`) per geographic feature, -1 for none. */
export interface FeatureNames {
  landmass: Int32Array;
  waterBody: Int32Array;
  river: Int32Array;
  lake: Int32Array;
  province: Int32Array;
  /** Per mountain range (`findRanges`), its name, -1 for none. */
  range: Int32Array;
  /** Per volcano (`Geography.volcanoes`), its name, -1 for none. */
  volcano: Int32Array;
}

export interface Society {
  languages: Language[];
  peoples: People[];
  names: NameRecord[];
  features: FeatureNames;
  history: History;
}
