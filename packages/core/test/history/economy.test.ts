import { describe, expect, it } from "vitest";
import {
  GOOD,
  GOODS,
  NEED,
  FOOD_OF,
  SUPPLY,
  provinceNeed,
  provinceSupply,
} from "../../src/history/economy";
import type { SimContext } from "../../src/history/simulate";
import { Biome } from "../../src/biomes/biomes";
import { Resource } from "../../src/land/land";
import type { Way } from "../../src/peoples/ways";

/**
 * Seven one-cell provinces of 1 000 people, each cell with one resource (the last with none),
 * fertility 0.5, of peoples with these ways of life (one people for all when there is one). The
 * first province is cold woods where the mean year is freezing, the others are warm grassland.
 */
function fixture(subsistence: readonly Way[]): SimContext {
  const resources = [
    Resource.Ore,
    Resource.Timber,
    Resource.Salt,
    Resource.Stone,
    Resource.Fish,
    Resource.Floodplain,
    0,
  ];
  const n = resources.length;
  const world = {
    geography: {
      biome: Uint8Array.from(resources, (_, c) => (c === 0 ? Biome.Taiga : Biome.Savanna)),
      temperature: Float32Array.from(resources, (_, c) => (c === 0 ? 0 : 24)),
    },
    land: { fertility: new Float32Array(n).fill(0.5), resources: Uint8Array.from(resources) },
    provinces: { provinces: resources.map((_, p) => ({ id: p, cells: Int32Array.of(p) })) },
  };
  return {
    world,
    state: {
      provincePopulation: new Float64Array(n).fill(1000),
      provincePeople: Int32Array.from(resources, (_, p) => (subsistence.length > 1 ? p : 0)),
      provinceOwner: new Int32Array(n).fill(0),
    },
    society: { peoples: subsistence.map((s) => ({ culture: { subsistence: s } })) },
  } as unknown as SimContext;
}

const supplyOf = (ctx: SimContext, p: number): Float64Array => {
  const out = new Float64Array(GOODS.length);
  provinceSupply(ctx, p, out);
  return out;
};

describe("economy", () => {
  it("supply follows resources and subsistence", () => {
    const ctx = fixture(["farming"]);
    const bits: [number, number, number][] = [
      [0, GOOD.ore, SUPPLY.ore],
      [1, GOOD.timber, SUPPLY.timber],
      [2, GOOD.salt, SUPPLY.salt],
      [3, GOOD.stone, SUPPLY.stone],
    ];
    for (const [p, good, rate] of bits) {
      const s = supplyOf(ctx, p);
      expect(s[good]).toBeCloseTo(1000 * rate);
      for (const other of [GOOD.ore, GOOD.timber, GOOD.salt, GOOD.stone]) {
        if (other !== good) expect(s[other]).toBe(0);
      }
    }
    expect(supplyOf(ctx, 6)[GOOD.grain]).toBeCloseTo(1000 * 0.5 * SUPPLY.grain);
    expect(supplyOf(ctx, 5)[GOOD.grain]).toBeCloseTo(1000 * 0.5 * SUPPLY.floodplainGrain);
    expect(supplyOf(ctx, 4)[GOOD.fish]).toBeCloseTo(1000 * SUPPLY.fishResource);
    expect(supplyOf(ctx, 6)[GOOD.fish]).toBe(0);

    const herders = fixture(["herding"]);
    expect(supplyOf(herders, 6)[GOOD.grain]).toBe(0);
    expect(supplyOf(herders, 6)[GOOD.livestock]).toBeCloseTo(1000 * FOOD_OF.herding.livestock);
    const fishers = fixture(["fishing"]);
    expect(supplyOf(fishers, 4)[GOOD.fish]).toBeCloseTo(
      1000 * (FOOD_OF.fishing.fish + SUPPLY.fishResource),
    );
  });

  it("a city needs more timber than a village", () => {
    const ctx = fixture(["farming"]);
    const need = (urban: number): Float64Array => {
      const out = new Float64Array(GOODS.length);
      const year = {
        urban: new Float64Array(7).fill(urban),
        atWar: new Uint8Array(1),
        furs: false,
      };
      provinceNeed(ctx, 6, out, year);
      return out;
    };
    const village = need(0);
    const city = need(1000);
    expect(village[GOOD.timber]).toBeCloseTo(1000 * NEED.timber);
    expect(city[GOOD.timber]).toBeCloseTo(1000 * NEED.timberUrban);
    expect(city[GOOD.timber]).toBeGreaterThan(village[GOOD.timber]!);
    expect(village[GOOD.stone]).toBe(0);
    expect(city[GOOD.stone]).toBeCloseTo(1000 * NEED.stoneUrban);
    expect(city[GOOD.grain]).toBeCloseTo(1000 * NEED.food);
  });

  it("furs come from the cold woods, and only cold towns want them", () => {
    expect(supplyOf(fixture(["forest"]), 0)[GOOD.furs]).toBeCloseTo(1000 * SUPPLY.furs.forest);
    expect(supplyOf(fixture(["farming"]), 0)[GOOD.furs]).toBeCloseTo(1000 * SUPPLY.furs.others);
    expect(supplyOf(fixture(["forest"]), 6)[GOOD.furs]).toBe(0);
    const wanted = (p: number, furs: boolean): number => {
      const out = new Float64Array(GOODS.length);
      const year = { urban: new Float64Array(7).fill(500), atWar: new Uint8Array(1), furs };
      provinceNeed(fixture(["farming"]), p, out, year);
      return out[GOOD.furs]!;
    };
    expect(wanted(0, true)).toBeCloseTo(500 * NEED.fursUrban);
    expect(wanted(6, true)).toBe(0);
    expect(wanted(0, false)).toBe(0);
  });
});
