import { describe, expect, it } from "vitest";
import {
  FOOD_OF,
  FOOD_SOLD,
  NEED_FOOD,
  SUPPLY,
  balance,
  economyYear,
  provinceNeed,
  provinceSupply,
  type EconomyYear,
} from "../../src/history/economy";
import { GOOD, GOODS, GOOD_DEFS } from "../../src/history/goods";
import type { SimContext } from "../../src/history/simulate";
import { stateAt } from "../../src/history/state";
import { Biome } from "../../src/biomes/biomes";
import { Resource } from "../../src/land/land";
import type { Way } from "../../src/peoples/ways";
import { generateWorld } from "../../src/world/generate";

/**
 * Seven one-cell provinces of 1 000 people and 100 km², each cell with one resource (the last with
 * none), fertility 0.5, of a people with this way of life. The first province is cold woods where
 * the mean year is freezing, the others are warm grassland. All of it lies low, dry and inland.
 */
function fixture(subsistence: Way): SimContext {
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
      mesh: {
        kind: "flat",
        width: 100,
        height: n,
        cellCount: n,
        neighborStart: new Uint32Array(n + 1),
        neighborList: new Uint32Array(0),
      },
      isLand: new Uint8Array(n).fill(1),
      elevation: new Float32Array(n).fill(100),
      precipitation: new Float32Array(n).fill(500),
      hydrology: { discharge: new Float32Array(n) },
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
      provincePeople: new Int32Array(n),
      provinceOwner: new Int32Array(n),
      provinceReligion: new Int32Array(n),
      realmReligion: new Int32Array(1),
    },
    society: { peoples: [{ culture: { subsistence } }] },
  } as unknown as SimContext;
}

/** A year without rare goods and crafts, with so many town dwellers in each province. */
const yearOf = (urban: number): EconomyYear => ({
  urban: new Float64Array(7).fill(urban),
  court: new Float64Array(7),
  atWar: new Uint8Array(1),
  rare: new Int32Array(7),
  made: new Map(),
  rules: new Map(),
});

const supplyOf = (ctx: SimContext, p: number): Float64Array => {
  const out = new Float64Array(GOODS.length);
  provinceSupply(ctx, p, out, yearOf(0));
  return out;
};

const needOf = (p: number, urban: number): Float64Array => {
  const out = new Float64Array(GOODS.length);
  provinceNeed(fixture("farming"), p, out, yearOf(urban));
  return out;
};

describe("economy", () => {
  it("supply follows resources and subsistence", () => {
    const ctx = fixture("farming");
    const bits: [number, number, number][] = [
      [0, GOOD.ore, 1000 * SUPPLY.ore],
      // Only so many live from 100 km² of woods.
      [1, GOOD.timber, 100 * SUPPLY.woodland * SUPPLY.timber],
      [2, GOOD.salt, 1000 * SUPPLY.salt],
      [3, GOOD.stone, 1000 * SUPPLY.stone],
    ];
    for (const [p, good, made] of bits) {
      const s = supplyOf(ctx, p);
      expect(s[good]).toBeCloseTo(made);
      for (const other of [GOOD.ore, GOOD.timber, GOOD.salt, GOOD.stone]) {
        if (other !== good) expect(s[other]).toBe(0);
      }
    }
    expect(supplyOf(ctx, 6)[GOOD.grain]).toBeCloseTo(1000 * 0.5 * SUPPLY.grain);
    expect(supplyOf(ctx, 5)[GOOD.grain]).toBeCloseTo(1000 * 0.5 * SUPPLY.floodplainGrain);
    expect(supplyOf(ctx, 4)[GOOD.fish]).toBeCloseTo(1000 * SUPPLY.fishResource);
    expect(supplyOf(ctx, 6)[GOOD.fish]).toBe(0);

    const herders = fixture("herding");
    expect(supplyOf(herders, 6)[GOOD.grain]).toBe(0);
    expect(supplyOf(herders, 6)[GOOD.livestock]).toBeCloseTo(1000 * FOOD_OF.herding.livestock);
    expect(supplyOf(fixture("fishing"), 4)[GOOD.fish]).toBeCloseTo(
      1000 * (FOOD_OF.fishing.fish + SUPPLY.fishResource),
    );
    expect(supplyOf(fixture("forest"), 0)[GOOD.furs]).toBeCloseTo(1000 * SUPPLY.furs.forest);
  });

  it("a city wants more than a village, and furs only where it is cold", () => {
    const [village, city] = [needOf(6, 0), needOf(6, 1000)];
    expect(city[GOOD.timber]).toBeGreaterThan(village[GOOD.timber]!);
    expect(village[GOOD.stone]).toBe(0);
    expect(city[GOOD.stone]).toBeCloseTo(1000 * GOOD_DEFS.stone.wants.town!);
    expect(city[GOOD.grain]).toBeCloseTo(1000 * NEED_FOOD);
    expect(needOf(0, 500)[GOOD.furs]).toBeCloseTo(500 * GOOD_DEFS.furs.wants.cold!);
    expect(needOf(6, 500)[GOOD.furs]).toBe(0);
  });

  it("people and courts want what their faith allows", () => {
    const wants = (faith: number): Float64Array => {
      const rule = { good: GOOD.wine, wants: 0, makes: 0 };
      const year = { ...yearOf(500), court: new Float64Array(7).fill(200) };
      const out = new Float64Array(GOODS.length);
      provinceNeed(fixture("farming"), 6, out, { ...year, rules: new Map([[faith, [rule]]]) });
      return out;
    };
    // Everybody in the fixture follows the first faith: a rule of another one changes nothing.
    const [dry, usual] = [wants(0), wants(1)];
    expect([dry[GOOD.wine], usual[GOOD.wine]! > 0]).toEqual([0, true]);
    dry[GOOD.wine] = usual[GOOD.wine]!;
    expect(dry).toEqual(usual);
  });

  it("people eat of each food in proportion to what they have", () => {
    const left = new Float64Array(GOODS.length);
    const supply = new Float64Array(GOODS.length);
    const need = new Float64Array(GOODS.length);
    supply[GOOD.grain] = 900;
    supply[GOOD.fish] = 300;
    need[GOOD.grain] = 1000;
    balance(supply, need, left);
    expect(left[GOOD.grain]).toBeCloseTo(FOOD_SOLD * 150);
    expect(left[GOOD.fish]).toBeCloseTo(FOOD_SOLD * 50);
    need[GOOD.grain] = 1500;
    balance(supply, need, left);
    expect([left[GOOD.grain], left[GOOD.fish]]).toEqual([FOOD_SOLD * -300, 0]);
  });

  it("a rare good comes only from where it was found, for as long as it lasts", () => {
    const world = generateWorld({ seed: "a", size: "tiny" });
    const h = world.society.history;
    const s = h.sources[0]!;
    expect(h.sources.length).toBeGreaterThan(0);
    const at = s.provinces[0]!;
    const makes = (year: number, spent = s.spent): boolean => {
      const society = { ...world.society, history: { ...h, sources: [{ ...s, spent }] } };
      const state = { ...stateAt(h, h.years), year };
      state.provincePopulation = state.provincePopulation.map((v) => Math.max(v, 1));
      state.provincePeople = state.provincePeople.map((v) => Math.max(v, 0));
      const ctx = { world, society, state };
      const out = new Float64Array(GOODS.length);
      provinceSupply(ctx, at, out, economyYear(ctx, year));
      return out[GOOD[s.good]]! > 0;
    };
    expect(makes(s.found - 1)).toBe(false);
    expect(makes(s.found)).toBe(true);
    expect(makes(s.found + 10, s.found + 10)).toBe(false);
  });
});
