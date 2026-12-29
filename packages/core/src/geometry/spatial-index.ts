import type { FlatMeshData } from "./mesh";

/**
 * Uniform bucket grid for exact nearest-site queries. Sites are stored in a CSR
 * layout in index order, so ties go to the lower cell index.
 */
export interface SpatialIndex {
  /** Exact nearest site to (px, py), which must lie inside the map. */
  nearest(px: number, py: number): number;
}

const indexes = new WeakMap<Float64Array, SpatialIndex>();

/** The index of the sites of a flat map, made once. */
export function siteIndex(mesh: FlatMeshData): SpatialIndex {
  const { x, y, width, height, cellCount } = mesh;
  let index = indexes.get(x);
  if (index === undefined) {
    // Buckets of about one cell each (0.93 of its width).
    const bucketSize = Math.sqrt((width * height) / Math.max(1, cellCount));
    index = createSpatialIndex(x, y, width, height, bucketSize);
    indexes.set(x, index);
  }
  return index;
}

export function createSpatialIndex(
  x: Float64Array,
  y: Float64Array,
  width: number,
  height: number,
  bucketSize: number,
): SpatialIndex {
  const n = x.length;
  const cols = Math.floor(width / bucketSize) + 1;
  const rows = Math.floor(height / bucketSize) + 1;
  const bucketOf = (px: number, py: number): number => {
    const bx = Math.min(cols - 1, Math.max(0, Math.floor(px / bucketSize)));
    const by = Math.min(rows - 1, Math.max(0, Math.floor(py / bucketSize)));
    return by * cols + bx;
  };

  const start = new Int32Array(cols * rows + 1);
  for (let i = 0; i < n; i++) start[bucketOf(x[i]!, y[i]!) + 1]!++;
  for (let b = 0; b < cols * rows; b++) start[b + 1]! += start[b]!;
  const fill = start.slice(0, cols * rows);
  const items = new Int32Array(n);
  for (let i = 0; i < n; i++) items[fill[bucketOf(x[i]!, y[i]!)]!++] = i;

  return {
    nearest(px: number, py: number): number {
      const bx = Math.min(cols - 1, Math.max(0, Math.floor(px / bucketSize)));
      const by = Math.min(rows - 1, Math.max(0, Math.floor(py / bucketSize)));
      let best = -1;
      let bestD = Infinity;
      const maxRing = Math.max(cols, rows);
      for (let r = 0; r <= maxRing; r++) {
        const y0 = by - r;
        const y1 = by + r;
        for (let cy = Math.max(0, y0); cy <= Math.min(rows - 1, y1); cy++) {
          const onEdgeRow = cy === y0 || cy === y1;
          // Interior rows of the ring only have their two end columns.
          const step = onEdgeRow || r === 0 ? 1 : 2 * r;
          for (let cx = bx - r; cx <= bx + r; cx += step) {
            if (cx < 0 || cx >= cols) continue;
            const b = cy * cols + cx;
            for (let k = start[b]!; k < start[b + 1]!; k++) {
              const i = items[k]!;
              const dx = x[i]! - px;
              const dy = y[i]! - py;
              const d = dx * dx + dy * dy;
              if (d < bestD || (d === bestD && i < best)) {
                bestD = d;
                best = i;
              }
            }
          }
        }
        // Every site in an unsearched ring is at least r buckets away.
        const reach = r * bucketSize;
        if (best >= 0 && bestD <= reach * reach) break;
      }
      return best;
    },
  };
}
