import type { Mesh } from "../geometry/mesh";

/** Minimum drop between a cell and its downstream cell on the filled surface, m. */
const EPSILON = 0.001;

export interface Drainage {
  /** Depression-filled surface, m. Strictly higher than the downstream cell for every non-outlet cell. */
  filled: Float32Array;
  /** Next cell downstream; -1 for outlet cells. */
  downhill: Int32Array;
  /** Non-outlet cells, upstream before downstream. */
  order: Int32Array;
}

const f32 = new Float32Array(1);
const i32 = new Int32Array(f32.buffer);

/** The smallest float32 strictly greater than `v` (finite `v`). Allocation-free. */
function nextUp(v: number): number {
  f32[0] = v;
  if (f32[0] === 0) {
    i32[0] = 1;
  } else if (f32[0]! > 0) {
    i32[0] = i32[0]! + 1;
  } else {
    i32[0] = i32[0]! - 1;
  }
  return f32[0]!;
}

/** `fround(base + EPSILON)`, stepped up when float32 rounding would leave it not above `base`. */
function above(base: number): number {
  const v = Math.fround(base + EPSILON);
  return v > base ? v : nextUp(base);
}

/**
 * Priority-flood with epsilon (Barnes et al. 2014). Floods inward from the outlet cells,
 * always expanding the lowest cell next (ties by cell index), so each cell is raised only as
 * far as needed to drain, and strictly decreasing paths lead to an outlet from everywhere.
 * `downhill` points at the cell that flooded each cell; `order` is the reverse pop order
 * without the outlets.
 */
export function computeDrainage(
  mesh: Mesh,
  elevation: Float32Array,
  isOutlet: Uint8Array,
): Drainage {
  const n = mesh.cellCount;
  if (elevation.length !== n) {
    throw new RangeError(`elevation has length ${elevation.length}, expected ${n}`);
  }
  if (isOutlet.length !== n) {
    throw new RangeError(`isOutlet has length ${isOutlet.length}, expected ${n}`);
  }

  const filled = new Float32Array(n);
  const downhill = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  const keys = new Float64Array(n);
  const cells = new Int32Array(n);
  const popped = new Int32Array(n);
  let size = 0;
  let outletCount = 0;

  const push = (key: number, cell: number): void => {
    let i = size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pk = keys[p]!;
      if (pk < key || (pk === key && cells[p]! < cell)) break;
      keys[i] = pk;
      cells[i] = cells[p]!;
      i = p;
    }
    keys[i] = key;
    cells[i] = cell;
  };

  // Removes the root; the caller has already read keys[0] / cells[0].
  const removeRoot = (): void => {
    size--;
    if (size === 0) return;
    const key = keys[size]!;
    const cell = cells[size]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      const r = child + 1;
      if (
        r < size &&
        (keys[r]! < keys[child]! || (keys[r] === keys[child] && cells[r]! < cells[child]!))
      ) {
        child = r;
      }
      const ck = keys[child]!;
      if (key < ck || (key === ck && cell < cells[child]!)) break;
      keys[i] = ck;
      cells[i] = cells[child]!;
      i = child;
    }
    keys[i] = key;
    cells[i] = cell;
  };

  for (let c = 0; c < n; c++) {
    if (isOutlet[c] === 1) {
      filled[c] = elevation[c]!;
      visited[c] = 1;
      outletCount++;
      push(filled[c]!, c);
    }
  }
  if (outletCount === 0) throw new RangeError("at least one outlet cell is required");

  let poppedCount = 0;
  while (size > 0) {
    const c = cells[0]!;
    const base = keys[0]!;
    removeRoot();
    popped[poppedCount++] = c;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (visited[nb] === 1) continue;
      visited[nb] = 1;
      const floor = above(base);
      const e = elevation[nb]!;
      filled[nb] = e > floor ? e : floor;
      downhill[nb] = c;
      push(filled[nb]!, nb);
    }
  }

  const order = new Int32Array(n - outletCount);
  let o = 0;
  for (let k = poppedCount - 1; k >= 0; k--) {
    const c = popped[k]!;
    if (isOutlet[c] === 0) order[o++] = c;
  }
  return { filled, downhill, order };
}

/**
 * Sums `perCell` over each cell's catchment: a non-outlet cell gets its own value plus
 * everything draining into it. An outlet collects what drains into it but does not add its
 * own `perCell` value, so the total over all outlets equals the sum over non-outlet cells.
 * Returns a new array.
 */
export function accumulate(mesh: Mesh, drainage: Drainage, perCell: Float64Array): Float64Array {
  const n = mesh.cellCount;
  if (perCell.length !== n) {
    throw new RangeError(`perCell has length ${perCell.length}, expected ${n}`);
  }
  const { downhill, order } = drainage;
  const acc = new Float64Array(n);
  for (let k = 0; k < order.length; k++) acc[order[k]!] = perCell[order[k]!]!;
  for (let k = 0; k < order.length; k++) {
    const c = order[k]!;
    const to = downhill[c]!;
    acc[to] = acc[to]! + acc[c]!;
  }
  return acc;
}
