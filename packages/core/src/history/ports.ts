/** Where the ships of a land lie, and the ways over open water from there. */
import { meshFromData } from "../geometry/flat-mesh";
import { away2, kmApart, meanCellKm2, middleOf, walkBetween } from "../geometry/place";
import { touchesSea } from "../land/land";
import { MinHeap } from "../util/min-heap";
import type { World } from "../world/types";

/** The ports of a world, and the straight ways over water between them. */
export interface SeaPorts {
  /** Per province, its port: the cell of it on the sea nearest its centroid, -1 for none. */
  port: Int32Array;
  /** The straight line between the ports of two provinces, km. */
  km(a: number, b: number): number;
  /** Whether that line runs over water (checked one cell spacing at a time, past the first and last). */
  clear(a: number, b: number): boolean;
  /** The cells on that line, one every cell spacing, until `visit` returns false. */
  walk(a: number, b: number, visit: (cell: number) => boolean): void;
}

const portCache = new WeakMap<object, SeaPorts>();

/** The ports of a world (`SeaPorts`), found once per province map. */
export function seaPorts(world: Pick<World, "geography" | "provinces">): SeaPorts {
  const known = portCache.get(world.provinces);
  if (known !== undefined) return known;
  const pm = world.provinces;
  const g = world.geography;
  const mesh = meshFromData(g.mesh);
  const n = pm.provinces.length;
  const step = Math.sqrt(meanCellKm2(mesh));
  const port = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) {
    const cells = pm.provinces[p]!.cells;
    if (!pm.provinces[p]!.coastal || cells.length === 0) continue;
    const middle = middleOf(mesh, cells);
    let best = Infinity;
    for (const c of cells) {
      if (!touchesSea(g, c)) continue;
      const d = away2(mesh, middle, c);
      if (d < best) {
        best = d;
        port[p] = c;
      }
    }
  }
  const between = (a: number, b: number): number => kmApart(mesh, port[a]!, port[b]!);
  const walk: SeaPorts["walk"] = (a, b, visit) =>
    walkBetween(mesh, port[a]!, port[b]!, step, visit);
  const overWater = new Map<number, boolean>();
  const clear = (a: number, b: number): boolean => {
    const key = Math.min(a, b) * n + Math.max(a, b);
    const known = overWater.get(key);
    if (known !== undefined) return known;
    let ok = true;
    walk(a, b, (c) => (ok = g.isLand[c] !== 1));
    overWater.set(key, ok);
    return ok;
  };
  const out: SeaPorts = { port, km: between, clear, walk };
  portCache.set(world.provinces, out);
  return out;
}

/** The longest crossing any ship makes, km (`shipReach`). */
export const LONGEST_CROSSING_KM = 6500;
/** So many of the nearest shores are looked at for one that open water leads to. */
const SHORES_TRIED = 6;

/** A way over open water from one port to another, km. */
export interface Crossing {
  to: number;
  km: number;
}

/**
 * The nearest of `shores` (provinces) to which a straight way over open water leads from the port
 * of `from`, within `reach` km; undefined when there is none among the nearest few.
 */
export function landfall(
  world: Pick<World, "geography" | "provinces">,
  from: number,
  shores: readonly number[],
  reach: number,
): Crossing | undefined {
  const { port, km, clear } = seaPorts(world);
  if (port[from]! < 0) return undefined;
  const near: Crossing[] = [];
  for (const to of shores) {
    if (port[to]! < 0) continue;
    const far = km(from, to);
    if (far > reach || (near.length === SHORES_TRIED && far >= near.at(-1)!.km)) continue;
    let i = near.length;
    while (i > 0 && near[i - 1]!.km > far) i--;
    near.splice(i, 0, { to, km: far });
    if (near.length > SHORES_TRIED) near.pop();
  }
  return near.find(({ to }) => clear(from, to));
}

/**
 * Finds the provinces that ships from a port come to when they follow the coasts, from one sea link
 * to the next and at most `reach` km in all: the port's own first, then the nearest.
 */
export function coastFinder(
  world: Pick<World, "geography" | "provinces">,
  reach: number,
): (from: number) => Int32Array {
  const { port, km } = seaPorts(world);
  const { seaLinkStart, seaLinks } = world.provinces;
  const far = new Float64Array(port.length).fill(Infinity);
  const heap = new MinHeap(seaLinks.length + 1);
  const found = new Map<number, Int32Array>();
  return (from) => {
    const known = found.get(from);
    if (known !== undefined) return known;
    const coast: number[] = [];
    far[from] = 0;
    heap.push(0, from);
    while (heap.size > 0) {
      const way = heap.peekKey();
      const p = heap.peekValue();
      heap.pop();
      if (way > far[p]!) continue;
      coast.push(p);
      for (let i = seaLinkStart[p]!; i < seaLinkStart[p + 1]!; i++) {
        const q = seaLinks[i]!;
        const on = way + km(p, q);
        if (port[q]! < 0 || on > reach || on >= far[q]!) continue;
        far[q] = on;
        heap.push(on, q);
      }
    }
    for (const p of coast) far[p] = Infinity;
    const out = Int32Array.from(coast);
    found.set(from, out);
    return out;
  };
}
