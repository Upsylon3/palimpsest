import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { WEALTH } from "../../src/history/economy";
import { GOODS, craftOpen } from "../../src/history/goods";
import { stateAt } from "../../src/history/state";
import { TRADE_INTERVAL } from "../../src/history/trade";
import { provinceWealth } from "../../src/history/wealth";
import { readWorldFileHead } from "../../src/save/file";
import { decodeWorld } from "../../src/save/record";
import { generateWorld } from "../../src/world/generate";

const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1]!;
const sum = (values: Iterable<number>): number => [...values].reduce((a, b) => a + b, 0);

describe("the wealth of a province", () => {
  it("lies where there is a market or a craft, not in empty land", () => {
    const world = generateWorld({ seed: "palimpsest", size: "standard" });
    const h = world.society.history;
    const state = stateAt(h, 1500);
    const wealth = provinceWealth(world, state);
    const routes = h.routes.filter((r) => state.routeActive[r.id] === 1);
    const homeOf = (s: number): number => h.settlements[s]!.province;
    const markets = new Set(routes.flatMap((r) => [homeOf(r.from), homeOf(r.to)]));
    const towns = new Set(
      h.crafts.filter((c) => craftOpen(c, 1500)).map((c) => homeOf(c.settlement)),
    );
    const people = (p: number): number => state.provincePopulation[p]!;
    const perPerson = (p: number): number => wealth.total[p]! / people(p);
    const peopled = [...wealth.total.keys()].filter((p) => people(p) > 0);
    const top = (n: number, by: (p: number) => number): number[] =>
      [...peopled].sort((a, b) => by(b) - by(a)).slice(0, n);
    // Land that gives what everybody wants, amber or spices, may be rich with neither.
    const rich = [...top(3, perPerson), ...top(5, (p) => wealth.total[p]!)];
    expect(rich.filter((p) => markets.has(p) || towns.has(p)).length).toBeGreaterThanOrEqual(7);
    const empty = peopled.filter((p) => people(p) / world.provinces.provinces[p]!.areaKm2 < 2);
    // How much richer differs a lot from world to world: 1.1 to 9 times in twelve of them.
    expect(median([...markets].map(perPerson))).toBeGreaterThan(median(empty.map(perPerson)));

    // The tenth that every realm earns from a route is shared out whole where it has a town on it.
    const k = Math.floor(1500 / TRADE_INTERVAL);
    const urban = new Float64Array(wealth.total.length);
    for (const s of h.settlements)
      if (state.settlementAlive[s.id] === 1 && state.settlementRole[s.id]! >= 1)
        urban[s.province]! += state.settlementPopulation[s.id]!;
    const earned = routes.map((r) => {
      const realms = r.provinces.filter((p) => urban[p]! > 0).map((p) => state.provinceOwner[p]!);
      return WEALTH.perVolume * r.volume[k]! * new Set(realms.filter((o) => o >= 0)).size;
    });
    expect(sum(wealth.passing)).toBeCloseTo(sum(earned), 3);
  }, 30_000);

  it("is known in a world from before there were many goods", () => {
    const path = fileURLToPath(new URL("../fixtures/worlds/format-3.palimpsest", import.meta.url));
    const file = readFileSync(path);
    const { from, to } = readWorldFileHead(file).world;
    const world = decodeWorld(gunzipSync(file.subarray(from, to)));
    const { total, goods } = provinceWealth(world, stateAt(world.society.history, 400));
    expect(total.every(Number.isFinite)).toBe(true);
    expect(new Set(total).size).toBeGreaterThan(10);
    const kinds = new Set(
      [...goods.keys()].filter((i) => goods[i]! > 0).map((i) => i % GOODS.length),
    );
    expect(Math.max(...kinds)).toBeLessThan(world.society.history.goods);
  });
});
