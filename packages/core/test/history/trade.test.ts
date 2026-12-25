import { describe, expect, it } from "vitest";
import { GOOD, GOODS } from "../../src/history/economy";
import {
  MODE,
  PATH,
  allocate,
  graphOf,
  pathScratch,
  settleRoutes,
  type Market,
  type RouteBook,
  type TradeLaws,
} from "../../src/history/trade";
import type { Route } from "../../src/history/types";

/**
 * Five provinces: the straight way from 0 to 4 over land through mountainous 1, and the longer
 * way along a river through 2 and 3.
 */
function riverGraph() {
  const terrain = Float32Array.of(1, 4, 1, 1, 1);
  return graphOf(
    5,
    [
      { from: 0, to: 1, km: 100, mode: MODE.land },
      { from: 1, to: 4, km: 100, mode: MODE.land },
      { from: 0, to: 2, km: 120, mode: MODE.river },
      { from: 2, to: 3, km: 120, mode: MODE.river },
      { from: 3, to: 4, km: 120, mode: MODE.river },
    ],
    terrain,
  );
}

const lawsOf = (owner: number[], wars: [number, number][] = [], sails = false): TradeLaws => ({
  owner,
  sails: () => sails,
  atWar: (a, b) => wars.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
});

/** A market at `province` with `net` grain (a surplus when positive). */
const market = (settlement: number, province: number, grain: number): Market => {
  const net = new Float64Array(GOODS.length);
  net[GOOD.grain] = grain;
  return { settlement, province, net };
};

describe("trade", () => {
  it("route follows the cheapest path", () => {
    const g = riverGraph();
    const flows = allocate(
      g,
      lawsOf([-1, -1, -1, -1, -1]),
      [market(0, 0, 1000), market(1, 4, -1000)],
      pathScratch(g),
    );
    const [flow] = [...flows.values()];
    expect(flows.size).toBe(1);
    expect(flow!.provinces).toEqual([0, 2, 3, 4]);
    expect(flow!.mode).toBe("river");
    expect(flow!.volume).toBeCloseTo(1000);
  });

  it("no route crosses realms at war", () => {
    const g = riverGraph();
    const markets = [market(0, 0, 1000), market(1, 4, -1000)];
    const owner = [0, 0, 0, 1, 0];
    const peace = allocate(g, lawsOf(owner), markets, pathScratch(g));
    expect([...peace.values()][0]!.provinces).toEqual([0, 2, 3, 4]);
    const war = allocate(g, lawsOf(owner, [[0, 1]]), markets, pathScratch(g));
    expect([...war.values()][0]!.provinces).toEqual([0, 1, 4]);
  });

  it("sea routes need seafaring", () => {
    const g = graphOf(2, [{ from: 0, to: 1, km: 300, mode: MODE.sea }], Float32Array.of(1, 1));
    const markets = [market(0, 0, 1000), market(1, 1, -1000)];
    expect(allocate(g, lawsOf([0, 1], [], false), markets, pathScratch(g)).size).toBe(0);
    const sailed = allocate(g, lawsOf([0, 1], [], true), markets, pathScratch(g));
    expect([...sailed.values()].map((f) => f.mode)).toEqual(["sea"]);
  });

  it("routes are stable when supply is unchanged", () => {
    const g = riverGraph();
    const markets = [market(0, 0, 1000), market(1, 4, -1000)];
    const routes: Route[] = [];
    const book: RouteBook = { open: new Map(), top: new Set() };
    const first = settleRoutes(
      routes,
      book,
      allocate(g, lawsOf([-1, -1, -1, -1, -1]), markets, pathScratch(g)),
      10,
      500,
      4,
    );
    const second = settleRoutes(
      routes,
      book,
      allocate(g, lawsOf([-1, -1, -1, -1, -1]), markets, pathScratch(g)),
      20,
      500,
      4,
    );
    expect(first).toEqual({ opened: [0], closed: [] });
    expect(second).toEqual({ opened: [], closed: [] });
    expect([...book.open.values()]).toEqual([0]);
    expect(Array.from(routes[0]!.volume)).toEqual([0, 1000, 1000, 0]);
  });

  it("merchants go first where they went before, and wait out a war", () => {
    const g = riverGraph();
    const laws = lawsOf([-1, -1, -1, -1, -1]);
    // Market 2 lies nearer to the hungry market 1 than market 0 does.
    const markets = [market(0, 0, 1000), market(1, 4, -1000), market(2, 3, 1000)];
    const [near] = [...allocate(g, laws, markets, pathScratch(g)).values()];
    expect([near!.supplier, near!.volume]).toEqual([2, 1000]);
    const kept = allocate(g, laws, markets, pathScratch(g), 0, PATH.cutoff, [[0, 1]]);
    expect([...kept.values()].map((f) => [f.supplier, f.volume])).toEqual([[0, 1000]]);

    const routes: Route[] = [];
    const book: RouteBook = { open: new Map(), top: new Set() };
    settleRoutes(routes, book, kept, 10, 500, 4);
    expect(settleRoutes(routes, book, new Map(), 20, 500, 4, () => true).closed).toEqual([]);
    expect(settleRoutes(routes, book, new Map(), 30, 500, 4).closed).toEqual([0]);
  });
});
