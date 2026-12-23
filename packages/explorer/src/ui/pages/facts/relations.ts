import {
  RELATION,
  relationOf,
  type DriverCode,
  type World,
  type YearState,
} from "@palimpsest/core";
import { andList } from "./common.js";

/** A relation's score in a word: friendly from 2, cordial from 0.5, wary above -0.5, else hostile. */
export function relationWord(score: number): string {
  if (score >= 2) return "friendly";
  if (score >= 0.5) return "cordial";
  if (score > -0.5) return "wary";
  return "hostile";
}

/** A driver of a relation in plain words. */
function driverWords(code: DriverCode, value: number): string {
  switch (code) {
    case "border":
      return "a shared border";
    case "claim":
      return "disputed provinces";
    case "trade":
      return "trade";
    case "marriage": {
      const n = Math.round(value / RELATION.marriage);
      return n > 1 ? `${n} royal marriages` : "a royal marriage";
    }
    case "grievance":
      return "a lost war";
    case "personality":
      return value > 0 ? "well-matched rulers" : "rival rulers";
    case "overlord":
      return "overlordship";
    case "religion":
      return value > 0
        ? "the same faith"
        : value <= RELATION.zealousFaith
          ? "a faith that seeks converts"
          : "different faiths";
  }
}

/** One realm a realm deals with in a year: how they stand and why, and what binds them. */
export interface RealmRelation {
  realm: number;
  score: number;
  word: string;
  /** Its drivers, as `relationOf` gives them, each with its plain words. */
  drivers: { code: DriverCode; value: number; words: string }[];
  /** "ally", "overlord", "vassal", "neighbour". */
  ties: string[];
}

/**
 * Why two realms stand as they do, as running text: the drivers that pull the way the relation
 * leans first, then the others after "though" ("a shared border and a lost war, though the same
 * faith").
 */
export function relationReasons(r: RealmRelation): string {
  const warm = r.score >= 0.5;
  const along = r.drivers.filter((d) => d.value > 0 === warm).map((d) => d.words);
  const against = r.drivers.filter((d) => d.value > 0 !== warm).map((d) => d.words);
  if (along.length === 0) return andList(against);
  return against.length === 0 ? andList(along) : `${andList(along)}, though ${andList(against)}`;
}

/**
 * The realms a living realm deals with in `s`'s year, the friendliest first: its neighbours (a
 * land border), allies, overlord and vassals, each with its score from `relationOf` in a word and
 * its drivers in plain words.
 */
export function relationsOf(world: World, s: YearState, id: number): RealmRelation[] {
  const h = world.society.history;
  const pm = world.provinces;
  if (s.realmAlive[id] !== 1) return [];
  const ties = new Map<number, string[]>();
  const tie = (r: number, word: string) => {
    if (r === id || r < 0 || s.realmAlive[r] !== 1) return;
    const list = ties.get(r) ?? [];
    if (!list.includes(word)) list.push(word);
    ties.set(r, list);
  };
  for (let p = 0; p < s.provinceOwner.length; p++) {
    if (s.provinceOwner[p] !== id) continue;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      tie(s.provinceOwner[pm.adjacency[i]!]!, "neighbour");
    }
  }
  for (const t of h.treaties) {
    if (t.kind !== "alliance" || s.treatyActive[t.id] !== 1) continue;
    if (t.parties[0] === id) tie(t.parties[1], "ally");
    if (t.parties[1] === id) tie(t.parties[0], "ally");
  }
  tie(s.realmOverlord[id] ?? -1, "overlord");
  for (let r = 0; r < s.realmOverlord.length; r++) if (s.realmOverlord[r] === id) tie(r, "vassal");
  return [...ties]
    .map(([realm, words]) => {
      const relation = relationOf(world, h, s, id, realm);
      return {
        realm,
        score: relation.score,
        word: relationWord(relation.score),
        drivers: relation.drivers.map((d) => ({ ...d, words: driverWords(d.code, d.value) })),
        ties: words,
      };
    })
    .sort((a, b) => b.score - a.score || a.realm - b.realm);
}
