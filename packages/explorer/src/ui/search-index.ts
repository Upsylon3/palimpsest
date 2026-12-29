import {
  FORM_NOUNS,
  LANDMARK_STATE,
  GOODS,
  LANDMARK_TITLE,
  TREASURE_KINDS,
  cargoAt,
  displayName,
  findRanges,
  foldName,
  governmentAt,
  placeQualifier,
  reignsOf,
  roadOpen,
  settlementNameAt,
  stateAt,
  type EntityKind,
  type EntityRef,
  type TreasureKind,
  type World,
  type YearState,
} from "@palimpsest/core";
import { INDEX_KINDS, type WorldIndex } from "../worker/index-build.js";
import { lifeOf, titleOf } from "./pages/facts/index.js";
import { provinceNameAt } from "./map-info.js";
import { refKey } from "./refs.js";
import { capitalise, plural } from "./text.js";

/**
 * What a kind word lists, by the kind a hit shows (`SearchHit.kindLabel` without its years): a
 * form of government for a realm, a role for a settlement, "continent" or "island" for a landmass,
 * "sea" for any water body.
 */
export type SearchKind =
  | "chiefdom"
  | "kingdom"
  | "empire"
  | "city-state"
  | "horde"
  | "league"
  | "temple state"
  | "raiders' haven"
  | "village"
  | "town"
  | "city"
  | "people"
  | "language"
  | "province"
  | "continent"
  | "island"
  | "sea"
  | "lake"
  | "river"
  | "war"
  | "range"
  | "volcano"
  | RulerWord
  | "ruler"
  | "person"
  | "house"
  | "faith"
  | LandmarkWord
  | "plague"
  | "sickness"
  | "route"
  | "road"
  | "good"
  | "innovation"
  | "book"
  | TreasureKind;

/** A reigning ruler's title as a kind: what "king" or "queen" lists. */
type RulerWord =
  | "chief"
  | "king"
  | "queen"
  | "emperor"
  | "empress"
  | "lord"
  | "lady"
  | "khan"
  | "warden"
  | "high priest"
  | "high priestess"
  | "captain";
/** A landmark's kind in words, as its title says it ("temple", "standing stones"). */
type LandmarkWord =
  | "standing stones"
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

const REALM_FORMS: readonly SearchKind[] = [
  "chiefdom",
  "kingdom",
  "empire",
  "city-state",
  "horde",
  "league",
  "temple state",
  "raiders' haven",
];
const SETTLEMENT_ROLES: readonly SearchKind[] = ["village", "town", "city"];
const RULER_WORDS: readonly RulerWord[] = [
  "chief",
  "king",
  "queen",
  "emperor",
  "empress",
  "lord",
  "lady",
  "khan",
  "warden",
  "high priest",
  "high priestess",
  "captain",
];
/** A ruler's title by government and sex, indexed by `GovernmentForm`. */
const TITLES: readonly (readonly [RulerWord, RulerWord])[] = [
  ["chief", "chief"],
  ["king", "queen"],
  ["emperor", "empress"],
  ["lord", "lady"],
  ["khan", "khan"],
  ["warden", "warden"],
  ["high priest", "high priestess"],
  ["captain", "captain"],
];
const LANDMARK_WORDS = Object.values(LANDMARK_TITLE).map((t) => t.toLowerCase()) as LandmarkWord[];
const EPIDEMICS: readonly SearchKind[] = ["plague", "sickness"];

/**
 * The words that name a kind of thing, singular and plural, folded as a query is: "kingdom" lists
 * the kingdoms of the viewed year, "realm" every realm whatever its form, "settlement" every town,
 * city and village, "sea" and "ocean" every named water body.
 */
export const KIND_WORDS: Readonly<Record<string, readonly SearchKind[]>> = {
  realm: REALM_FORMS,
  realms: REALM_FORMS,
  kingdom: ["kingdom"],
  kingdoms: ["kingdom"],
  empire: ["empire"],
  empires: ["empire"],
  chiefdom: ["chiefdom"],
  chiefdoms: ["chiefdom"],
  "city-state": ["city-state"],
  "city-states": ["city-state"],
  horde: ["horde"],
  hordes: ["horde"],
  league: ["league"],
  leagues: ["league"],
  "temple-state": ["temple state"],
  "temple-states": ["temple state"],
  haven: ["raiders' haven"],
  havens: ["raiders' haven"],
  settlement: SETTLEMENT_ROLES,
  settlements: SETTLEMENT_ROLES,
  city: ["city"],
  cities: ["city"],
  town: ["town"],
  towns: ["town"],
  village: ["village"],
  villages: ["village"],
  people: ["people"],
  peoples: ["people"],
  language: ["language"],
  languages: ["language"],
  province: ["province"],
  provinces: ["province"],
  continent: ["continent"],
  continents: ["continent"],
  island: ["island"],
  islands: ["island"],
  sea: ["sea"],
  seas: ["sea"],
  ocean: ["sea"],
  oceans: ["sea"],
  lake: ["lake"],
  lakes: ["lake"],
  river: ["river"],
  rivers: ["river"],
  war: ["war"],
  wars: ["war"],
  // A ruler who reigned but no longer does (or not yet) is a "ruler"; reigning, by title.
  ruler: [...RULER_WORDS, "ruler"],
  rulers: [...RULER_WORDS, "ruler"],
  king: ["king"],
  kings: ["king"],
  queen: ["queen"],
  queens: ["queen"],
  emperor: ["emperor"],
  emperors: ["emperor"],
  empress: ["empress"],
  khan: ["khan"],
  khans: ["khan"],
  warden: ["warden"],
  wardens: ["warden"],
  priest: ["high priest", "high priestess"],
  priests: ["high priest", "high priestess"],
  priestess: ["high priestess"],
  priestesses: ["high priestess"],
  captain: ["captain"],
  captains: ["captain"],
  dynasty: ["house"],
  dynasties: ["house"],
  house: ["house"],
  houses: ["house"],
  religion: ["faith"],
  religions: ["faith"],
  faith: ["faith"],
  faiths: ["faith"],
  landmark: LANDMARK_WORDS,
  landmarks: LANDMARK_WORDS,
  temple: ["temple"],
  temples: ["temple"],
  castle: ["castle"],
  castles: ["castle"],
  bridge: ["bridge"],
  bridges: ["bridge"],
  statue: ["statue"],
  statues: ["statue"],
  arena: ["arena"],
  arenas: ["arena"],
  observatory: ["observatory"],
  observatories: ["observatory"],
  inn: ["inn"],
  inns: ["inn"],
  dike: ["dike"],
  dikes: ["dike"],
  aqueduct: ["aqueduct"],
  aqueducts: ["aqueduct"],
  canal: ["canal"],
  canals: ["canal"],
  plague: EPIDEMICS,
  plagues: EPIDEMICS,
  epidemic: EPIDEMICS,
  epidemics: EPIDEMICS,
  route: ["route"],
  routes: ["route"],
  road: ["road"],
  roads: ["road"],
  good: ["good"],
  goods: ["good"],
  range: ["range"],
  ranges: ["range"],
  mountains: ["range"],
  volcano: ["volcano"],
  volcanoes: ["volcano"],
  innovation: ["innovation"],
  innovations: ["innovation"],
  book: ["book"],
  books: ["book"],
  treasure: TREASURE_KINDS,
  treasures: TREASURE_KINDS,
  crown: ["crown"],
  crowns: ["crown"],
  sword: ["sword"],
  swords: ["sword"],
  jewel: ["jewel"],
  jewels: ["jewel"],
  staff: ["staff"],
  staffs: ["staff"],
  robe: ["robe"],
  robes: ["robe"],
  vase: ["vase"],
  vases: ["vase"],
};

/** `KIND_WORDS` as a map, so a word such as "constructor" is not found on the object's prototype. */
const KIND_WORD_MAP: ReadonlyMap<string, readonly SearchKind[]> = new Map(
  Object.entries(KIND_WORDS),
);

/** The entity kind behind each search kind. */
const ENTITY_OF: Readonly<Record<SearchKind, EntityRef["kind"]>> = {
  chiefdom: "realm",
  kingdom: "realm",
  empire: "realm",
  "city-state": "realm",
  horde: "realm",
  league: "realm",
  "temple state": "realm",
  "raiders' haven": "realm",
  village: "settlement",
  town: "settlement",
  city: "settlement",
  people: "people",
  language: "language",
  province: "province",
  continent: "landmass",
  island: "landmass",
  sea: "water",
  lake: "lake",
  river: "river",
  war: "war",
  range: "range",
  volcano: "volcano",
  chief: "character",
  king: "character",
  queen: "character",
  emperor: "character",
  empress: "character",
  lord: "character",
  lady: "character",
  khan: "character",
  warden: "character",
  "high priest": "character",
  "high priestess": "character",
  captain: "character",
  ruler: "character",
  person: "character",
  house: "dynasty",
  faith: "religion",
  "standing stones": "landmark",
  shrine: "landmark",
  temple: "landmark",
  monastery: "landmark",
  hillfort: "landmark",
  castle: "landmark",
  palace: "landmark",
  walls: "landmark",
  bridge: "landmark",
  lighthouse: "landmark",
  tomb: "landmark",
  school: "landmark",
  statue: "landmark",
  arena: "landmark",
  observatory: "landmark",
  inn: "landmark",
  dike: "landmark",
  aqueduct: "landmark",
  canal: "landmark",
  plague: "epidemic",
  sickness: "epidemic",
  route: "route",
  road: "road",
  good: "good",
  innovation: "innovation",
  book: "book",
  crown: "treasure",
  sword: "treasure",
  jewel: "treasure",
  staff: "treasure",
  robe: "treasure",
  vase: "treasure",
};

/**
 * A query read as a kind word, alone or with a text before or after it ("river", "river ash",
 * "ash river"), or null when its first and last words are no kind word. The first word wins when
 * both are one. An "of" after a first kind word is skipped, so a title as the map writes it
 * ("Kingdom of Velmar") finds its realm; "city of" looks among cities and city-states, whose
 * titles read "City of X".
 */
function kindQuery(q: string): { kinds: readonly SearchKind[]; text: string } | null {
  const words = q.split(/\s+/);
  const first = KIND_WORD_MAP.get(words[0]!);
  if (first !== undefined) {
    if (words[1] !== "of") return { kinds: first, text: words.slice(1).join(" ") };
    const kinds: readonly SearchKind[] = words[0] === "city" ? ["city", "city-state"] : first;
    return { kinds, text: words.slice(2).join(" ") };
  }
  if (words.length < 2) return null;
  const last = KIND_WORD_MAP.get(words[words.length - 1]!);
  if (last !== undefined) return { kinds: last, text: words.slice(0, -1).join(" ") };
  return null;
}

/** A hit of the search: the entity, its name at the viewed year and what kind of thing it is then. */
export interface SearchHit {
  ref: EntityRef;
  text: string;
  /** "city", "kingdom", "river" and so on, as the entity stood in the viewed year. */
  kindLabel: string;
}

/** The most hits `search` returns unless told otherwise. */
export const SEARCH_LIMIT = 12;

/** What the search can be cut down to. */
export type SearchFilter = "all" | "realms" | "rulers" | "places" | "faiths" | "others";

/** The filters in their order, with their labels. */
export const SEARCH_FILTERS: readonly { value: SearchFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "realms", label: "Realms" },
  { value: "rulers", label: "Rulers" },
  { value: "places", label: "Places" },
  { value: "faiths", label: "Faiths" },
  { value: "others", label: "Others" },
];

/** The one filter each kind of hit is under: rulers are characters and their houses. */
export const SEARCH_FILTER_OF: Record<EntityKind, Exclude<SearchFilter, "all">> = {
  realm: "realms",
  character: "rulers",
  dynasty: "rulers",
  province: "places",
  settlement: "places",
  landmass: "places",
  water: "places",
  lake: "places",
  river: "places",
  range: "places",
  volcano: "places",
  landmark: "places",
  route: "places",
  road: "places",
  religion: "faiths",
  world: "others",
  people: "others",
  language: "others",
  war: "others",
  event: "others",
  epidemic: "others",
  innovation: "others",
  book: "others",
  treasure: "others",
  good: "others",
};

const ROLE_LABELS = ["village", "town", "city"] as const;

/** Where each kind comes in a match class when it is not a realm, a settlement or a people. */
const REST_ORDER = [
  "language",
  "province",
  "landmass",
  "water",
  "lake",
  "river",
  "range",
  "volcano",
  "character",
  "dynasty",
  "religion",
  "landmark",
  "road",
  "route",
  "epidemic",
  "good",
  "innovation",
  "book",
  "treasure",
] as const satisfies readonly string[];

/** Which of the groups a hit falls in: 0 realm, 1 settlement, 2 people, 3 and up the rest. */
function groupOf(kind: string): number {
  switch (kind) {
    case "realm":
      return 0;
    case "settlement":
      return 1;
    case "people":
      return 2;
    default: {
      const at = (REST_ORDER as readonly string[]).indexOf(kind);
      return 3 + (at < 0 ? REST_ORDER.length : at);
    }
  }
}

interface Candidate {
  ref: EntityRef;
  /** -1 for the very name, 0 for a prefix match, 1 for a substring match, 2 for what a kind word lists. */
  match: number;
  /** 0 for something that exists in the viewed year, 1 for what has ended by then, 2 for what is not founded yet. */
  phase: number;
  group: number;
  /**
   * What orders a class by size, largest first: the population of a living settlement found by
   * name; for what a kind word lists, its size (see `listKinds`). 0 otherwise.
   */
  size: number;
  text: string;
  /** The year it is founded (not yet founded) or ended (ended); -1 otherwise. */
  from: number;
  until: number;
  /** For a settlement found by another of its names: "formerly X" or "later X"; "" otherwise. */
  aka: string;
  /**
   * The name a hit shows, when it differs from `text` and is worth building only for the hits
   * shown: a character's full name, which `text` (its given name) stands for in the ranking.
   */
  shown?: (() => string) | undefined;
}

/**
 * The role a settlement had at the end of the year it was founded, as `stateAt` gives it, read from
 * its own events of that year (no settlement exists before its founding, so no earlier event
 * changes its role): what its kind says while it is not founded yet.
 */
export function roleWhenFounded(world: World, index: WorldIndex, settlement: number): number {
  const h = world.society.history;
  const founded = h.settlements[settlement]?.founded ?? -1;
  const rows = index.bySettlement;
  let role = 0;
  for (let i = rows.start[settlement]!; i < rows.start[settlement + 1]!; i++) {
    const event = h.events.get(rows.items[i]!)!;
    if (event.year > founded) break;
    for (const e of event.effects) {
      if (e.kind === "settlement-role" && e.settlement === settlement) role = e.role;
    }
  }
  return role;
}

/** The kind of an entity in the year of `state`, without its years: what a kind word matches. */
function baseKindOf(world: World, index: WorldIndex, c: Candidate, state: YearState): string {
  const g = world.geography;
  const ref = c.ref;
  switch (ref.kind) {
    case "realm":
      return FORM_NOUNS[governmentAt(world.society.history, ref.id, state.year)] ?? "realm";
    case "settlement":
      return c.phase === 1
        ? "ruin"
        : (ROLE_LABELS[
            c.phase === 2 ? roleWhenFounded(world, index, ref.id) : state.settlementRole[ref.id]!
          ] ?? "village");
    case "landmass":
      return g.landmasses[ref.id]?.kind === "continent" ? "continent" : "island";
    case "water":
      return "sea";
    case "character":
      return rulerWordAt(world, ref.id, state.year);
    case "dynasty":
      return "house";
    case "religion":
      return "faith";
    case "landmark": {
      const l = world.society.history.landmarks[ref.id];
      return l === undefined ? "landmark" : LANDMARK_TITLE[l.kind].toLowerCase();
    }
    case "epidemic":
      return world.society.history.epidemics[ref.id]?.kind === "great" ? "plague" : "sickness";
    case "treasure":
      return world.society.history.treasures[ref.id]?.kind ?? "treasure";
    default:
      return ref.kind;
  }
}

/**
 * What a character is in `year`, as a kind: a reigning ruler by title ("king", "empress"), one who
 * reigned before or will later "ruler", anyone else "person".
 */
function rulerWordAt(world: World, character: number, year: number): SearchKind {
  const h = world.society.history;
  const reigns = reignsOf(h, character);
  if (reigns.length === 0) return "person";
  const now = reigns.find((r) => r.start <= year && (r.end < 0 || r.end >= year));
  if (now === undefined) return "ruler";
  const [male, female] = TITLES[governmentAt(h, now.realm, year)] ?? TITLES[0]!;
  return h.characters.get(character)?.sex === "female" ? female : male;
}

/** The number of events of an entity with a row in the index (0 for any other). */
function eventCount(index: WorldIndex, ref: EntityRef): number {
  const rows: Partial<Record<EntityRef["kind"], { start: Int32Array }>> = {
    realm: index.byRealm,
    settlement: index.bySettlement,
    province: index.byProvince,
    people: index.byPeople,
    war: index.byWar,
    character: index.byCharacter,
    dynasty: index.byDynasty,
    religion: index.byReligion,
    landmark: index.byLandmark,
    route: index.byRoute,
    epidemic: index.byEpidemic,
    innovation: index.byInnovation,
    volcano: index.byVolcano,
    book: index.byBook,
    treasure: index.byTreasure,
    road: index.byRoad,
    good: index.byGood,
  };
  const row = rows[ref.kind];
  if (row === undefined || ref.id < 0 || ref.id + 1 >= row.start.length) return 0;
  return row.start[ref.id + 1]! - row.start[ref.id]!;
}

/** The kinds whose things rank, within a match class, by their events (most first). */
const BY_EVENTS: ReadonlySet<EntityRef["kind"]> = new Set([
  "character",
  "dynasty",
  "religion",
  "landmark",
  "route",
  "epidemic",
  "innovation",
  "volcano",
  "book",
  "treasure",
]);

/** The kind of an entity in the year of `state`, with its years when it is not standing then. */
function kindLabelOf(world: World, index: WorldIndex, c: Candidate, state: YearState): string {
  const kind = baseKindOf(world, index, c, state);
  const aka = c.aka === "" ? "" : `, ${c.aka}`;
  if (c.phase === 2) return `${kind}, from Year ${c.from}${aka}`;
  if (c.phase === 1) return `${kind}, until Year ${c.until}${aka}`;
  return `${kind}${aka}`;
}

/**
 * What the search box says aloud about its list: how many names were found, or that only the
 * first `limit` are shown when there were more. `found` is the length of a search made with room
 * for one name beyond `limit`, so it says whether the list was cut.
 */
export function searchAnnouncement(found: number, limit: number = SEARCH_LIMIT): string {
  if (found === 0) return "No name matches.";
  if (found > limit) return `First ${limit} names shown.`;
  return `${plural(found, "name", "names")} found.`;
}

/**
 * Orders candidates: names before a kind's list, prefix first, then what exists, then by group,
 * size, name and id, and of one place's names the one it bears now.
 */
function byRank(a: Candidate, b: Candidate): number {
  return (
    a.match - b.match ||
    a.phase - b.phase ||
    a.group - b.group ||
    b.size - a.size ||
    (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) ||
    a.ref.id - b.ref.id ||
    a.aka.length - b.aka.length
  );
}

/** The kinds whose names exist from their own founding, not from when a people coined them. */
const FOUNDED_NAMES: ReadonlySet<EntityRef["kind"]> = new Set([
  "people",
  "language",
  "settlement",
  "realm",
  "dynasty",
  "religion",
  "landmark",
]);

/** "aldric ii" as the name "aldric" and the regnal number 2, else null. */
function regnalQuery(q: string): { name: string; number: number } | null {
  const m = /^(.*\S)\s+([ivxlc]+)$/.exec(q);
  if (m === null) return null;
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  let n = 0;
  const letters = m[2]!;
  for (let i = 0; i < letters.length; i++) {
    const v = values[letters[i]!]!;
    const next = values[letters[i + 1] ?? ""] ?? 0;
    n += v < next ? -v : v;
  }
  return n > 0 ? { name: m[1]!, number: n } : null;
}

/** A hit's text (before its capital, as its page is titled): its name in the viewed year, and for a shared place name which place it is. */
function hitText(world: World, ref: EntityRef, text: string, year: number): string {
  const where = placeQualifier(world, ref, year);
  return where === null ? text : `${text}, ${where}`;
}

/** The names that hold the folded query `q`, as candidates (unsorted). */
function nameCandidates(
  index: WorldIndex,
  world: World,
  q: string,
  year: number,
  stateNow: () => YearState,
): Candidate[] {
  const names = index.names;
  const h = world.society.history;
  const candidates: Candidate[] = [];
  const push = (ref: EntityRef, at: number, text: string, aka = "", shown?: () => string): void => {
    const life = lifeOf(world, ref, year);
    const phase = life.phase;
    candidates.push({
      ref,
      match: Math.sign(at),
      phase: phase === "unborn" ? 2 : phase === "ended" ? 1 : 0,
      group: groupOf(ref.kind),
      size:
        ref.kind === "settlement" && phase === "alive"
          ? (stateNow().settlementPopulation[ref.id] ?? 0)
          : BY_EVENTS.has(ref.kind)
            ? eventCount(index, ref)
            : 0,
      text,
      from: life.phase === "unborn" ? life.from : -1,
      until: life.phase === "ended" ? life.at : -1,
      aka,
      shown,
    });
  };
  for (let i = 0; i < names.folded.length; i++) {
    const holder = names.id[i]!;
    if (holder < 0) continue;
    const at = names.folded[i]!.indexOf(q);
    if (at < 0) continue;
    const kind = INDEX_KINDS[names.kind[i]!];
    if (kind === undefined) continue;
    const ref: EntityRef = { kind, id: holder };
    let text: string;
    let aka = "";
    if (kind === "province") {
      const named = provinceNameAt(world, holder, year);
      if (named === null) continue;
      text = named;
    } else {
      // A feature is named when a people names it: not before the record's `coinedYear`.
      if (!FOUNDED_NAMES.has(kind) && names.coined[i]! > year) continue;
      text = displayName(world, ref, year);
      // A settlement found by a name it does not bear in the viewed year says which it was.
      if (kind === "settlement" && settlementNameAt(h, holder, year) !== i) {
        const taken = h.settlements[holder]?.names.find((n) => n.nameId === i);
        if (taken !== undefined) {
          aka = `${taken.year <= year ? "formerly" : "later"} ${names.text[i]!}`;
        }
      }
    }
    push(ref, names.folded[i] === q ? -1 : at, text, aka);
  }
  // Characters by given name (and regnal number), houses by their seat, innovations by phrase.
  const others = index.others;
  const regnal = regnalQuery(q);
  for (let i = 0; i < others.folded.length; i++) {
    const kind = INDEX_KINDS[others.kind[i]!];
    if (kind === undefined) continue;
    // "Aldric ii" is a ruler's name and number; any other entry still matches the plain text, so a
    // name whose last word happens to be made of the letters i, v, x, l and c is found too.
    const numbered =
      regnal !== null &&
      kind === "character" &&
      others.regnal[i] === regnal.number &&
      others.folded[i] === regnal.name;
    const at = numbered ? 0 : others.folded[i]!.indexOf(q);
    if (at < 0) continue;
    const ref: EntityRef = { kind, id: others.id[i]! };
    // Ranked by the text matched; the full name is built for the hits shown only.
    push(ref, at, others.folded[i]!, "", () => displayName(world, ref, year));
  }
  return candidates;
}

/** The length of a river along its cells, km. */
function riverKm(world: World, cells: Int32Array): number {
  const { x, y } = world.geography.mesh;
  let km = 0;
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i - 1]!;
    const b = cells[i]!;
    km += Math.hypot(x[b]! - x[a]!, y[b]! - y[a]!);
  }
  return km;
}

/**
 * The wars, routes and epidemics (as `kinds` asks) begun by the year of `state`, those that last
 * first and then those that have ended, each with its number of events as its size (an epidemic
 * its dead): none has a name, so a kind word lists them all and a text is looked for in their
 * titles.
 */
function titledCandidates(
  world: World,
  index: WorldIndex,
  kinds: ReadonlySet<string>,
  state: YearState,
): Candidate[] {
  const h = world.society.history;
  const out: Candidate[] = [];
  const add = (ref: EntityRef, from: number, end: number, size: number): void => {
    if (from > state.year) return;
    const ended = end >= 0 && end <= state.year;
    out.push({
      ref,
      match: 2,
      phase: ended ? 1 : 0,
      group: groupOf(ref.kind),
      size,
      text: titleOf(world, ref, state.year),
      from: -1,
      until: ended ? end : -1,
      aka: "",
    });
  };
  if (kinds.has("war")) {
    for (const w of h.wars) {
      const ref: EntityRef = { kind: "war", id: w.id };
      add(ref, w.started, w.ended, eventCount(index, ref));
    }
  }
  if (kinds.has("route")) {
    for (const r of h.routes) {
      const ref: EntityRef = { kind: "route", id: r.id };
      add(ref, r.opened, r.closed, eventCount(index, ref));
    }
  }
  for (const e of h.epidemics) {
    if (!kinds.has(e.kind === "great" ? "plague" : "sickness")) continue;
    add({ kind: "epidemic", id: e.id }, e.began, e.ended, e.deaths);
  }
  return out;
}

/**
 * What a kind word lists in the year of `state`: the realms, settlements and peoples that stand
 * then, the languages spoken by then, the provinces and features named by then, the wars, routes
 * and epidemics begun by then, the rulers reigning then, the houses and faiths that last then, the
 * landmarks standing (or being built, or damaged) then and the innovations known by then. Each
 * comes with its size, by which the list is ordered: land held for a realm, people for a
 * settlement, a people or a language (its speakers), area for a province, a landmass, a sea or a
 * lake, length for a river, cells for a mountain range, the dead for an epidemic, provinces held
 * for a faith, events for the rest.
 */
function listKinds(
  world: World,
  index: WorldIndex,
  kinds: readonly SearchKind[],
  state: YearState,
): Candidate[] {
  const want = new Set<string>(kinds);
  const wants = (kind: EntityRef["kind"]): boolean => kinds.some((k) => ENTITY_OF[k] === kind);
  const year = state.year;
  const s = world.society;
  const h = s.history;
  const g = world.geography;
  const out: Candidate[] = [];
  const add = (ref: EntityRef, size: number, text: string): void => {
    out.push({
      ref,
      match: 2,
      phase: 0,
      group: groupOf(ref.kind),
      size,
      text,
      from: -1,
      until: -1,
      aka: "",
    });
  };
  const named = (nameId: number | undefined): boolean => {
    const record = nameId !== undefined && nameId >= 0 ? s.names[nameId] : undefined;
    return record !== undefined && record.coinedYear <= year;
  };
  const provinces = world.provinces.provinces;

  if (wants("realm")) {
    const area = new Float64Array(h.realms.length);
    for (const p of provinces) {
      const owner = state.provinceOwner[p.id] ?? -1;
      if (owner >= 0) area[owner]! += p.areaKm2;
    }
    for (const r of h.realms) {
      if (state.realmAlive[r.id] !== 1) continue;
      if (!want.has(FORM_NOUNS[governmentAt(h, r.id, year)] ?? "")) continue;
      const ref: EntityRef = { kind: "realm", id: r.id };
      add(ref, area[r.id]!, displayName(world, ref, year));
    }
  }
  if (wants("settlement")) {
    for (const t of h.settlements) {
      if (state.settlementAlive[t.id] !== 1) continue;
      if (!want.has(ROLE_LABELS[state.settlementRole[t.id]!] ?? "village")) continue;
      const ref: EntityRef = { kind: "settlement", id: t.id };
      add(ref, state.settlementPopulation[t.id] ?? 0, displayName(world, ref, year));
    }
  }
  if (wants("people") || wants("language")) {
    const living = new Float64Array(s.peoples.length);
    for (const p of provinces) {
      const people = state.provincePeople[p.id] ?? -1;
      if (people >= 0) living[people]! += state.provincePopulation[p.id] ?? 0;
    }
    if (wants("people")) {
      for (const p of s.peoples) {
        if (state.peopleAlive[p.id] !== 1) continue;
        const ref: EntityRef = { kind: "people", id: p.id };
        add(ref, living[p.id]!, displayName(world, ref, year));
      }
    }
    if (wants("language")) {
      const speakers = new Float64Array(s.languages.length);
      for (const p of s.peoples) speakers[p.languageId]! += living[p.id]!;
      for (const l of s.languages) {
        if (l.born > year) continue;
        const ref: EntityRef = { kind: "language", id: l.id };
        add(ref, speakers[l.id]!, displayName(world, ref, year));
      }
    }
  }
  if (wants("province")) {
    for (const p of provinces) {
      const text = provinceNameAt(world, p.id, year);
      if (text !== null) add({ kind: "province", id: p.id }, p.areaKm2, text);
    }
  }
  if (wants("landmass")) {
    for (const m of g.landmasses) {
      if (!named(s.features.landmass[m.id])) continue;
      if (!want.has(m.kind === "continent" ? "continent" : "island")) continue;
      const ref: EntityRef = { kind: "landmass", id: m.id };
      add(ref, m.areaKm2, displayName(world, ref, year));
    }
  }
  if (wants("water")) {
    for (const w of g.waterBodies) {
      if (!named(s.features.waterBody[w.id])) continue;
      const ref: EntityRef = { kind: "water", id: w.id };
      add(ref, w.areaKm2, displayName(world, ref, year));
    }
  }
  if (wants("lake")) {
    const area = g.mesh.area;
    for (const l of g.hydrology.lakes) {
      if (!named(s.features.lake[l.id])) continue;
      let km2 = 0;
      for (const cell of l.cells) km2 += area[cell]!;
      const ref: EntityRef = { kind: "lake", id: l.id };
      add(ref, km2, displayName(world, ref, year));
    }
  }
  if (wants("river")) {
    for (const r of g.hydrology.rivers) {
      if (!named(s.features.river[r.id])) continue;
      const ref: EntityRef = { kind: "river", id: r.id };
      add(ref, riverKm(world, r.cells), displayName(world, ref, year));
    }
  }
  if (wants("road")) {
    // The great roads that merchants go in the year, the busiest pages first.
    for (const r of h.roads) {
      if (!roadOpen(r, year)) continue;
      const ref: EntityRef = { kind: "road", id: r.id };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    }
  }
  if (wants("war") || wants("route") || wants("epidemic")) {
    out.push(...titledCandidates(world, index, want, state));
  }
  if (wants("range")) {
    const ranges = s.features.range;
    const cells = findRanges(world).start;
    for (let r = 0; r < ranges.length; r++) {
      if (!named(ranges[r])) continue;
      const ref: EntityRef = { kind: "range", id: r };
      add(ref, cells[r + 1]! - cells[r]!, displayName(world, ref, year));
    }
  }
  if (wants("volcano")) {
    s.features.volcano.forEach((nameId, v) => {
      if (!named(nameId)) return;
      const ref: EntityRef = { kind: "volcano", id: v };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    });
  }
  if (wants("character")) {
    // The rulers reigning in the year, by title.
    const seen = new Set<number>();
    for (const r of h.reigns) {
      if (r.start > year || (r.end >= 0 && r.end < year) || seen.has(r.ruler)) continue;
      seen.add(r.ruler);
      if (!want.has(rulerWordAt(world, r.ruler, year))) continue;
      const ref: EntityRef = { kind: "character", id: r.ruler };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    }
  }
  if (wants("dynasty")) {
    for (const d of h.dynasties) {
      if (d.founded > year || (d.extinct >= 0 && d.extinct <= year)) continue;
      const ref: EntityRef = { kind: "dynasty", id: d.id };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    }
  }
  if (wants("religion")) {
    // Ordered by the provinces that hold each faith in the year.
    const held = new Float64Array(h.religions.length);
    for (const f of state.provinceReligion) if (f >= 0) held[f]!++;
    for (const r of h.religions) {
      if (r.founded > year || (r.ended >= 0 && r.ended <= year)) continue;
      const ref: EntityRef = { kind: "religion", id: r.id };
      add(ref, held[r.id]!, displayName(world, ref, year));
    }
  }
  if (wants("landmark")) {
    for (const l of h.landmarks) {
      const at = state.landmarkState[l.id] ?? LANDMARK_STATE.none;
      if (at < LANDMARK_STATE.building || at > LANDMARK_STATE.damaged) continue;
      if (!want.has(LANDMARK_TITLE[l.kind].toLowerCase())) continue;
      const ref: EntityRef = { kind: "landmark", id: l.id };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    }
  }
  if (wants("book")) {
    // The books that somebody still has, by how many places have one.
    for (const b of h.books) {
      const have = b.copies.filter((c) => c.from <= year && (c.until < 0 || c.until > year)).length;
      const ref: EntityRef = { kind: "book", id: b.id };
      if (have > 0) add(ref, have, displayName(world, ref, year));
    }
  }
  if (wants("treasure")) {
    // The treasures that lie somewhere in the year, by how much happened to them.
    for (const t of h.treasures) {
      const lies = t.stays.some((x) => x.from <= year && (x.until < 0 || x.until > year));
      const ref: EntityRef = { kind: "treasure", id: t.id };
      if (lies && want.has(t.kind)) add(ref, eventCount(index, ref), displayName(world, ref, year));
    }
  }
  if (wants("good")) {
    // What is on the roads of the year, by how many routes carry it.
    const routes = h.routes.filter((r) => state.routeActive[r.id] === 1);
    GOODS.slice(0, h.goods).forEach((g, i) => {
      const carry = routes.filter((r) => cargoAt(r, year).includes(g)).length;
      const ref: EntityRef = { kind: "good", id: i };
      if (carry > 0) add(ref, carry, displayName(world, ref, year));
    });
  }
  if (wants("innovation")) {
    h.innovations.forEach((x, i) => {
      if (x.year < 0 || x.year > year) return;
      const ref: EntityRef = { kind: "innovation", id: i };
      add(ref, eventCount(index, ref), displayName(world, ref, year));
    });
  }
  return out;
}

/**
 * The names that match `query` in the year `year`, best first, at most `limit`. Matching folds case
 * and diacritics and looks for the query anywhere in a name's own text (the name record, so
 * "Velmar" is found by "elm" though the realm is shown as "Kingdom of Velmar"); the very name
 * ranks first (but a person's, which many share), then one that starts with the query, then one
 * that only holds it. Within each of those classes what exists in
 * the viewed year comes first, then what has ended by then (its page says so, and its kind says "until Year N"), then what is not
 * founded yet (ditto), and in each of these realms, settlements (the most populous first),
 * peoples and the rest, then by name and id. Text and kind are those of the viewed year, and a province or a feature is offered only once its
 * name is coined. Blank queries find nothing. It reads the index's name list, never the world's
 * entities, apart from the few hits it names.
 *
 * A kind word (`KIND_WORDS`) changes that. Alone ("kingdom", "Rivers") it lists, after any name
 * that starts with the word itself, the things of that kind in the viewed year, largest first (see
 * `listKinds`). With a text before or after it ("river ash", "ash river"; an "of" after the word
 * is skipped, and "city of" also looks among city-states) it keeps the hits of that text that are
 * of that kind; wars, which have no name, are kept when their title holds the text. A name that
 * holds the whole query, as the title of a book may ("On the Stone Castle"), is found all the same.
 */
export function search(
  index: WorldIndex,
  world: World,
  query: string,
  year: number,
  limit: number = SEARCH_LIMIT,
  filter: SearchFilter = "all",
): SearchHit[] {
  const q = foldName(query.trim());
  if (q === "" || limit <= 0) return [];
  let state: YearState | null = null;
  const stateNow = (): YearState => (state ??= stateAt(world.society.history, year));
  const asKind = kindQuery(q);
  let candidates: Candidate[];
  if (asKind === null) {
    candidates = nameCandidates(index, world, q, year, stateNow);
  } else if (asKind.text === "") {
    // Only names that start with the word: with short names many hold "war" or "sea" inside.
    const byName = nameCandidates(index, world, q, year, stateNow).filter((c) => c.match <= 0);
    const seen = new Set(byName.map((c) => refKey(c.ref)));
    const listed = listKinds(world, index, asKind.kinds, stateNow());
    candidates = [...byName, ...listed.filter((c) => !seen.has(refKey(c.ref)))];
  } else {
    const want = new Set<string>(asKind.kinds);
    const text = asKind.text;
    candidates = nameCandidates(index, world, text, year, stateNow).filter((c) =>
      want.has(baseKindOf(world, index, c, stateNow())),
    );
    for (const c of titledCandidates(world, index, want, stateNow())) {
      if (foldName(c.text).includes(text)) candidates.push({ ...c, match: 1 });
    }
    // A title may hold the word itself: "On the Stone Castle" is a book.
    const seen = new Set(candidates.map((c) => refKey(c.ref)));
    const whole = nameCandidates(index, world, q, year, stateNow);
    candidates.push(...whole.filter((c) => !seen.has(refKey(c.ref))));
  }
  if (filter !== "all")
    candidates = candidates.filter((c) => SEARCH_FILTER_OF[c.ref.kind] === filter);
  candidates.sort(byRank);
  // A place that is found by several of its names is one hit.
  const hits = new Map<string, Candidate>();
  for (const c of candidates) {
    if (hits.size === limit) break;
    const key = refKey(c.ref);
    if (!hits.has(key)) hits.set(key, c);
  }
  return [...hits.values()].map((c) => ({
    ref: c.ref,
    // Only the hits shown are told apart from the places that share their name.
    text: capitalise(hitText(world, c.ref, c.shown?.() ?? c.text, year)),
    kindLabel: kindLabelOf(world, index, c, stateNow()),
  }));
}
