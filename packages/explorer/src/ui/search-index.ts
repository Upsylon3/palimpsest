import {
  displayName,
  foldName,
  stateAt,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { INDEX_KINDS, type WorldIndex } from "../worker/index-build.js";
import { lifeOf } from "./pages/facts.js";
import { provinceNameAt } from "./map-info.js";

/** A hit of the search: the entity, its name at the viewed year and what kind of thing it is then. */
export interface SearchHit {
  ref: EntityRef;
  text: string;
  /** "city", "kingdom", "river" and so on, as the entity stood in the viewed year. */
  kindLabel: string;
}

/** The most hits `search` returns unless told otherwise. */
export const SEARCH_LIMIT = 12;

const ROLE_LABELS = ["village", "town", "city"] as const;

/** Where each kind comes in a match class when it is not a realm, a settlement or a people. */
const REST_ORDER = [
  "language",
  "province",
  "landmass",
  "water",
  "lake",
  "river",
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
  /** 0 for a prefix match, 1 for a substring match. */
  match: number;
  /** 0 for something that exists in the viewed year, 1 for what has ended by then, 2 for what is not founded yet. */
  phase: number;
  group: number;
  /** Population for a settlement, to order by; 0 otherwise. */
  population: number;
  text: string;
}

/**
 * The form of government a realm's display name says: "Kingdom of X", "X Empire", "City of X" (a
 * city-state) and "Chiefdom of X". Reading the form from the very text the hit and the page title
 * show means the label always agrees with them, also for a realm not founded yet.
 */
function formOfRealmName(text: string): string {
  if (text.startsWith("Kingdom of ")) return "kingdom";
  if (text.endsWith(" Empire")) return "empire";
  if (text.startsWith("City of ")) return "city-state";
  return "chiefdom";
}

/** The kind of an entity as it stands in `state`'s year; `text` is its display name that year. */
function kindLabelOf(
  world: World,
  ref: EntityRef,
  state: YearState,
  standing: boolean,
  text: string,
): string {
  const g = world.geography;
  switch (ref.kind) {
    case "realm":
      return formOfRealmName(text);
    case "settlement":
      return standing && state.settlementAlive[ref.id] === 1
        ? (ROLE_LABELS[state.settlementRole[ref.id]!] ?? "village")
        : "settlement";
    case "landmass":
      return g.landmasses[ref.id]?.kind === "continent" ? "continent" : "island";
    case "water":
      return "sea";
    default:
      return ref.kind;
  }
}

/** Orders candidates: prefix first, then what exists, then by group, population, name and id. */
function byRank(a: Candidate, b: Candidate): number {
  return (
    a.match - b.match ||
    a.phase - b.phase ||
    a.group - b.group ||
    b.population - a.population ||
    (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) ||
    a.ref.id - b.ref.id
  );
}

/**
 * The names that match `query` in the year `year`, best first, at most `limit`. Matching folds case
 * and diacritics and looks for the query anywhere in a name's own text (the name record, so
 * "Velmar" is found by "elm" though the realm is shown as "Kingdom of Velmar"); a name that starts
 * with the query ranks before one that only holds it. Within each of those classes what exists in
 * the viewed year comes first, then what has ended by then (its page says so), then what is not
 * founded yet (ditto), and in each of these realms, settlements (the most populous first), peoples and the rest, then by name and id. Text
 * and kind are those of the viewed year, and a province or a feature is offered only once its
 * name is coined. Blank queries find nothing. It reads the index's name list, never the world's
 * entities, apart from the few hits it names.
 */
export function search(
  index: WorldIndex,
  world: World,
  query: string,
  year: number,
  limit: number = SEARCH_LIMIT,
): SearchHit[] {
  const q = foldName(query.trim());
  if (q === "" || limit <= 0) return [];
  const names = index.names;
  const candidates: Candidate[] = [];
  let state: YearState | null = null;
  const stateNow = (): YearState => (state ??= stateAt(world.society.history, year));
  for (let i = 0; i < names.folded.length; i++) {
    const holder = names.id[i]!;
    if (holder < 0) continue;
    const at = names.folded[i]!.indexOf(q);
    if (at < 0) continue;
    const kind = INDEX_KINDS[names.kind[i]!];
    if (kind === undefined) continue;
    const ref: EntityRef = { kind, id: holder };
    let text: string;
    if (kind === "province") {
      const named = provinceNameAt(world, holder, year);
      if (named === null) continue;
      text = named;
    } else {
      // A feature is named when a people names it: not before its record's year.
      if (kind === "landmass" || kind === "water" || kind === "lake" || kind === "river") {
        const coined = world.society.names[i]?.coinedYear ?? 0;
        if (coined > year) continue;
      }
      text = displayName(world, ref, year);
    }
    const phase = lifeOf(world, ref, year).phase;
    candidates.push({
      ref,
      match: at === 0 ? 0 : 1,
      phase: phase === "unborn" ? 2 : phase === "ended" ? 1 : 0,
      group: groupOf(kind),
      population:
        kind === "settlement" && phase === "alive"
          ? (stateNow().settlementPopulation[holder] ?? 0)
          : 0,
      text,
    });
  }
  candidates.sort(byRank);
  return candidates.slice(0, limit).map((c) => ({
    ref: c.ref,
    text: c.text,
    kindLabel: kindLabelOf(world, c.ref, stateNow(), c.phase === 0, c.text),
  }));
}
