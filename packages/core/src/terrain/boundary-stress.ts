/**
 * Plate boundaries: each boundary cell's type (collision, subduction, arc, rift, ridge) and its
 * convergence speed, smoothed along the boundary. Part of the elevation stage (elevation.ts).
 */
import type { Mesh } from "../geometry/mesh";
import { wayTo } from "../geometry/place";
import { driftAt, type PlateMap } from "./plates";

// Boundary types, indexing the tables below.
export const NONE = 0;
export const CONTINENT_COLLISION = 1;
export const OCEAN_CONTINENT_LAND = 2;
export const OCEAN_CONTINENT_TRENCH = 3;
export const ISLAND_ARC = 4;
export const RIFT = 5;
export const RIDGE = 6;
const STRESS_SMOOTHING_PASSES = 12;

export interface Boundaries {
  /** Boundary type of each cell (NONE away from boundaries). */
  type: Uint8Array;
  /** Signed convergence speed of the strongest neighbour pair, smoothed along the boundary. */
  smooth: Float64Array;
}

/** Boundary cells, their type and their smoothed convergence speed. */
export function classifyBoundaries(
  mesh: Mesh,
  plates: PlateMap,
  isContinental: Uint8Array,
): Boundaries {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;

  // Boundary cells: the neighbour pair with the strongest relative motion decides.
  const pair = new Int32Array(n).fill(-1);
  const stress = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    let own: ReturnType<typeof driftAt> | undefined;
    let bestAbs = -1;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (plateOf[nb] === plateOf[c]) continue;
      own ??= driftAt(mesh, plates.plates[plateOf[c]!]!, c);
      const other = driftAt(mesh, plates.plates[plateOf[nb]!]!, c);
      const { east, south } = wayTo(mesh, c, nb);
      const len = Math.sqrt(east * east + south * south);
      const st = ((own.east - other.east) * east + (own.south - other.south) * south) / len;
      const a = Math.abs(st);
      if (a > bestAbs || (a === bestAbs && nb < pair[c]!)) {
        bestAbs = a;
        pair[c] = nb;
        stress[c] = st;
      }
    }
  }

  // Smooth the signed stress along each boundary (same-plate boundary neighbours).
  let prev = new Float64Array(stress);
  let next = new Float64Array(n);
  for (let pass = 0; pass < STRESS_SMOOTHING_PASSES; pass++) {
    for (let c = 0; c < n; c++) {
      if (pair[c]! < 0) continue;
      let sum = prev[c]!;
      let cnt = 1;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (pair[nb]! >= 0 && plateOf[nb] === plateOf[c]) {
          sum += prev[nb]!;
          cnt++;
        }
      }
      next[c] = sum / cnt;
    }
    [prev, next] = [next, prev];
  }
  const smooth = prev;

  const type = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (pair[c]! < 0) continue;
    const a = isContinental[c] === 1;
    const b = isContinental[pair[c]!] === 1;
    if (smooth[c]! > 0) {
      if (a && b) type[c] = CONTINENT_COLLISION;
      else if (a) type[c] = OCEAN_CONTINENT_LAND;
      else if (b) type[c] = OCEAN_CONTINENT_TRENCH;
      else type[c] = ISLAND_ARC;
    } else {
      type[c] = a ? RIFT : RIDGE;
    }
  }
  return { type, smooth };
}
