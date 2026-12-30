import {
  GOODS,
  cargoAt,
  craftOpen,
  legsIn,
  roadCourse,
  sourceOpen,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { lifeOf } from "../../ui/pages/facts/index.js";

/** What lights up for one thing named in text, in one year, whether a map shows it or a globe. */
export interface LitThings {
  /** The year it is drawn as of: the one in view, or the nearest in which there is such a thing. */
  year: number;
  state: YearState;
  /** Whether the year in view has no such thing. */
  dashed: boolean;
  /** Lands, by their provinces. Ink 1 is a war's second side. */
  lands: { provinces: number[]; ink: 0 | 1 }[];
  /** What has a ring round it. A small one marks a place where a treasure lay once. */
  rings: { of: EntityRef; dashed: boolean; small: boolean }[];
  /** The battles of a war, as their events. */
  battles: number[];
  /** Routes, drawn bold. */
  routes: number[];
  /**
   * The ways of a treasure up to the year, by the stay that each led to, the latest last and in
   * the most ink (a share of it); dashed where nobody saw it go.
   */
  moves: { stay: number; from: number; to: number; ink: number; dashed: boolean }[];
}

/** The year a thing is drawn as of, and whether it is dashed (it does not exist in `year`). */
function asOf(world: World, ref: EntityRef, year: number): { year: number; dashed: boolean } {
  const life = lifeOf(world, ref, year);
  const last = world.society.history.years;
  const clamp = (y: number): number => Math.min(last, Math.max(0, y));
  if (life.phase === "unborn") return { year: clamp(life.from), dashed: true };
  // Its last year is the one before it ended: in the year it ends, it is already gone.
  if (life.phase === "ended")
    return { year: clamp(Math.max(life.from, life.at - 1)), dashed: true };
  return { year: clamp(year), dashed: false };
}

/** The realms a character (or, with `house`, a house's members) rules in `year`. */
function realmsHeld(world: World, year: number, who: number, house: boolean): Set<number> {
  const out = new Set<number>();
  for (const r of world.society.history.reigns) {
    if ((house ? r.dynasty : r.ruler) !== who) continue;
    if (r.start <= year && (r.end < 0 || r.end > year)) out.add(r.realm);
  }
  return out;
}

/** By the wars, which the sheets of a planet share with it. */
const battlesKnown = new WeakMap<World["society"]["history"]["wars"], Map<number, number[]>>();

/** The battle events of a war. */
function battlesOf(world: World, war: number): number[] {
  const { wars, events } = world.society.history;
  let byWar = battlesKnown.get(wars);
  if (byWar === undefined) {
    byWar = new Map();
    for (const e of events.of("battle")) {
      for (const w of e.wars) {
        const list = byWar.get(w);
        if (list === undefined) byWar.set(w, [e.id]);
        else list.push(e.id);
      }
    }
    battlesKnown.set(wars, byWar);
  }
  return byWar.get(war) ?? [];
}

/** What has no land and no way of its own has a ring where it is. */
const RINGED: ReadonlySet<EntityRef["kind"]> = new Set([
  "settlement",
  "landmark",
  "epidemic",
  "innovation",
  "landmass",
  "water",
  "lake",
  "river",
  "range",
  "volcano",
]);

/**
 * What lights up for `ref` as of `viewed`. A thing that does not exist in that year is drawn dashed
 * as of its first year (not yet) or its last (no longer).
 */
export function thingsLit(
  world: World,
  states: (year: number) => YearState,
  ref: EntityRef,
  viewed: number,
): LitThings {
  const h = world.society.history;
  const { year, dashed } = asOf(world, ref, viewed);
  const state = states(year);
  const lit: LitThings = {
    ...{ year, state, dashed },
    ...{ lands: [], rings: [], battles: [], routes: [], moves: [] },
  };
  const landWhere = (test: (p: number) => boolean, ink: 0 | 1 = 0): void => {
    const provinces: number[] = [];
    for (let p = 0; p < state.provinceOwner.length; p++) if (test(p)) provinces.push(p);
    lit.lands.push({ provinces, ink });
  };
  const landOf = (realms: readonly number[], ink?: 0 | 1): void =>
    landWhere((p) => realms.includes(state.provinceOwner[p]!), ink);
  const ring = (of: EntityRef, ringDashed = dashed, small = false): void => {
    lit.rings.push({ of, dashed: ringDashed, small });
  };
  const town = (id: number): EntityRef => ({ kind: "settlement", id });

  switch (ref.kind) {
    case "realm":
      landOf([ref.id]);
      break;
    case "province":
      lit.lands.push({ provinces: [ref.id], ink: 0 });
      break;
    case "route":
      lit.routes.push(ref.id);
      break;
    case "good": {
      // The lands that give it, the towns that make it and every route that takes it along.
      const good = GOODS[ref.id]!;
      const sources = h.sources.filter((x) => x.good === good && sourceOpen(x, year));
      if (sources.length > 0)
        lit.lands.push({ provinces: [...new Set(sources.flatMap((x) => x.provinces))], ink: 0 });
      for (const c of h.crafts) if (c.good === good && craftOpen(c, year)) ring(town(c.settlement));
      for (const r of h.routes)
        if (state.routeActive[r.id] === 1 && cargoAt(r, year).includes(good)) lit.routes.push(r.id);
      break;
    }
    case "road": {
      // Every route on it in the year, and its two ends.
      const road = h.roads[ref.id];
      if (road === undefined) break;
      const { stops, ...course } = roadCourse(road, year);
      lit.routes = legsIn(h, stops, Math.max(year, course.year)).map((r) => r.id);
      ring(town(stops[0]!));
      ring(town(stops.at(-1)!));
      break;
    }
    case "book":
      // Every place that has a copy.
      for (const c of h.books[ref.id]?.copies ?? [])
        if (c.from <= year && (c.until < 0 || c.until > year)) ring(town(c.settlement));
      if (lit.rings.length === 0) ring(ref);
      break;
    case "treasure": {
      // Where it lies in the year or was last seen, and the way it came.
      const { stays } = h.treasures[ref.id]!;
      const past = stays.filter((s) => s.from <= year);
      const here = past.at(-1)?.settlement ?? -1;
      for (const id of new Set(past.map((s) => s.settlement)))
        if (id !== here) ring(town(id), false, true);
      ring(ref, dashed || (past.at(-1)?.until ?? -1) >= 0);
      past.forEach((s, stay) => {
        const before = stays[stay - 1];
        if (before === undefined || before.settlement === s.settlement) return;
        lit.moves.push({
          ...{ stay, from: before.settlement, to: s.settlement },
          ink: 0.55 + (0.45 * (stay + 1)) / past.length,
          dashed: before.until < s.from,
        });
      });
      break;
    }
    case "character":
    case "dynasty": {
      const held = realmsHeld(world, year, ref.id, ref.kind === "dynasty");
      if (held.size > 0) landOf([...held]);
      else ring(ref);
      break;
    }
    case "war": {
      const w = h.wars[ref.id];
      if (w === undefined) break;
      landOf([w.attacker, ...w.attackerAllies], 0);
      landOf([w.defender, ...w.defenderAllies], 1);
      lit.battles = battlesOf(world, ref.id);
      break;
    }
    case "religion":
      landWhere((p) => state.provinceReligion[p] === ref.id);
      break;
    case "people":
      landWhere((p) => state.provincePeople[p] === ref.id);
      break;
    case "language": {
      const { peoples } = world.society;
      landWhere((p) => peoples[state.provincePeople[p]!]?.languageId === ref.id);
      break;
    }
    case "event": {
      const e = h.events.get(ref.id);
      if (e === undefined) break;
      // An event later than the viewed year has not happened yet.
      const later = e.year > viewed;
      ring(ref, later);
      for (const s of e.settlements) if (h.settlements[s]?.cell !== e.cell) ring(town(s), later);
      break;
    }
    default:
      if (RINGED.has(ref.kind)) ring(ref);
      break;
  }
  return lit;
}
