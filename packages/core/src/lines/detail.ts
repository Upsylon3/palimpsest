import { span } from "../math/span";
import { chaikin } from "./smooth";

const QUANT = 65536;

/** A deterministic hash of the two endpoints, in either order, to two numbers in [0, 1). */
function hashPair(ax: number, ay: number, bx: number, by: number): [number, number] {
  let x0 = Math.round(ax * QUANT);
  let y0 = Math.round(ay * QUANT);
  let x1 = Math.round(bx * QUANT);
  let y1 = Math.round(by * QUANT);
  if (x1 < x0 || (x1 === x0 && y1 < y0)) {
    [x0, x1] = [x1, x0];
    [y0, y1] = [y1, y0];
  }
  let h = 0x811c9dc5;
  for (const v of [x0, y0, x1, y1]) {
    h = Math.imul(h ^ (v | 0), 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  }
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  const a = (h >>> 0) / 4294967296;
  const g = Math.imul(h ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return [a, ((g ^ (g >>> 15)) >>> 0) / 4294967296];
}

/**
 * Natural detail by midpoint displacement. Every segment of a line of `stride` numbers per
 * vertex (x, y, then values carried along by interpolation) is split in two `levels` times; each
 * new midpoint moves perpendicular to its segment by up to `amplitude` times the segment's length.
 * The sign and the amount come from a hash of the segment's endpoint coordinates, so the same
 * segment gets the same detail whichever way it is walked and at every level of the map; an
 * open line keeps its endpoints and every original vertex stays where it was.
 */
export function roughen(
  data: Float64Array,
  stride: number,
  closed: boolean,
  amplitude: number,
  levels: number,
): Float64Array {
  let cur = data;
  for (let level = 0; level < levels; level++) {
    const n = cur.length / stride;
    const segments = closed ? n : n - 1;
    if (segments < 1) return cur === data ? data.slice() : cur;
    const out = new Float64Array((n + segments) * stride);
    let o = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < stride; k++) out[o++] = cur[i * stride + k]!;
      if (i >= segments) break;
      const j = (i + 1) % n;
      const ax = cur[i * stride]!;
      const ay = cur[i * stride + 1]!;
      const bx = cur[j * stride]!;
      const by = cur[j * stride + 1]!;
      const [u1, u2] = hashPair(ax, ay, bx, by);
      const len = span(bx - ax, by - ay);
      let ox = 0;
      let oy = 0;
      if (len > 0) {
        const amount = (u1 < 0.5 ? -1 : 1) * amplitude * (0.3 + 0.7 * u2) * len;
        // The normal of the segment taken from its lower endpoint, the same either way round.
        const forward = bx > ax || (bx === ax && by > ay);
        const dx = forward ? bx - ax : ax - bx;
        const dy = forward ? by - ay : ay - by;
        ox = (-dy / len) * amount;
        oy = (dx / len) * amount;
      }
      out[o++] = (ax + bx) / 2 + ox;
      out[o++] = (ay + by) / 2 + oy;
      for (let k = 2; k < stride; k++) out[o++] = (cur[i * stride + k]! + cur[j * stride + k]!) / 2;
    }
    cur = out;
  }
  return cur === data ? data.slice() : cur;
}

/** Buckets along the longer side of the grid in which segments are looked up, at most. */
const MOST_BUCKETS = 2048;

/**
 * The indices of the closed loops (x,y points) that cross themselves or another loop. Segments
 * are bucketed in a grid to keep it fast.
 */
export function loopsInCrossing(loops: readonly Float64Array[]): Set<number> {
  const found = new Set<number>();
  // The segments of all loops, one loop after the other; the first of each loop, and one past the last.
  const start = new Int32Array(loops.length + 1);
  loops.forEach((p, k) => (start[k + 1] = start[k]! + p.length / 2));
  const count = start[loops.length]!;
  if (count < 4) return found;
  const loopOf = new Int32Array(count);
  const seg = new Float64Array(4 * count); // ax, ay, bx, by
  let total = 0;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  loops.forEach((p, k) => {
    for (let s = start[k]!, i = 0; i < p.length; s++, i += 2) {
      const j = i + 2 === p.length ? 0 : i + 2;
      loopOf[s] = k;
      seg[4 * s] = p[i]!;
      seg[4 * s + 1] = p[i + 1]!;
      seg[4 * s + 2] = p[j]!;
      seg[4 * s + 3] = p[j + 1]!;
      total += span(p[j]! - p[i]!, p[j + 1]! - p[i + 1]!);
      x0 = Math.min(x0, p[i]!);
      y0 = Math.min(y0, p[i + 1]!);
      x1 = Math.max(x1, p[i]!);
      y1 = Math.max(y1, p[i + 1]!);
    }
  });

  const cell = Math.max((2 * total) / count, Math.max(x1 - x0, y1 - y0) / MOST_BUCKETS, 1e-9);
  const columns = Math.floor((x1 - x0) / cell) + 1;
  // A list in each bucket: its last entry, and for each entry its segment and the one before it.
  const last = new Int32Array(columns * (Math.floor((y1 - y0) / cell) + 1)).fill(-1);
  const segmentOf: number[] = [];
  const before: number[] = [];
  /** Whether two segments that do not follow each other in one loop cross. */
  const cross = (s: number, o: number): boolean => {
    const k = loopOf[s]!;
    if (k === loopOf[o]!) {
      const gap = Math.abs(s - o);
      if (gap <= 1 || gap === start[k + 1]! - start[k]! - 1) return false;
    }
    const [ax, ay, bx, by] = [seg[4 * o]!, seg[4 * o + 1]!, seg[4 * o + 2]!, seg[4 * o + 3]!];
    const [cx, cy, dx, dy] = [seg[4 * s]!, seg[4 * s + 1]!, seg[4 * s + 2]!, seg[4 * s + 3]!];
    const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    if (!(d1 * d2 < 0)) return false;
    const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    return d3 * d4 < 0;
  };
  for (let s = 0; s < count; s++) {
    if (start[loopOf[s]! + 1]! - start[loopOf[s]!]! < 3) continue;
    const [ax, ay, bx, by] = [seg[4 * s]!, seg[4 * s + 1]!, seg[4 * s + 2]!, seg[4 * s + 3]!];
    const toX = Math.floor((Math.max(ax, bx) - x0) / cell);
    const toY = Math.floor((Math.max(ay, by) - y0) / cell);
    for (let gy = Math.floor((Math.min(ay, by) - y0) / cell); gy <= toY; gy++) {
      for (let gx = Math.floor((Math.min(ax, bx) - x0) / cell); gx <= toX; gx++) {
        const bucket = gy * columns + gx;
        for (let e = last[bucket]!; e >= 0; e = before[e]!) {
          if (!cross(s, segmentOf[e]!)) continue;
          found.add(loopOf[s]!).add(loopOf[segmentOf[e]!]!);
        }
        before.push(last[bucket]!);
        last[bucket] = segmentOf.push(s) - 1;
      }
    }
  }
  return found;
}

/**
 * Natural detail for a set of closed loops that must not cross each other or themselves: each
 * loop gets `levels` of midpoint displacement at `amplitude` and then `smoothing` Chaikin passes;
 * loops that come out crossing (themselves or one another) are redone at half the amplitude, then
 * a quarter, then none, until no crossing is left.
 */
export function detailLoops(
  loops: readonly Float64Array[],
  amplitude: number,
  levels: number,
  smoothing: number,
): Float64Array[] {
  const amps = [amplitude, amplitude / 2, amplitude / 4, 0];
  const step = loops.map(() => 0);
  const make = (i: number): Float64Array =>
    chaikin(roughen(loops[i]!, 2, true, amps[step[i]!]!, levels), smoothing, true);
  const out = loops.map((_, i) => make(i));
  for (;;) {
    const bad = [...loopsInCrossing(out)].filter((i) => step[i]! < amps.length - 1);
    if (bad.length === 0) return out;
    for (const i of bad) {
      step[i]!++;
      out[i] = make(i);
    }
  }
}
