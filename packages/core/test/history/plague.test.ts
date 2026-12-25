import { beforeAll, describe, expect, it } from "vitest";
import {
  PLAGUE,
  createPlagueSystem,
  plagueCrises,
  spread,
  type SpreadGraph,
} from "../../src/history/plague";
import { simulateHistory, type HistorySystem, type SimContext } from "../../src/history/simulate";
import type { History } from "../../src/history/types";
import { foundPeoples } from "../../src/peoples/peoples";
import { createStreams } from "../../src/rng/streams";
import { createHistorySystems, generateWorld } from "../../src/world/generate";
import { contextFor } from "./helpers";

/**
 * A chain of six provinces, 0 to 5, with one route from 0 to 5. An epidemic that breaks out at 0
 * reaches 5 along the route before it walks overland to 2.
 */
describe("spread", () => {
  const chain: SpreadGraph = {
    adjacencyStart: [0, 1, 3, 5, 7, 9, 10],
    adjacency: [1, 0, 2, 1, 3, 2, 4, 3, 5, 4],
    routes: [{ id: 0, provinces: [0, 5], weight: 1 }],
  };

  /** Whether 5 falls sick in an earlier year than 2, for a great epidemic from 0. */
  const routeFirst = (seed: string): boolean => {
    const rng = createStreams(seed)("plague");
    const infected = new Int32Array(6).fill(-1);
    infected[0] = 0;
    const days = PLAGUE.sickYears.great;
    for (let year = 1; year < 100 && (infected[5]! < 0 || infected[2]! < 0); year++) {
      const sources: number[] = [];
      infected.forEach((at, p) => {
        if (at >= 0 && at < year && year - 1 <= at + days - 1) sources.push(p);
      });
      for (const inf of spread(chain, sources, "great", (p) => infected[p]! < 0, rng)) {
        infected[inf.province] = year;
      }
    }
    return infected[5]! >= 0 && (infected[2]! < 0 || infected[5]! < infected[2]!);
  };

  it("follows routes: the far route end falls sick before a nearer province off the route", () => {
    let first = 0;
    for (let i = 0; i < 200; i++) if (routeFirst(`chain-${i}`)) first++;
    expect(first / 200).toBeGreaterThan(0.7);
  });

  it("names the route a province was infected along, and -1 over land", () => {
    const rng = createStreams("routes")("plague");
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      for (const inf of spread(chain, [0], "great", (p) => p !== 0, rng)) {
        expect(inf.route).toBe(inf.province === 5 ? 0 : -1);
        seen.add(inf.province);
      }
    }
    expect([...seen].sort()).toEqual([1, 5]);
  });
});

/**
 * One standard world, "a", over 900 years, with great epidemics raised (and no gap between them)
 * so that many happen. A probe after the plague notes each living ruler whose capital's province
 * is sick that year; one at the end of the year sees who died, and that no population went below 0.
 */
describe("epidemics on a world", () => {
  const YEARS = 900;
  let h: History;
  let lowest = Infinity;
  const rulerYears = { sick: 0, sickDeaths: 0, well: 0, wellDeaths: 0 };
  beforeAll(() => {
    const base = generateWorld({ seed: "a", size: "standard", historyYears: 100 });
    const ctx: SimContext = contextFor(base, YEARS);
    foundPeoples(ctx, ctx.streams("peoples"));
    let watched: { id: number; sick: boolean }[] = [];
    const before: HistorySystem = {
      name: "before",
      every: 1,
      step(c, year) {
        const crises = plagueCrises(c)!;
        const h = c.society.history;
        watched = [];
        for (let r = 0; r < c.state.realmAlive.length; r++) {
          if (c.state.realmAlive[r] !== 1) continue;
          const capital = h.settlements[c.state.realmCapital[r]!];
          if (capital === undefined) continue;
          const id = c.state.realmRuler[r]!;
          if (h.characters[id]!.died >= 0) continue;
          watched.push({ id, sick: crises.year[capital.province] === year });
        }
      },
    };
    const after: HistorySystem = {
      name: "after",
      every: 1,
      step(c, year) {
        for (const { id, sick } of watched) {
          const died = c.society.history.characters[id]!.died === year ? 1 : 0;
          if (sick) {
            rulerYears.sick++;
            rulerYears.sickDeaths += died;
          } else {
            rulerYears.well++;
            rulerYears.wellDeaths += died;
          }
        }
        for (const v of c.state.provincePopulation) lowest = Math.min(lowest, v);
        for (const v of c.state.settlementPopulation) lowest = Math.min(lowest, v);
      },
    };
    const systems = createHistorySystems().flatMap((s) =>
      s.name === "plague" ? [createPlagueSystem({ greatChance: 0.08, greatGap: 0 }), before] : [s],
    );
    h = simulateHistory(ctx, [...systems, after]);
  }, 120_000);

  it("has great and lesser epidemics", () => {
    expect(h.epidemics.filter((e) => e.kind === "great").length).toBeGreaterThanOrEqual(5);
    expect(h.epidemics.filter((e) => e.kind === "lesser").length).toBeGreaterThanOrEqual(5);
  });

  it("blocks reinfection while a province is sick and then immune", () => {
    const byProvince = new Map<number, { year: number; kind: "great" | "lesser" }[]>();
    for (const e of h.epidemics) {
      e.provinces.forEach((p, i) => {
        byProvince.set(p, [...(byProvince.get(p) ?? []), { year: e.infected[i]!, kind: e.kind }]);
      });
    }
    let again = 0;
    for (const list of byProvince.values()) {
      list.sort((a, b) => a.year - b.year);
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]!;
        const gap = PLAGUE.sickYears[prev.kind] + PLAGUE.immuneYears[prev.kind];
        expect(list[i]!.year - prev.year).toBeGreaterThanOrEqual(gap);
        again++;
      }
    }
    expect(again).toBeGreaterThan(0);
  });

  it("never kills more people than there are", () => {
    expect(lowest).toBeGreaterThanOrEqual(0);
    for (const e of h.epidemics) {
      expect(e.deaths).toBeGreaterThan(0);
      expect(e.deaths).toBeLessThan(e.population);
    }
  });

  it("kills more rulers in plague years", () => {
    const sick = rulerYears.sickDeaths / rulerYears.sick;
    const well = rulerYears.wellDeaths / rulerYears.well;
    expect(rulerYears.sick).toBeGreaterThanOrEqual(50);
    // Some 90 ruler-years with the plague in the capital: too few to say how much likelier.
    expect(sick).toBeGreaterThan(well);
  });
});
