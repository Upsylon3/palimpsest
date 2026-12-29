import type { Mesh } from "../geometry/mesh";
import { MM_KM2_TO_M3S, resolveLakes, type Lake } from "./lakes";
import { extractRivers, type River } from "./rivers";

export type { Lake } from "./lakes";
export type { River } from "./rivers";

export interface Hydrology {
  /** Final drainage; -1 for sea and sink cells. */
  downhill: Int32Array;
  /**
   * m³/s. Land cells carry their own runoff plus everything flowing in; every cell of a lake
   * carries the lake's inflow; a dry-basin sink carries what it receives; sea cells are 0.
   */
  discharge: Float32Array;
  /** Lake id per cell, -1 outside lakes. */
  lakeOf: Int32Array;
  lakes: Lake[];
  rivers: River[];
  /** Sink cell of each dry basin, ascending. */
  dryBasins: Int32Array;
}

/** Land evapotranspiration, mm/yr, for a mean temperature in °C. */
export function evapotranspiration(t: number): number {
  return Math.min(1200, Math.max(0, 300 + 25 * t));
}

/**
 * Water balance over the land: runoff is precipitation minus evapotranspiration, routed
 * downhill through lakes (which evaporate part of it, or swallow it all when endorheic) to the
 * sea, then traced into rivers.
 */
export function computeHydrology(
  mesh: Mesh,
  elevation: Float32Array,
  precipitation: Float32Array,
  temperature: Float32Array,
  isSea: Uint8Array,
): Hydrology {
  const n = mesh.cellCount;
  for (const [name, field] of [
    ["elevation", elevation],
    ["precipitation", precipitation],
    ["temperature", temperature],
    ["isSea", isSea],
  ] as const) {
    if (field.length !== n)
      throw new RangeError(`${name} has length ${field.length}, expected ${n}`);
  }

  const runoff = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    if (isSea[c] === 1) continue;
    const mm = Math.max(0, precipitation[c]! - evapotranspiration(temperature[c]!));
    runoff[c] = mm * mesh.area[c]! * MM_KM2_TO_M3S;
  }
  const { downhill, discharge, lakeOf, lakes, dryBasins } = resolveLakes(
    mesh,
    elevation,
    temperature,
    isSea,
    runoff,
  );
  const rivers = extractRivers(mesh, downhill, discharge, lakeOf, isSea);
  return { downhill, discharge, lakeOf, lakes, rivers, dryBasins };
}
