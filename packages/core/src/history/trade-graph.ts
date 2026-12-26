import { Biome } from "../biomes/biomes";
import { createSpatialIndex } from "../geometry/spatial-index";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { isForest, touchesSea } from "../land/land";
import { cultureNow } from "../peoples/culture";
import { IndexedMinHeap } from "../util/min-heap";
import type { World } from "../world/types";
import type { Reckoning } from "./economy";
import { openSeaKm, shipFactor } from "./innovations";
import { LANDMARK_STATE, warSides } from "./types";

/** Path costs, per km (`legCost`). */
export const PATH = {
  /** Over land, times the mean terrain factor of the two provinces. */
  land: 1.0,
  /** Terrain factors per cell: hills from 500 m, mountains from 1500 m or alpine... */
  hills: 1.5,
  hillsFrom: 500,
  mountains: 4,
  mountainsFrom: 1500,
  /** ...times forest, or marsh and desert. */
  forest: 1.4,
  rough: 2,
  /** Along a river that runs from one province into the other. */
  river: 0.4,
  /** By sea between coastal provinces at most `seaKm` apart, when either owner's people sails. */
  sea: 0.5,
  seaKm: 400,
  seafaring: 0.3,
  /** Loading a ship and unloading it again, for each stretch by sea. */
  harbour: 60,
  /**
   * Open-sea legs: between ports at most `openKm` apart in a straight line over water, each
   * province keeping its `openLegs` nearest; usable within `openSeaKm` of a sailing owner's
   * innovations (the compass, the astrolabe).
   */
  openKm: 3000,
  openLegs: 6,
  /** Crossing into another realm's land (or out of it). */
  border: 1.2,
  /** No market trades with one farther than this. */
  cutoff: 3000,
} as const;

/** Leg modes, as `TradeGraph.mode` stores them. */
export const MODE = { land: 0, river: 1, sea: 2 } as const;

/** The province graph trade runs on: legs out of each province, as CSR arrays. */
export interface TradeGraph {
  /** The legs out of province `p` are `start[p] .. start[p + 1]`, by ascending `to` then mode. */
  start: Int32Array;
  from: Int32Array;
  to: Int32Array;
  /** km between the two provinces' centroids, or of the sea route for a sea leg. */
  km: Float32Array;
  /** A `MODE` value. */
  mode: Uint8Array;
  /** Per province, the mean terrain factor of its cells for land legs. */
  terrain: Float32Array;
}

export interface Leg {
  from: number;
  to: number;
  km: number;
  mode: number;
}

/** The graph of `n` provinces with each of `legs` taken both ways. */
export function graphOf(n: number, legs: readonly Leg[], terrain: Float32Array): TradeGraph {
  const all: Leg[] = [];
  for (const l of legs) all.push(l, { from: l.to, to: l.from, km: l.km, mode: l.mode });
  all.sort((a, b) => a.from - b.from || a.to - b.to || a.mode - b.mode);
  const g: TradeGraph = {
    start: new Int32Array(n + 1),
    from: new Int32Array(all.length),
    to: new Int32Array(all.length),
    km: new Float32Array(all.length),
    mode: new Uint8Array(all.length),
    terrain,
  };
  all.forEach((l, i) => {
    g.start[l.from + 1]!++;
    g.from[i] = l.from;
    g.to[i] = l.to;
    g.km[i] = l.km;
    g.mode[i] = l.mode;
  });
  for (let p = 0; p < n; p++) g.start[p + 1]! += g.start[p]!;
  return g;
}

/** How hard a cell is to cross over land: hills or mountains, times forest, or marsh and desert. */
function cellTerrain(world: Pick<World, "geography">, c: number): number {
  const g = world.geography;
  const elevation = g.elevation[c]!;
  const biome = g.biome[c]!;
  let f =
    biome === Biome.Alpine || elevation >= PATH.mountainsFrom
      ? PATH.mountains
      : elevation >= PATH.hillsFrom
        ? PATH.hills
        : 1;
  if (isForest(biome)) f *= PATH.forest;
  else if (biome === Biome.Wetland || biome === Biome.Desert) f *= PATH.rough;
  return f;
}

const graphCache = new WeakMap<object, TradeGraph>();
const countryCache = new WeakMap<object, TradeGraph>();

/**
 * The trade graph of a world, worked out once: the legs of `countryGraph` and the open-sea legs
 * (`openSeaLegs`), longer than 400 km.
 */
export function tradeGraph(world: Pick<World, "geography" | "provinces">): TradeGraph {
  const cached = graphCache.get(world.provinces);
  if (cached !== undefined) return cached;
  const { legs, terrain } = countryLegs(world);
  legs.push(...openSeaLegs(world));
  const out = graphOf(terrain.length, legs, terrain);
  graphCache.set(world.provinces, out);
  return out;
}

/** The trade graph without the open sea, for the ways of a land to its market: quick to make. */
export function countryGraph(world: Pick<World, "geography" | "provinces">): TradeGraph {
  let graph = countryCache.get(world.provinces);
  if (graph === undefined) {
    const { legs, terrain } = countryLegs(world);
    graph = graphOf(terrain.length, legs, terrain);
    countryCache.set(world.provinces, graph);
  }
  return graph;
}

/**
 * A leg for each land border (a river leg when a river cell of one province drains into a river
 * cell of the other) and one for each sea link at most 400 km long; with them, the mean terrain
 * factor of every province.
 */
function countryLegs(world: Pick<World, "geography" | "provinces">): {
  legs: Leg[];
  terrain: Float32Array;
} {
  const pm = world.provinces;
  const g = world.geography;
  const n = pm.provinces.length;
  const cx = new Float64Array(n);
  const cy = new Float64Array(n);
  const terrain = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const cells = pm.provinces[p]!.cells;
    let t = 0;
    for (const c of cells) {
      cx[p]! += g.mesh.x[c]!;
      cy[p]! += g.mesh.y[c]!;
      t += cellTerrain(world, c);
    }
    const k = Math.max(1, cells.length);
    cx[p]! /= k;
    cy[p]! /= k;
    terrain[p] = cells.length > 0 ? t / k : 1;
  }
  const rivers = new Set<number>();
  const { discharge, downhill } = g.hydrology;
  for (let c = 0; c < pm.provinceOf.length; c++) {
    const a = pm.provinceOf[c]!;
    const d = downhill[c]!;
    if (a < 0 || d < 0 || discharge[c]! < RIVER_MIN_DISCHARGE) continue;
    const b = pm.provinceOf[d]!;
    if (b < 0 || b === a || discharge[d]! < RIVER_MIN_DISCHARGE) continue;
    rivers.add(Math.min(a, b) * n + Math.max(a, b));
  }
  const legs: Leg[] = [];
  for (let p = 0; p < n; p++) {
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      const q = pm.adjacency[i]!;
      if (q <= p) continue;
      const dx = cx[q]! - cx[p]!;
      const dy = cy[q]! - cy[p]!;
      const mode = rivers.has(p * n + q) ? MODE.river : MODE.land;
      legs.push({ from: p, to: q, km: Math.sqrt(dx * dx + dy * dy), mode });
    }
    for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) {
      const q = pm.seaLinks[i]!;
      if (q > p && pm.seaKm[i]! <= PATH.seaKm) {
        legs.push({ from: p, to: q, km: pm.seaKm[i]!, mode: MODE.sea });
      }
    }
  }
  return { legs, terrain };
}

/** The ports of a world, and the straight ways over water between them. */
export interface SeaPorts {
  /** Per province, its port: the cell of it on the sea nearest its centroid, -1 for none. */
  port: Int32Array;
  /** The straight line between the ports of two provinces, km. */
  km(a: number, b: number): number;
  /** Whether that line runs over water (checked one cell spacing at a time, past the first and last). */
  clear(a: number, b: number): boolean;
}

const portCache = new WeakMap<object, SeaPorts>();

/** The ports of a world (`SeaPorts`), found once per province map. */
export function seaPorts(world: Pick<World, "geography" | "provinces">): SeaPorts {
  const known = portCache.get(world.provinces);
  if (known !== undefined) return known;
  const pm = world.provinces;
  const g = world.geography;
  const m = g.mesh;
  const n = pm.provinces.length;
  const step = Math.sqrt((m.width * m.height) / Math.max(1, m.cellCount));
  const index = createSpatialIndex(m.x, m.y, m.width, m.height, step);
  const port = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) {
    const cells = pm.provinces[p]!.cells;
    if (!pm.provinces[p]!.coastal || cells.length === 0) continue;
    let cx = 0;
    let cy = 0;
    for (const c of cells) {
      cx += m.x[c]!;
      cy += m.y[c]!;
    }
    cx /= cells.length;
    cy /= cells.length;
    let best = Infinity;
    for (const c of cells) {
      if (!touchesSea(g, c)) continue;
      const dx = m.x[c]! - cx;
      const dy = m.y[c]! - cy;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        port[p] = c;
      }
    }
  }
  const between = (a: number, b: number): number => {
    const dx = m.x[port[b]!]! - m.x[port[a]!]!;
    const dy = m.y[port[b]!]! - m.y[port[a]!]!;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const overWater = new Map<number, boolean>();
  const clear = (a: number, b: number): boolean => {
    const key = Math.min(a, b) * n + Math.max(a, b);
    const known = overWater.get(key);
    if (known !== undefined) return known;
    const km = between(a, b);
    const ax = m.x[port[a]!]!;
    const ay = m.y[port[a]!]!;
    const bx = m.x[port[b]!]!;
    const by = m.y[port[b]!]!;
    let ok = true;
    for (let t = step * 1.5; t < km - step * 1.5; t += step) {
      const c = index.nearest(ax + ((bx - ax) * t) / km, ay + ((by - ay) * t) / km);
      if (c < 0 || g.isLand[c] === 1) {
        ok = false;
        break;
      }
    }
    overWater.set(key, ok);
    return ok;
  };
  const out: SeaPorts = { port, km: between, clear };
  portCache.set(world.provinces, out);
  return out;
}

/**
 * The open-sea legs of a world. Two ports (`seaPorts`) more than `seaKm` and at most `openKm` apart
 * are joined when the way between them runs over water, unless the two provinces share a border or
 * a sea link; each province keeps its `openLegs` nearest such legs, and a leg kept by either end
 * stays. Its km is the straight line.
 */
export function openSeaLegs(world: Pick<World, "geography" | "provinces">): Leg[] {
  const pm = world.provinces;
  const n = pm.provinces.length;
  const { port, km: between, clear } = seaPorts(world);
  const linked = new Set<number>();
  for (let p = 0; p < n; p++) {
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      linked.add(p * n + pm.adjacency[i]!);
    }
    for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) {
      linked.add(p * n + pm.seaLinks[i]!);
    }
  }
  const ports = [...port.keys()].filter((p) => port[p]! >= 0);
  const kept = new Map<number, Leg>();
  for (const a of ports) {
    const near: { b: number; km: number }[] = [];
    for (const b of ports) {
      if (b === a || linked.has(a * n + b)) continue;
      const km = between(a, b);
      if (km > PATH.seaKm && km <= PATH.openKm) near.push({ b, km });
    }
    near.sort((x, y) => x.km - y.km || x.b - y.b);
    let count = 0;
    for (const { b, km } of near) {
      if (count >= PATH.openLegs) break;
      if (!clear(a, b)) continue;
      count++;
      const key = Math.min(a, b) * n + Math.max(a, b);
      if (!kept.has(key)) {
        kept.set(key, { from: Math.min(a, b), to: Math.max(a, b), km, mode: MODE.sea });
      }
    }
  }
  return [...kept.entries()].sort((x, y) => x[0] - y[0]).map(([, leg]) => leg);
}

/** What a path's cost depends on besides the land: who owns it, who sails, who is at war. */
export interface TradeLaws {
  /** Per province, its realm, -1 for none. */
  owner: ArrayLike<number>;
  /** Whether the people of realm `realm` sails (never for -1). */
  sails(realm: number): boolean;
  atWar(a: number, b: number): boolean;
  /** The realm's sea cost factor from its ships (`shipFactor`), 1 when not given. */
  shipFactor?(realm: number): number;
  /** How far the realm's ships cross the open sea (`openSeaKm`), 0 when not given. */
  openSeaKm?(realm: number): number;
  /** Whether boats go by a canal from one province to its neighbour, never when not given. */
  hasCanal?(a: number, b: number): boolean;
}

/** How a leg is travelled: as the land has it, or by the canal that was dug there (`MODE`). */
export const legMode = (g: TradeGraph, laws: TradeLaws, leg: number): number =>
  g.mode[leg] === MODE.land && laws.hasCanal?.(g.from[leg]!, g.to[leg]!) === true
    ? MODE.river
    : g.mode[leg]!;

/**
 * The laws of trade now: owners, the realms whose people has seafaring of 0.3 or more, the wars on,
 * the canals that stand.
 */
export function lawsOf(ctx: Pick<Reckoning, "world" | "society" | "state">): TradeLaws {
  const { state } = ctx;
  const h = ctx.society.history;
  const R = state.realmAlive.length;
  const wars = new Set<number>();
  for (const w of h.wars) {
    if (state.warActive[w.id] !== 1) continue;
    const [attackers, defenders] = warSides(w);
    for (const a of attackers) for (const d of defenders) wars.add(a * R + d).add(d * R + a);
  }
  const sails = new Uint8Array(R);
  for (let r = 0; r < R; r++) {
    sails[r] = cultureNow(ctx, h.realms[r]!.people).seafaring >= PATH.seafaring ? 1 : 0;
  }
  const known = state.realmInnovations;
  const { provinceOf } = ctx.world.provinces;
  const canals = new Set<number>();
  for (const { id, course } of h.landmarks) {
    if (course.length === 0 || state.landmarkState[id] !== LANDMARK_STATE.standing) continue;
    const [a, b] = [provinceOf[course[0]!]!, provinceOf[course.at(-1)!]!];
    canals.add(a * provinceOf.length + b).add(b * provinceOf.length + a);
  }
  return {
    owner: state.provinceOwner,
    sails: (realm) => realm >= 0 && sails[realm] === 1,
    atWar: (a, b) => wars.has(a * R + b),
    shipFactor: (realm) => shipFactor(known[realm] ?? 0),
    openSeaKm: (realm) => openSeaKm(known[realm] ?? 0),
    hasCanal: (a, b) => canals.has(a * provinceOf.length + b),
  };
}

/**
 * The cost of leg `leg`: its km times 1.0 x the mean terrain factor of its two provinces over
 * land, 0.4 along a river or a canal, 0.5 by sea (only when the owner of either end sails, times the better
 * `shipFactor` of the sailing owners, and 60 for the harbours; an open-sea leg only within their
 * `openSeaKm`); +20 % when it
 * crosses a realm's border; impassable (Infinity) between two realms at war, or by sea with no
 * sailors.
 */
export function legCost(g: TradeGraph, laws: TradeLaws, leg: number): number {
  const a = g.from[leg]!;
  const b = g.to[leg]!;
  const oa = laws.owner[a]!;
  const ob = laws.owner[b]!;
  const border = oa !== ob;
  if (border && oa >= 0 && ob >= 0 && laws.atWar(oa, ob)) return Infinity;
  const mode = legMode(g, laws, leg);
  let perKm: number;
  if (mode === MODE.sea) {
    // The ships of a sailing owner of either end: the better of the two.
    const sa = laws.sails(oa);
    const sb = laws.sails(ob);
    if (!sa && !sb) return Infinity;
    if (g.km[leg]! > PATH.seaKm) {
      const reach = Math.max(
        sa ? (laws.openSeaKm?.(oa) ?? 0) : 0,
        sb ? (laws.openSeaKm?.(ob) ?? 0) : 0,
      );
      if (g.km[leg]! > reach) return Infinity;
    }
    perKm =
      PATH.sea *
      Math.min(sa ? (laws.shipFactor?.(oa) ?? 1) : 1, sb ? (laws.shipFactor?.(ob) ?? 1) : 1);
  } else if (mode === MODE.river) perKm = PATH.river;
  else perKm = (PATH.land * (g.terrain[a]! + g.terrain[b]!)) / 2;
  const cost = perKm * g.km[leg]! + (mode === MODE.sea ? PATH.harbour : 0);
  return border ? cost * PATH.border : cost;
}

/** The cost of every leg of `g` under `laws` (`legCost`), for the searches of one interval. */
export function legCosts(g: TradeGraph, laws: TradeLaws): Float64Array {
  const out = new Float64Array(g.to.length);
  for (let leg = 0; leg < out.length; leg++) out[leg] = legCost(g, laws, leg);
  return out;
}

/** Work arrays for `explore`, reused from one search to the next. */
export interface PathScratch {
  dist: Float64Array;
  /** The leg each province was reached by, -1 for the source or one not reached. */
  prev: Int32Array;
  done: Uint8Array;
  touched: number[];
  heap: IndexedMinHeap;
}

export function pathScratch(g: TradeGraph): PathScratch {
  const n = g.start.length - 1;
  return {
    dist: new Float64Array(n).fill(Infinity),
    prev: new Int32Array(n).fill(-1),
    done: new Uint8Array(n),
    touched: [],
    heap: new IndexedMinHeap(n),
  };
}

/**
 * Dijkstra from `source` (or several) over legs costing `cost` (`legCosts`): calls `visit(p, cost)`
 * for every province reachable at a cost of at most `cutoff`, the cheapest first (ties by the lower
 * id), until `visit` returns false. Then `s.prev` leads back from any province reached.
 */
export function explore(
  g: TradeGraph,
  cost: Float64Array,
  source: number | readonly number[],
  cutoff: number,
  s: PathScratch,
  visit: (p: number, cost: number) => boolean,
): void {
  for (const p of s.touched) {
    s.dist[p] = Infinity;
    s.prev[p] = -1;
    s.done[p] = 0;
  }
  s.touched.length = 0;
  s.heap.clear();
  for (const p of typeof source === "number" ? [source] : source) {
    s.dist[p] = 0;
    s.touched.push(p);
    s.heap.set(p, 0);
  }
  while (s.heap.size > 0) {
    const p = s.heap.pop();
    const here = s.dist[p]!;
    s.done[p] = 1;
    if (!visit(p, here)) return;
    for (let leg = g.start[p]!; leg < g.start[p + 1]!; leg++) {
      const q = g.to[leg]!;
      if (s.done[q] === 1) continue;
      const c = here + cost[leg]!;
      if (!(c <= cutoff) || c >= s.dist[q]!) continue;
      if (s.dist[q] === Infinity) s.touched.push(q);
      s.dist[q] = c;
      s.prev[q] = leg;
      s.heap.set(q, c);
    }
  }
}
