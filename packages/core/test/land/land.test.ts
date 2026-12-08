import { beforeAll, describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { computeLand, Resource, type Land } from "../../src/land/land";
import { meshFromData } from "../../src/geometry/flat-mesh";
import { createStreams } from "../../src/rng/streams";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { landTerrain } from "../fixtures/synthetic";

const rng = () => createStreams("land-test")("land");

/** An interior land cell and one of its neighbours. */
function interior(mesh: ReturnType<typeof landTerrain>["mesh"]) {
  const c = mesh.cellAt(1000, 500);
  return { c, r: mesh.neighborList[mesh.neighborStart[c]!]! };
}

describe("computeLand on constructed terrain", () => {
  it("gives a TemperateForest cell a capacity of 30 people per km²", () => {
    const { mesh, g } = landTerrain({ biome: Biome.TemperateForest });
    const land = computeLand(mesh, g, rng());
    const c = mesh.cellAt(1000, 500);
    expect(land.capacity[c]).toBe(Math.fround(30 * mesh.area[c]!));
    expect(land.fertility[c]).toBeCloseTo(0.75, 6);
    expect(land.resources[c]! & Resource.Timber).toBe(Resource.Timber);
  });

  it("gives Timber to every forest biome, Taiga included, and to no other", () => {
    for (const biome of [Biome.TemperateForest, Biome.TropicalForest, Biome.Taiga]) {
      const { mesh, g } = landTerrain({ biome });
      const c = mesh.cellAt(1000, 500);
      expect(computeLand(mesh, g, rng()).resources[c]! & Resource.Timber).toBe(Resource.Timber);
    }
    const { mesh, g } = landTerrain({ biome: Biome.Shrubland });
    const c = mesh.cellAt(1000, 500);
    expect(computeLand(mesh, g, rng()).resources[c]! & Resource.Timber).toBe(0);
  });

  it("gives a Desert cell beside a 100 m³/s river a capacity of 40 people per km²", () => {
    const base = landTerrain();
    const { c, r } = interior(base.mesh);
    const { mesh, g } = landTerrain({ discharge: (x) => (x === r ? 100 : 0) });
    const land = computeLand(mesh, g, rng());
    expect(land.capacity[c]).toBe(Math.fround(40 * mesh.area[c]!));
    expect(land.fertility[c]).toBe(1);
    expect(land.resources[c]! & Resource.Floodplain).toBe(Resource.Floodplain);
  });

  it("gives no floodplain bonus at 500 m or above, and halves density above 1500 m", () => {
    const hi = landTerrain({
      biome: Biome.TemperateForest,
      elevation: (x) => (x < 320 ? -1000 : 1600),
      discharge: () => 100,
    });
    const c = hi.mesh.cellAt(1000, 500);
    const land = computeLand(hi.mesh, hi.g, rng());
    expect(land.capacity[c]).toBe(Math.fround(15 * hi.mesh.area[c]!));
    expect(land.resources[c]! & Resource.Floodplain).toBe(0);
  });

  it("multiplies density by 0.3 below 0 °C", () => {
    const { mesh, g } = landTerrain({ biome: Biome.Taiga, temperature: -5 });
    const c = mesh.cellAt(1000, 500);
    expect(computeLand(mesh, g, rng()).capacity[c]).toBe(Math.fround(0.9 * mesh.area[c]!));
  });

  it("adds 3 people per km² and Fish on a coast", () => {
    const { mesh, g } = landTerrain({ biome: Biome.TemperateGrassland });
    const land = computeLand(mesh, g, rng());
    let coast = -1;
    for (let c = 0; c < mesh.cellCount && coast < 0; c++) {
      if (g.isLand[c] !== 1) continue;
      for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
        if (g.isLand[mesh.neighborList[i]!] !== 1) coast = c;
      }
    }
    expect(land.capacity[coast]).toBe(Math.fround(28 * mesh.area[coast]!));
    expect(land.resources[coast]! & Resource.Fish).toBe(Resource.Fish);
  });

  it("gives water and Ice cells no capacity, and every value is finite and not negative", () => {
    const { mesh, g } = landTerrain({ biome: Biome.Ice, temperature: -20 });
    const land = computeLand(mesh, g, rng());
    for (let c = 0; c < mesh.cellCount; c++) {
      // Ice carries no people, a coastal Ice cell included, though it keeps its Fish flag.
      expect(land.capacity[c]).toBe(0);
      expect(land.fertility[c]).toBe(0);
      expect(Number.isFinite(land.capacity[c]!)).toBe(true);
      expect(land.capacity[c]!).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(land.fertility[c]!)).toBe(true);
    }
    const shore = mesh.cellAt(340, 500);
    expect(g.isLand[shore]).toBe(1);
    expect(land.resources[shore]! & Resource.Fish).toBe(Resource.Fish);
    const sea = mesh.cellAt(100, 500);
    expect(land.capacity[sea]).toBe(0);
    expect(land.siteQuality[sea]).toBe(0);
    expect(land.resources[sea]).toBe(0);
  });

  it("takes the same stream to the same result", () => {
    const { mesh, g } = landTerrain({ biome: Biome.Savanna, elevation: () => 800 });
    const a = computeLand(mesh, g, rng());
    const b = computeLand(mesh, g, rng());
    expect(b).toEqual(a);
    expect(a.resources.some((r) => (r & Resource.Ore) !== 0)).toBe(true);
  });
});

describe("computeLand on standard 'palimpsest'", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "standard" });
  }, 120_000);

  function totals(land: Land, w: World) {
    const m = w.geography.mesh;
    let capacity = 0;
    let area = 0;
    let landCells = 0;
    let ore = 0;
    for (let c = 0; c < m.cellCount; c++) {
      capacity += land.capacity[c]!;
      if (w.geography.isLand[c] !== 1) continue;
      area += m.area[c]!;
      landCells++;
      if ((land.resources[c]! & Resource.Ore) !== 0) ore++;
    }
    return { capacity, density: capacity / area, ore: ore / landCells };
  }

  it("feeds between 20 and 200 million people at a mean density of 5 to 40 per km²", () => {
    const t = totals(world.land, world);
    expect(t.capacity).toBeGreaterThan(20e6);
    expect(t.capacity).toBeLessThan(200e6);
    expect(t.density).toBeGreaterThan(5);
    expect(t.density).toBeLessThan(40);
  });

  it("puts Ore on at least 1 % of land cells", () => {
    expect(totals(world.land, world).ore).toBeGreaterThanOrEqual(0.01);
  });

  it("keeps fertility and site quality in [0, 1] and capacity finite", () => {
    const { land } = world;
    for (let c = 0; c < land.capacity.length; c++) {
      expect(land.fertility[c]!).toBeGreaterThanOrEqual(0);
      expect(land.fertility[c]!).toBeLessThanOrEqual(1);
      expect(land.siteQuality[c]!).toBeGreaterThanOrEqual(0);
      expect(land.siteQuality[c]!).toBeLessThanOrEqual(1);
      expect(Number.isFinite(land.capacity[c]!)).toBe(true);
      expect(land.capacity[c]!).toBeGreaterThanOrEqual(0);
    }
  });

  it("gives the same Land for the same seed", () => {
    const again = computeLand(
      meshFromData(world.geography.mesh),
      world.geography,
      createStreams("palimpsest")("land"),
    );
    expect(again).toEqual(world.land);
  });
});
