import type { Mesh } from "../geometry/mesh";
import type { Hydrology } from "../hydrology/hydrology";

export const Biome = {
  Ocean: 0,
  Lake: 1,
  Ice: 2,
  Tundra: 3,
  Taiga: 4,
  TemperateForest: 5,
  TemperateGrassland: 6,
  Shrubland: 7,
  Desert: 8,
  Savanna: 9,
  TropicalForest: 10,
  Wetland: 11,
  Alpine: 12,
} as const;
export type Biome = (typeof Biome)[keyof typeof Biome];

/** Discharge at or above which a land cell is a wetland candidate, m³/s. */
const WET_DISCHARGE = 30;
/** Local downhill slope below which a cell is flat enough to be a wetland, m/km. */
const WET_SLOPE = 0.5;
/** Precipitation at or above which a wetland candidate is wet enough, mm/yr. */
const WET_PRECIPITATION = 600;

/**
 * Mean temperatures below which ice and tundra lie, °C, and the least rain of a northern forest,
 * mm/yr. A map reaches only a little into the cold; on a planet the lands go on to the poles, and
 * there these are as on Earth.
 */
const COLD = {
  flat: { ice: -8, tundra: -2, forestRain: 300 },
  round: { ice: -14, tundra: -7, forestRain: 200 },
};

/**
 * Biome of a land cell from its mean temperature (°C), precipitation (mm/yr), elevation (m)
 * and whether it is wet. Checked in order: alpine, wetland, then temperature bands.
 */
export function classifyBiome(
  t: number,
  p: number,
  elevation: number,
  wet: boolean,
  kind: Mesh["kind"] = "flat",
): Biome {
  const cold = COLD[kind];
  if (elevation >= 2500 && t < 3) return Biome.Alpine;
  if (wet) return Biome.Wetland;
  if (t < cold.ice) return Biome.Ice;
  if (t < cold.tundra) return Biome.Tundra;
  if (t < 4) return p >= cold.forestRain ? Biome.Taiga : Biome.Tundra;
  if (t < 18) {
    if (p < 250) return Biome.Desert;
    if (p < 500) return t >= 12 ? Biome.Shrubland : Biome.TemperateGrassland;
    return Biome.TemperateForest;
  }
  if (p < 300) return Biome.Desert;
  if (p < 1000) return Biome.Savanna;
  return Biome.TropicalForest;
}

/** A land cell is wet when it carries a river's worth of water on flat ground in a wet climate. */
export function isWet(
  mesh: Mesh,
  elevation: Float32Array,
  precipitation: Float32Array,
  hydro: Hydrology,
  c: number,
): boolean {
  if (hydro.discharge[c]! < WET_DISCHARGE) return false;
  if (precipitation[c]! < WET_PRECIPITATION) return false;
  const d = hydro.downhill[c]!;
  const slope = d < 0 ? 0 : Math.max(0, elevation[c]! - elevation[d]!) / mesh.distance(c, d);
  return slope < WET_SLOPE;
}

/**
 * Biome per cell: Ocean for sea, Lake for any lake cell (open or endorheic), and
 * `classifyBiome` for every other cell.
 */
export function computeBiomes(
  mesh: Mesh,
  elevation: Float32Array,
  temperature: Float32Array,
  precipitation: Float32Array,
  hydro: Hydrology,
  isSea: Uint8Array,
): Uint8Array {
  const n = mesh.cellCount;
  for (const [name, field] of [
    ["elevation", elevation],
    ["temperature", temperature],
    ["precipitation", precipitation],
    ["isSea", isSea],
    ["hydro.downhill", hydro.downhill],
    ["hydro.discharge", hydro.discharge],
    ["hydro.lakeOf", hydro.lakeOf],
  ] as const) {
    if (field.length !== n)
      throw new RangeError(`${name} has length ${field.length}, expected ${n}`);
  }

  const out = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (isSea[c] === 1) {
      out[c] = Biome.Ocean;
    } else if (hydro.lakeOf[c]! >= 0) {
      out[c] = Biome.Lake;
    } else {
      const wet = isWet(mesh, elevation, precipitation, hydro, c);
      out[c] = classifyBiome(temperature[c]!, precipitation[c]!, elevation[c]!, wet, mesh.kind);
    }
  }
  return out;
}
