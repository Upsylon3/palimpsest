import { INNOVATIONS } from "../history/innovations";
import { LANDMARK_TITLE } from "../history/landmarks";
import { stateAt } from "../history/state";
import { foldName, type NameRecord } from "../language/names";
import {
  REALM_FOUNDINGS,
  type EventType,
  type GovernmentForm,
  type History,
  type Reign,
  type Society,
  type War,
} from "../history/types";
import type { World } from "../world/types";
import { bookTitle } from "./books";
import { treasureName } from "./treasures";
import { roadName } from "./roads";
import { GOODS } from "../history/goods";
import { epithet, regnalNumber, roman } from "./rulers";

export type EntityKind =
  | "world"
  | "realm"
  | "province"
  | "settlement"
  | "people"
  | "language"
  | "war"
  | "event"
  | "landmass"
  | "water"
  | "lake"
  | "river"
  | "character"
  | "dynasty"
  | "religion"
  | "landmark"
  | "route"
  | "epidemic"
  | "innovation"
  | "range"
  | "volcano"
  | "book"
  | "treasure"
  | "road"
  | "good";

export interface EntityRef {
  kind: EntityKind;
  id: number;
}

/** A year named in a sentence, outside any link: its text ("Year 812", "812") reads as is. */
export interface YearPart {
  year: number;
  text: string;
}

/**
 * A piece of a sentence: plain text, text that names an entity and can be linked to it, or a
 * year, which a reader can follow to that year.
 */
export type SentencePart = string | { ref: EntityRef; text: string } | YearPart;

/** A year as a part of a sentence, read as `text` ("Year 812" when none is given). */
export function yearPart(year: number, text = `Year ${year}`): YearPart {
  return { year, text };
}

export function isYearPart(p: SentencePart): p is YearPart {
  return typeof p !== "string" && "year" in p;
}

/** What each event type is called when another event or a cause points at it. */
export const EVENT_LABELS: Record<EventType, string> = {
  accident: "death by an accident",
  murder: "murder",
  abdication: "laying down of a crown",
  "ruler-captured": "capture of a ruler",
  "ruler-freed": "release of a ruler",
  "people-founded": "founding of a people",
  "province-settled": "settling of a province",
  "settlement-founded": "founding of a settlement",
  "settlement-grew": "growth of a settlement",
  "settlement-declined": "decline of a settlement",
  "settlement-abandoned": "abandoning of a settlement",
  famine: "famine",
  drought: "drought",
  "great-winter": "great winter",
  "people-split": "split of a people",
  "realm-founded": "founding of a realm",
  "province-joined": "joining of a province",
  "government-changed": "change of government",
  "capital-moved": "move of a capital",
  "war-declared": "declaration of war",
  battle: "battle",
  peace: "peace",
  "province-conquered": "conquest of a province",
  revolt: "revolt",
  "realm-fell": "fall of a realm",
  succession: "succession",
  regency: "regency",
  usurpation: "usurpation",
  "dynasty-founded": "founding of a house",
  "cadet-branch-founded": "founding of a cadet branch",
  "dynasty-extinct": "end of a house",
  "law-changed": "change of the law of succession",
  "royal-marriage": "royal marriage",
  "realm-inherited": "union of crowns",
  "realm-partitioned": "partition of a realm",
  "province-transferred": "transfer of a province",
  "route-opened": "opening of a trade route",
  "route-closed": "closing of a trade route",
  "route-turned": "change of what a trade route carried",
  "source-found": "finding of a rare good",
  "source-spent": "end of a rare good",
  "craft-begun": "beginning of a town's craft",
  "craft-ended": "end of a town's craft",
  "secret-out": "end of a secret",
  "road-rose": "rise of a great road",
  "road-moved": "new course of a great road",
  "road-fell": "end of a great road",
  "alliance-formed": "forming of an alliance",
  "alliance-ended": "end of an alliance",
  "vassal-sworn": "swearing of fealty",
  "vassal-freed": "freeing of a vassal",
  "treaty-signed": "signing of a tribute",
  "treaty-ended": "end of a tribute",
  "religion-founded": "founding of a religion",
  "religion-schism": "schism",
  "council-held": "council",
  "realm-converted": "conversion of a realm",
  "province-converted": "conversion of a province",
  "epidemic-began": "outbreak of an epidemic",
  "epidemic-reached": "arrival of an epidemic",
  "epidemic-ended": "end of an epidemic",
  "culture-shifted": "shift of a culture",
  "province-assimilated": "assimilation of a province",
  "settlement-renamed": "renaming of a settlement",
  "innovation-appeared": "first appearance of an innovation",
  "innovation-adopted": "adoption of an innovation",
  "landmark-begun": "beginning of a landmark",
  "landmark-built": "completion of a landmark",
  "landmark-damaged": "damage to a landmark",
  "landmark-rebuilt": "rebuilding of a landmark",
  "landmark-ruined": "ruin of a landmark",
  siege: "siege",
  "settlement-sacked": "sack of a settlement",
  fire: "great fire",
  flood: "flood",
  earthquake: "earthquake",
  eruption: "eruption",
  "quarter-founded": "new quarter",
  "market-granted": "market granted",
  "walls-raised": "walls raised",
  raid: "raid",
  "lands-met": "first landing on a strange shore",
  "colony-founded": "founding of a colony",
  "colony-freed": "freeing of a colony",
  "soldiers-hired": "hiring of soldiers",
  feud: "feud between clans",
  "league-formed": "founding of a league",
  "league-joined": "joining of a league",
  "league-parted": "parting of a league",
  "head-chosen": "choice of a head",
  "temple-founded": "founding of a temple state",
  "book-written": "writing of a book",
  "library-burned": "loss of books",
  "treasure-made": "making of a treasure",
  "treasure-taken": "taking of a treasure",
  "treasure-given": "gift of a treasure",
  "treasure-sold": "sale of a treasure",
  "treasure-stolen": "theft of a treasure",
  "treasure-lost": "loss of a treasure",
  "treasure-found": "find of a treasure",
};

/** The government forms as nouns, indexed by `GovernmentForm`. */
export const FORM_NOUNS: readonly string[] = [
  "chiefdom",
  "kingdom",
  "empire",
  "city-state",
  "horde",
  "league",
  "temple state",
  "raiders' haven",
];

type Timeline = { year: number; event: number; form: GovernmentForm }[];

/**
 * Per history, the government of each realm over time, read once from the effects of its events:
 * kept by its list of realms, which the sheets of a planet share. It assumes a finished history:
 * `displayName` is never called while the log is still growing.
 */
const governments = new WeakMap<History["realms"], Map<number, Timeline>>();

function timelines(history: History): Map<number, Timeline> {
  let all = governments.get(history.realms);
  if (all === undefined) {
    all = new Map();
    for (const e of history.events.of("government-changed", ...REALM_FOUNDINGS)) {
      for (const effect of e.effects) {
        if (effect.kind !== "government") continue;
        const line = all.get(effect.realm);
        const entry = { year: e.year, event: e.id, form: effect.form };
        if (line === undefined) all.set(effect.realm, [entry]);
        else line.push(entry);
      }
    }
    governments.set(history.realms, all);
  }
  return all;
}

/**
 * The form of government of `realm` at the end of `year`: the last government effect in an
 * event of that year or earlier (what `stateAt` replays), and for a year before the realm's
 * founding its first form. A realm the log never gave a form is a chiefdom.
 */
export function governmentAt(history: History, realm: number, year: number): GovernmentForm {
  const line = timelines(history).get(realm);
  if (line === undefined) return 0;
  let form = line[0]!.form;
  for (const entry of line) {
    if (entry.year > year) break;
    form = entry.form;
  }
  return form;
}

/**
 * The form of government `realm` had just before event `eventId`: the form set by the latest
 * earlier government effect. A realm that has none yet (the event founding it) takes the form
 * the log first gives it, and a realm the log never gave a form is a chiefdom.
 */
export function governmentBefore(history: History, realm: number, eventId: number): GovernmentForm {
  const line = timelines(history).get(realm);
  if (line === undefined) return 0;
  let form = line[0]!.form;
  for (const entry of line) {
    if (entry.event >= eventId) break;
    form = entry.form;
  }
  return form;
}

/** Indefinite article and noun: "a kingdom", "an empire". */
export function formPhrase(form: number): string {
  const noun = FORM_NOUNS[form] ?? "realm";
  return `${noun.startsWith("e") ? "an" : "a"} ${noun}`;
}

/**
 * The name id a settlement went by in `year`: the last of its names taken by then (its founding
 * name before it was founded), or -1 for no such settlement.
 */
export function settlementNameAt(
  history: Pick<History, "settlements">,
  id: number,
  year: number,
): number {
  const s = history.settlements[id];
  if (s === undefined) return -1;
  let nameId = s.nameId;
  for (const n of s.names) if (n.year <= year) nameId = n.nameId;
  return nameId;
}

/** Per name list, the ids of the names whose text another name shares, worked out once. */
const sharedNames = new WeakMap<readonly NameRecord[], Set<number>>();

/** Whether another name has the same text as `nameId` (places far apart can share a name). */
export function nameIsShared(records: readonly NameRecord[], nameId: number): boolean {
  let shared = sharedNames.get(records);
  if (shared === undefined) {
    const first = new Map<string, number>();
    shared = new Set();
    for (const r of records) {
      const key = foldName(r.text);
      const other = first.get(key);
      if (other === undefined) first.set(key, r.id);
      else shared.add(other).add(r.id);
    }
    sharedNames.set(records, shared);
  }
  return shared.has(nameId);
}

/**
 * What tells a settlement or province apart from the others whose name it shares in `year`: "in
 * <realm>" for the realm that holds it then, else "on <landmass>" once its landmass is named;
 * null when its name is its own, when nothing tells it apart, or for any other kind.
 */
export function placeQualifier(world: World, ref: EntityRef, year: number): string | null {
  const s = world.society;
  const h = s.history;
  let province: number;
  let nameId: number;
  let cell: number;
  if (ref.kind === "settlement") {
    const x = h.settlements[ref.id];
    if (x === undefined) return null;
    [province, nameId, cell] = [x.province, settlementNameAt(h, ref.id, year), x.cell];
  } else if (ref.kind === "province") {
    const p = world.provinces.provinces[ref.id];
    if (p === undefined) return null;
    [province, nameId, cell] = [p.id, s.features.province[p.id] ?? -1, p.seat];
  } else return null;
  if (nameId < 0 || !nameIsShared(s.names, nameId)) return null;
  const clamped = Math.min(Math.max(year, 0), h.years);
  const owner = stateAt(h, clamped).provinceOwner[province] ?? -1;
  const realm = owner >= 0 ? s.names[h.realms[owner]?.nameId ?? -1]?.text : undefined;
  if (realm !== undefined) return `in ${realm}`;
  const landmass = s.features.landmass[world.geography.landmassOf[cell] ?? -1] ?? -1;
  const record = s.names[landmass];
  return record !== undefined && record.coinedYear <= year ? `on ${record.text}` : null;
}

function textOf(world: World, nameId: number, fallback: string): string {
  return nameId >= 0 ? (world.society.names[nameId]?.text ?? fallback) : fallback;
}

/** What a world is called until someone names it: its largest land that has a name, else its seed. */
export function worldName(world: World): string {
  const named = world.society.features.landmass;
  let largest: string | undefined;
  let area = 0;
  for (const { id, areaKm2 } of world.geography.landmasses) {
    const name = world.society.names[named[id] ?? -1];
    if (name === undefined || areaKm2 <= area) continue;
    largest = name.text;
    area = areaKm2;
  }
  return largest ?? world.settings.seed;
}

/**
 * A dynasty's name: "House <name>" for a coined one, "the House of <seat>" for one named after its
 * seat (the seat's name when the house was founded), or `fallback`.
 */
export function houseName(world: World, id: number, fallback = "a house"): string {
  const h = world.society.history;
  const d = id < 0 ? undefined : h.dynasties[id];
  if (d === undefined) return fallback;
  const names = world.society.names;
  if (d.nameId >= 0) return `House ${names[d.nameId]?.text ?? "?"}`;
  const seat = h.settlements[d.seat];
  const name =
    seat === undefined ? undefined : names[settlementNameAt(h, seat.id, d.founded)]?.text;
  return name === undefined ? fallback : `the House of ${name}`;
}

/**
 * A religion's name: "the <name> faith" for one with a name of its own, "the old faith of the
 * <people>" for a folk faith, or `fallback`.
 */
export function faithName(world: World, id: number, fallback = "a faith"): string {
  const r = id < 0 ? undefined : world.society.history.religions[id];
  if (r === undefined) return fallback;
  const names = world.society.names;
  if (r.nameId >= 0) return `the ${names[r.nameId]?.text ?? "?"} faith`;
  const people = world.society.peoples[r.people];
  const name = people === undefined ? undefined : names[people.nameId]?.text;
  return name === undefined ? fallback : `the old faith of the ${name}`;
}

/** An epidemic by the year it broke out: "the great plague of 812", "the sickness of 640". */
export function epidemicName(world: World, id: number, fallback = "an epidemic"): string {
  const e = id < 0 ? undefined : world.society.history.epidemics[id];
  if (e === undefined) return fallback;
  return `${e.kind === "great" ? "the great plague" : "the sickness"} of ${e.began}`;
}

/** A landmark's name with its English kind: "the Temple of Ashavel", or `fallback`. */
export function landmarkName(world: World, id: number, fallback = "a landmark"): string {
  const l = id < 0 ? undefined : world.society.history.landmarks[id];
  const name =
    l?.kind === "statue"
      ? characterName(world, l.builderCharacter, "a ruler")
      : l === undefined
        ? undefined
        : world.society.names[l.nameId]?.text;
  return l === undefined || name === undefined
    ? fallback
    : `the ${LANDMARK_TITLE[l.kind]} of ${name}`;
}

/** A route by the markets at its ends, as they were called in `year`: "the sea route from A to B". */
export function routeName(world: World, id: number, year: number, fallback = "a route"): string {
  const h = world.society.history;
  const r = id < 0 ? undefined : h.routes[id];
  if (r === undefined) return fallback;
  const end = (s: number): string => textOf(world, settlementNameAt(h, s, year), `Settlement ${s}`);
  return `the ${r.mode} route from ${end(r.from)} to ${end(r.to)}`;
}

/** An innovation by its phrase: "the heavy plough". */
export function innovationName(id: number, fallback = "an innovation"): string {
  return INNOVATIONS[id]?.phrase ?? fallback;
}

/** Per history, each character's reigns, in the order they began. */
const reignsByRuler = new WeakMap<History, Map<number, Reign[]>>();

/** The reigns of `character`, in the order they began (none for someone who never reigned). */
export function reignsOf(history: History, character: number): readonly Reign[] {
  let all = reignsByRuler.get(history);
  if (all === undefined) {
    all = new Map();
    for (const r of history.reigns) {
      const list = all.get(r.ruler);
      if (list === undefined) all.set(r.ruler, [r]);
      else list.push(r);
    }
    for (const list of all.values()) list.sort((a, b) => a.start - b.start || a.id - b.id);
    reignsByRuler.set(history, all);
  }
  return all.get(character) ?? [];
}

/** A ruler's given name with the regnal number of `reign`: "Aldric II", or "Aldric" alone. */
function numberedName(society: Pick<Society, "names" | "history">, reign: Reign): string {
  const h = society.history;
  const given = society.names[h.characters.get(reign.ruler)?.nameId ?? -1]?.text ?? "?";
  const n = regnalNumber(society, reign);
  return n > 0 ? `${given} ${roman(n)}` : given;
}

/**
 * A ruler's given name with the regnal number of their reign on `realm` that was under way in
 * `year` (the last begun by then): "Aldric II", or "Aldric" alone. Someone who never reigned there
 * by then is named by their given name.
 */
export function rulerName(world: World, character: number, realm: number, year: number): string {
  const h = world.society.history;
  let reign: Reign | undefined;
  for (const r of reignsOf(h, character)) if (r.realm === realm && r.start <= year) reign = r;
  if (reign !== undefined) return numberedName(world.society, reign);
  return textOf(world, h.characters.get(character)?.nameId ?? -1, "a ruler");
}

/**
 * A character's name. A ruler: the given name, the regnal number of their first reign, and their
 * epithet ("Aldric II the Builder"). Anyone else: the given name and their house ("Mira of House
 * Velm"), or the given name alone.
 */
export function characterName(world: World, id: number, fallback = "a character"): string {
  const h = world.society.history;
  const c = id < 0 ? undefined : h.characters.get(id);
  if (c === undefined) return fallback;
  const first = reignsOf(h, id)[0];
  if (first !== undefined) {
    const by = epithet(h, id);
    const named = numberedName(world.society, first);
    return by === null ? named : `${named} ${by}`;
  }
  const given = textOf(world, c.nameId, fallback);
  return c.dynasty >= 0 ? `${given} of ${houseName(world, c.dynasty, "")}`.trim() : given;
}

/** A ruler's title by government and sex, indexed by `GovernmentForm`. */
const RULER_TITLES: readonly (readonly [string, string])[] = [
  ["Chief", "Chief"],
  ["King", "Queen"],
  ["Emperor", "Empress"],
  ["Lord", "Lady"],
  ["Khan", "Khan"],
  ["Warden", "Warden"],
  ["High Priest", "High Priestess"],
  ["Captain", "Captain"],
];

/**
 * The title of the ruler of `reign` as their realm stood in `year`, by its government and the
 * ruler's sex: "Chief", "King", "Empress", "Lady" (of a city-state), "Khan" (of a horde), "Warden"
 * (of a league), "High Priestess" (of a temple state), "Captain" (of a raiders' haven).
 */
export function throneTitle(history: History, reign: Reign, year: number): string {
  const [male, female] = RULER_TITLES[governmentAt(history, reign.realm, year)] ?? RULER_TITLES[0]!;
  return history.characters.get(reign.ruler)?.sex === "female" ? female : male;
}

function realmName(world: World, id: number, year: number, beforeEvent?: number): string {
  const realm = world.society.history.realms[id];
  if (realm === undefined) return `Realm ${id}`;
  const name = textOf(world, realm.nameId, `Realm ${id}`);
  const history = world.society.history;
  const form =
    beforeEvent === undefined
      ? governmentAt(history, id, year)
      : governmentBefore(history, id, beforeEvent);
  switch (form) {
    case 1:
      return `Kingdom of ${name}`;
    case 2:
      return `${name} Empire`;
    case 3:
      return `City of ${name}`;
    case 4:
      return `${name} Horde`;
    case 5:
      return `League of ${name}`;
    case 6:
      return `Holy City of ${name}`;
    case 7:
      return `Haven of ${name}`;
    default:
      return `Chiefdom of ${name}`;
  }
}

function languageName(world: World, id: number, year: number): string {
  const language = world.society.languages[id];
  if (language === undefined) return `Language ${id}`;
  const name = textOf(world, language.nameId, `Language ${id}`);
  // Old only once a daughter people speaks a daughter language.
  const old = world.society.languages.some(
    (d) =>
      d.parent === id &&
      world.society.peoples.some((p) => p.languageId === d.id && p.founded <= year),
  );
  return old ? `Old ${name}` : name;
}

function warName(world: World, id: number, year: number): string {
  const war = world.society.history.wars[id];
  if (war === undefined) return `War ${id}`;
  const a = realmName(world, war.attacker, year);
  const b = realmName(world, war.defender, year);
  const span =
    war.ended >= 0 && war.ended <= year ? `${war.started}-${war.ended}` : `from ${war.started}`;
  const kind = war.goalKind === "holy-war" ? "holy war" : "war";
  return `the ${kind} between the ${a} and the ${b} (${span})`;
}

/**
 * The words that name an entity as it was called in `year`. Realms follow their government at that
 * year ("Kingdom of X", "X Empire", "X Horde", "Chiefdom of X", "City of X"); a language is "Old X" once a
 * daughter language's people exists; a war is "the war between the A and the B (812-815)" ("the
 * holy war" for one of faith, and "from 812" until it has ended). Every name comes from the world's
 * name records. With `beforeEvent` a realm is named by the government it had just before that
 * event, not by the one it had at the end of `year`, which is how a sentence about an event names
 * it.
 */
export function displayName(
  world: World,
  ref: EntityRef,
  year: number,
  beforeEvent?: number,
): string {
  const s = world.society;
  const f = s.features;
  const feature = (names: Int32Array, kind: string): string => {
    const nameId = names[ref.id] ?? -1;
    return nameId >= 0 ? textOf(world, nameId, `an unnamed ${kind}`) : `an unnamed ${kind}`;
  };
  switch (ref.kind) {
    case "world":
      return "The known world";
    case "realm":
      return realmName(world, ref.id, year, beforeEvent);
    case "province":
      return textOf(world, f.province[ref.id] ?? -1, `Province ${ref.id}`);
    case "settlement":
      return textOf(world, settlementNameAt(s.history, ref.id, year), `Settlement ${ref.id}`);
    case "people":
      return textOf(world, s.peoples[ref.id]?.nameId ?? -1, `People ${ref.id}`);
    case "language":
      return languageName(world, ref.id, year);
    case "war":
      return warName(world, ref.id, year);
    case "event": {
      const e = s.history.events.get(ref.id);
      return e === undefined ? "an earlier event" : `the ${EVENT_LABELS[e.type]} in Year ${e.year}`;
    }
    case "landmass":
      return feature(f.landmass, "landmass");
    case "water":
      return feature(f.waterBody, "sea");
    case "lake":
      return feature(f.lake, "lake");
    case "river":
      return feature(f.river, "river");
    case "range":
      return feature(f.range, "mountain range");
    case "volcano":
      return feature(f.volcano, "volcano");
    case "character":
      return characterName(world, ref.id);
    case "dynasty":
      return houseName(world, ref.id);
    case "religion":
      return faithName(world, ref.id);
    case "landmark":
      return landmarkName(world, ref.id);
    case "route":
      return routeName(world, ref.id, year);
    case "epidemic":
      return epidemicName(world, ref.id);
    case "innovation":
      return innovationName(ref.id);
    case "book":
      return bookTitle(world, ref.id);
    case "treasure":
      return treasureName(world, ref.id);
    case "road":
      return `the ${roadName(world, ref.id)}`;
    case "good":
      return GOODS[ref.id] ?? "goods";
  }
}

/**
 * A war by what it was fought for: "the war for Dweled" (the first province of its goal, a claim,
 * a conquest or a revolt), "the war for the silver of Dweled", "the holy war for Dweled", "the war
 * for the throne" (a claim by blood) or "the war of independence". With no goal on record, its full name.
 */
export function warGoalName(world: World, war: War, year: number): string {
  if (war.goalKind === "succession") return "the war for the throne";
  if (war.goalKind === "independence") return "the war of independence";
  const first = war.goal[0];
  if (first === undefined) return displayName(world, { kind: "war", id: war.id }, year);
  const place = displayName(world, { kind: "province", id: first }, year);
  if (war.good >= 0) return `the war for the ${GOODS[war.good]!} of ${place}`;
  return `the ${war.goalKind === "holy-war" ? "holy war" : "war"} for ${place}`;
}

/**
 * The meaning of a name in the language it was coined in: `'white ford' in Old Tessic`, the
 * language written as `displayName` writes it in `year`.
 */
export function glossLine(world: World, nameId: number, year: number): string {
  const record = world.society.names[nameId];
  if (record === undefined) throw new RangeError(`glossLine: no name ${nameId}`);
  return `'${record.gloss}' in ${languageName(world, record.languageId, year)}`;
}
