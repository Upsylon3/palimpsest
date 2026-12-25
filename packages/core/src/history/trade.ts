import { createSpatialIndex } from "../geometry/spatial-index";
import { openSeaKm, shipFactor } from "./innovations";
import { Biome } from "../biomes/biomes";
import { cultureNow } from "../peoples/culture";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { isForest } from "../land/land";
import { IndexedMinHeap } from "../util/min-heap";
import type { WorldSize } from "../world/settings";
import type { World } from "../world/types";
import {
  FOODS,
  GOOD,
  GOODS,
  WEALTH,
  balance,
  economyYear,
  provinceNeed,
  provinceSupply,
  realmsAtWar,
  type EconomyYear,
  type Good,
} from "./economy";
import { pirateOf } from "./havens";
import { LEVY_SHARE } from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { TEMPLE_RULES, isTemple } from "./temples";
import { treatiesInForce } from "./treaties";
import { warSides, type Cause, type Route, type RouteMode } from "./types";

/** Trade is worked out every this many years; `Route.volume` has one entry per interval. */
export const TRADE_INTERVAL = 10;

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

/**
 * A market searches for a good only when it is short of at least this share of `ROUTE_MIN`;
 * smaller shortfalls are met from the markets it reaches anyway.
 */
export const SEARCH_SHARE = 0.01;
/** A province trades through the nearest market of its realm within this many provinces. */
export const MARKET_STEPS = 3;
/**
 * A route opens when it carries this many units a year and closes below `CLOSE_SHARE` of it.
 * Deep worlds scale standard's by the provinces' target area (`PROVINCE_TARGET_KM2`), since a
 * market's trade grows with the land it serves; tiny worlds, with 400 years and few towns, are set
 * by calibration (docs/CALIBRATION.md).
 */
export const ROUTE_MIN: Record<WorldSize, number> = {
  tiny: 5_000,
  standard: 35_000,
  deep: 26_250,
};
export const CLOSE_SHARE = 0.5;
/** Merchants wait out a war of fewer years than this before they give up a road across its front. */
export const WAR_YEARS = 3;
/** Only routes among the world's this many largest by volume have notable events. */
export const NOTABLE_ROUTES = 20;

/** Leg modes, as `TradeGraph.mode` stores them. */
export const MODE = { land: 0, river: 1, sea: 2 } as const;

/** A shortfall or surplus below this is nothing (floating-point dust). */
const EPS = 1e-6;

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

/**
 * The trade graph of a world, worked out once: a leg for each land border (a river leg when a
 * river cell of one province drains into a river cell of the other), one for each sea link at
 * most 400 km long, and the open-sea legs (`openSeaLegs`), longer than 400 km.
 */
export function tradeGraph(world: Pick<World, "geography" | "provinces">): TradeGraph {
  const cached = graphCache.get(world.provinces);
  if (cached !== undefined) return cached;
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
  legs.push(...openSeaLegs(world));
  const out = graphOf(n, legs, terrain);
  graphCache.set(world.provinces, out);
  return out;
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
      if (!touchesSea(world, c)) continue;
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

/** True when cell `c` has a sea neighbour (water below sea level). */
function touchesSea(world: Pick<World, "geography">, c: number): boolean {
  const g = world.geography;
  const m = g.mesh;
  for (let k = m.neighborStart[c]!; k < m.neighborStart[c + 1]!; k++) {
    const nb = m.neighborList[k]!;
    if (g.isLand[nb] !== 1 && g.elevation[nb]! < 0) return true;
  }
  return false;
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
}

/** The laws of trade now: owners, the realms whose people has seafaring of 0.3 or more, the wars on. */
export function lawsOf(ctx: SimContext): TradeLaws {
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
  return {
    owner: state.provinceOwner,
    sails: (realm) => realm >= 0 && sails[realm] === 1,
    atWar: (a, b) => wars.has(a * R + b),
    shipFactor: (realm) => shipFactor(known[realm] ?? 0),
    openSeaKm: (realm) => openSeaKm(known[realm] ?? 0),
  };
}

/**
 * The cost of leg `leg`: its km times 1.0 x the mean terrain factor of its two provinces over
 * land, 0.4 along a river, 0.5 by sea (only when the owner of either end sails, times the better
 * `shipFactor` of the sailing owners; an open-sea leg only within their `openSeaKm`); +20 % when it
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
  const mode = g.mode[leg]!;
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
  const cost = perKm * g.km[leg]!;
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
 * Dijkstra from `source` over legs costing `cost` (`legCosts`): calls `visit(p, cost)` for every
 * province reachable at a cost of at most `cutoff` (only those marked in `stops` when given), the
 * cheapest first (ties by the lower id), until `visit` returns false. Then `legsTo` gives the
 * path to any province reached.
 */
export function explore(
  g: TradeGraph,
  cost: Float64Array,
  source: number,
  cutoff: number,
  s: PathScratch,
  visit: (p: number, cost: number) => boolean,
  stops?: Uint8Array,
): void {
  for (const p of s.touched) {
    s.dist[p] = Infinity;
    s.prev[p] = -1;
    s.done[p] = 0;
  }
  s.touched.length = 0;
  s.heap.clear();
  s.dist[source] = 0;
  s.touched.push(source);
  s.heap.set(source, 0);
  while (s.heap.size > 0) {
    const p = s.heap.pop();
    const here = s.dist[p]!;
    s.done[p] = 1;
    if ((stops === undefined || stops[p] === 1) && !visit(p, here)) return;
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

/** The legs from the last `explore`'s source to `p`, in order (none for the source itself). */
export function legsTo(g: TradeGraph, s: PathScratch, p: number): number[] {
  const out: number[] = [];
  for (let leg = s.prev[p]!; leg >= 0; leg = s.prev[g.from[leg]!]!) out.push(leg);
  return out.reverse();
}

/** The provinces along `legs` from `start`. */
function provincesOf(g: TradeGraph, start: number, legs: readonly number[]): number[] {
  return [start, ...legs.map((leg) => g.to[leg]!)];
}

/** How goods mostly travel along `legs`: by sea with any sea leg, else along rivers when they make most of the km. */
export function modeOf(g: TradeGraph, legs: readonly number[]): RouteMode {
  let land = 0;
  let river = 0;
  for (const leg of legs) {
    const m = g.mode[leg]!;
    if (m === MODE.sea) return "sea";
    if (m === MODE.river) river += g.km[leg]!;
    else land += g.km[leg]!;
  }
  return river > 0 && river >= land ? "river" : "land";
}

/** A market: a standing town or city, with the balance of the provinces it serves. */
export interface Market {
  settlement: number;
  province: number;
  /** Per `GOODS` index, the surplus (positive) or shortfall (negative) of its provinces together. */
  net: Float64Array;
}

/**
 * The markets now, by ascending settlement id. Each owned province trades through the nearest
 * market of its realm within 3 provinces over land (cities before towns, then by id, at the same
 * distance); a market whose province another market already serves gets nothing and is left out.
 */
export function marketsOf(ctx: SimContext, year: EconomyYear): Market[] {
  const { state } = ctx;
  const pm = ctx.world.provinces;
  const h = ctx.society.history;
  const owner = state.provinceOwner;
  const towns: number[] = [];
  for (let s = 0; s < h.settlements.length; s++) {
    if (state.settlementAlive[s] === 1 && state.settlementRole[s]! >= 1) {
      if (owner[h.settlements[s]!.province]! >= 0) towns.push(s);
    }
  }
  towns.sort((a, b) => state.settlementRole[b]! - state.settlementRole[a]! || a - b);
  const P = owner.length;
  const marketOf = new Int32Array(P).fill(-1);
  const steps = new Uint8Array(P);
  const queue: number[] = [];
  const kept: number[] = [];
  for (const s of towns) {
    const p = h.settlements[s]!.province;
    if (marketOf[p]! >= 0) continue;
    marketOf[p] = kept.length;
    kept.push(s);
    queue.push(p);
  }
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!;
    if (steps[p]! >= MARKET_STEPS) continue;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      const q = pm.adjacency[i]!;
      if (marketOf[q]! >= 0 || owner[q] !== owner[p]) continue;
      marketOf[q] = marketOf[p]!;
      steps[q] = steps[p]! + 1;
      queue.push(q);
    }
  }
  const supply = kept.map(() => new Float64Array(GOODS.length));
  const need = kept.map(() => new Float64Array(GOODS.length));
  const s = new Float64Array(GOODS.length);
  const n = new Float64Array(GOODS.length);
  for (let p = 0; p < P; p++) {
    const m = marketOf[p]!;
    if (m < 0) continue;
    provinceSupply(ctx, p, s);
    provinceNeed(ctx, p, n, year);
    for (let g = 0; g < GOODS.length; g++) {
      supply[m]![g]! += s[g]!;
      need[m]![g]! += n[g]!;
    }
  }
  const markets = kept.map((settlement, m) => {
    const net = new Float64Array(GOODS.length);
    balance(supply[m]!, need[m]!, net);
    return { settlement, province: h.settlements[settlement]!.province, net };
  });
  return markets.sort((a, b) => a.settlement - b.settlement);
}

/** Per good wanted, the goods that meet it: food from grain, livestock and fish. */
const SOURCES: readonly (readonly number[])[] = GOODS.map((_, h) =>
  h === GOOD.grain ? FOODS : [h],
);

/** What one interval's trade carried between two markets by one mode. */
export interface Flow {
  /** The two markets, `from` < `to`. */
  from: number;
  to: number;
  mode: RouteMode;
  /** The provinces along the first path the trade took, from `from`'s to `to`'s. */
  provinces: number[];
  /** Units a year, per `GOODS` index, and in all. */
  goods: Float64Array;
  volume: number;
  /** The largest single delivery: who supplied which good (`good`) to whom, short of which (`wanted`: grain for food). */
  supplier: number;
  consumer: number;
  good: number;
  wanted: number;
  best: number;
}

/** The key of the route between markets `a` and `b` by `mode`. */
export function routeKey(a: number, b: number, mode: RouteMode): string {
  return `${Math.min(a, b)}:${Math.max(a, b)}:${mode}`;
}

/** The wants trade meets, by the good wanted: food (on the grain index), then each other good. */
const CLASSES: readonly number[] = GOODS.map((_, g) => g).filter(
  (g) => g === GOOD.grain || !FOODS.includes(g),
);

/**
 * One interval's trade between `markets`: for each want (food, met by grain, then livestock, then
 * fish; salt; ore; timber; stone; furs), the scarcer side searches, in settlement id order. When the
 * surpluses of a want add up to less than the shortfalls, each market with a surplus gives it to
 * the cheapest markets short of it (`explore` from its province, up to `cutoff`); otherwise each
 * market short of it takes from the cheapest markets with a surplus. Each delivery is
 * `min(surplus, shortfall)`. A search goes on while the searcher has more than `search` left to
 * give or take and some market not yet reached could take or give it; smaller amounts are dealt
 * on the way. The volumes add up per pair of markets and mode (`routeKey`). Markets in the same
 * province do not trade with each other. Merchants go first where they went before: the pairs of
 * `partners` (settlements, the oldest route first) deal with each other before anyone searches.
 */
export function allocate(
  g: TradeGraph,
  laws: TradeLaws,
  markets: readonly Market[],
  s: PathScratch,
  search = 0,
  cutoff: number = PATH.cutoff,
  partners: readonly (readonly [number, number])[] = [],
): Map<string, Flow> {
  const surplus = markets.map((m) => m.net.map((v) => (v > EPS ? v : 0)));
  const want = markets.map((m) => m.net.map((v) => (v < -EPS ? -v : 0)));
  /** Per good, the markets with a surplus of it; per want, the markets short of it. */
  const holders = new Int32Array(GOODS.length);
  const wanters = new Int32Array(GOODS.length);
  for (let i = 0; i < markets.length; i++) {
    for (let k = 0; k < GOODS.length; k++) {
      if (surplus[i]![k]! > EPS) holders[k]!++;
      if (want[i]![k]! > EPS) wanters[k]!++;
    }
  }
  /** Per province, the markets in it. */
  const at: (number[] | undefined)[] = new Array<number[] | undefined>(g.start.length - 1);
  const stops = new Uint8Array(g.start.length - 1);
  markets.forEach((m, i) => {
    (at[m.province] ??= []).push(i);
    stops[m.province] = 1;
  });
  const bySupplier = new Uint8Array(GOODS.length);
  for (const h of CLASSES) {
    let supply = 0;
    let demand = 0;
    for (let i = 0; i < markets.length; i++) {
      for (const k of SOURCES[h]!) supply += surplus[i]![k]!;
      demand += want[i]![h]!;
    }
    bySupplier[h] = supply < demand ? 1 : 0;
  }
  const flows = new Map<string, Flow>();
  const cost = legCosts(g, laws);

  /** `take` of good `k` from market `si` to market `ci`, short of `h`, along the path to `p`. */
  const deliver = (
    si: number,
    ci: number,
    h: number,
    k: number,
    take: number,
    source: number,
    p: number,
  ): void => {
    surplus[si]![k]! -= take;
    if (!(surplus[si]![k]! > EPS)) holders[k]!--;
    want[ci]![h]! -= take;
    if (!(want[ci]![h]! > EPS)) wanters[h]!--;
    const supplier = markets[si]!.settlement;
    const consumer = markets[ci]!.settlement;
    const legs = legsTo(g, s, p);
    const mode = modeOf(g, legs);
    const key = routeKey(supplier, consumer, mode);
    let flow = flows.get(key);
    if (flow === undefined) {
      const path = provincesOf(g, source, legs);
      const fromSource = markets[source === markets[si]!.province ? si : ci]!.settlement;
      if (fromSource !== Math.min(supplier, consumer)) path.reverse();
      flow = {
        from: Math.min(supplier, consumer),
        to: Math.max(supplier, consumer),
        mode,
        provinces: path,
        goods: new Float64Array(GOODS.length),
        volume: 0,
        supplier,
        consumer,
        good: k,
        wanted: h,
        best: 0,
      };
      flows.set(key, flow);
    }
    flow.goods[k]! += take;
    flow.volume += take;
    if (take > flow.best) {
      flow.best = take;
      flow.supplier = supplier;
      flow.consumer = consumer;
      flow.good = k;
      flow.wanted = h;
    }
  };

  const index = new Map(markets.map((m, i) => [m.settlement, i]));
  for (const [from, to] of partners) {
    const [a, b] = [index.get(from), index.get(to)];
    if (a === undefined || b === undefined) continue;
    const there = markets[b]!.province;
    explore(g, cost, markets[a]!.province, cutoff, s, (p) => {
      if (p !== there) return true;
      for (const [si, ci] of [
        [a, b],
        [b, a],
      ] as const) {
        for (const h of CLASSES) {
          for (const k of SOURCES[h]!) {
            const take = Math.min(surplus[si]![k]!, want[ci]![h]!);
            if (take > EPS) deliver(si, ci, h, k, take, markets[a]!.province, p);
          }
        }
      }
      return false;
    });
  }

  for (const side of [0, 1]) {
    const classes = CLASSES.filter((h) => bySupplier[h] === side);
    if (classes.length === 0) continue;
    markets.forEach((m, i) => {
      // How much the searcher has left to take (side 0) or give (side 1) for want `h`.
      const left = (h: number): number =>
        side === 0 ? want[i]![h]! : SOURCES[h]!.reduce((a, k) => a + surplus[i]![k]!, 0);
      const mine = classes.filter((h) => left(h) > search);
      if (mine.length === 0) return;
      // Per good (side 0) or want (side 1), the markets elsewhere not yet reached that hold it.
      const unseen = (side === 0 ? holders : wanters).slice();
      const tally = (j: number): void => {
        for (let k = 0; k < GOODS.length; k++) {
          if ((side === 0 ? surplus[j]![k]! : want[j]![k]!) > EPS) unseen[k]!--;
        }
      };
      for (const j of at[m.province] ?? []) tally(j);
      const more = (): boolean =>
        mine.some(
          (h) =>
            left(h) > search &&
            (side === 0 ? SOURCES[h]!.some((k) => unseen[k]! > 0) : unseen[h]! > 0),
        );
      let going = more();
      explore(
        g,
        cost,
        m.province,
        cutoff,
        s,
        (p) => {
          const here = at[p];
          if (here === undefined || p === m.province) return going;
          for (const j of here) {
            tally(j);
            const [si, ci] = side === 0 ? [j, i] : [i, j];
            for (const h of mine) {
              for (const k of SOURCES[h]!) {
                const take = Math.min(surplus[si]![k]!, want[ci]![h]!);
                if (take > EPS) deliver(si, ci, h, k, take, m.province, p);
              }
            }
          }
          going = more();
          return going;
        },
        stops,
      );
    });
  }
  return flows;
}

/** Which routes are open, by key, and which were among the largest at the last interval. */
export interface RouteBook {
  open: Map<string, number>;
  top: Set<number>;
}

/**
 * Records interval `year / TRADE_INTERVAL`'s `flows` on the routes: each open route takes its
 * flow's volume and closes below `CLOSE_SHARE` x `min`, unless its merchants wait (`waits`); each
 * flow of at least `min` with no open route opens one (its goods those it carried, the most
 * first). Returns the ids opened and closed, and refreshes `book.top`. `slots` is the length of a
 * new route's `volume`.
 */
export function settleRoutes(
  routes: Route[],
  book: RouteBook,
  flows: ReadonlyMap<string, Flow>,
  year: number,
  min: number,
  slots: number,
  waits: (route: Route) => boolean = () => false,
): { opened: number[]; closed: number[] } {
  const k = Math.floor(year / TRADE_INTERVAL);
  const closed: number[] = [];
  for (const [key, id] of book.open) {
    const v = flows.get(key)?.volume ?? 0;
    routes[id]!.volume[k] = v;
    if (v < CLOSE_SHARE * min && !waits(routes[id]!)) {
      routes[id]!.closed = year;
      book.open.delete(key);
      closed.push(id);
    }
  }
  const opened: number[] = [];
  for (const [key, f] of flows) {
    if (book.open.has(key) || f.volume < min) continue;
    const id = routes.length;
    const goods = GOODS.map((_, i) => i)
      .filter((i) => f.goods[i]! > EPS)
      .sort((a, b) => f.goods[b]! - f.goods[a]! || a - b)
      .map((i): Good => GOODS[i]!);
    const volume = new Float32Array(slots);
    volume[k] = f.volume;
    routes.push({
      id,
      from: f.from,
      to: f.to,
      mode: f.mode,
      provinces: f.provinces.slice(),
      goods,
      opened: year,
      closed: -1,
      volume,
    });
    book.open.set(key, id);
    opened.push(id);
  }
  const ranked = [...book.open.values()].sort(
    (a, b) => routes[b]!.volume[k]! - routes[a]!.volume[k]! || a - b,
  );
  const wasTop = book.top;
  book.top = new Set(ranked.slice(0, NOTABLE_ROUTES));
  for (const id of closed) if (wasTop.has(id)) book.top.add(id);
  return { opened, closed };
}

/** The owners now of a route's two ends, each once, skipping unowned ones. */
function endRealms(ctx: SimContext, r: Route): number[] {
  const h = ctx.society.history;
  const owner = ctx.state.provinceOwner;
  const out: number[] = [];
  for (const s of [r.from, r.to]) {
    const o = owner[h.settlements[s]!.province]!;
    if (o >= 0 && !out.includes(o)) out.push(o);
  }
  return out;
}

/** A condition about market `settlement`'s province: its realm and people now, and `value`. */
function marketCondition(
  ctx: SimContext,
  code: "surplus" | "need" | "trade-fell",
  settlement: number,
  value: number,
): Cause {
  const p = ctx.society.history.settlements[settlement]!.province;
  return {
    kind: "condition",
    code,
    province: p,
    realm: ctx.state.provinceOwner[p]!,
    people: ctx.state.provincePeople[p]!,
    value,
  };
}

/** The latest event of `type` naming settlement `s`, -1 for none. */
function latestAbout(ctx: SimContext, types: readonly string[], s: number): number {
  const events = ctx.log.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (types.includes(e.type) && e.settlements.includes(s)) return e.id;
  }
  return -1;
}

/** The `war-declared` event of war `war`, -1 for none. */
export function declarationOf(ctx: SimContext, war: number): number {
  const events = ctx.log.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type === "war-declared" && e.wars[0] === war) return e.id;
  }
  return -1;
}

/** Where the way of a route first crosses the border of two realms at war, -1 for nowhere. */
const frontAcross = (r: Route, { owner, atWar }: TradeLaws): number =>
  r.provinces.findIndex((p, i) => {
    if (i === 0) return false;
    const [a, b] = [owner[r.provinces[i - 1]!]!, owner[p]!];
    return a >= 0 && b >= 0 && a !== b && atWar(a, b);
  });

/**
 * The trade system, every year after the wars. Each year an open route closes when one of its
 * markets fell (abandoned, or no longer a town) or its path has crossed the border of two realms
 * at war for 3 years (`war-closed-route`), or a raiders' haven robs its ships (`piracy`, `havens.ts`); every 10 years the markets trade (`allocate`) and the routes
 * open and close by volume (`settleRoutes`, `ROUTE_MIN`), each a `route-opened` or `route-closed`
 * event (notable for the 20 largest). Then every realm earns 0.02 per person and 0.1 per unit of
 * route volume through its provinces, and spends 0.05 per levy in a year of war; its wealth never
 * falls below 0. Draws nothing at random.
 */
export function createTradeSystem(): HistorySystem {
  const book: RouteBook = { open: new Map(), top: new Set() };
  let scratch: PathScratch | undefined;

  const close = (ctx: SimContext, id: number, key: string, year: number, causes: Cause[]): void => {
    const h = ctx.society.history;
    const r = h.routes[id]!;
    r.closed = year;
    book.open.delete(key);
    ctx.state.routeActive[id] = 0;
    logRoute(ctx, r, year, "route-closed", causes, book.top.has(id));
  };

  return {
    name: "trade",
    every: 1,
    step(ctx, year) {
      const { state } = ctx;
      const h = ctx.society.history;
      const g = tradeGraph(ctx.world);
      const laws = lawsOf(ctx);

      // Routes cut this year: a market gone, or a war across the path.
      for (const [key, id] of [...book.open]) {
        const r = h.routes[id]!;
        const gone = [r.from, r.to].find(
          (s) => state.settlementAlive[s] !== 1 || state.settlementRole[s]! < 1,
        );
        if (gone !== undefined) {
          const event = latestAbout(ctx, ["settlement-abandoned", "settlement-declined"], gone);
          close(ctx, id, key, year, [
            event >= 0 ? { kind: "event", event } : marketCondition(ctx, "trade-fell", gone, 0),
          ]);
          continue;
        }
        const pirate = pirateOf(ctx, id);
        if (pirate >= 0) {
          const seat = h.settlements[state.realmCapital[pirate]!]!;
          close(ctx, id, key, year, [
            {
              kind: "condition",
              code: "piracy",
              province: seat.province,
              realm: pirate,
              people: h.realms[pirate]!.people,
              value: seat.id,
            },
          ]);
          continue;
        }
        const front = frontAcross(r, laws);
        if (front < 0) continue;
        const p = r.provinces[front]!;
        const [a, b] = [laws.owner[r.provinces[front - 1]!]!, laws.owner[p]!];
        const war = h.wars.find((w) => {
          if (state.warActive[w.id] !== 1) return false;
          const [x, y] = warSides(w);
          return (x.includes(a) && y.includes(b)) || (x.includes(b) && y.includes(a));
        })!;
        if (year - war.started < WAR_YEARS) continue;
        const declared = declarationOf(ctx, war.id);
        const causes: Cause[] = declared < 0 ? [] : [{ kind: "event", event: declared }];
        causes.push({
          kind: "condition",
          code: "war-closed-route",
          province: p,
          realm: b,
          people: state.provincePeople[p]!,
          value: war.id,
        });
        close(ctx, id, key, year, causes);
      }

      if (year % TRADE_INTERVAL === 0) {
        scratch ??= pathScratch(g);
        const econ = economyYear(ctx);
        const settings = ctx.world.settings;
        const min = ROUTE_MIN[settings.size];
        const partners = [...book.open.values()]
          .sort((a, b) => a - b)
          .map((id) => [h.routes[id]!.from, h.routes[id]!.to] as const);
        const markets = marketsOf(ctx, econ);
        const search = SEARCH_SHARE * min;
        const flows = allocate(g, laws, markets, scratch, search, PATH.cutoff, partners);
        const slots = Math.floor(settings.historyYears / TRADE_INTERVAL) + 1;
        const waits = (r: Route): boolean => frontAcross(r, laws) >= 0;
        const { opened, closed } = settleRoutes(h.routes, book, flows, year, min, slots, waits);
        const k = Math.floor(year / TRADE_INTERVAL);
        for (const id of closed) {
          const r = h.routes[id]!;
          const peak = Math.max(...r.volume.subarray(0, k));
          const share = peak > 0 ? Math.round((100 * r.volume[k]!) / peak) : 0;
          state.routeActive[id] = 0;
          logRoute(
            ctx,
            r,
            year,
            "route-closed",
            [marketCondition(ctx, "trade-fell", r.from, share)],
            book.top.has(id),
          );
        }
        for (const id of opened) {
          const r = h.routes[id]!;
          const f = flows.get(routeKey(r.from, r.to, r.mode))!;
          state.routeActive.push(1);
          logRoute(
            ctx,
            r,
            year,
            "route-opened",
            [
              marketCondition(ctx, "surplus", f.supplier, f.good),
              marketCondition(ctx, "need", f.consumer, f.wanted),
            ],
            book.top.has(id),
          );
        }
      }

      stepWealth(ctx, year, laws);
    },
  };
}

/** Logs a route's opening or closing at its `from` market. */
function logRoute(
  ctx: SimContext,
  r: Route,
  year: number,
  type: "route-opened" | "route-closed",
  causes: Cause[],
  notable: boolean,
): void {
  const s = ctx.society.history.settlements[r.from]!;
  ctx.log.add({
    year,
    type,
    province: s.province,
    cell: s.cell,
    realms: endRealms(ctx, r),
    peoples: [],
    settlements: [r.from, r.to],
    wars: [],
    provinces: r.provinces.slice(),
    causes,
    effects: [{ kind: "route-active", route: r.id, active: type === "route-opened" }],
    notable,
    subjects: [{ kind: "route", id: r.id }],
  });
}

/** Per run, each realm's income in the last year of wealth (`stepWealth`). */
const incomes = new WeakMap<object, Float64Array>();

/** Realm `r`'s income in the last year of wealth, 0 before any (or for a realm with none). */
export function incomeOf(state: object, r: number): number {
  return incomes.get(state)?.[r] ?? 0;
}

/**
 * One year of realm wealth: each living realm earns 0.02 per person and 0.1 per unit of the
 * volume of each open route through its provinces (its income), and spends 0.05 per levy when at
 * war (as a leader or an ally). A vassal pays 0.1 of its income to its overlord, and a tribute's
 * payer its share to the receiver.
 */
function stepWealth(ctx: SimContext, year: number, laws: TradeLaws): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const R = state.realmAlive.length;
  const pop = new Float64Array(R);
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const o = state.provinceOwner[p]!;
    if (o >= 0) pop[o]! += state.provincePopulation[p]!;
  }
  const through = new Float64Array(R);
  const k = Math.floor(year / TRADE_INTERVAL);
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k]!;
    const seen = new Set<number>();
    for (const p of r.provinces) {
      const o = laws.owner[p]!;
      if (o >= 0 && !seen.has(o)) {
        seen.add(o);
        through[o]! += v;
      }
    }
  }
  const atWar = realmsAtWar(ctx);
  const income = new Float64Array(R);
  const net = new Float64Array(R);
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1) continue;
    income[r] = WEALTH.perPerson * pop[r]! + WEALTH.perVolume * through[r]!;
    net[r] = income[r]!;
    if (atWar[r] === 1) net[r]! -= WEALTH.perLevyAtWar * LEVY_SHARE * pop[r]!;
  }
  // Pilgrims bring a temple state a share of what every other land of its faith pays.
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1 || !isTemple(ctx, r)) continue;
    let faithful = 0;
    state.provinceReligion.forEach((f, p) => {
      if (f === state.realmReligion[r] && state.provinceOwner[p] !== r)
        faithful += state.provincePopulation[p]!;
    });
    const gifts = TEMPLE_RULES.pilgrims * WEALTH.perPerson * faithful;
    income[r]! += gifts;
    net[r]! += gifts;
  }
  incomes.set(state, income);
  const pay = (from: number, to: number, share: number): void => {
    if (state.realmAlive[from] !== 1 || state.realmAlive[to] !== 1) return;
    const amount = share * income[from]!;
    net[from]! -= amount;
    net[to]! += amount;
  };
  for (let r = 0; r < R; r++) {
    const o = state.realmOverlord[r] ?? -1;
    if (o >= 0) pay(r, o, WEALTH.vassalDues);
  }
  for (const t of treatiesInForce(ctx, "tribute")) pay(t.parties[0], t.parties[1], t.tribute);
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1) continue;
    state.realmWealth[r] = Math.max(0, state.realmWealth[r]! + net[r]!);
  }
}
