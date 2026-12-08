import { baseScale, maxTileLevel } from "../tiles.js";
import { riverMinLevels, type RiverLodInfo } from "./river-lod.js";
import type { Polyline, RiverLine } from "./scene.js";

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export interface LoopView extends Bounds {
  points: Float64Array;
}
export interface RiverView extends Bounds {
  points: Float64Array;
  widths: Float32Array;
}
/** The scene as drawn at one tile level: simplified, with bounding boxes, rivers thinned. */
export interface LevelView {
  coasts: LoopView[];
  /** The coasts again, coarser: the water-lines need not follow every small turn. */
  coastsCoarse: LoopView[];
  lakes: LoopView[];
  rivers: RiverView[];
}

/** Vertices closer than this (device px) to the previous kept one are dropped. */
const MIN_STEP_PX = 0.5;
/** The same for the lines that water-lines are offset from (smaller loops get a finer step). */
const RIPPLE_STEP_PX = 3;

function bounds(points: Float64Array): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/** Indices of the vertices kept: each at least `minDist` from the last kept; an open line keeps its end. */
function keptIndices(points: Float64Array, closed: boolean, minDist: number): number[] {
  const n = points.length / 2;
  const kept = [0];
  const m2 = minDist * minDist;
  let lx = points[0]!;
  let ly = points[1]!;
  for (let i = 1; i < n; i++) {
    const x = points[2 * i]!;
    const y = points[2 * i + 1]!;
    const last = !closed && i === n - 1;
    if (last || (x - lx) ** 2 + (y - ly) ** 2 >= m2) {
      if (last && kept.length > 1) {
        // Replace a vertex that is too close to the end rather than leave a stub.
        const k = kept[kept.length - 1]!;
        if ((x - points[2 * k]!) ** 2 + (y - points[2 * k + 1]!) ** 2 < m2) kept.pop();
      }
      kept.push(i);
      lx = x;
      ly = y;
    }
  }
  if (closed && kept.length > 1) {
    const k = kept[kept.length - 1]!;
    if ((points[2 * k]! - points[0]!) ** 2 + (points[2 * k + 1]! - points[1]!) ** 2 < m2)
      kept.pop();
  }
  return kept;
}

/**
 * `minDist` between kept vertices; with a positive `floorDist`, no more than a sixteenth of the
 * loop's own extent (but at least `floorDist`), so that small islands keep a round outline.
 */
function simplifyLoop(line: Polyline, minDist: number, floorDist = 0): LoopView | null {
  const p = line.points;
  if (floorDist > 0) {
    const b = bounds(p);
    const extent = Math.max(b.maxX - b.minX, b.maxY - b.minY);
    minDist = Math.min(minDist, Math.max(floorDist, extent / 16));
  }
  const n = p.length / 2;
  let idx = keptIndices(p, true, minDist);
  if (idx.length < 3) {
    if (n < 3) return null;
    idx = [0, Math.floor(n / 3), Math.floor((2 * n) / 3)];
  }
  const out = new Float64Array(idx.length * 2);
  idx.forEach((i, k) => {
    out[2 * k] = p[2 * i]!;
    out[2 * k + 1] = p[2 * i + 1]!;
  });
  return { points: out, ...bounds(out) };
}

/** The line data a level view is made from. */
export interface SceneLines {
  coastlines: Polyline[];
  lakeShores: Polyline[];
  rivers: RiverLine[];
}

/**
 * The first tile level at which each river is drawn (see `riverMinLevels`). A tile of level z is
 * shown at anywhere from half its own scale up to that scale, so the comb rule measures its
 * 10 px at the lower one: what a reader sees on screen is never closer.
 */
export function riverFirstLevels(
  rivers: readonly RiverLine[],
  world: { width: number; height: number },
): Uint8Array {
  const info: RiverLodInfo[] = rivers.map((r) => ({
    discharge: r.discharge,
    joins: r.joins,
    shortCoastal: r.shortCoastal,
    endsInSea: r.endsInSea,
    mouthX: r.points[r.points.length - 2] ?? 0,
    mouthY: r.points[r.points.length - 1] ?? 0,
  }));
  return riverMinLevels(info, maxTileLevel(world), (z) => baseScale(world) * 2 ** (z - 1));
}

/** What happens to an outline that cannot be drawn: development builds warn, production is quiet. */
function defaultWarn(message: string): void {
  if (import.meta.env.DEV) console.warn(message);
}

/**
 * The view of every tile level, 0..maxTileLevel, made once with the scene (in the worker) so
 * that entering a level costs the main thread nothing. Rivers are thinned by `riverMinLevels`;
 * pass `minLevels` when they are already known.
 */
export function buildLevelViews(
  scene: SceneLines,
  world: { width: number; height: number },
  minLevels: Uint8Array = riverFirstLevels(scene.rivers, world),
  warn: (message: string) => void = defaultWarn,
): LevelView[] {
  const maxLevel = maxTileLevel(world);
  const views: LevelView[] = [];
  for (let z = 0; z <= maxLevel; z++) {
    const minDist = MIN_STEP_PX / (baseScale(world) * 2 ** z);
    const loops = (lines: Polyline[], what: string, step = minDist, floor = 0): LoopView[] =>
      lines.flatMap((l, i) => {
        const v = l.closed ? simplifyLoop(l, step, floor) : null;
        if (!v)
          warn(`level ${z}: ${what} outline ${i} is not closed or too short, so it is not drawn`);
        return v ? [v] : [];
      });
    const rivers: RiverView[] = [];
    scene.rivers.forEach((r, i) => {
      if (z < minLevels[i]! || r.points.length < 4) return;
      const idx = keptIndices(r.points, false, minDist);
      const points = new Float64Array(idx.length * 2);
      const widths = new Float32Array(idx.length);
      idx.forEach((k, j) => {
        points[2 * j] = r.points[2 * k]!;
        points[2 * j + 1] = r.points[2 * k + 1]!;
        widths[j] = r.widths[k]!;
      });
      rivers.push({ points, widths, ...bounds(points) });
    });
    views.push({
      coasts: loops(scene.coastlines, "coast"),
      coastsCoarse: loops(
        scene.coastlines,
        "coast",
        minDist * (RIPPLE_STEP_PX / MIN_STEP_PX),
        minDist,
      ),
      lakes: loops(scene.lakeShores, "lake"),
      rivers,
    });
  }
  return views;
}

/** How many rivers are drawn at each tile level 0..maxTileLevel. */
export function riverCountsByLevel(scene: { levels: LevelView[] }): number[] {
  return scene.levels.map((v) => v.rivers.length);
}
