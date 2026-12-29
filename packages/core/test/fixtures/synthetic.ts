import { Biome } from "../../src/biomes/biomes";
import type { FlatGeography } from "../../src/world/types";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { FlatMesh } from "../../src/geometry/mesh";
import { createStreams } from "../../src/rng/streams";

/** A small mesh for fast tests: 1600 x 1000 km, spacing 40 km. */
export function tinyMesh(seed = "palimpsest"): FlatMesh {
  return createFlatMesh({ width: 1600, height: 1000, spacing: 40 }, createStreams(seed)("mesh"));
}

/** Samples `f` at every cell site. */
export function elevationFrom(mesh: FlatMesh, f: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) out[c] = f(mesh.x[c]!, mesh.y[c]!);
  return out;
}

/** Everything `landTerrain` lets a test choose; the rest is flat, temperate land. */
export interface LandTerrainOptions {
  /** Elevation by position, m. Default: sea (-1000) for x < 320 km, else 100. */
  elevation?: (x: number, y: number) => number;
  /** Biome of every land cell. Default Desert. */
  biome?: Biome;
  temperature?: number;
  /** Discharge by cell, m³/s; the default is 0 everywhere. */
  discharge?: (c: number) => number;
  /** Downhill cell by cell, -1 by default. */
  downhill?: (c: number) => number;
}

/**
 * A constructed geography for the land stage: the tiny mesh, the given elevation, one biome on
 * all land, no lakes, a single plate. Only the fields the land stage reads are meaningful.
 */
export function landTerrain(options: LandTerrainOptions = {}): {
  mesh: FlatMesh;
  g: FlatGeography;
} {
  const mesh = tinyMesh();
  const n = mesh.cellCount;
  const elevation = elevationFrom(mesh, options.elevation ?? ((x) => (x < 320 ? -1000 : 100)));
  const isLand = new Uint8Array(n);
  const biome = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    isLand[c] = elevation[c]! >= 0 ? 1 : 0;
    biome[c] = isLand[c] === 1 ? (options.biome ?? Biome.Desert) : Biome.Ocean;
  }
  const discharge = new Float32Array(n);
  const downhill = new Int32Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    if (options.discharge) discharge[c] = options.discharge(c);
    if (options.downhill) downhill[c] = options.downhill(c);
  }
  const g = {
    mesh,
    isLand,
    elevation,
    plateOf: new Uint16Array(n),
    plates: [],
    latitude: new Float64Array(n),
    temperature: new Float32Array(n).fill(options.temperature ?? 15),
    precipitation: new Float32Array(n),
    hydrology: {
      downhill,
      discharge,
      lakeOf: new Int32Array(n).fill(-1),
      lakes: [],
      rivers: [],
      dryBasins: new Int32Array(0),
    },
    biome,
    landmassOf: new Int32Array(n).fill(-1),
    landmasses: [],
    waterBodyOf: new Int32Array(n).fill(-1),
    waterBodies: [],
    volcanoes: new Int32Array(0),
  } as FlatGeography;
  return { mesh, g };
}
