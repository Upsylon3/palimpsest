import type { WorldSize } from "../world/settings";
import { journeysOf } from "./asks";
import {
  FOODS,
  balance,
  economyYear,
  provinceNeed,
  provinceSupply,
  type EconomyYear,
  type Reckoning,
} from "./economy";
import { GOOD, GOODS, GOOD_DEFS } from "./goods";
import type { SimContext } from "./simulate";
import {
  MODE,
  explore,
  graphOf,
  legCosts,
  legMode,
  pathScratch,
  type PathScratch,
  type TradeGraph,
  type TradeLaws,
} from "./trade-graph";
import type { RouteMode } from "./types";

/** Great markets, the land each serves and the ways between them (docs/CALIBRATION.md). */
export const MARKET_RULES = {
  /** Great markets keep at least so many km from each other. */
  apart: { tiny: 220, standard: 240, deep: 220 } satisfies Record<WorldSize, number>,
  /** One stays a great market until a town nearer than that has so many times its people. */
  outgrown: 3.5,
  /** Merchants go where the court is: a capital counts for so many times its people. */
  capital: 1.5,
  /** So does a holy city that the faithful of so many provinces have to go to once in their life. */
  holyCity: 1.5,
  believers: 10,
  /** The dearest way (`legCost`) by which a land still brings its goods to market. */
  country: 600,
  /** The dearest way between two neighbouring markets. */
  between: 3000,
  /** Merchants keep to the ways they know: that of an open route counts for this share of its cost. */
  known: 0.65,
  /** At this cost of the way, a market gets half as much of what is dear as one next door. */
  half: 1500,
} as const;

/** A shortfall, a surplus or a way below this is nothing (floating-point dust). */
const EPS = 1e-6;
const G = GOODS.length;

/** A great market, with what the land it serves has left over and lacks. */
export interface Market {
  settlement: number;
  province: number;
  /** Per `GOODS` index, the surplus (positive) or shortfall (negative) of its lands together. */
  net: Float64Array;
}

/** The way between two neighbouring markets, by their places in the list of markets. */
export interface Way {
  from: number;
  to: number;
  mode: RouteMode;
  cost: number;
  /** The leg of the province graph on which the lands of the two markets meet. */
  leg: number;
}

/** The markets of a year and the ways between them. */
export interface Network {
  markets: readonly Market[];
  ways: readonly Way[];
  /** Per province, the market it trades through (its place in the list), -1 for none. */
  marketOf: Int32Array;
  /** The provinces along a way, from the first market's to the second's. */
  pathOf(way: Way): number[];
}

/**
 * The great markets now, by ascending settlement id: towns and cities at least 240 km apart in a
 * standard world, the largest first (a capital counts for half as many people again). One of last
 * time (`was`) stays while it is a town and none nearer than that has 3.5 times its people.
 */
export function greatMarkets(ctx: Reckoning, was: readonly number[], year: number): number[] {
  const R = MARKET_RULES;
  const { state, world } = ctx;
  const { settlements } = ctx.society.history;
  const { x, y } = world.geography.mesh;
  const apart = R.apart[world.settings.size];
  const near = (a: number, b: number): boolean => {
    const [p, q] = [settlements[a]!.cell, settlements[b]!.cell];
    const dx = x[p]! - x[q]!;
    const dy = y[p]! - y[q]!;
    return dx * dx + dy * dy < apart * apart;
  };
  const size = Float64Array.from(state.settlementPopulation);
  for (let r = 0; r < state.realmAlive.length; r++) {
    if (state.realmAlive[r] === 1 && state.realmCapital[r]! >= 0)
      size[state.realmCapital[r]!]! *= R.capital;
  }
  for (const { city, provinces } of journeysOf(ctx, year))
    if (provinces.length >= R.believers) size[city]! *= R.holyCity;
  const towns: number[] = [];
  for (let s = 0; s < settlements.length; s++) {
    if (state.settlementAlive[s] !== 1 || state.settlementRole[s]! < 1) continue;
    if (state.provinceOwner[settlements[s]!.province]! >= 0) towns.push(s);
  }
  towns.sort((a, b) => size[b]! - size[a]! || a - b);
  const standing = new Set(towns);
  const kept = was.filter((s) => {
    if (!standing.has(s)) return false;
    for (const t of towns) {
      if (size[t]! < R.outgrown * size[s]!) return true;
      if (near(s, t)) return false;
    }
    return true;
  });
  for (const t of towns) if (!kept.some((s) => near(s, t))) kept.push(t);
  return kept.sort((a, b) => a - b);
}

/**
 * The great markets (`settlements`, ascending) with what their lands have and lack, and the ways
 * between them. Every land trades through the market it reaches most cheaply (`legCost`), within
 * 600; two markets are neighbours where their lands meet, and the way between them is the cheapest
 * one across that line. `known` tells the ways of the open routes, which merchants keep to.
 */
export function networkOf(
  ctx: SimContext,
  g: TradeGraph,
  laws: TradeLaws,
  settlements: readonly number[],
  s: PathScratch,
  known: (a: number, b: number) => RouteMode | undefined,
  year: number,
): Network {
  const R = MARKET_RULES;
  const places = ctx.society.history.settlements;
  const markets = settlements.map((settlement) => ({
    settlement,
    province: places[settlement]!.province,
    net: new Float64Array(G),
  }));
  const P = g.start.length - 1;
  const cost = legCosts(g, laws);
  const marketOf = new Int32Array(P).fill(-1);
  // From its market to a land: the km by land, by river and by sea (`MODE`).
  const by = [new Float64Array(P), new Float64Array(P), new Float64Array(P)] as const;
  const far = new Float64Array(P).fill(Infinity);
  markets.forEach((m, i) => (marketOf[m.province] = i));
  explore(
    g,
    cost,
    markets.map((m) => m.province),
    R.between,
    s,
    (p, d) => {
      far[p] = d;
      const leg = s.prev[p]!;
      if (leg < 0) return true;
      const q = g.from[leg]!;
      marketOf[p] = marketOf[q]!;
      by.forEach(
        (km, mode) => (km[p] = km[q]! + (legMode(g, laws, leg) === mode ? g.km[leg]! : 0)),
      );
      return true;
    },
  );

  reckon(ctx, markets, marketOf, far, year);

  const best = new Map<number, Way>();
  for (let leg = 0; leg < g.to.length; leg++) {
    const [a, b] = [g.from[leg]!, g.to[leg]!];
    const [i, j] = [marketOf[a]!, marketOf[b]!];
    if (i < 0 || j < 0 || i >= j) continue;
    let c = far[a]! + cost[leg]! + far[b]!;
    if (!(c <= R.between)) continue;
    const [byLand, byRiver, bySea] = by.map(
      (km, mode) => km[a]! + km[b]! + (legMode(g, laws, leg) === mode ? g.km[leg]! : 0),
    ) as [number, number, number];
    const mode: RouteMode =
      bySea >= Math.max(byLand, byRiver, EPS) ? "sea" : byRiver >= byLand ? "river" : "land";
    if (known(settlements[i]!, settlements[j]!) === mode) c *= R.known;
    const key = i * markets.length + j;
    const was = best.get(key);
    if (was === undefined || c < was.cost) best.set(key, { from: i, to: j, mode, cost: c, leg });
  }
  const ways = [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, way]) => way);

  /** The provinces from `p` back to its market. */
  const back = (p: number): number[] => {
    const out = [p];
    for (let leg = s.prev[p]!; leg >= 0; leg = s.prev[g.from[leg]!]!) out.push(g.from[leg]!);
    return out;
  };
  const pathOf = (way: Way): number[] => [
    ...back(g.from[way.leg]!).reverse(),
    ...back(g.to[way.leg]!),
  ];
  return { markets, ways, marketOf, pathOf };
}

/** Works out what the lands of each market have left over and lack together (`balance`). */
function reckon(
  ctx: SimContext,
  markets: readonly Market[],
  marketOf: Int32Array,
  far: Float64Array,
  year: number,
): void {
  const now: EconomyYear = economyYear(ctx, year);
  const supply = markets.map(() => new Float64Array(G));
  const need = markets.map(() => new Float64Array(G));
  const s = new Float64Array(G);
  const n = new Float64Array(G);
  for (let p = 0; p < marketOf.length; p++) {
    const m = marketOf[p]!;
    if (m < 0 || far[p]! > MARKET_RULES.country) continue;
    provinceSupply(ctx, p, s, now);
    provinceNeed(ctx, p, n, now);
    for (let k = 0; k < G; k++) {
      supply[m]![k]! += s[k]!;
      need[m]![k]! += n[k]!;
    }
  }
  markets.forEach((m, i) => balance(supply[i]!, need[i]!, m.net));
}

/** What one interval's trade carried along the way between two neighbouring markets. */
export interface Flow {
  way: Way;
  /** Units a year, per `GOODS` index, and in all. */
  goods: Float64Array;
  volume: number;
  /**
   * Per `GOODS` index, the largest single delivery that went this way: how much, whose surplus it
   * was and who was short of it, as places in the list of markets.
   */
  most: Float64Array;
  supplier: Int32Array;
  consumer: Int32Array;
}

/** The wants of what is cheap for its weight, each with the goods that meet it, one after the other. */
const PLAIN: readonly (readonly [wanted: number, goods: readonly number[]])[] = [
  [GOOD.grain, FOODS],
  ...GOODS.map((_, k) => k)
    .filter((k) => !FOODS.includes(k) && !GOOD_DEFS[GOODS[k]!].dear)
    .map((k) => [k, [k]] as const),
];
const DEAR: readonly number[] = GOODS.map((_, k) => k).filter((k) => GOOD_DEFS[GOODS[k]!].dear);
const REACH: readonly number[] = GOODS.map((g) => GOOD_DEFS[g].reach);

/** The markets a supplier reaches, nearest first, and the way it takes to each. */
interface Reached {
  order: number[];
  dist: Float64Array;
  /** The leg of the graph of markets that each was reached by. */
  prev: Int32Array;
}

/**
 * One interval's trade: what each market has left over goes to those that want it, along the ways
 * between neighbouring markets, and adds up on them. What is cheap for its weight (food, salt, ore,
 * timber, stone) goes from the nearest that has it to the nearest that lacks it, no farther than its
 * `reach`. What is dear goes to every market in reach, to each for what it wants, and less to the
 * far ones; where many offer the same, each sells its part. Returns the flow of every way that
 * carried anything, in the order of `ways`.
 */
export function allocate({ markets, ways }: Pick<Network, "markets" | "ways">): Flow[] {
  const n = markets.length;
  const small = graphOf(
    n,
    ways.map((w) => ({ from: w.from, to: w.to, km: 1, mode: MODE.land })),
    new Float32Array(n),
  );
  const wayAt = new Map(ways.map((w, i) => [w.from * n + w.to, i]));
  const wayOf = Int32Array.from(small.to, (b, leg) => {
    const a = small.from[leg]!;
    return wayAt.get(Math.min(a, b) * n + Math.max(a, b))!;
  });
  const cost = Float64Array.from(wayOf, (w) => ways[w]!.cost);
  const s = pathScratch(small);

  const left = markets.map((m) => m.net.map((v) => (v > EPS ? v : 0)));
  const want = markets.map((m) => m.net.map((v) => (v < -EPS ? -v : 0)));
  const wanted = new Float64Array(G);
  for (const w of want) for (let k = 0; k < G; k++) wanted[k]! += w[k]!;
  const reached = markets.map((_, i): Reached | null => {
    let reach = 0;
    for (const [want, goods] of PLAIN) {
      if (!(wanted[want]! > 0)) continue;
      for (const k of goods) if (left[i]![k]! > 0) reach = Math.max(reach, REACH[k]!);
    }
    for (const k of DEAR) {
      if (left[i]![k]! > 0 && wanted[k]! > 0) reach = Math.max(reach, REACH[k]!);
    }
    if (reach === 0) return null;
    const order: number[] = [];
    explore(small, cost, i, reach, s, (j) => {
      if (j !== i) order.push(j);
      return true;
    });
    return { order, dist: s.dist.slice(), prev: s.prev.slice() };
  });

  /** Per supplier, what it sells: consumer, good, amount. */
  const sold = markets.map((): [number, number, number][] => []);

  for (const [h, goods] of PLAIN) {
    const pairs: [number, number, number][] = [];
    reached.forEach((r, i) => {
      if (r === null || goods.every((k) => !(left[i]![k]! > EPS))) return;
      for (const j of r.order) {
        if (r.dist[j]! > REACH[h]!) break;
        if (want[j]![h]! > EPS) pairs.push([r.dist[j]!, i, j]);
      }
    });
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    for (const [, i, j] of pairs) {
      for (const k of goods) {
        const take = Math.min(left[i]![k]!, want[j]![h]!);
        if (!(take > EPS)) continue;
        left[i]![k]! -= take;
        want[j]![h]! -= take;
        sold[i]!.push([j, k, take]);
      }
    }
  }

  for (const k of DEAR) {
    const offers: [number, number, number][] = [];
    const offered = new Float64Array(n);
    reached.forEach((r, i) => {
      const have = left[i]![k]!;
      if (r === null || !(have > EPS)) return;
      const pull = (j: number): number => want[j]![k]! / (1 + r.dist[j]! / MARKET_RULES.half);
      let all = 0;
      for (const j of r.order) if (r.dist[j]! <= REACH[k]!) all += pull(j);
      if (!(all > 0)) return;
      for (const j of r.order) {
        if (r.dist[j]! > REACH[k]! || !(want[j]![k]! > EPS)) continue;
        const offer = Math.min((have * pull(j)) / all, want[j]![k]!);
        offers.push([i, j, offer]);
        offered[j]! += offer;
      }
    });
    for (const [i, j, offer] of offers) {
      const take = offer * Math.min(1, want[j]![k]! / offered[j]!);
      if (take > EPS) sold[i]!.push([j, k, take]);
    }
  }

  const flows = new Array<Flow | undefined>(ways.length);
  // Per market and good: what goes to it or through it, and the largest delivery of that, to whom.
  const load = new Float64Array(n * G);
  const most = new Float64Array(n * G);
  const whom = new Int32Array(n * G);
  sold.forEach((list, i) => {
    if (list.length === 0) return;
    const { order, prev } = reached[i]!;
    load.fill(0);
    most.fill(0);
    for (const [j, k, amount] of list) {
      load[j * G + k]! += amount;
      if (amount > most[j * G + k]!) {
        most[j * G + k] = amount;
        whom[j * G + k] = j;
      }
    }
    // From the farthest in: what goes to a market went through the one before it.
    for (let o = order.length - 1; o >= 0; o--) {
      const j = order[o]!;
      const leg = prev[j]!;
      const before = small.from[leg]!;
      const w = wayOf[leg]!;
      for (let k = 0; k < G; k++) {
        const v = load[j * G + k]!;
        if (v === 0) continue;
        const f = (flows[w] ??= {
          way: ways[w]!,
          goods: new Float64Array(G),
          volume: 0,
          most: new Float64Array(G),
          supplier: new Int32Array(G).fill(-1),
          consumer: new Int32Array(G).fill(-1),
        });
        f.goods[k]! += v;
        f.volume += v;
        const amount = most[j * G + k]!;
        const to = whom[j * G + k]!;
        if (amount > f.most[k]!) {
          f.most[k] = amount;
          f.supplier[k] = i;
          f.consumer[k] = to;
        }
        if (before === i) continue;
        load[before * G + k]! += v;
        if (amount > most[before * G + k]!) {
          most[before * G + k] = amount;
          whom[before * G + k] = to;
        }
      }
    }
  });
  return flows.filter((f) => f !== undefined);
}
