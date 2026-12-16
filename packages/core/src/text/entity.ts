import type { EventType, GovernmentForm, History } from "../history/types";
import type { World } from "../world/types";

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
  | "river";

export interface EntityRef {
  kind: EntityKind;
  id: number;
}

/** A piece of a sentence: plain text, or text that names an entity and can be linked to it. */
export type SentencePart = string | { ref: EntityRef; text: string };

/** What each event type is called when another event or a cause points at it. */
export const EVENT_LABELS: Record<EventType, string> = {
  "people-founded": "founding of a people",
  "province-settled": "settling of a province",
  "settlement-founded": "founding of a settlement",
  "settlement-grew": "growth of a settlement",
  "settlement-declined": "decline of a settlement",
  "settlement-abandoned": "abandoning of a settlement",
  famine: "famine",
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
  "alliance-formed": "forming of an alliance",
  "alliance-ended": "end of an alliance",
  "vassal-sworn": "swearing of fealty",
  "vassal-freed": "freeing of a vassal",
  "treaty-signed": "signing of a tribute",
  "treaty-ended": "end of a tribute",
  "religion-founded": "founding of a religion",
  "religion-schism": "schism",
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
};

/** The government forms as nouns, indexed by `GovernmentForm`. */
export const FORM_NOUNS: readonly string[] = ["chiefdom", "kingdom", "empire", "city-state"];

type Timeline = { year: number; event: number; form: GovernmentForm }[];

/**
 * Per history, the government of each realm over time, read once from the effects of its events.
 * It assumes a finished history: `displayName` is never called while the log is still growing.
 */
const governments = new WeakMap<History, Map<number, Timeline>>();

function timelines(history: History): Map<number, Timeline> {
  let all = governments.get(history);
  if (all === undefined) {
    all = new Map();
    for (const e of history.events) {
      for (const effect of e.effects) {
        if (effect.kind !== "government") continue;
        const line = all.get(effect.realm);
        const entry = { year: e.year, event: e.id, form: effect.form };
        if (line === undefined) all.set(effect.realm, [entry]);
        else line.push(entry);
      }
    }
    governments.set(history, all);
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

function textOf(world: World, nameId: number, fallback: string): string {
  return nameId >= 0 ? (world.society.names[nameId]?.text ?? fallback) : fallback;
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
  return `the war between the ${a} and the ${b} (${span})`;
}

/**
 * The words that name an entity as it was called in `year`. Realms follow their government at
 * that year ("Kingdom of X", "X Empire", "Chiefdom of X", "City of X"); a language is "Old X"
 * once a daughter language's people exists; a war is "the war between the A and the B (812-815)" (with
 * "from 812" until it has ended). Every name comes from the world's name records. With
 * `beforeEvent` a realm is named by the government it had just before that event, not by the one
 * it had at the end of `year`, which is how a sentence about an event names it.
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
      const e = s.history.events[ref.id];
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
  }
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
