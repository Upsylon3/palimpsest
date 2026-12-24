import { clipPolygon } from "../atlas/clip.js";
import { context2d, makeCanvas } from "../canvas.js";
import type { BorderChain } from "./borders.js";
import { WASH_ALPHA, WASH_UNEVEN } from "./palette.js";

/** The closed outline of a stretch of land (or of a hole in one), x,y in km, with its bounds. */
export interface WashLoop {
  points: Float32Array;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Per chain, an id for the point it starts at and one for the point it ends at. */
const endsOf = new WeakMap<readonly BorderChain[], Int32Array>();
function chainEnds(chains: readonly BorderChain[]): Int32Array {
  let ends = endsOf.get(chains);
  if (ends) return ends;
  ends = new Int32Array(2 * chains.length);
  const ids = new Map<string, number>();
  chains.forEach(({ points }, i) => {
    for (const [k, at] of [0, points.length - 2].entries()) {
      const key = `${points[at]!},${points[at + 1]!}`;
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = ids.size));
      ends![2 * i + k] = id;
    }
  });
  endsOf.set(chains, ends);
  return ends;
}

/**
 * The land of every group of provinces as closed outlines, joined from the border chains. A group's
 * land is on the left of its outlines, so a lake or an enclave runs the other way round and stays
 * open under the nonzero fill.
 */
export function groupLoops(
  chains: readonly BorderChain[],
  groupOf: (province: number) => number,
): Map<number, WashLoop[]> {
  const ends = chainEnds(chains);
  // Per group, its edge chains as 2 * id, plus 1 for a chain walked backwards.
  const edges = new Map<number, number[]>();
  const add = (group: number, walk: number): void => {
    const list = edges.get(group);
    if (list) list.push(walk);
    else edges.set(group, [walk]);
  };
  chains.forEach((c, id) => {
    const a = groupOf(c.a);
    const b = c.b < 0 ? -1 : groupOf(c.b);
    if (a === b) return;
    if (a >= 0) add(a, 2 * id);
    if (b >= 0) add(b, 2 * id + 1);
  });
  const out = new Map<number, WashLoop[]>();
  for (const [group, walks] of edges) {
    const from = new Map<number, number[]>();
    for (const w of walks) {
      const start = ends[w]!;
      const list = from.get(start);
      if (list) list.push(w);
      else from.set(start, [w]);
    }
    const used = new Set<number>();
    const loops: WashLoop[] = [];
    for (const first of walks) {
      if (used.has(first)) continue;
      const loop: number[] = [];
      let length = 0;
      let walk: number | undefined = first;
      while (walk !== undefined) {
        used.add(walk);
        loop.push(walk);
        length += chains[walk >> 1]!.points.length;
        const end: number = ends[walk ^ 1]!;
        if (end === ends[first]) break;
        walk = from.get(end)?.find((w) => !used.has(w));
      }
      loops.push(joined(chains, loop, length));
    }
    out.set(group, loops);
  }
  return out;
}

function joined(
  chains: readonly BorderChain[],
  walks: readonly number[],
  length: number,
): WashLoop {
  const points = new Float32Array(length);
  let at = 0;
  for (const w of walks) {
    const chain = chains[w >> 1]!.points;
    if ((w & 1) === 0) {
      points.set(chain, at);
      at += chain.length;
    } else {
      for (let k = chain.length - 2; k >= 0; k -= 2) {
        points[at++] = chain[k]!;
        points[at++] = chain[k + 1]!;
      }
    }
  }
  const loop = { points, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    if (x < loop.minX) loop.minX = x;
    if (x > loop.maxX) loop.maxX = x;
    if (y < loop.minY) loop.minY = y;
    if (y > loop.maxY) loop.maxY = y;
  }
  return loop;
}

/** Where a tile lies: its corner in km, device px per km and its side in px. */
export interface WashFrame {
  left: number;
  top: number;
  scale: number;
  size: number;
}

/** The outlines that reach the tile, in its px, cut `margin` px outside it. Null when none does. */
function washPath(loops: readonly WashLoop[], f: WashFrame, margin: number): Path2D | null {
  const lo = -margin;
  const hi = f.size + margin;
  let path: Path2D | null = null;
  for (const loop of loops) {
    if (
      (loop.maxX - f.left) * f.scale < lo ||
      (loop.minX - f.left) * f.scale > hi ||
      (loop.maxY - f.top) * f.scale < lo ||
      (loop.minY - f.top) * f.scale > hi
    )
      continue;
    const { points } = loop;
    const near = new Float64Array(points.length);
    let n = 0;
    for (let i = 0; i < points.length; i += 2) {
      const x = (points[i]! - f.left) * f.scale;
      const y = (points[i + 1]! - f.top) * f.scale;
      // Vertices under half a pixel from the last one add nothing.
      if (n > 0 && (x - near[n - 2]!) ** 2 + (y - near[n - 1]!) ** 2 < 0.25) continue;
      near[n++] = x;
      near[n++] = y;
    }
    if (n < 6) continue;
    const cut = clipPolygon(near.subarray(0, n), lo, lo, hi, hi);
    if (cut.length < 6) continue;
    path ??= new Path2D();
    path.moveTo(cut[0]!, cut[1]!);
    for (let i = 2; i < cut.length; i += 2) path.lineTo(cut[i]!, cut[i + 1]!);
    path.closePath();
  }
  return path;
}

/** The tint of a wash over a group's land. False when none of it is on the tile. */
export function paintWash(
  ctx: CanvasRenderingContext2D,
  loops: readonly WashLoop[],
  f: WashFrame,
  colour: string,
  strength: number,
): boolean {
  const path = washPath(loops, f, 2);
  if (path === null) return false;
  ctx.fillStyle = colour;
  ctx.globalAlpha = WASH_ALPHA * strength;
  ctx.fill(path);
  ctx.globalAlpha = 1;
  return true;
}

/** Side of the pigment's pattern in samples, each two device px wide: it repeats every two tiles. */
const PIGMENT = 256;
let pigment: CanvasPattern | null = null;

/** Smooth random values that repeat after `PIGMENT` samples, from `n` by `n` random ones. */
function smoothNoise(n: number, seed: number): (x: number, y: number) => number {
  let s = seed;
  const values = Float32Array.from({ length: n * n }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 0x1000000;
  });
  return (x, y) => {
    const u = (x / PIGMENT) * n;
    const v = (y / PIGMENT) * n;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = (u - i) ** 2 * (3 - 2 * (u - i));
    const b = (v - j) ** 2 * (3 - 2 * (v - j));
    const at = (p: number, q: number): number =>
      values[(((q % n) + n) % n) * n + (((p % n) + n) % n)]!;
    const above = at(i, j) * (1 - a) + at(i + 1, j) * a;
    const below = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
    return above * (1 - b) + below * b;
  };
}

function pigmentPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (pigment) return pigment;
  const canvas = makeCanvas(PIGMENT, PIGMENT);
  const c = context2d(canvas);
  if (!c) return null;
  const image = c.createImageData(PIGMENT, PIGMENT);
  const [bendX, bendY] = [smoothNoise(7, 21), smoothNoise(7, 22)];
  const [wide, middle, fine] = [smoothNoise(4, 23), smoothNoise(9, 24), smoothNoise(21, 25)];
  for (let y = 0; y < PIGMENT; y++) {
    for (let x = 0; x < PIGMENT; x++) {
      const u = x + 13 * (bendX(x, y) - 0.5);
      const v = y + 13 * (bendY(x, y) - 0.5);
      const n = 0.48 * wide(u, v) + 0.34 * middle(u, v) + 0.18 * fine(u, v);
      image.data[4 * (y * PIGMENT + x) + 3] =
        255 * WASH_UNEVEN * Math.min(1, Math.max(0, (n - 0.28) * 1.9));
    }
  }
  c.putImageData(image, 0, 0);
  pigment = ctx.createPattern(canvas, "repeat");
  return pigment;
}

/** Takes a little of the paint on tile (tx, ty) off again, unevenly, joining across tiles. */
export function unevenPigment(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  size: number,
): void {
  const pattern = pigmentPattern(ctx);
  if (pattern === null) return;
  pattern.setTransform(new DOMMatrix().translate(-tx * size, -ty * size).scale(2));
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";
}
