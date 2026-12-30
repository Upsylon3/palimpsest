import {
  GOODS,
  cargoAt,
  craftOpen,
  displayName,
  legsIn,
  roadCourse,
  sourceOpen,
  type EntityRef,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { lifeOf } from "../../ui/pages/facts/index.js";
import { placeOf } from "../../ui/pages/place-of.js";
import { rangeAxes } from "../labels/candidates.js";
import { realmSitesOf } from "../labels/sites.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import { treasureWay, type RouteLine } from "../overlay/routes.js";

/** What lights up on the map for one thing named in text, in one year. Every place is in km. */
export interface Highlight {
  ref: EntityRef;
  /**
   * Province outlines: the chain ids, and the same border joined into closed loops (x,y in km)
   * that run with the inside on their left, for the wash. Ink 1 is a war's second side.
   */
  outlines: Array<{ chains: Int32Array; loops: Float32Array[]; ink: 0 | 1; dashed: boolean }>;
  /** A small ring marks a place where a treasure lay once. */
  rings: Array<{ x: number; y: number; dashed: boolean; small?: boolean }>;
  /** A war's battle sites. */
  crosses: Array<{ x: number; y: number }>;
  /** Route ids, drawn bold. */
  routes: number[];
  /**
   * The way of a treasure from place to place, the latest last and in the most ink (a share of
   * it), each with an arrow half way; dashed where nobody saw it go.
   */
  ways: Array<{ line: RouteLine; ink: number; dashed: boolean; arrow: Arrow | null }>;
  name: { text: string; x: number; y: number } | null;
  /** minX, minY, maxX, maxY of everything above, or null when nothing lights up. */
  bounds: readonly [number, number, number, number] | null;
}

/** A point and the direction there, of length 1, x and y in km. */
export interface Arrow {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

type Scene = Pick<OverlayScene, "chains" | "chainsOfProvince">;

/**
 * The chains with exactly one side in `provinces`: the outline of the set. A coast chain (one side
 * water) counts when its province is in the set. Ascending chain ids.
 */
export function outlineChains(scene: Scene, provinces: Iterable<number>): Int32Array {
  const rows = scene.chainsOfProvince;
  const inSet = new Uint8Array(rows.start.length - 1);
  const list: number[] = [];
  for (const p of provinces) {
    if (p < 0 || p >= inSet.length || inSet[p] === 1) continue;
    inSet[p] = 1;
    list.push(p);
  }
  const side = (p: number): number => (p >= 0 ? inSet[p]! : 0);
  const out: number[] = [];
  for (const p of list) {
    for (let i = rows.start[p]!; i < rows.start[p + 1]!; i++) {
      const c = rows.items[i]!;
      const { a, b } = scene.chains[c]!;
      // A chain between two provinces of the set is inside it; one with a single side in it is
      // reached only from that side, so it is listed once.
      if (side(a) !== side(b)) out.push(c);
    }
  }
  return Int32Array.from(out).sort();
}

/**
 * The outline `chains` of `provinces` joined into closed loops, each chain turned so the set is on
 * its left: filled with the non-zero rule they cover the set, holes and all. Chains meet at
 * junctions whose point every chain there shares exactly, so their ends match.
 */
export function outlineLoops(
  scene: Pick<OverlayScene, "chains">,
  chains: Int32Array,
  provinces: Iterable<number>,
): Float32Array[] {
  const inSet = new Set(provinces);
  const pieces = [...chains].map((c) => {
    const { a, points } = scene.chains[c]!;
    if (inSet.has(a)) return points;
    // The set is on the right: walk the chain backwards.
    const back = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 2) {
      back[points.length - 2 - i] = points[i]!;
      back[points.length - 1 - i] = points[i + 1]!;
    }
    return back;
  });
  const key = (pts: Float32Array, i: number): string => `${pts[i]},${pts[i + 1]}`;
  const startsAt = new Map<string, number[]>();
  pieces.forEach((pts, i) => {
    const k = key(pts, 0);
    const list = startsAt.get(k);
    if (list === undefined) startsAt.set(k, [i]);
    else list.push(i);
  });
  const used = new Uint8Array(pieces.length);
  const loops: Float32Array[] = [];
  for (let first = 0; first < pieces.length; first++) {
    if (used[first] === 1) continue;
    used[first] = 1;
    const out: number[] = [...pieces[first]!];
    const start = key(pieces[first]!, 0);
    let end = key(pieces[first]!, pieces[first]!.length - 2);
    while (end !== start) {
      const next = startsAt.get(end)?.find((i) => used[i] === 0);
      if (next === undefined) break;
      used[next] = 1;
      const pts = pieces[next]!;
      for (let i = 2; i < pts.length; i++) out.push(pts[i]!);
      end = key(pts, pts.length - 2);
    }
    loops.push(Float32Array.from(out));
  }
  return loops;
}

/** The year a thing is drawn as of, and whether it is dashed (it does not exist in `year`). */
function asOf(world: FlatWorld, ref: EntityRef, year: number): { year: number; dashed: boolean } {
  const life = lifeOf(world, ref, year);
  const last = world.society.history.years;
  const clamp = (y: number): number => Math.min(last, Math.max(0, y));
  if (life.phase === "unborn") return { year: clamp(life.from), dashed: true };
  // Its last year is the one before it ended: in the year it ends, it is already gone.
  if (life.phase === "ended")
    return { year: clamp(Math.max(life.from, life.at - 1)), dashed: true };
  return { year: clamp(year), dashed: false };
}

const provincesWhere = (state: YearState, test: (p: number) => boolean): number[] => {
  const out: number[] = [];
  for (let p = 0; p < state.provinceOwner.length; p++) if (test(p)) out.push(p);
  return out;
};

/** The realms a character (or, with `house`, a house's members) rules in `year`. */
function realmsHeld(world: FlatWorld, year: number, who: number, house: boolean): Set<number> {
  const out = new Set<number>();
  for (const r of world.society.history.reigns) {
    if ((house ? r.dynasty : r.ruler) !== who) continue;
    if (r.start <= year && (r.end < 0 || r.end > year)) out.add(r.realm);
  }
  return out;
}

const battleCache = new WeakMap<FlatWorld, Map<number, number[]>>();

/** The battle events of each war, by war id. */
function battlesOf(world: FlatWorld, war: number): number[] {
  let byWar = battleCache.get(world);
  if (byWar === undefined) {
    byWar = new Map();
    for (const e of world.society.history.events.of("battle")) {
      for (const w of e.wars) {
        const list = byWar.get(w);
        if (list === undefined) byWar.set(w, [e.id]);
        else list.push(e.id);
      }
    }
    battleCache.set(world, byWar);
  }
  return byWar.get(war) ?? [];
}

/** Where a thing's name goes: its usual label site when it has one that does not move. */
function nameSite(
  world: FlatWorld,
  scene: OverlayScene,
  ref: EntityRef,
  state: YearState,
): { x: number; y: number } | null {
  const s = scene.labelSites;
  const mesh = world.geography.mesh;
  switch (ref.kind) {
    case "realm": {
      const at = realmSitesOf(world, s, state).sites;
      if ((at.cell[ref.id] ?? -1) >= 0) return { x: at.chordX[ref.id]!, y: at.chordY[ref.id]! };
      break;
    }
    case "province":
      if ((s.province.cell[ref.id] ?? -1) >= 0) {
        return { x: s.province.chordX[ref.id]!, y: s.province.chordY[ref.id]! };
      }
      break;
    case "landmass":
      if ((s.landmass.cell[ref.id] ?? -1) >= 0) {
        return { x: s.landmass.chordX[ref.id]!, y: s.landmass.chordY[ref.id]! };
      }
      break;
    case "lake": {
      const cell = s.lake.cell[ref.id] ?? -1;
      if (cell >= 0) return { x: mesh.x[cell]!, y: mesh.y[cell]! };
      break;
    }
    case "water": {
      const i = s.seaBody.indexOf(ref.id);
      if (i >= 0) return { x: s.seaChordX[i]!, y: s.seaChordY[i]! };
      break;
    }
    case "range": {
      const axis = rangeAxes(world)[ref.id];
      if (axis !== undefined) return { x: axis.x, y: axis.y };
      break;
    }
    case "war": {
      // A war is named over the land it is fought for.
      const goal = world.society.history.wars[ref.id]?.goal[0];
      if (goal !== undefined) return placeOf(world, scene, { kind: "province", id: goal }, state);
      break;
    }
    default:
      break;
  }
  return placeOf(world, scene, ref, state);
}

/** Natural features: their name at the label site, with a ring. */
const FEATURES: ReadonlySet<EntityRef["kind"]> = new Set([
  "landmass",
  "water",
  "lake",
  "river",
  "range",
  "volcano",
]);

/** `highlightOf` without the cache: what the test hook times. */
export function computeHighlight(
  world: FlatWorld,
  scene: OverlayScene,
  states: (year: number) => YearState,
  ref: EntityRef,
  viewed: number,
): Highlight {
  const h = world.society.history;
  const { year, dashed } = asOf(world, ref, viewed);
  const state = states(year);
  const lit: Highlight = {
    ref,
    outlines: [],
    rings: [],
    crosses: [],
    routes: [],
    ways: [],
    name: null,
    bounds: null,
  };
  const outline = (provinces: number[], ink: 0 | 1 = 0): void => {
    const chains = outlineChains(scene, provinces);
    lit.outlines.push({ chains, loops: outlineLoops(scene, chains, provinces), ink, dashed });
  };
  const ownedBy = (realms: ReadonlySet<number>): number[] =>
    provincesWhere(state, (p) => realms.has(state.provinceOwner[p]!));
  const ring = (at: { x: number; y: number } | null, ringDashed = dashed): void => {
    if (at !== null) lit.rings.push({ x: at.x, y: at.y, dashed: ringDashed });
  };
  const site = nameSite(world, scene, ref, state);

  switch (ref.kind) {
    case "realm":
      outline(ownedBy(new Set([ref.id])));
      break;
    case "province":
      outline([ref.id]);
      break;
    case "landmark": {
      const line = scene.routes.canals.get(ref.id)?.line;
      if (line === undefined) ring(site);
      else lit.ways.push({ line, ink: 1, dashed, arrow: null });
      break;
    }
    case "settlement":
    case "epidemic":
    case "innovation":
      ring(site);
      break;
    case "route":
      if (scene.routes.lines[ref.id] !== undefined) lit.routes.push(ref.id);
      break;
    case "good": {
      // The lands that give it, the towns that make it and every route that takes it along.
      const good = GOODS[ref.id]!;
      const lands = h.sources.filter((x) => x.good === good && sourceOpen(x, year));
      if (lands.length > 0) outline([...new Set(lands.flatMap((x) => x.provinces))]);
      for (const c of h.crafts)
        if (c.good === good && craftOpen(c, year))
          ring(placeOf(world, scene, { kind: "settlement", id: c.settlement }, state));
      for (const r of h.routes)
        if (state.routeActive[r.id] === 1 && cargoAt(r, year).includes(good))
          if (scene.routes.lines[r.id] !== undefined) lit.routes.push(r.id);
      break;
    }
    case "road": {
      // Every route on it in the year, and its two ends.
      const road = h.roads[ref.id];
      if (road === undefined) break;
      const course = roadCourse(road, year);
      for (const r of legsIn(h, course.stops, Math.max(year, course.year)))
        if (scene.routes.lines[r.id] !== undefined) lit.routes.push(r.id);
      for (const id of [course.stops[0]!, course.stops.at(-1)!])
        ring(placeOf(world, scene, { kind: "settlement", id }, state));
      break;
    }
    case "book":
      // Every place that has a copy.
      for (const c of h.books[ref.id]?.copies ?? [])
        if (c.from <= year && (c.until < 0 || c.until > year))
          ring(placeOf(world, scene, { kind: "settlement", id: c.settlement }, state));
      if (lit.rings.length === 0) ring(site);
      break;
    case "treasure": {
      // Where it lies in the year or was last seen, and the way it came.
      const { stays } = h.treasures[ref.id]!;
      const past = stays.filter((s) => s.from <= year);
      const here = past.at(-1)?.settlement ?? -1;
      for (const id of new Set(past.map((s) => s.settlement)))
        if (id !== here) {
          const at = placeOf(world, scene, { kind: "settlement", id }, state);
          if (at !== null) lit.rings.push({ x: at.x, y: at.y, dashed: false, small: true });
        }
      ring(site, dashed || (past.at(-1)?.until ?? -1) >= 0);
      const way = treasureWay(world, scene.spotXY, ref.id);
      past.forEach((s, i) => {
        const line = way[i];
        if (line === null || line === undefined) return;
        const unseen = stays[i - 1]!.until < s.from;
        const ink = 0.55 + (0.45 * (i + 1)) / past.length;
        lit.ways.push({ line, ink, dashed: unseen, arrow: halfWay(line) });
      });
      break;
    }
    case "character":
    case "dynasty": {
      const held = realmsHeld(world, year, ref.id, ref.kind === "dynasty");
      if (held.size > 0) outline(ownedBy(held));
      else ring(site);
      break;
    }
    case "war": {
      const w = h.wars[ref.id];
      if (w === undefined) break;
      outline(ownedBy(new Set([w.attacker, ...w.attackerAllies])), 0);
      outline(ownedBy(new Set([w.defender, ...w.defenderAllies])), 1);
      for (const id of battlesOf(world, ref.id)) {
        const at = placeOf(world, scene, { kind: "event", id }, state);
        if (at !== null) lit.crosses.push(at);
      }
      break;
    }
    case "religion":
      outline(provincesWhere(state, (p) => state.provinceReligion[p] === ref.id));
      break;
    case "people":
      outline(provincesWhere(state, (p) => state.provincePeople[p] === ref.id));
      break;
    case "language": {
      const speakers = new Set(
        world.society.peoples.filter((p) => p.languageId === ref.id).map((p) => p.id),
      );
      outline(provincesWhere(state, (p) => speakers.has(state.provincePeople[p]!)));
      break;
    }
    case "event": {
      const e = h.events.get(ref.id);
      if (e === undefined) break;
      // An event later than the viewed year has not happened yet.
      const later = e.year > viewed;
      ring(placeOf(world, scene, ref, state), later);
      for (const s of e.settlements) {
        if (h.settlements[s]?.cell !== e.cell) {
          ring(placeOf(world, scene, { kind: "settlement", id: s }, state), later);
        }
      }
      break;
    }
    default:
      if (FEATURES.has(ref.kind)) ring(site);
      break;
  }
  if (ref.kind !== "world" && site !== null) {
    lit.name = { text: displayName(world, ref, year), x: site.x, y: site.y };
  }
  lit.bounds = boundsOf(scene, lit);
  return lit;
}

/** The middle of the longest piece of a way, and where the way leads there. */
function halfWay({ roads, ships }: RouteLine): Arrow | null {
  let best: Arrow | null = null;
  let most = 0;
  for (const piece of [...roads, ...ships]) {
    const steps: number[] = [];
    let length = 0;
    for (let i = 2; i < piece.length; i += 2) {
      length += Math.hypot(piece[i]! - piece[i - 2]!, piece[i + 1]! - piece[i - 1]!);
      steps.push(length);
    }
    if (length <= most) continue;
    most = length;
    const k = steps.findIndex((s) => s >= length / 2);
    const [ax, ay, bx, by] = piece.subarray(2 * k, 2 * k + 4) as unknown as number[];
    const step = Math.hypot(bx! - ax!, by! - ay!) || 1;
    const share = (length / 2 - (steps[k - 1] ?? 0)) / step;
    const [dx, dy] = [(bx! - ax!) / step, (by! - ay!) / step];
    best = { x: ax! + dx * share * step, y: ay! + dy * share * step, dx, dy };
  }
  return best;
}

function boundsOf(scene: OverlayScene, lit: Highlight): Highlight["bounds"] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (ax: number, ay: number, bx: number, by: number): void => {
    if (ax < x0) x0 = ax;
    if (ay < y0) y0 = ay;
    if (bx > x1) x1 = bx;
    if (by > y1) y1 = by;
  };
  for (const o of lit.outlines) {
    for (const c of o.chains) {
      const b = scene.chainBounds;
      add(b[4 * c]!, b[4 * c + 1]!, b[4 * c + 2]!, b[4 * c + 3]!);
    }
  }
  for (const p of [...lit.rings, ...lit.crosses]) add(p.x, p.y, p.x, p.y);
  for (const { bounds: b } of [
    ...lit.routes.map((r) => scene.routes.lines[r]!),
    ...lit.ways.map((w) => w.line),
  ]) {
    if (Number.isFinite(b[0]!)) add(b[0]!, b[1]!, b[2]!, b[3]!);
  }
  if (lit.name !== null) add(lit.name.x, lit.name.y, lit.name.x, lit.name.y);
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** How many highlights are kept: a pointer sweeping a page meets a few dozen names. */
export const HIGHLIGHTS_KEPT = 64;

const kept = new WeakMap<OverlayScene, Map<string, Highlight>>();

/**
 * What lights up for `ref` as of `year` (see the table in the design, §5.1). A thing that does not
 * exist in `year` is drawn dashed as of its first year (not yet) or its last (no longer). The
 * HIGHLIGHTS_KEPT latest results are kept per scene.
 */
export function highlightOf(
  world: FlatWorld,
  scene: OverlayScene,
  states: (year: number) => YearState,
  ref: EntityRef,
  year: number,
): Highlight {
  let cache = kept.get(scene);
  if (cache === undefined) kept.set(scene, (cache = new Map()));
  const key = `${ref.kind}:${ref.id}:${year}`;
  const known = cache.get(key);
  if (known !== undefined) {
    cache.delete(key);
    cache.set(key, known);
    return known;
  }
  const lit = computeHighlight(world, scene, states, ref, year);
  cache.set(key, lit);
  if (cache.size > HIGHLIGHTS_KEPT) cache.delete(cache.keys().next().value!);
  return lit;
}
