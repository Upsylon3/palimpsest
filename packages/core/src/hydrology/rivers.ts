import type { Mesh } from "../geometry/mesh";

/** Cells carrying at least this much water, m³/s, are drawn as rivers. */
export const RIVER_MIN_DISCHARGE = 30;

export interface River {
  id: number;
  /** Source to end. A tributary's last cell is the confluence cell, which lies on the joined river. */
  cells: Int32Array;
  endsIn: "sea" | "lake" | "river" | "basin";
  /** Id of the river joined when `endsIn` is "river", else -1. */
  joins: number;
  /** m³/s at the last cell; for a tributary, at the cell just before the confluence. */
  dischargeAtEnd: number;
}

interface Task {
  /** Cell the walk upstream starts from. */
  start: number;
  /** Confluence cell on the joined river, or -1 for a river that reaches a mouth. */
  confluence: number;
  joins: number;
}

/**
 * Traces rivers over the final drainage. River cells are land cells outside lakes carrying
 * `RIVER_MIN_DISCHARGE`. From every mouth (a river cell draining into the sea, a lake or a dry
 * basin, or itself a dry-basin sink) the stem climbs through the largest upstream discharge;
 * every other upstream river cell begins a tributary. Ids follow a breadth-first queue seeded
 * with the mouths by descending discharge.
 */
export function extractRivers(
  mesh: Mesh,
  downhill: Int32Array,
  discharge: Float32Array,
  lakeOf: Int32Array,
  isSea: Uint8Array,
): River[] {
  const n = mesh.cellCount;
  const isRiver = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (isSea[c] === 0 && lakeOf[c] === -1 && discharge[c]! >= RIVER_MIN_DISCHARGE) isRiver[c] = 1;
  }

  // Upstream river cells of each cell, strongest first (ties by lowest index).
  const upstream = new Map<number, number[]>();
  const mouths: number[] = [];
  for (let c = 0; c < n; c++) {
    if (isRiver[c] === 0) continue;
    const d = downhill[c]!;
    if (d >= 0 && isRiver[d] === 1) {
      const list = upstream.get(d);
      if (list === undefined) upstream.set(d, [c]);
      else list.push(c);
    } else {
      mouths.push(c);
    }
  }
  const byStrength = (a: number, b: number): number => discharge[b]! - discharge[a]! || a - b;
  for (const list of upstream.values()) list.sort(byStrength);
  mouths.sort(byStrength);

  const queue: Task[] = mouths.map((m) => ({ start: m, confluence: -1, joins: -1 }));
  const rivers: River[] = [];

  for (let i = 0; i < queue.length; i++) {
    const task = queue[i]!;
    const stem: number[] = [];
    let c = task.start;
    for (;;) {
      stem.push(c);
      const ups = upstream.get(c);
      if (ups === undefined) break;
      for (let j = 1; j < ups.length; j++) {
        queue.push({ start: ups[j]!, confluence: c, joins: i });
      }
      c = ups[0]!;
    }
    stem.reverse();
    const last = stem[stem.length - 1]!;
    let endsIn: River["endsIn"];
    const dischargeAtEnd = discharge[last]!;
    if (task.confluence >= 0) {
      endsIn = "river";
      stem.push(task.confluence);
    } else if (downhill[last]! < 0) {
      endsIn = "basin";
    } else if (isSea[downhill[last]!] === 1) {
      endsIn = "sea";
    } else {
      endsIn = "lake";
    }
    rivers.push({ id: i, cells: Int32Array.from(stem), endsIn, joins: task.joins, dischargeAtEnd });
  }
  return rivers;
}
