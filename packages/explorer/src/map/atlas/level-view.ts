import { baseScale, maxTileLevel } from "../tiles.js";
import { riverMinLevels } from "./river-lod.js";
import type { AtlasScene, Polyline } from "./scene.js";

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
 * `minDist` between kept vertices; with `scaleToSize`, no more than a sixteenth of the loop's own
 * extent, so that small islands keep a round outline.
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

interface SceneCache {
  levels: Map<number, LevelView>;
  minLevels: Uint8Array | null;
}
const caches = new WeakMap<AtlasScene, SceneCache>();

/** The river thinning of `scene`: the first tile level each river is drawn at. */
export function sceneRiverLevels(scene: AtlasScene, maxLevel: number): Uint8Array {
  let cache = caches.get(scene);
  if (!cache) caches.set(scene, (cache = { levels: new Map(), minLevels: null }));
  cache.minLevels ??= riverMinLevels(scene.rivers, maxLevel);
  return cache.minLevels;
}

export function levelView(
  scene: AtlasScene,
  world: { width: number; height: number },
  z: number,
): LevelView {
  let cache = caches.get(scene);
  if (!cache) caches.set(scene, (cache = { levels: new Map(), minLevels: null }));
  const hit = cache.levels.get(z);
  if (hit) return hit;

  const minDist = MIN_STEP_PX / (baseScale(world) * 2 ** z);
  const loops = (lines: Polyline[], step = minDist, floor = 0): LoopView[] =>
    lines.flatMap((l) => {
      const v = l.closed ? simplifyLoop(l, step, floor) : null;
      return v ? [v] : [];
    });
  const minLevels = sceneRiverLevels(scene, maxTileLevel(world));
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
  const view = {
    coasts: loops(scene.coastlines),
    coastsCoarse: loops(scene.coastlines, minDist * (RIPPLE_STEP_PX / MIN_STEP_PX), minDist),
    lakes: loops(scene.lakeShores),
    rivers,
  };
  cache.levels.set(z, view);
  return view;
}

/** How many rivers are drawn at each tile level 0..maxTileLevel. */
export function riverCountsByLevel(
  scene: AtlasScene,
  world: { width: number; height: number },
): number[] {
  const maxLevel = maxTileLevel(world);
  const min = sceneRiverLevels(scene, maxLevel);
  const counts: number[] = [];
  for (let z = 0; z <= maxLevel; z++) {
    let k = 0;
    for (let i = 0; i < scene.rivers.length; i++)
      if (scene.rivers[i]!.points.length >= 4 && min[i]! <= z) k++;
    counts.push(k);
  }
  return counts;
}
