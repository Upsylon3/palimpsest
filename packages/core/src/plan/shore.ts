import type { Waters } from "../lines/waters";
import { span, type Point } from "./geometry";

/** How far from a shore the way to it is still measured, metres. */
const REACH = 900;
/** Sea round an island that is shown whole, metres, and the widest that is, km. */
const OFFING = 500;
const WIDEST = 13;

/** An island small enough for one plan: its middle on the map, km, and how far a plan of it reaches, metres. */
export interface Island {
  at: Point;
  half: number;
}

/** The small island that a point of land (km) lies on, in the sea or in a lake; null on a larger land. */
export function islandOf({ coastlines, lakeShores }: Waters, x: number, y: number): Island | null {
  let best: Island | null = null;
  for (const { points, closed } of [...coastlines, ...lakeShores]) {
    let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity];
    let holds = false;
    const n = points.length;
    for (let i = 0; i < n && Math.max(east - west, south - north) <= WIDEST; i += 2) {
      const [ax, ay] = [points[i]!, points[i + 1]!];
      const [bx, by] = [points[(i + 2) % n]!, points[(i + 3) % n]!];
      west = Math.min(west, ax);
      east = Math.max(east, ax);
      north = Math.min(north, ay);
      south = Math.max(south, ay);
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) holds = !holds;
    }
    const wide = Math.max(east - west, south - north);
    if (!closed || !holds || wide > WIDEST) continue;
    const half = wide * 500 + OFFING;
    if (best === null || half < best.half)
      best = { at: [(west + east) / 2, (north + south) / 2], half };
  }
  return best;
}

/** A line of the map in metres round a point of it, its corners cut where they lie within `reach`. */
function softened(points: Float64Array, closed: boolean, at: Point, reach: number): Float64Array {
  let line = points.map((v, i) => (v - at[i % 2]!) * 1000);
  for (let round = 0; round < 2; round++) {
    const out: number[] = [];
    const n = line.length;
    for (let i = 0; i < n; i += 2) {
      const [x, y] = [line[i]!, line[i + 1]!];
      const isEnd = !closed && (i === 0 || i === n - 2);
      if (isEnd || Math.abs(x) > reach || Math.abs(y) > reach) {
        out.push(x, y);
        continue;
      }
      for (const o of [(i + n - 2) % n, (i + 2) % n])
        out.push(x * 0.75 + line[o]! * 0.25, y * 0.75 + line[o + 1]! * 0.25);
    }
    line = Float64Array.from(out);
  }
  return line;
}

/**
 * How far out in the sea or a lake the corners of a grid lie, in metres, negative on land: the
 * shores of the map round `at` (km), told up to `REACH` away.
 */
export function seaRound(waters: Waters, at: Point, half: number, cells: number): Float32Array {
  const step = (2 * half) / cells;
  const row = cells + 1;
  /** Per corner the square of how far the nearest shore is. */
  const near = new Float64Array(row * row).fill(REACH * REACH);
  /** Per corner whether it lies in the lines of the coasts (1) and of the lakes (2): what is in neither is sea. */
  const within = new Uint8Array(row * row);
  const corner = (i: number): number => -half + i * step;
  const pad = half + REACH;
  for (const [bit, lines] of [
    [1, waters.coastlines],
    [2, waters.lakeShores],
  ] as const)
    for (const { points, closed } of lines) {
      let [west, north, south] = [Infinity, Infinity, -Infinity];
      for (let i = 0; i < points.length; i += 2) {
        west = Math.min(west, points[i]!);
        north = Math.min(north, points[i + 1]!);
        south = Math.max(south, points[i + 1]!);
      }
      const [dx, dy, dy2] = [west - at[0], north - at[1], south - at[1]].map((v) => v * 1000);
      if (dx! > pad || dy! > pad || dy2! < -pad) continue;
      const line = softened(points, closed, at, half + 2 * REACH);
      const n = line.length;
      for (let i = 0; i + (closed ? 0 : 2) < n; i += 2) {
        const a: Point = [line[i]!, line[i + 1]!];
        const b: Point = [line[(i + 2) % n]!, line[(i + 3) % n]!];
        const [top, bottom] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
        if (top > pad || bottom < -pad || Math.min(a[0], b[0]) > pad) continue;
        // Every row it crosses is in the lines from there on.
        for (let j = Math.max(0, Math.floor((top + half) / step)); j < row; j++) {
          const y = corner(j);
          if (y >= bottom) break;
          if (a[1] > y === b[1] > y) continue;
          const x = a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
          const from = Math.max(0, Math.ceil((x + half) / step));
          if (from < row) within[j * row + from] = within[j * row + from]! ^ bit;
        }
        if (Math.max(a[0], b[0]) < -pad) continue;
        const first = (v: number): number => Math.max(0, Math.ceil((v - REACH + half) / step));
        const last = (v: number): number => Math.min(cells, Math.floor((v + REACH + half) / step));
        const [i0, i1] = [first(Math.min(a[0], b[0])), last(Math.max(a[0], b[0]))];
        const [u, v] = [b[0] - a[0], b[1] - a[1]];
        const long = u * u + v * v;
        for (let j = first(top), j1 = last(bottom); j <= j1; j++) {
          const y = -half + j * step - a[1];
          for (let k = i0; k <= i1; k++) {
            // As `toStretch` has it, but for the root: this is done a million times.
            const x = -half + k * step - a[0];
            const along = long === 0 ? 0 : (x * u + y * v) / long;
            const t = along < 0 ? 0 : along > 1 ? 1 : along;
            const [p, q] = [x - t * u, y - t * v];
            const d = p * p + q * q;
            if (d < near[j * row + k]!) near[j * row + k] = d;
          }
        }
      }
    }
  const far = Float32Array.from(near, Math.sqrt);
  for (let j = 0; j < row; j++)
    for (let i = 0, bits = 0; i < row; i++) {
      bits ^= within[j * row + i]!;
      if (bits === 1) far[j * row + i] = -far[j * row + i]!;
    }
  return far;
}

/** The way out to sea at a point, a vector of length 1, where `sea` tells how far out a point lies. */
export function seaward(sea: (x: number, y: number) => number, x: number, y: number): Point {
  const e = 40;
  const [dx, dy] = [sea(x + e, y) - sea(x - e, y), sea(x, y + e) - sea(x, y - e)];
  const l = span(dx, dy) || 1;
  return [dx / l, dy / l];
}
