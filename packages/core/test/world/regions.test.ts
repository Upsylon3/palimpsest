import { describe, expect, it } from "vitest";
import { cellLatitudes } from "../../src/climate/latitude";
import { computePrecipitation } from "../../src/climate/precipitation";
import { computeTemperature } from "../../src/climate/temperature";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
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
function mask(mesh: Mesh, f: (x: number, y: number) => boolean): Uint8Array {
  const out = new Uint8Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) out[c] = f(mesh.x[c]!, mesh.y[c]!) ? 1 : 0;
  return out;
}

function noLakes(mesh: Mesh): Int32Array {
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

function lakeMap(mesh: Mesh, lakes: Lake[]): Int32Array {
  const lakeOf = noLakes(mesh);
  for (const lake of lakes) for (const c of lake.cells) lakeOf[c] = lake.id;
  return lakeOf;
}

/** Every `count` cells that are pairwise non-adjacent and off the map edge, ascending. */
function isolatedCells(mesh: Mesh, count: number): number[] {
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

function sumArea(mesh: Mesh, cells: Iterable<number>): number {
  let total = 0;
  for (const c of cells) total += mesh.area[c]!;
  return total;
}

interface World {
  mesh: Mesh;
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

const WORLDS = new Map<string, World>();
function world(seed: string): World {
  let w = WORLDS.get(seed);
  if (w === undefined) {
    w = realWorld(seed);
    WORLDS.set(seed, w);
  }
  return w;
}

/** Synthetic scene: ocean along the top and bottom edges, land between, one lake band across it. */
function coastToCoastScene(): { mesh: Mesh; isSea: Uint8Array; lakes: Lake[]; lakeOf: Int32Array } {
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
  it("counts land outside lakes, and the landmass areas sum to the land area", () => {
    const { mesh, isSea, lakeOf } = coastToCoastScene();
    const { landmasses } = findLandmasses(mesh, isSea, lakeOf);
    let landArea = 0;
    let landCells = 0;
    for (let c = 0; c < mesh.cellCount; c++) {
      if (isSea[c] === 0 && lakeOf[c]! < 0) {
        landArea += mesh.area[c]!;
        landCells++;
      }
    }
    const total = landmasses.reduce((s, l) => s + l.areaKm2, 0);
    expect(total / landArea).toBeCloseTo(1, 9);
    expect(landmasses.reduce((s, l) => s + l.cellCount, 0)).toBe(landCells);
  });

  it("does not split a land strip when a lake band crosses it coast to coast", () => {
    const { mesh, isSea, lakeOf } = coastToCoastScene();
    const { landmassOf, landmasses } = findLandmasses(mesh, isSea, lakeOf);
    expect(landmasses).toHaveLength(1);
    for (let c = 0; c < mesh.cellCount; c++) {
      if (isSea[c] === 1 || lakeOf[c]! >= 0) expect(landmassOf[c]).toBe(-1);
      else expect(landmassOf[c]).toBe(0);
    }
  });

  it("gives lake cells landmassOf -1 and leaves them out of the counts", () => {
    const { mesh, isSea, lakeOf, lakes } = coastToCoastScene();
    const { landmasses } = findLandmasses(mesh, isSea, lakeOf);
    const landCount = Array.from(isSea).filter((v) => v === 0).length;
    expect(landmasses[0]!.cellCount).toBe(landCount - lakes[0]!.cells.length);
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
    const m: Mesh = { ...mesh, area };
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

  it("throws RangeError on mismatched input lengths", () => {
    const mesh = tinyMesh();
    expect(() => findLandmasses(mesh, new Uint8Array(3), noLakes(mesh))).toThrow(RangeError);
    expect(() => findLandmasses(mesh, new Uint8Array(mesh.cellCount), new Int32Array(3))).toThrow(
      RangeError,
    );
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

  it("gives land cells waterBodyOf -1", () => {
    const { mesh, isSea, lakes } = coastToCoastScene();
    const { waterBodyOf } = findWaterBodies(mesh, isSea, lakes);
    for (let c = 0; c < mesh.cellCount; c++) {
      if (isSea[c] === 0 && !lakes[0]!.cells.includes(c)) expect(waterBodyOf[c]).toBe(-1);
    }
  });

  it("numbers oceans, seas and lakes together by lowest cell index", () => {
    const { mesh, isSea, lakes } = coastToCoastScene();
    const { waterBodyOf, waterBodies } = findWaterBodies(mesh, isSea, lakes);
    expect(waterBodies.map((b) => b.kind)).toEqual(["ocean", "lake", "ocean"]);
    waterBodies.forEach((b, i) => expect(b.id).toBe(i));
    let previous = -1;
    waterBodies.forEach((b) => {
      const first = waterBodyOf.indexOf(b.id);
      expect(first).toBeGreaterThan(previous);
      previous = first;
    });
  });

  it("throws RangeError on a mismatched length or an out-of-range lake cell", () => {
    const mesh = tinyMesh();
    expect(() => findWaterBodies(mesh, new Uint8Array(3), [])).toThrow(RangeError);
    const bad = [makeLake(0, [mesh.cellCount])];
    expect(() => findWaterBodies(mesh, new Uint8Array(mesh.cellCount), bad)).toThrow(RangeError);
  });
});

describe("regions on the real tiny worlds", () => {
  for (const seed of ["palimpsest", "a", "b"]) {
    it(`partitions every cell on '${seed}'`, () => {
      const { mesh, isSea, h } = world(seed);
      const land = findLandmasses(mesh, isSea, h.lakeOf);
      const water = findWaterBodies(mesh, isSea, h.lakes);
      for (let c = 0; c < mesh.cellCount; c++) {
        const lm = land.landmassOf[c]!;
        const wb = water.waterBodyOf[c]!;
        if (h.lakeOf[c]! >= 0) {
          expect(lm).toBe(-1);
          expect(water.waterBodies[wb]!.kind).toBe("lake");
        } else {
          expect(lm >= 0 !== wb >= 0).toBe(true);
          if (isSea[c] === 1) expect(water.waterBodies[wb]!.kind).not.toBe("lake");
        }
      }
      const total = sumArea(mesh, Array.from(mesh.area.keys()));
      const parts =
        land.landmasses.reduce((s, l) => s + l.areaKm2, 0) +
        water.waterBodies.reduce((s, b) => s + b.areaKm2, 0);
      expect(parts / total).toBeCloseTo(1, 9);
    });

    it(`gives each hydrology lake one lake body on '${seed}'`, () => {
      const { mesh, isSea, h } = world(seed);
      const water = findWaterBodies(mesh, isSea, h.lakes);
      const lakeBodies = water.waterBodies.filter((b) => b.kind === "lake");
      expect(lakeBodies).toHaveLength(h.lakes.length);
      for (const lake of h.lakes) {
        const id = water.waterBodyOf[lake.cells[0]!]!;
        expect(water.waterBodies[id]!.kind).toBe("lake");
        expect(water.waterBodies[id]!.areaKm2).toBeCloseTo(sumArea(mesh, lake.cells), 6);
      }
    });

    it(`numbers regions by lowest cell index on '${seed}'`, () => {
      const { mesh, isSea, h } = world(seed);
      const land = findLandmasses(mesh, isSea, h.lakeOf);
      const water = findWaterBodies(mesh, isSea, h.lakes);
      land.landmasses.forEach((l) => expect(l.id).toBe(land.landmasses.indexOf(l)));
      let previous = -1;
      for (const l of land.landmasses) {
        const first = land.landmassOf.indexOf(l.id);
        expect(first).toBeGreaterThan(previous);
        previous = first;
      }
      previous = -1;
      water.waterBodies.forEach((b) => expect(b.id).toBe(water.waterBodies.indexOf(b)));
      for (const b of water.waterBodies) {
        const first = water.waterBodyOf.indexOf(b.id);
        expect(first).toBeGreaterThan(previous);
        previous = first;
      }
    });

    it(`is deterministic on '${seed}'`, () => {
      const { mesh, isSea, h } = world(seed);
      const a = findLandmasses(mesh, isSea, h.lakeOf);
      const b = findLandmasses(mesh, isSea, h.lakeOf);
      expect(b).toEqual(a);
      expect(findWaterBodies(mesh, isSea, h.lakes)).toEqual(findWaterBodies(mesh, isSea, h.lakes));
    });
  }
});
