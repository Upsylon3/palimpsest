import { beforeAll, describe, expect, it } from "vitest";
import {
  GROWTH_RATE,
  createDemographySystem,
  createExpansionSystem,
  effectiveCapacity,
} from "../../src/history/demography";
import { createSettlementIndex } from "../../src/history/settlements";
import { simulateHistory } from "../../src/history/simulate";
import { createSimContext, createSimState, createSociety } from "../../src/history/simulate";
import { EventLog } from "../../src/history/log";
import { createStreams } from "../../src/rng/streams";
import { FOUNDING_POPULATION, foundPeoples } from "../../src/peoples/peoples";
import { BROKEN_SOD, WAYS, feeds, landUse } from "../../src/peoples/ways";
import { INNOVATION } from "../../src/history/innovations";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { HISTORY_SEEDS, readContext, sixProvinces } from "./helpers";

let worlds: World[];
beforeAll(() => {
  worlds = HISTORY_SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 400 }));
}, 120_000);

describe("growth", () => {
  it("is fastest where people farm", () => {
    expect(GROWTH_RATE.farming).toBeLessThanOrEqual(0.025);
    for (const way of WAYS) expect(GROWTH_RATE[way]).toBeLessThanOrEqual(GROWTH_RATE.farming);
  });

  it("keeps populations finite, non-negative and under 1.05 x capacity in every snapshot", () => {
    for (const world of worlds) {
      const ctx = readContext(world);
      const h = world.society.history;
      for (const snap of h.snapshots) {
        for (let p = 0; p < snap.provincePopulation.length; p++) {
          const pop = snap.provincePopulation[p]!;
          expect(Number.isFinite(pop)).toBe(true);
          expect(pop).toBeGreaterThanOrEqual(0);
          const people = snap.provincePeople[p]!;
          if (people < 0) {
            expect(pop).toBe(0);
            continue;
          }
          const k = effectiveCapacity(p, people, { ...ctx, state: snap });
          expect(pop).toBeLessThanOrEqual(1.05 * k + 1e-3);
          if (snap.year === 0) expect(pop).toBe(Math.min(FOUNDING_POPULATION, k));
        }
      }
    }
  });

  it("grows the cradles: the world holds more people at year 400 than at year 0", () => {
    for (const world of worlds) {
      const snaps = world.society.history.snapshots;
      const sum = (a: Float32Array): number => a.reduce((x, y) => x + y, 0);
      expect(sum(snaps[snaps.length - 1]!.provincePopulation)).toBeGreaterThan(
        sum(snaps[0]!.provincePopulation),
      );
    }
  });
});

describe("founding population", () => {
  it("is capped at the cradle's effective capacity, so the bound holds from year 0", () => {
    const base = worlds[0]!;
    // Every province feeds 10 000 people: no cradle can hold 20 000.
    const provinces = {
      ...base.provinces,
      provinces: base.provinces.provinces.map((p) => ({ ...p, capacity: 10_000 })),
    };
    const parts = { ...base, provinces, settings: { ...base.settings, historyYears: 200 } };
    const book = { records: [], used: {}, skeletons: {} };
    const streams = createStreams("low-capacity");
    const ctx = createSimContext({
      world: parts,
      society: createSociety(parts, book),
      book,
      log: new EventLog(),
      state: createSimState(provinces.provinces.length),
      streams,
    });
    foundPeoples(ctx, streams("peoples"));
    expect(ctx.society.peoples.length).toBeGreaterThan(0);
    const history = simulateHistory(ctx, [createDemographySystem()]);
    for (const snap of history.snapshots) {
      for (let p = 0; p < snap.provincePeople.length; p++) {
        const people = snap.provincePeople[p]!;
        if (people < 0) continue;
        const k = effectiveCapacity(p, people, ctx);
        expect(k).toBeLessThan(FOUNDING_POPULATION);
        expect(snap.provincePopulation[p]!).toBeLessThanOrEqual(1.05 * k + 1e-3);
        if (snap.year === 0) expect(snap.provincePopulation[p]).toBeCloseTo(k, 3);
      }
    }
  });
});

describe("effectiveCapacity", () => {
  it("lets farmers plough the rainy steppe with the heavy plough, and keep the fields they work", () => {
    const world = worlds[0]!;
    const { capacity, id } = world.provinces.provinces[0]!;
    const n = world.provinces.provinces.length;
    const steppe = { ...world, provinces: { ...world.provinces } };
    const use = landUse(steppe);
    use.way.fill(WAYS.indexOf("herding"));
    use.sod.fill(1);
    const fed = (subsistence: "farming" | "herding", knows: number, people: number): number =>
      effectiveCapacity(id, 0, {
        world: steppe,
        society: {
          ...world.society,
          peoples: [
            {
              ...world.society.peoples[0]!,
              culture: { ...world.society.peoples[0]!.culture, subsistence },
            },
          ],
        },
        state: {
          provinceOwner: new Int32Array(n),
          provincePopulation: new Float32Array(n).fill(people),
          realmInnovations: [knows],
        },
      });
    const plough = 1 << INNOVATION["heavy-plough"];
    const [asFarmers, asHerders] = [feeds(0, 1) * capacity, feeds(1, 1) * capacity];
    expect(fed("farming", 0, 0)).toBeCloseTo(asFarmers, 6);
    expect(fed("farming", 0, 0)).toBeLessThan(asHerders);
    expect(fed("farming", plough, 0)).toBeGreaterThan(BROKEN_SOD * capacity);
    // Under a new owner without the plough the people do not starve, but win no new land.
    expect(fed("farming", 0, 0.6 * capacity)).toBeCloseTo(0.6 * capacity, 0);
    expect(fed("herding", plough, 0)).toBeCloseTo(asHerders, 6);
  });
});

describe("bad harvests", () => {
  it("are single famine events caused by a bad harvest over the provinces they hit", () => {
    // A tiny world is too empty after 400 years for a harvest to fail; fill the constructed graph.
    const { ctx } = sixProvinces(worlds[0]!, 0);
    for (let p = 0; p < 5; p++) {
      ctx.state.provincePopulation[p] = 29_000;
      ctx.state.provincePeople[p] = 0;
      ctx.state.provinceSettled[p] = 0;
    }
    const history = simulateHistory(ctx, [createDemographySystem()]);
    const famines = history.events.filter((e) => e.type === "famine");
    expect(famines.length).toBeGreaterThan(0);
    for (const e of famines) {
      expect(e.provinces.length).toBeGreaterThan(0);
      expect(e.provinces.every((p) => p >= 0 && p < 5)).toBe(true);
      expect(e.causes).toHaveLength(1);
      expect(e.causes[0]).toMatchObject({ kind: "condition", code: "bad-harvest" });
      expect(e.effects).toEqual([]);
      expect(e.year).toBeGreaterThan(0);
      expect(e.notable).toBe(false);
    }
    const last = history.snapshots.at(-1)!;
    for (let p = 0; p < 5; p++)
      expect(last.provincePopulation[p]).toBeLessThanOrEqual(1.05 * 30_000);
  });
});

describe("expansion", () => {
  it("settles provinces, moving the people there and founding the seat from the event", () => {
    let settled = 0;
    for (const world of worlds) {
      const h = world.society.history;
      for (const e of h.events) {
        if (e.type !== "province-settled") continue;
        settled++;
        // The people move in and keep the faith of the province they came from.
        expect(e.effects).toHaveLength(2);
        expect(e.effects[0]).toMatchObject({ kind: "people", province: e.province });
        expect(e.effects[1]).toMatchObject({ kind: "province-religion", province: e.province });
        const codes = e.causes.map((c) => (c.kind === "condition" ? c.code : "event"));
        expect(codes).toContain("population-pressure");
        expect(world.society.features.province[e.province]).toBeGreaterThanOrEqual(0);
        const seat = h.events.find(
          (f) =>
            f.type === "settlement-founded" &&
            f.causes.some((c) => c.kind === "event" && c.event === e.id),
        );
        // A province whose every cell lies on or next to a settlement has no seat to found.
        if (seat !== undefined) expect(seat.year).toBe(e.year);
      }
      // A province is settled once.
      const targets = h.events.filter((e) => e.type === "province-settled").map((e) => e.province);
      expect(new Set(targets).size).toBe(targets.length);
    }
    expect(settled).toBeGreaterThan(0);
  });

  it("never reaches an island without seafaring, and does with it", () => {
    const run = (seafaring: number): { settled: number[]; island: boolean } => {
      const { ctx, island } = sixProvinces(worlds[0]!, seafaring);
      simulateHistory(ctx, [
        createDemographySystem(),
        createExpansionSystem(createSettlementIndex()),
      ]);
      const settled = [0, 1, 2, 3, 4, 5].filter((p) => ctx.state.provinceSettled[p]! >= 0);
      return { settled, island: ctx.state.provinceSettled[island]! >= 0 };
    };
    const without = run(0);
    expect(without.settled).toEqual([0, 1, 2, 3, 4]);
    expect(without.island).toBe(false);
    const withSea = run(1);
    expect(withSea.island).toBe(true);
    expect(run(0.3).island).toBe(false);
  });
});
