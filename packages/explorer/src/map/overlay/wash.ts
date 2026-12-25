import { clipPolygon } from "../atlas/clip.js";
import { context2d, makeCanvas } from "../canvas.js";
import type { BorderChain } from "./borders.js";
import { HATCH_GAP, HATCH_LINE, HATCH_THINNER } from "./palette.js";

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

/** Diagonal lines that repeat after a power of two of device px, and so join across tiles; per that number. */
const hatches = new Map<number, CanvasPattern | null>();
function hatchPattern(ctx: CanvasRenderingContext2D, px: number): CanvasPattern | null {
  const side = 2 ** Math.round(Math.log2(HATCH_GAP * px));
  let pattern = hatches.get(side);
  if (pattern !== undefined) return pattern;
  const canvas = makeCanvas(side, side);
  const c = context2d(canvas);
  if (!c) return null;
  const image = c.createImageData(side, side);
  const half = (HATCH_LINE * px) / 2;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const along = (x + y) % side;
      const off = Math.min(along, side - along) * Math.SQRT1_2;
      image.data[4 * (y * side + x) + 3] = 255 * Math.min(1, Math.max(0, half + 0.5 - off));
    }
  }
  c.putImageData(image, 0, 0);
  pattern = ctx.createPattern(canvas, "repeat");
  hatches.set(side, pattern);
  return pattern;
}

/** Makes the paint thinner along diagonal lines (`px` device px per CSS px) wherever `fill` fills. */
export function hatch(ctx: CanvasRenderingContext2D, px: number, fill: () => void): void {
  const pattern = hatchPattern(ctx, px);
  if (pattern === null) return;
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = HATCH_THINNER;
  ctx.fillStyle = pattern;
  fill();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

/**
 * A group's colour over its land, `alpha` strong; hatched when `hatched`, the device px per CSS px,
 * is not 0. False when none of the land is on the tile.
 */
export function paintWash(
  ctx: CanvasRenderingContext2D,
  loops: readonly WashLoop[],
  f: WashFrame,
  colour: string,
  alpha: number,
  hatched = 0,
): boolean {
  const path = washPath(loops, f, 2);
  if (path === null) return false;
  ctx.fillStyle = colour;
  ctx.globalAlpha = alpha;
  ctx.fill(path);
  ctx.globalAlpha = 1;
  if (hatched > 0) hatch(ctx, hatched, () => ctx.fill(path));
  return true;
}

/** The outline of all the land per world: the same in every year and view. */
const coasts = new WeakMap<readonly BorderChain[], readonly WashLoop[]>();
export function coastOf(chains: readonly BorderChain[]): readonly WashLoop[] {
  let coast = coasts.get(chains);
  if (!coast) coasts.set(chains, (coast = groupLoops(chains, () => 0).get(0) ?? []));
  return coast;
}

/**
 * Takes the paint off the water. The strips that darken an edge are wider than a small island or a
 * narrow cape, and reach over its other shore.
 */
export function cutToLand(
  ctx: CanvasRenderingContext2D,
  chains: readonly BorderChain[],
  f: WashFrame,
): void {
  const path = washPath(coastOf(chains), f, 2);
  if (path === null) return;
  ctx.globalCompositeOperation = "destination-in";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fill(path);
  ctx.globalCompositeOperation = "source-over";
}

/** Side of the pigment's pattern in samples, each two device px wide: it repeats every two tiles. */
const PIGMENT = 256;
let pigment: CanvasPattern | null = null;

/**
 * Smooth random values that repeat after `PIGMENT` samples, from `n` by `n` random ones on a grid
 * turned and narrowed by the whole numbers (a, b): several turned differently show no grid.
 */
function smoothNoise(
  n: number,
  seed: number,
  a: number,
  b: number,
): (x: number, y: number) => number {
  let state = seed;
  const values = Float32Array.from({ length: n * n }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) / 0x1000000;
  });
  return (x, y) => {
    const u = ((a * x + b * y) / PIGMENT) * n;
    const v = ((a * y - b * x) / PIGMENT) * n;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const s = (u - i) ** 2 * (3 - 2 * (u - i));
    const t = (v - j) ** 2 * (3 - 2 * (v - j));
    const at = (p: number, q: number): number =>
      values[(((q % n) + n) % n) * n + (((p % n) + n) % n)]!;
    const above = at(i, j) * (1 - s) + at(i + 1, j) * s;
    const below = at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s;
    return above * (1 - t) + below * t;
  };
}

function pigmentPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (pigment) return pigment;
  const canvas = makeCanvas(PIGMENT, PIGMENT);
  const c = context2d(canvas);
  if (!c) return null;
  const image = c.createImageData(PIGMENT, PIGMENT);
  const [bendX, bendY] = [smoothNoise(3, 21, 2, 1), smoothNoise(3, 22, 1, 2)];
  const wide = smoothNoise(2, 23, 1, 2);
  const [middle, fine] = [smoothNoise(4, 24, 2, 1), smoothNoise(7, 25, 3, -1)];
  for (let y = 0; y < PIGMENT; y++) {
    for (let x = 0; x < PIGMENT; x++) {
      const u = x + 26 * (bendX(x, y) - 0.5);
      const v = y + 26 * (bendY(x, y) - 0.5);
      const n = 0.44 * wide(u, v) + 0.34 * middle(u, v) + 0.22 * fine(u, v);
      image.data[4 * (y * PIGMENT + x) + 3] = 255 * Math.min(1, Math.max(0, (n - 0.28) * 1.9));
    }
  }
  c.putImageData(image, 0, 0);
  pigment = ctx.createPattern(canvas, "repeat");
  return pigment;
}

/** Takes up to `most` of the paint on tile (tx, ty) off again, unevenly, joining across tiles. */
export function unevenPigment(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  size: number,
  most: number,
): void {
  const pattern = pigmentPattern(ctx);
  if (pattern === null) return;
  pattern.setTransform(new DOMMatrix().translate(-tx * size, -ty * size).scale(2));
  ctx.globalAlpha = most;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
