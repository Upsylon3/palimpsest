import { chaikin } from "./smooth.js";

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
      const len = Math.hypot(bx - ax, by - ay);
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

/**
 * The indices of the closed loops (x,y points) that cross themselves or another loop. Segments
 * are bucketed in a grid to keep it fast.
 */
export function loopsInCrossing(loops: readonly Float64Array[]): Set<number> {
  const found = new Set<number>();
  let total = 0;
  let count = 0;
  for (const p of loops) {
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      total += Math.hypot(p[2 * j]! - p[2 * i]!, p[2 * j + 1]! - p[2 * i + 1]!);
    }
    count += n;
  }
  if (count < 4) return found;
  const cell = Math.max((total / count) * 2, 1e-9);
  const OFFSET = 1 << 20;
  const keyOf = (gx: number, gy: number): number => (gx + OFFSET) * 4194304 + (gy + OFFSET);
  // Segment s of loop k: ids are packed as parallel arrays.
  const segLoop: number[] = [];
  const segIdx: number[] = [];
  const segN: number[] = [];
  const grid = new Map<number, number[]>();
  loops.forEach((p, k) => {
    const n = p.length / 2;
    if (n < 3) return;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const id = segLoop.length;
      segLoop.push(k);
      segIdx.push(i);
      segN.push(n);
      const ax = p[2 * i]!;
      const ay = p[2 * i + 1]!;
      const bx = p[2 * j]!;
      const by = p[2 * j + 1]!;
      for (
        let gx = Math.floor(Math.min(ax, bx) / cell);
        gx <= Math.floor(Math.max(ax, bx) / cell);
        gx++
      ) {
        for (
          let gy = Math.floor(Math.min(ay, by) / cell);
          gy <= Math.floor(Math.max(ay, by) / cell);
          gy++
        ) {
          const key = keyOf(gx, gy);
          const list = grid.get(key);
          if (list === undefined) grid.set(key, [id]);
          else list.push(id);
        }
      }
    }
  });
  const coords = (id: number): [number, number, number, number] => {
    const p = loops[segLoop[id]!]!;
    const i = segIdx[id]!;
    const j = (i + 1) % segN[id]!;
    return [p[2 * i]!, p[2 * i + 1]!, p[2 * j]!, p[2 * j + 1]!];
  };
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const ia = list[a]!;
        const ib = list[b]!;
        const la = segLoop[ia]!;
        const lb = segLoop[ib]!;
        if (found.has(la) && found.has(lb)) continue;
        if (la === lb) {
          const gap = Math.abs(segIdx[ia]! - segIdx[ib]!);
          if (gap <= 1 || gap === segN[ia]! - 1) continue;
        }
        const [ax, ay, bx, by] = coords(ia);
        const [cx, cy, dx, dy] = coords(ib);
        const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
        const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
        const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
        if (d1 * d2 < 0 && d3 * d4 < 0) {
          found.add(la);
          found.add(lb);
        }
      }
    }
  }
  return found;
}

/** Does a closed line of x,y points cross itself? */
export function hasSelfCrossing(points: Float64Array): boolean {
  return loopsInCrossing([points]).size > 0;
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
