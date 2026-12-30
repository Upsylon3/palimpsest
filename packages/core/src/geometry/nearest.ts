import { MinHeap } from "../util/min-heap";
import type { MeshData } from "./mesh";
import { kmApart } from "./place";

/**
 * How far each cell lies from the nearest one that `isSource` picks, km from cell to cell over those
 * that `isOpen` lets through (all, unless told otherwise). Infinity beyond `limit`.
 */
export function kmToNearest(
  mesh: MeshData,
  isSource: (cell: number) => boolean,
  o: { isOpen?: (cell: number) => boolean; limit?: number } = {},
): Float64Array {
  const { cellCount, neighborStart, neighborList } = mesh;
  const limit = o.limit ?? Infinity;
  const km = new Float64Array(cellCount).fill(Infinity);
  const heap = new MinHeap(neighborList.length + cellCount);
  for (let c = 0; c < cellCount; c++) {
    if (!isSource(c)) continue;
    km[c] = 0;
    heap.push(0, c);
  }
  while (heap.size > 0) {
    const c = heap.peekValue();
    const d = heap.peekKey();
    heap.pop();
    if (d > km[c]!) continue;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      const far = d + kmApart(mesh, c, nb);
      if (far >= km[nb]! || far > limit || o.isOpen?.(nb) === false) continue;
      km[nb] = far;
      heap.push(far, nb);
    }
  }
  return km;
}
