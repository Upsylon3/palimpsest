import { describe, expect, it } from "vitest";
import { cellLatitudes } from "../../src/climate/latitude";
import { computePrecipitation } from "../../src/climate/precipitation";
import { computeTemperature } from "../../src/climate/temperature";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { FlatMesh } from "../../src/geometry/mesh";
import { computeHydrology, type Hydrology } from "../../src/hydrology/hydrology";
import type { Lake } from "../../src/hydrology/lakes";
import { createStreams } from "../../src/rng/streams";
import { computeElevation } from "../../src/terrain/elevation";
import { erode } from "../../src/terrain/erosion";
import { assignPlates } from "../../src/terrain/plates";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import { findLandmasses, findWaterBodies } from "../../src/world/regions";
import { tinyMesh } from "../fixtures/synthetic";

/** 1 for every cell whose site satisfies `f`. */
function mask(mesh: FlatMesh, f: (x: number, y: number) => boolean): Uint8Array {
  const out = new Uint8Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) out[c] = f(mesh.x[c]!, mesh.y[c]!) ? 1 : 0;
  return out;
}

function noLakes(mesh: FlatMesh): Int32Array {
  return new Int32Array(mesh.cellCount).fill(-1);
}

function makeLake(id: number, cells: number[]): Lake {
  return {
    id,
    cells: Int32Array.from(cells.slice().sort((a, b) => a - b)),
    surface: 0,
    endorheic: true,
    outlet: -1,
    inflow: 0,
    outflow: 0,
  };
}

function lakeMap(mesh: FlatMesh, lakes: Lake[]): Int32Array {
  const lakeOf = noLakes(mesh);
  for (const lake of lakes) for (const c of lake.cells) lakeOf[c] = lake.id;
  return lakeOf;
}

/** Every `count` cells that are pairwise non-adjacent and off the map edge, ascending. */
function isolatedCells(mesh: FlatMesh, count: number): number[] {
  const picked: number[] = [];
  const blocked = new Uint8Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount && picked.length < count; c++) {
    if (blocked[c] === 1 || mesh.isMapEdge[c] === 1) continue;
    picked.push(c);
    blocked[c] = 1;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      blocked[mesh.neighborList[k]!] = 1;
    }
  }
  return picked;
}

function sumArea(mesh: FlatMesh, cells: Iterable<number>): number {
  let total = 0;
  for (const c of cells) total += mesh.area[c]!;
  return total;
}

interface World {
  mesh: FlatMesh;
  isSea: Uint8Array;
  h: Hydrology;
}

function realWorld(seed: string): World {
  const s = resolveSettings({ seed, size: "tiny" });
  const streams = createStreams(seed);
  const mesh = createFlatMesh(SIZE_TABLE.tiny, streams("mesh"));
  const plates = assignPlates(mesh, s, streams("plates"));
  const elevation = erode(mesh, computeElevation(mesh, plates, s, streams("elevation")), s);
  const latitude = cellLatitudes(mesh, s);
  const temperature = computeTemperature(mesh, elevation, latitude);
  const precipitation = computePrecipitation(
    mesh,
    elevation,
    latitude,
    temperature,
    streams("climate"),
  );
  const isSea = new Uint8Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) isSea[c] = elevation[c]! < 0 ? 1 : 0;
  const h = computeHydrology(mesh, elevation, precipitation, temperature, isSea);
  return { mesh, isSea, h };
}

/** Synthetic scene: ocean along the top and bottom edges, land between, one lake band across it. */
function coastToCoastScene(): {
  mesh: FlatMesh;
  isSea: Uint8Array;
  lakes: Lake[];
  lakeOf: Int32Array;
} {
  const mesh = tinyMesh();
  const isSea = mask(mesh, (_x, y) => y < 200 || y > 800);
  const band: number[] = [];
  for (let c = 0; c < mesh.cellCount; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    if (x >= 700 && x < 760 && y >= 200 && y <= 800) band.push(c);
  }
  const lakes = [makeLake(0, band)];
  return { mesh, isSea, lakes, lakeOf: lakeMap(mesh, lakes) };
}

describe("findLandmasses", () => {
  it("counts land outside lakes, and does not split it where a lake crosses it coast to coast", () => {
    const { mesh, isSea, lakeOf } = coastToCoastScene();
    const { landmassOf, landmasses } = findLandmasses(mesh, isSea, lakeOf);
    expect(landmasses).toHaveLength(1);
    const land: number[] = [];
    for (let c = 0; c < mesh.cellCount; c++) {
      const dry = isSea[c] === 0 && lakeOf[c]! < 0;
      expect(landmassOf[c]).toBe(dry ? 0 : -1);
      if (dry) land.push(c);
    }
    expect(landmasses[0]!.cellCount).toBe(land.length);
    expect(landmasses[0]!.areaKm2 / sumArea(mesh, land)).toBeCloseTo(1, 9);
  });

  it("classifies by area with inclusive thresholds", () => {
    const mesh = tinyMesh();
    const picks = isolatedCells(mesh, 5);
    const isSea = mask(mesh, () => true);
    for (const c of picks) isSea[c] = 0;
    const area = Float64Array.from(mesh.area);
    const sizes = [500_000, 499_999.5, 1_000, 999.5, 1];
    picks.forEach((c, i) => {
      area[c] = sizes[i]!;
    });
    const m: FlatMesh = { ...mesh, area };
    const { landmasses } = findLandmasses(m, isSea, noLakes(m));
    expect(landmasses.map((l) => [l.areaKm2, l.kind])).toEqual([
      [500_000, "continent"],
      [499_999.5, "island"],
      [1_000, "island"],
      [999.5, "islet"],
      [1, "islet"],
    ]);
  });

  it("numbers landmasses by lowest counted cell, skipping lake-only components", () => {
    const mesh = tinyMesh();
    const picks = isolatedCells(mesh, 4);
    const isSea = mask(mesh, () => true);
    for (const c of picks) isSea[c] = 0;
    // The third pick is a lake cell: its component has no counted cell, so it is no landmass.
    const lakes = [makeLake(0, [picks[2]!])];
    const lakeOf = lakeMap(mesh, lakes);
    const { landmassOf, landmasses } = findLandmasses(mesh, isSea, lakeOf);
    expect(landmasses).toHaveLength(3);
    expect(landmassOf[picks[0]!]).toBe(0);
    expect(landmassOf[picks[1]!]).toBe(1);
    expect(landmassOf[picks[2]!]).toBe(-1);
    expect(landmassOf[picks[3]!]).toBe(2);
    landmasses.forEach((l, i) => expect(l.id).toBe(i));
  });
});

describe("findWaterBodies", () => {
  it("gives edge-connected sea an ocean kind and an enclosed sea a sea kind", () => {
    const mesh = tinyMesh();
    const westOcean = mask(mesh, (x) => x < 200);
    const inner = mask(mesh, (x, y) => x >= 400 && x <= 1200 && y >= 300 && y <= 700);
    const isSea = new Uint8Array(mesh.cellCount);
    for (let c = 0; c < mesh.cellCount; c++)
      isSea[c] = westOcean[c] === 1 || inner[c] === 1 ? 1 : 0;
    const { waterBodyOf, waterBodies } = findWaterBodies(mesh, isSea, []);
    const oceanCell = mesh.cellAt(100, 500);
    const innerCell = mesh.cellAt(800, 500);
    expect(waterBodies[waterBodyOf[oceanCell]!]!.kind).toBe("ocean");
    expect(waterBodies[waterBodyOf[innerCell]!]!.kind).toBe("sea");
    expect(waterBodies.map((b) => b.kind)).toEqual(["ocean", "sea"]);
  });

  it("gives each lake exactly one lake body covering its cells", () => {
    const { mesh, isSea, lakes } = coastToCoastScene();
    const { waterBodyOf, waterBodies } = findWaterBodies(mesh, isSea, lakes);
    const lakeBodies = waterBodies.filter((b) => b.kind === "lake");
    expect(lakeBodies).toHaveLength(1);
    const body = lakeBodies[0]!;
    expect(body.areaKm2 / sumArea(mesh, lakes[0]!.cells)).toBeCloseTo(1, 9);
    for (const c of lakes[0]!.cells) expect(waterBodyOf[c]).toBe(body.id);
  });
});

describe("regions on the real tiny worlds", () => {
  it("share out every cell, give each lake one body and number regions by their lowest cell", () => {
    for (const seed of ["palimpsest", "a", "b"]) {
      const { mesh, isSea, h } = realWorld(seed);
      const land = findLandmasses(mesh, isSea, h.lakeOf);
      const water = findWaterBodies(mesh, isSea, h.lakes);
      for (let c = 0; c < mesh.cellCount; c++) {
        const lm = land.landmassOf[c]!;
        const wb = water.waterBodyOf[c]!;
        expect(lm >= 0 !== wb >= 0).toBe(true);
        if (wb >= 0) expect(water.waterBodies[wb]!.kind === "lake").toBe(h.lakeOf[c]! >= 0);
      }
      const parts = [...land.landmasses, ...water.waterBodies].reduce((s, x) => s + x.areaKm2, 0);
      expect(parts / sumArea(mesh, mesh.area.keys())).toBeCloseTo(1, 9);
      expect(water.waterBodies.filter((b) => b.kind === "lake")).toHaveLength(h.lakes.length);
      for (const lake of h.lakes) {
        const body = water.waterBodies[water.waterBodyOf[lake.cells[0]!]!]!;
        expect(body.areaKm2).toBeCloseTo(sumArea(mesh, lake.cells), 6);
      }
      for (const [of, regions] of [
        [land.landmassOf, land.landmasses],
        [water.waterBodyOf, water.waterBodies],
      ] as const) {
        const first = regions.map((x) => of.indexOf(x.id));
        expect(first).toEqual([...first].sort((a, b) => a - b));
        expect(regions.map((x) => x.id)).toEqual([...regions.keys()]);
      }
    }
  });
});
