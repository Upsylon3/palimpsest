import { describe, expect, it } from "vitest";
import { Biome, classifyBiome, computeBiomes } from "../../src/biomes/biomes";
import type { FlatMesh } from "../../src/geometry/mesh";
import { computeHydrology, type Hydrology } from "../../src/hydrology/hydrology";
import { elevationFrom, tinyMesh } from "../fixtures/synthetic";

describe("classifyBiome", () => {
  const cases: Array<[string, number, number, number, boolean, number]> = [
    // Alpine: high and cold; it beats wetness.
    ["alpine above 2500 m below 3 °C", 0, 500, 2500, false, Biome.Alpine],
    ["alpine beats wet", 2, 100, 3000, true, Biome.Alpine],
    ["T = 3 is not alpine", 3, 500, 2500, false, Biome.Taiga],
    ["elevation 2499.9 is not alpine", 0, 500, 2499.9, false, Biome.Taiga],
    // Wetland: a wet cell beats every temperature band below the alpine one.
    ["wet temperate cell", 15, 800, 100, true, Biome.Wetland],
    ["wet beats Ice", -10, 200, 100, true, Biome.Wetland],
    // Ice below -8 °C.
    ["Ice", -20, 100, 0, false, Biome.Ice],
    ["T = -8.5 is Ice", -8.5, 100, 0, false, Biome.Ice],
    ["T = -8 is not Ice", -8, 100, 0, false, Biome.Tundra],
    // Tundra between -8 and -2 °C, and below 300 mm in the cold band.
    ["Tundra", -5, 100, 0, false, Biome.Tundra],
    ["T = -2 is not Tundra", -2, 400, 0, false, Biome.Taiga],
    ["T = -2.5 is Tundra", -2.5, 400, 0, false, Biome.Tundra],
    ["cold band dry is Tundra", 0, 299, 0, false, Biome.Tundra],
    // Taiga between -2 and 4 °C with at least 300 mm.
    ["Taiga", 0, 300, 0, false, Biome.Taiga],
    ["Taiga near 4 °C", 3.9, 800, 0, false, Biome.Taiga],
    ["T = 4 leaves the cold band", 4, 200, 0, false, Biome.Desert],
    // Temperate band, 4 to 18 °C.
    ["Desert at P < 250", 10, 249, 0, false, Biome.Desert],
    ["P = 250 is not Desert", 10, 250, 0, false, Biome.TemperateGrassland],
    ["TemperateGrassland below 12 °C", 11.9, 400, 0, false, Biome.TemperateGrassland],
    ["P = 499 is not forest", 10, 499, 0, false, Biome.TemperateGrassland],
    ["Shrubland from 12 °C", 12, 400, 0, false, Biome.Shrubland],
    ["Shrubland just below 18 °C", 17.9, 499, 0, false, Biome.Shrubland],
    ["TemperateForest at P = 500", 10, 500, 0, false, Biome.TemperateForest],
    ["TemperateForest wet and warm", 17.9, 600, 0, false, Biome.TemperateForest],
    // Hot band, 18 °C and above.
    ["T = 18 is hot", 18, 299, 0, false, Biome.Desert],
    ["Desert at P < 300 hot", 25, 100, 0, false, Biome.Desert],
    ["P = 300 hot is Savanna", 18, 300, 0, false, Biome.Savanna],
    ["Savanna", 25, 500, 0, false, Biome.Savanna],
    ["P = 999 hot is Savanna", 25, 999, 0, false, Biome.Savanna],
    ["P = 1000 hot is TropicalForest", 25, 1000, 0, false, Biome.TropicalForest],
    ["TropicalForest", 28, 2500, 0, false, Biome.TropicalForest],
  ];

  it("classifies every case of the table", () => {
    for (const [, t, p, elevation, wet, expected] of cases) {
      expect(classifyBiome(t, p, elevation, wet)).toBe(expected);
    }
  });
});

/** Sea for x < 320 km, flat land at 100 m elsewhere. */
function world() {
  const mesh = tinyMesh();
  const n = mesh.cellCount;
  const elevation = elevationFrom(mesh, (x) => (x < 320 ? -1000 : 100));
  const isSea = new Uint8Array(n);
  for (let c = 0; c < n; c++) isSea[c] = elevation[c]! < 0 ? 1 : 0;
  const temperature = new Float32Array(n).fill(15);
  const precipitation = new Float32Array(n).fill(400);
  const hydro = computeHydrology(mesh, elevation, precipitation, temperature, isSea);
  return { mesh, elevation, isSea, temperature, precipitation, hydro };
}

/** A hydrology copy with no lakes, whose downhill and discharge can be overridden. */
function noLakes(base: Hydrology, n: number): Hydrology {
  return {
    ...base,
    downhill: Int32Array.from(base.downhill),
    discharge: Float32Array.from(base.discharge),
    lakeOf: new Int32Array(n).fill(-1),
  };
}

/** A land cell in the interior and its first downstream neighbour. */
function interiorCell(mesh: FlatMesh): { c: number; d: number } {
  const c = mesh.cellAt(800, 500);
  return { c, d: mesh.neighborList[mesh.neighborStart[c]!]! };
}

describe("computeBiomes", () => {
  it("gives Ocean for sea cells and the classified biome for land", () => {
    const { mesh, elevation, temperature, precipitation, isSea, hydro } = world();
    const out = computeBiomes(mesh, elevation, temperature, precipitation, hydro, isSea);
    // 15 °C and 400 mm is never wet (P < 600), so every land cell is Shrubland.
    for (let c = 0; c < mesh.cellCount; c++) {
      const expected = isSea[c] === 1 ? Biome.Ocean : Biome.Shrubland;
      expect(out[c]).toBe(expected);
    }
    expect(classifyBiome(15, 400, 100, false)).toBe(Biome.Shrubland);
  });

  it("gives Lake for lake cells and keeps Ocean above Lake", () => {
    const { mesh, elevation, temperature, precipitation, isSea, hydro } = world();
    const n = mesh.cellCount;
    const h = noLakes(hydro, n);
    const { c: lakeCell } = interiorCell(mesh);
    let seaCell = 0;
    while (isSea[seaCell] !== 1) seaCell++;
    h.lakeOf[lakeCell] = 0;
    h.lakeOf[seaCell] = 0;
    const out = computeBiomes(mesh, elevation, temperature, precipitation, h, isSea);
    expect(out[lakeCell]).toBe(Biome.Lake);
    expect(out[seaCell]).toBe(Biome.Ocean);
  });

  it("gives Wetland for a flat, wet river cell and not on a steep slope", () => {
    const { mesh, isSea, hydro } = world();
    const n = mesh.cellCount;
    const temperature = new Float32Array(n).fill(15);
    const precipitation = new Float32Array(n).fill(700);
    const { c, d } = interiorCell(mesh);
    const h = noLakes(hydro, n);
    h.downhill[c] = d;
    h.discharge[c] = 50;
    const flat = elevationFrom(mesh, () => 100);
    expect(computeBiomes(mesh, flat, temperature, precipitation, h, isSea)[c]).toBe(Biome.Wetland);

    const steep = Float32Array.from(flat);
    steep[c] = 100 + 2 * mesh.distance(c, d);
    expect(computeBiomes(mesh, steep, temperature, precipitation, h, isSea)[c]).toBe(
      Biome.TemperateForest,
    );
  });

  it("treats a dry-basin sink as flat, and needs at least 30 m³/s", () => {
    const { mesh, isSea } = world();
    const n = mesh.cellCount;
    const temperature = new Float32Array(n).fill(15);
    const precipitation = new Float32Array(n).fill(700);
    const flat = elevationFrom(mesh, () => 100);
    const { c, d } = interiorCell(mesh);
    const h = noLakes(world().hydro, n);

    h.downhill[c] = -1;
    h.discharge[c] = 50;
    expect(computeBiomes(mesh, flat, temperature, precipitation, h, isSea)[c]).toBe(Biome.Wetland);

    h.downhill[c] = d;
    h.discharge[c] = 10;
    expect(computeBiomes(mesh, flat, temperature, precipitation, h, isSea)[c]).toBe(
      Biome.TemperateForest,
    );
  });

  it("rejects inputs whose length does not match the mesh", () => {
    const { mesh, elevation, temperature, precipitation, isSea, hydro } = world();
    const short = new Float32Array(mesh.cellCount - 1);
    expect(() => computeBiomes(mesh, short, temperature, precipitation, hydro, isSea)).toThrow(
      RangeError,
    );
    expect(() => computeBiomes(mesh, elevation, temperature, short, hydro, isSea)).toThrow(
      RangeError,
    );
    expect(() =>
      computeBiomes(mesh, elevation, temperature, precipitation, hydro, new Uint8Array(3)),
    ).toThrow(RangeError);
  });
});
