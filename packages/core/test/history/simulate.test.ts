import { beforeAll, describe, expect, it } from "vitest";
import { setCapital, setRealmAlive } from "../../src/history/owned";
import { simulateHistory, SNAPSHOT_INTERVAL } from "../../src/history/simulate";
import { generateWorld } from "../../src/world/generate";
import { geographyDigest } from "../../src/world/digest";
import type { World } from "../../src/world/types";
import { contextFor, flipper } from "./helpers";

let tiny: World;
beforeAll(() => {
  tiny = generateWorld({ seed: "palimpsest-golden", size: "tiny" });
});

describe("simulateHistory", () => {
  it("snapshots at 0, every 50 and at the last year, for 100, 125 and 3000 years", () => {
    for (const years of [100, 125, 3000]) {
      const history = simulateHistory(contextFor(tiny, years), [flipper]);
      const expected: number[] = [];
      for (let y = 0; y < years; y += SNAPSHOT_INTERVAL) expected.push(y);
      expected.push(years);
      expect(history.snapshots.map((s) => s.year)).toEqual(expected);
      expect(history.years).toBe(years);
    }
  });

  it("runs systems in list order, every `every` years, and never at year 0", () => {
    const calls: string[] = [];
    const a = { name: "a", every: 1, step: (_: unknown, y: number) => void calls.push(`a${y}`) };
    const b = { name: "b", every: 2, step: (_: unknown, y: number) => void calls.push(`b${y}`) };
    const seen: number[] = [];
    simulateHistory(contextFor(tiny, 100), [a, b], (y) => seen.push(y));
    expect(calls.slice(0, 5)).toEqual(["a1", "a2", "b2", "a3", "a4"]);
    expect(calls).not.toContain("a0");
    expect(calls.filter((c) => c.startsWith("b"))).toHaveLength(50);
    expect(seen).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  });

  it("takes the year-0 snapshot before any system and each snapshot after the year's systems", () => {
    const ctx = contextFor(tiny, 100);
    const mark = {
      name: "mark",
      every: 1,
      step: (c: typeof ctx, y: number) => {
        c.state.provincePopulation[0] = y;
      },
    };
    const history = simulateHistory(ctx, [mark]);
    expect(history.snapshots.map((s) => s.provincePopulation[0])).toEqual([0, 50, 100]);
  });

  it("memoises one stream per system and keeps systems apart", () => {
    const ctx = contextFor(tiny, 100);
    const x = ctx.rng("x");
    expect(ctx.rng("x")).toBe(x);
    const draw = (rng: { next(): number }): number[] => Array.from({ length: 5 }, () => rng.next());
    const fresh = draw(ctx.streams("history.x"));
    expect(draw(x)).toEqual(fresh);
    expect(draw(ctx.rng("y"))).not.toEqual(fresh);
    expect(ctx.rng("y")).not.toBe(x);
  });

  it("pads every snapshot to the final entity counts", () => {
    const ctx = contextFor(tiny, 100);
    const grow = {
      name: "grow",
      every: 1,
      step(c: typeof ctx, y: number) {
        if (y === 60) {
          c.society.history.settlements.push({
            id: 0,
            nameId: -1,
            province: 0,
            cell: 0,
            founded: 60,
            abandoned: -1,
            people: -1,
            names: [{ year: 60, nameId: -1 }],
          });
          c.state.settlementPopulation.push(10);
          c.state.settlementAlive.push(1);
          c.state.settlementRole.push(0);
          c.society.history.realms.push({
            id: 0,
            nameId: -1,
            founded: 60,
            ended: -1,
            people: -1,
            foundingEvent: -1,
            law: "elective",
          });
          setRealmAlive(c.state, c.state.realmAlive.length, true);
          setCapital(c.state, c.state.realmCapital.length, 0);
          c.state.realmGovernment.push(1);
        }
      },
    };
    const history = simulateHistory(ctx, [grow]);
    for (const s of history.snapshots) {
      expect(s.settlementAlive).toHaveLength(1);
      expect(s.settlementPopulation).toHaveLength(1);
      expect(s.realmCapital).toHaveLength(1);
      expect(s.warActive).toHaveLength(0);
      expect(s.peopleAlive).toHaveLength(0);
    }
    expect(Array.from(history.snapshots.map((s) => s.realmCapital[0]))).toEqual([-1, -1, 0]);
    expect(Array.from(history.snapshots.map((s) => s.settlementAlive[0]))).toEqual([0, 0, 1]);
    expect(Array.from(history.snapshots.map((s) => s.settlementPopulation[0]))).toEqual([0, 0, 10]);
  });

  it("rejects a system with a bad interval and a state with entities that do not exist", () => {
    expect(() =>
      simulateHistory(contextFor(tiny, 100), [{ name: "z", every: 0, step() {} }]),
    ).toThrow(RangeError);
    const ctx = contextFor(tiny, 100);
    ctx.state.peopleAlive.push(1);
    expect(() => simulateHistory(ctx, [])).toThrow(/only 0 exist/);
  });
});

describe("a world with no founding", () => {
  it("has an empty society, feature names of -1 and unchanged geography", () => {
    const so = contextFor(tiny, 400).society;
    expect(so.languages).toEqual([]);
    expect(so.peoples).toEqual([]);
    expect(so.names).toEqual([]);
    expect(so.history.years).toBe(400);
    expect(so.history.events.length).toBe(0);
    expect(tiny.society.history.snapshots.map((s) => s.year)).toEqual([
      0, 50, 100, 150, 200, 250, 300, 350, 400,
    ]);
    const g = tiny.geography;
    expect(so.features.landmass).toHaveLength(g.landmasses.length);
    expect(so.features.waterBody).toHaveLength(g.waterBodies.length);
    expect(so.features.river).toHaveLength(g.hydrology.rivers.length);
    expect(so.features.lake).toHaveLength(g.hydrology.lakes.length);
    expect(so.features.province).toHaveLength(tiny.provinces.provinces.length);
    for (const a of Object.values(so.features)) expect(a.every((v: number) => v === -1)).toBe(true);
    expect(geographyDigest(tiny)).toBe(
      geographyDigest(generateWorld({ seed: tiny.settings.seed, size: "tiny" })),
    );
  });

  it("survives structuredClone", () => {
    expect(structuredClone(tiny.society).history.snapshots).toHaveLength(9);
  });
});
