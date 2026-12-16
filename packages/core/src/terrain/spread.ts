/**
 * How far each plate boundary's influence reaches into its plates: every cell inherits the nearest
 * boundary cell (by path distance within the plate) and its distance to it. Part of the elevation
 * stage (elevation.ts).
 */
import type { Mesh } from "../geometry/mesh";
import { MinHeap } from "../util/min-heap";
import { NONE, type Boundaries } from "./boundary-stress";
import type { PlateMap } from "./plates";

/** No influence is spread further than this, km (four times the longest length). */
const SPREAD_LIMIT = 1000;

/** The boundary each cell inherits its relief from, and how far it lies from it. */
export interface Spread {
  /** Distance to the boundary cell, km; meaningful where `done` is 1. */
  dist: Float64Array;
  /** 1 where a boundary's influence reaches the cell. */
  done: Uint8Array;
  /** Smoothed convergence speed and boundary type of that boundary cell. */
  srcStress: Float64Array;
  srcType: Uint8Array;
}

/** Dijkstra in km from each plate's boundary cells, inside the plate only. */
export function spreadFromBoundaries(mesh: Mesh, plates: PlateMap, boundaries: Boundaries): Spread {
  const n = mesh.cellCount;
  const { plateOf } = plates;
  const { neighborStart, neighborList } = mesh;
  const { type, smooth } = boundaries;
  const heap = new MinHeap(neighborList.length + n);
  const dist = new Float64Array(n).fill(Infinity);
  const srcStress = new Float64Array(n);
  const srcType = new Uint8Array(n);
  const done = new Uint8Array(n);
  const inherit = new Int32Array(n);
  for (let c = 0; c < n; c++) {
    if (type[c] === NONE) continue;
    dist[c] = 0;
    inherit[c] = c;
    heap.push(0, c);
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (done[c] === 1) continue;
    done[c] = 1;
    const src = inherit[c]!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (done[nb] === 1 || plateOf[nb] !== plateOf[c]) continue;
      const nd = d + mesh.distance(c, nb);
      if (nd > SPREAD_LIMIT || nd >= dist[nb]!) continue;
      dist[nb] = nd;
      inherit[nb] = src;
      heap.push(nd, nb);
    }
  }
  for (let c = 0; c < n; c++) {
    if (done[c] === 1) {
      srcStress[c] = smooth[inherit[c]!]!;
      srcType[c] = type[inherit[c]!]!;
    }
  }
  return { dist, done, srcStress, srcType };
}
