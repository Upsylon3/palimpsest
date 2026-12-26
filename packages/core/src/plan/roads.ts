import type { Prng } from "../rng/prng";
import { MinHeap } from "../util/min-heap";
import { straightOver, type Crossing } from "./crossings";
import { Buckets, clamp, mix, span, type Point } from "./geometry";
import type { Ground } from "./ground";
import type { RoadUse } from "./record";

/** A road as it lies on the ground, from the middle of the settlement to the edge of the plan. */
export interface Road extends RoadUse {
  /** The way to the settlement it leads to, a vector of length 1. */
  way: Point;
  line: Point[];
}

/** No plan has more roads than this: the nearest neighbours', used longest. */
const MOST_ROADS = 8;
/** The steps of a path: the eight neighbours and the eight a knight's move away, for fewer bends. */
const MOVES: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [2, 1],
  [1, 2],
  [-1, 2],
  [-2, 1],
  [-2, -1],
  [-1, -2],
  [1, -2],
  [2, -1],
];

/** Two roads less than `ONE` metres apart are one road; `PARTED` metres apart each goes its own way. */
const ONE = 14;
const PARTED = 36;

/**
 * A road that runs on the roads already there wherever it comes close to them. Each is smoothed on
 * its own, so without this two that share a stretch would lie side by side, with a bridge each.
 */
function onto(line: Point[], laid: Buckets<Point>): Point[] {
  return line.map(([x, y]) => {
    let off = PARTED;
    let near: Point = [x, y];
    laid.each(x, y, PARTED, (p) => {
      const far = span(p[0] - x, p[1] - y);
      if (far < off) [off, near] = [far, p];
    });
    const t = clamp((off - ONE) / (PARTED - ONE), 0, 1);
    const own = t * t * (3 - 2 * t);
    return [mix(near[0], x, own), mix(near[1], y, own)];
  });
}

/** Lays the roads out one after the other: each takes the easiest way, and a road already there is easy to follow. */
export function layRoads(ground: Ground, uses: readonly Omit<Road, "line">[], rng: Prng): Road[] {
  const { half, core } = ground;
  const n = clamp(Math.round((2 * half) / 26), 48, 110);
  const size = (2 * half) / n;
  const row = n + 1;
  const at = (k: number): Point => [-half + (k % row) * size, -half + Math.floor(k / row) * size];
  const nodes = row * row;
  const pass = new Float64Array(nodes);
  const high = new Float64Array(nodes);
  for (let k = 0; k < nodes; k++) {
    const [x, y] = at(k);
    const w = ground.water(x, y);
    const [n2] = [ground.noise[1]];
    high[k] = ground.height(x, y);
    pass[k] = ground.inSea(x, y)
      ? -1
      : Math.max(0.4, 1 + 0.5 * n2(x / 260, y / 260 + 50)) + (w > 0 ? 14 : w > -12 ? 2 : 0);
  }
  const worn = new Uint8Array(nodes);
  const laid = new Buckets<Point>(PARTED, half);
  const bridges: Crossing[] = [];
  const follow = 0.2 + 0.5 * rng.next();
  const start = Math.round((core[1] + half) / size) * row + Math.round((core[0] + half) / size);
  const out: Road[] = [];
  const kept = [...uses]
    .sort((a, b) => (b.until - b.from) / b.km - (a.until - a.from) / a.km)
    .slice(0, MOST_ROADS)
    .sort((a, b) => a.km - b.km);
  for (const use of kept) {
    const cost = new Float64Array(nodes).fill(Infinity);
    const prev = new Int32Array(nodes).fill(-1);
    const heap = new MinHeap(4096);
    cost[start] = 0;
    heap.push(0, start);
    while (heap.size > 0) {
      const d = heap.peekKey();
      const k = heap.peekValue();
      heap.pop();
      if (d > cost[k]!) continue;
      const i = k % row;
      const j = Math.floor(k / row);
      for (const [di, dj] of MOVES) {
        const a = i + di;
        const b = j + dj;
        if (a < 0 || b < 0 || a > n || b > n) continue;
        const to = b * row + a;
        if (pass[to]! < 0) continue;
        const l = span(di, dj) * size;
        const steep = Math.abs(high[to]! - high[k]!) / l;
        const via = worn[to] === 1 && worn[k] === 1 ? follow : pass[to]! + steep * 14;
        if (d + l * via < cost[to]!) {
          cost[to] = d + l * via;
          prev[to] = k;
          heap.push(d + l * via, to);
        }
      }
    }
    // Out at the edge that lies most in its direction; along the shore when the sea is in the way.
    let exit = -1;
    let best = -Infinity;
    for (let i = 0; i <= n; i++) {
      for (const k of [i, n * row + i, i * row, i * row + n]) {
        if (cost[k] === Infinity) continue;
        const [x, y] = at(k);
        if (ground.water(x, y) > -8) continue;
        const [dx, dy] = [x - core[0], y - core[1]];
        const score = (dx * use.way[0] + dy * use.way[1]) / span(dx, dy) - cost[k]! / (half * 16);
        if (score > best) {
          best = score;
          exit = k;
        }
      }
    }
    if (exit < 0) continue;
    let line: Point[] = [];
    for (let k = exit; k >= 0; k = prev[k]!) {
      line.push(at(k));
      worn[k] = 1;
    }
    line.reverse();
    line[0] = core;
    // Smoothed: every point moves toward the middle of its neighbours, unless that is in the sea.
    for (let round = 0; round < 10; round++) {
      const next = [...line];
      for (let i = 1; i + 1 < line.length; i++) {
        const x = line[i]![0] / 2 + (line[i - 1]![0] + line[i + 1]![0]) / 4;
        const y = line[i]![1] / 2 + (line[i - 1]![1] + line[i + 1]![1]) / 4;
        if (!ground.inSea(x, y)) next[i] = [x, y];
      }
      line = next;
    }
    for (let round = 0; round < 2; round++) {
      const next: Point[] = [line[0]!];
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i]!;
        const [bx, by] = line[i + 1]!;
        next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
        next.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
      }
      next.push(line.at(-1)!);
      line = next;
    }
    line = onto(straightOver(line, ground, bridges), laid);
    for (const p of line) laid.add(p[0], p[1], p);
    out.push({ ...use, line });
  }
  return out;
}
