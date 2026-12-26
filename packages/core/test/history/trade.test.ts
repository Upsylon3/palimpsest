import { describe, expect, it } from "vitest";
import { GOOD, GOODS, type Good } from "../../src/history/goods";
import { allocate, type Flow, type Market, type Way } from "../../src/history/markets";
import { settleRoutes, type RouteBook } from "../../src/history/trade";
import {
  MODE,
  explore,
  graphOf,
  legCosts,
  pathScratch,
  type TradeGraph,
  type TradeLaws,
} from "../../src/history/trade-graph";
import type { Route } from "../../src/history/types";

/**
 * Five provinces: the straight way from 0 to 4 over land through mountainous 1, and the longer
 * way along a river through 2 and 3.
 */
const riverGraph = (): TradeGraph =>
  graphOf(
    5,
    [
      { from: 0, to: 1, km: 100, mode: MODE.land },
      { from: 1, to: 4, km: 100, mode: MODE.land },
      { from: 0, to: 2, km: 120, mode: MODE.river },
      { from: 2, to: 3, km: 120, mode: MODE.river },
      { from: 3, to: 4, km: 120, mode: MODE.river },
    ],
    Float32Array.of(1, 4, 1, 1, 1),
  );

const lawsOf = (owner: number[], wars: [number, number][] = [], sails = false): TradeLaws => ({
  owner,
  sails: () => sails,
  atWar: (a, b) => wars.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
});

/** The provinces on the cheapest way from the first province to the last. */
function wayThrough(g: TradeGraph, laws: TradeLaws): number[] {
  const last = g.start.length - 2;
  const s = pathScratch(g);
  explore(g, legCosts(g, laws), 0, Infinity, s, () => true);
  const way = [last];
  for (let leg = s.prev[last]!; leg >= 0; leg = s.prev[way[0]!]!) way.unshift(g.from[leg]!);
  return way;
}

const market = (settlement: number, net: Partial<Record<Good, number>>): Market => ({
  settlement,
  province: settlement,
  net: Float64Array.from(GOODS, (g) => net[g] ?? 0),
});

/** Markets in a row, each next to the one before it at `cost`. */
const row = (n: number, cost: number): Way[] =>
  Array.from({ length: n - 1 }, (_, i) => ({ from: i, to: i + 1, mode: "land", cost, leg: 0 }));

const told = (flows: readonly Flow[], good: Good) =>
  flows.map((f) => [f.way.from, f.way.to, Math.round(f.goods[GOOD[good]]!)]);

describe("the ways of merchants", () => {
  it("go by the cheapest, and round a war", () => {
    const g = riverGraph();
    expect(wayThrough(g, lawsOf([0, 0, 0, 1, 0]))).toEqual([0, 2, 3, 4]);
    expect(wayThrough(g, lawsOf([0, 0, 0, 1, 0], [[0, 1]]))).toEqual([0, 1, 4]);
  });

  it("go where a canal carries boats, whatever the land is like", () => {
    const g = riverGraph();
    const laws = lawsOf([0, 0, 0, 0, 0]);
    // Boats go both ways on it, and it changes nothing where water flows already.
    const dug = (a: number, b: number) => (x: number, y: number) =>
      (x === a && y === b) || (x === b && y === a);
    expect(wayThrough(g, { ...laws, hasCanal: dug(1, 4) })).toEqual([0, 2, 3, 4]);
    expect(wayThrough(g, { ...laws, hasCanal: (a, b) => a + b < 6 })).toEqual([0, 1, 4]);
    const [bare, joined] = [laws, { ...laws, hasCanal: dug(3, 2) }].map((l) => legCosts(g, l));
    expect(joined).toEqual(bare);
  });

  it("cross the sea only with peoples who sail", () => {
    const g = graphOf(2, [{ from: 0, to: 1, km: 300, mode: MODE.sea }], Float32Array.of(1, 1));
    expect(wayThrough(g, lawsOf([0, 1], [], false))).toEqual([1]);
    expect(wayThrough(g, lawsOf([0, 1], [], true))).toEqual([0, 1]);
  });
});

describe("markets", () => {
  it("sell what is cheap to the nearest that lacks it, and no farther than it can go", () => {
    const markets = [
      market(0, { grain: 500 }),
      market(1, { grain: -300 }),
      market(2, { grain: -900 }),
      market(3, { grain: 1000 }),
    ];
    const flows = allocate({ markets, ways: row(4, 200) });
    // The third market is fed by the fourth, next door, and the first has 200 left over.
    expect(told(flows, "grain")).toEqual([
      [0, 1, 300],
      [2, 3, 900],
    ]);
    const farther = allocate({
      markets: [markets[0]!, market(1, {}), markets[2]!],
      ways: row(3, 220),
    });
    expect(told(farther, "grain")).toEqual([
      [0, 1, 500],
      [1, 2, 500],
    ]);
    const tooFar = allocate({
      markets: [markets[0]!, market(1, {}), markets[2]!],
      ways: row(3, 230),
    });
    expect(tooFar).toEqual([]);
  });

  it("send what is dear to everybody in reach, and it adds up on the way", () => {
    const markets = [
      market(0, { spices: 400 }),
      market(1, { spices: -100 }),
      market(2, { spices: -100 }),
      market(3, { spices: -100, salt: 50 }),
    ];
    const flows = allocate({ markets, ways: row(4, 1000) });
    const [first, second, third] = told(flows, "spices").map(([, , v]) => v!);
    expect(first).toBeGreaterThan(second!);
    expect(second).toBeGreaterThan(third!);
    expect(third).toBeGreaterThan(0);
    expect(flows[2]!.supplier[GOOD.spices]).toBe(0);
    expect(flows[2]!.consumer[GOOD.spices]).toBe(3);
  });
});

describe("routes", () => {
  const ends = (f: Flow) => ({ from: f.way.from, to: f.way.to, provinces: [f.way.from, f.way.to] });
  const flowsOf = (net: Partial<Record<Good, number>>) => {
    const wants = Object.fromEntries(Object.entries(net).map(([g, v]) => [g, -v]));
    const flows = allocate({ markets: [market(0, net), market(1, wants)], ways: row(2, 200) });
    return new Map(flows.map((f) => ["0:1", f]));
  };
  const books = (): RouteBook => ({
    open: new Map(),
    min: new Map(),
    load: new Map(),
    top: new Set(),
  });

  it("last as long as the trade does, and through a war that merchants wait out", () => {
    const routes: Route[] = [];
    const book = books();
    const settle = (net: Partial<Record<Good, number>>, year: number, waits = false) =>
      settleRoutes(routes, book, flowsOf(net), ends, year, 500, 6, () => waits);
    expect(settle({ salt: 1000 }, 10).opened).toEqual([0]);
    expect(settle({ salt: 1000 }, 20)).toEqual({ opened: [], closed: [], turned: [] });
    expect(settle({}, 30, true).closed).toEqual([]);
    expect(settle({}, 40).closed).toEqual([0]);
    expect(Array.from(routes[0]!.volume)).toEqual([0, 1000, 1000, 0, 0, 0]);
  });

  it("turn to another good once it has clearly been the most for a while", () => {
    const routes: Route[] = [];
    const book = books();
    const settle = (net: Partial<Record<Good, number>>, year: number) =>
      settleRoutes(routes, book, flowsOf(net), ends, year, 500, 20);
    settle({ salt: 900, wine: 100 }, 10);
    // One good year for wine changes nothing.
    expect(settle({ salt: 900, wine: 2000 }, 20).turned).toEqual([]);
    for (let year = 30; year <= 70; year += 10)
      expect(settle({ salt: 900, wine: 100 }, year).turned).toEqual([]);
    const turns = [80, 90, 100, 110, 120, 130].filter(
      (year) => settle({ salt: 900, wine: 3000 }, year).turned.length > 0,
    );
    expect(turns).toEqual([90]);
    expect(routes[0]!.cargo).toEqual([
      { year: 10, goods: ["salt", "wine"] },
      { year: 90, goods: ["wine", "salt"] },
    ]);
  });
});
