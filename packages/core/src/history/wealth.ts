import type { World } from "../world/types";
import { WEALTH, balance, economyYear, provinceNeed, provinceSupply } from "./economy";
import { FOODS, GOOD, GOODS, GOOD_DEFS, cargoAt } from "./goods";
import { MARKET_RULES, greatMarkets } from "./markets";
import type { YearState } from "./state";
import { TRADE_INTERVAL } from "./trade";
import { countryGraph, explore, lawsOf, legCosts, pathScratch } from "./trade-graph";

/**
 * What the people of each province have in a year beyond the food they eat, in units each worth a
 * person's food for a year (`provinceWealth`).
 */
export interface ProvinceWealth {
  /** Per province: all of it. Below 0 where the rest does not pay for the food they have to buy. */
  total: Float64Array;
  /** Per province: what the trade that passes through leaves there. */
  passing: Float64Array;
  /** What province `p` uses of its own and sells of good `g`, at `p * GOODS.length + g`. */
  goods: Float64Array;
}

const G = GOODS.length;
/** Per good, the want that it meets: all foods meet one, kept on the grain index. */
const WANT: readonly number[] = GOODS.map((_, g) => (FOODS.includes(g) ? GOOD.grain : g));

/**
 * The wealth of every province in the year of a state, by the rules that trade itself runs on
 * (`economy.ts`, `markets.ts`) and from the routes that are recorded. It is no part of history, and
 * another thing than a realm's wealth, which is what its court has put by.
 *
 * - What people use of what their land and towns give them, food aside.
 * - What they sell. Every land goes to the great market it reaches most cheaply. The lands of a
 *   market sell to each other first; of the rest, its routes take as much of each good that they
 *   carry as the other markets want, and no more in all than their volume. The way to market takes
 *   its part of the price: all of it at the good's `reach`.
 * - What passing trade leaves. A realm earns a tenth of each route on its land (`WEALTH`); that is
 *   shared by its provinces along the route, by the people in their towns.
 * - Less the food they have to buy, where the land does not feed them.
 */
export function provinceWealth(world: World, state: YearState): ProvinceWealth {
  const { year } = state;
  const ctx = { world, society: world.society, state };
  const h = world.society.history;
  const P = state.provincePopulation.length;
  const now = economyYear(ctx, year);
  const routes = h.routes
    .filter((r) => state.routeActive[r.id] === 1)
    .map((r) => ({ ...r, units: r.volume[Math.floor(year / TRADE_INTERVAL)]! }));

  const ends = [...new Set(routes.flatMap((r) => [r.from, r.to]))].sort((a, b) => a - b);
  const markets = [...new Set([...ends, ...greatMarkets(ctx, ends, year)])];
  const { marketOf, far } = goToMarket(ctx, markets);

  const goods = new Float64Array(P * G);
  const total = new Float64Array(P);
  // Per province and good, what is left over (above 0) or lacking (below).
  const left = new Float64Array(P * G);
  // Per market and want, what its lands have left over and lack, all together.
  const spare = new Float64Array(markets.length * G);
  const lack = new Float64Array(markets.length * G);
  const supply = new Float64Array(G);
  const need = new Float64Array(G);
  for (let p = 0; p < P; p++) {
    provinceSupply(ctx, p, supply, now);
    provinceNeed(ctx, p, need, now);
    const rest = left.subarray(p * G, (p + 1) * G);
    balance(supply, need, rest);
    const at = marketOf[p]! * G;
    for (let g = 0; g < G; g++) {
      if (WANT[g] !== GOOD.grain) goods[p * G + g] = Math.min(supply[g]!, need[g]!);
      if (at < 0) continue;
      if (rest[g]! > 0) spare[at + WANT[g]!]! += rest[g]!;
      else lack[at + WANT[g]!]! -= rest[g]!;
    }
    total[p] = Math.min(0, rest[GOOD.grain]!);
  }

  const volume = new Float64Array(markets.length);
  const carried = new Uint8Array(markets.length * G);
  for (const r of routes) {
    for (const end of [r.from, r.to]) {
      const m = markets.indexOf(end);
      volume[m]! += r.units;
      for (const g of cargoAt(r, year)) carried[m * G + WANT[GOOD[g]]!] = 1;
    }
  }
  const sold = soldShares(spare, lack, carried, volume);
  for (let p = 0; p < P; p++) {
    const at = marketOf[p]! * G;
    if (at < 0) continue;
    for (let g = 0; g < G; g++) {
      const rest = left[p * G + g]!;
      if (!(rest > 0)) continue;
      const kept = Math.max(0, 1 - far[p]! / GOOD_DEFS[GOODS[g]!].reach);
      goods[p * G + g]! += rest * sold[at + WANT[g]!]! * kept;
    }
  }

  const passing = new Float64Array(P);
  for (const r of routes) {
    const lands = new Set(r.provinces);
    const dwellers = new Map<number, number>();
    const realmOf = (p: number): number => state.provinceOwner[p]!;
    for (const p of lands)
      dwellers.set(realmOf(p), (dwellers.get(realmOf(p)) ?? 0) + now.urban[p]!);
    for (const p of lands) {
      if (realmOf(p) < 0 || !(now.urban[p]! > 0)) continue;
      passing[p]! += (WEALTH.perVolume * r.units * now.urban[p]!) / dwellers.get(realmOf(p))!;
    }
  }
  for (let p = 0; p < P; p++) {
    total[p]! += passing[p]!;
    for (let g = 0; g < G; g++) total[p]! += goods[p * G + g]!;
  }
  return { total, passing, goods };
}

/** Per province, the market it brings its goods to (its place in `markets`, -1 for none) and the cost of the way. */
function goToMarket(
  ctx: Parameters<typeof lawsOf>[0] & { world: World },
  markets: readonly number[],
): { marketOf: Int32Array; far: Float64Array } {
  const g = countryGraph(ctx.world);
  const P = g.start.length - 1;
  const marketOf = new Int32Array(P).fill(-1);
  const far = new Float64Array(P);
  const seats = markets.map((s) => ctx.world.society.history.settlements[s]!.province);
  seats.forEach((p, m) => (marketOf[p] = m));
  const s = pathScratch(g);
  explore(g, legCosts(g, lawsOf(ctx)), seats, MARKET_RULES.country, s, (p, cost) => {
    const leg = s.prev[p]!;
    if (leg >= 0) marketOf[p] = marketOf[g.from[leg]!]!;
    far[p] = cost;
    return true;
  });
  return { marketOf, far };
}

/**
 * Per market and want, the share that is sold of what its lands have left over: what its other
 * lands lack, and of the rest, for what its routes carry (`carried`), the share that the markets
 * short of it want, all of that together no more than the routes' `volume`.
 */
function soldShares(
  spare: Float64Array,
  lack: Float64Array,
  carried: Uint8Array,
  volume: Float64Array,
): Float64Array {
  const offered = new Float64Array(G);
  const wanted = new Float64Array(G);
  for (let i = 0; i < spare.length; i++) {
    const rest = spare[i]! - lack[i]!;
    if (rest > 0) offered[i % G]! += rest;
    else wanted[i % G]! -= rest;
  }
  const out = new Float64Array(spare.length);
  volume.forEach((room, m) => {
    let all = 0;
    const away = new Float64Array(G);
    for (let g = 0; g < G; g++) {
      const rest = spare[m * G + g]! - lack[m * G + g]!;
      if (carried[m * G + g] !== 1 || !(rest > 0)) continue;
      away[g] = rest * Math.min(1, wanted[g]! / offered[g]!);
      all += away[g]!;
    }
    const share = all > room ? room / all : 1;
    for (let g = 0; g < G; g++) {
      const have = spare[m * G + g]!;
      if (have > 0) out[m * G + g] = Math.min(1, (lack[m * G + g]! + share * away[g]!) / have);
    }
  });
  return out;
}
