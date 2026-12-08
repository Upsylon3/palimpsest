import type { World } from "@palimpsest/core";
import { baseScale, TILE_SIZE, tileSizeKm, type TileKey } from "../tiles.js";
import { clipPolygon } from "./clip.js";
import type { Bounds, LoopView, RiverView } from "./level-view.js";
import {
  COAST_WIDTH,
  INK,
  LAKE_RIPPLE,
  LAKE_SHORE_WIDTH,
  LAND,
  LAND_MOTTLE,
  RIPPLES,
  RIPPLE_HALF_WIDTH,
  RIVER_INK,
  RIVER_WIDTH_MAX,
  RIVER_WIDTH_MIN,
  SEA,
  SEA_MOTTLE,
  TILE_MARGIN,
} from "./palette.js";
import { drawGlyphs } from "./draw-glyphs.js";
import { glyphIndexFor } from "./glyphs.js";
import type { AtlasScene } from "./scene.js";

let scratch: HTMLCanvasElement | null = null;
function scratchContext(size: number): CanvasRenderingContext2D {
  if (!scratch) scratch = document.createElement("canvas");
  if (scratch.width !== size) {
    scratch.width = size;
    scratch.height = size;
  }
  const c = scratch.getContext("2d");
  if (!c) throw new Error("A 2D canvas is not available");
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  c.clearRect(0, 0, size, size);
  return c;
}

interface Frame {
  left: number;
  top: number;
  scale: number; // device px per km
  size: number; // tile px
}

function meets(b: Bounds, f: Frame, margin: number): boolean {
  return (
    (b.maxX - f.left) * f.scale >= -margin &&
    (b.minX - f.left) * f.scale <= f.size + margin &&
    (b.maxY - f.top) * f.scale >= -margin &&
    (b.minY - f.top) * f.scale <= f.size + margin
  );
}

/** The loops that reach the tile, in tile px, clipped to the tile plus the margin, as one path. */
function loopsPath(loops: LoopView[], f: Frame, minExtentPx = 0): Path2D | null {
  let path: Path2D | null = null;
  const lo = -TILE_MARGIN;
  const hi = f.size + TILE_MARGIN;
  for (const loop of loops) {
    if (!meets(loop, f, TILE_MARGIN)) continue;
    if (
      minExtentPx > 0 &&
      Math.min(loop.maxX - loop.minX, loop.maxY - loop.minY) * f.scale < minExtentPx
    )
      continue;
    const src = loop.points;
    const px = new Float64Array(src.length);
    for (let i = 0; i < src.length; i += 2) {
      px[i] = (src[i]! - f.left) * f.scale;
      px[i + 1] = (src[i + 1]! - f.top) * f.scale;
    }
    const inside =
      (loop.minX - f.left) * f.scale >= lo &&
      (loop.maxX - f.left) * f.scale <= hi &&
      (loop.minY - f.top) * f.scale >= lo &&
      (loop.maxY - f.top) * f.scale <= hi;
    const pts = inside ? px : clipPolygon(px, lo, lo, hi, hi);
    if (pts.length < 6) continue;
    path ??= new Path2D();
    path.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i]!, pts[i + 1]!);
    path.closePath();
  }
  return path;
}

/** Thin lines at the given distances either side of a path, drawn into the scratch layer. */
function rippleLayer(
  size: number,
  path: Path2D,
  rings: ReadonlyArray<readonly [number, number]>,
): HTMLCanvasElement {
  const s = scratchContext(size);
  s.strokeStyle = INK;
  // Round joins: a miter puts spikes on the rings at the sharp corners of small loops, and a
  // bevel makes small islands' rings look faceted.
  s.lineJoin = "round";
  // Farthest first: the rings are disjoint, so each cut leaves the others alone.
  for (let i = rings.length - 1; i >= 0; i--) {
    const [d, alpha] = rings[i]!;
    s.globalCompositeOperation = "source-over";
    s.globalAlpha = alpha;
    s.lineWidth = 2 * (d + RIPPLE_HALF_WIDTH);
    s.stroke(path);
    s.globalCompositeOperation = "destination-out";
    s.globalAlpha = 1;
    s.lineWidth = 2 * (d - RIPPLE_HALF_WIDTH);
    s.stroke(path);
  }
  s.globalCompositeOperation = "source-over";
  return scratch!;
}

const RIVER_BUCKETS = 6;
const LAKE_RIPPLE_MIN_EXTENT = 14; // px

function drawRivers(ctx: CanvasRenderingContext2D, rivers: RiverView[], f: Frame): void {
  const paths: Array<Path2D | null> = new Array<Path2D | null>(RIVER_BUCKETS).fill(null);
  for (const r of rivers) {
    if (!meets(r, f, 4)) continue;
    const n = r.widths.length;
    for (let i = 0; i < n - 1; i++) {
      const w = (r.widths[i]! + r.widths[i + 1]!) / 2;
      const b = Math.min(RIVER_BUCKETS - 1, Math.floor(w * RIVER_BUCKETS));
      const p = (paths[b] ??= new Path2D());
      p.moveTo((r.points[2 * i]! - f.left) * f.scale, (r.points[2 * i + 1]! - f.top) * f.scale);
      p.lineTo((r.points[2 * i + 2]! - f.left) * f.scale, (r.points[2 * i + 3]! - f.top) * f.scale);
    }
  }
  ctx.strokeStyle = RIVER_INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  paths.forEach((p, b) => {
    if (!p) return;
    const w = (b + 0.5) / RIVER_BUCKETS;
    ctx.lineWidth = RIVER_WIDTH_MIN + (RIVER_WIDTH_MAX - RIVER_WIDTH_MIN) * w;
    ctx.stroke(p);
  });
  ctx.lineCap = "butt";
}

/**
 * Paints one tile of the atlas into a TILE_SIZE canvas: sea with water-lines off the coasts,
 * land, lakes, rivers, terrain symbols and the inked coastline, on mottled parchment. Everything is drawn in
 * device px at the tile's scale; the scene's lines are simplified for the level and clipped to
 * the tile plus a margin, so neighbouring tiles join without seams.
 */
export function renderTile(
  ctx: CanvasRenderingContext2D,
  scene: AtlasScene,
  world: World,
  key: TileKey,
  paper: CanvasPattern,
): void {
  const mesh = world.geography.mesh;
  const dims = { width: mesh.width, height: mesh.height };
  const km = tileSizeKm(key.z, dims);
  const f: Frame = {
    left: key.tx * km,
    top: key.ty * km,
    scale: baseScale(dims) * 2 ** key.z,
    size: TILE_SIZE,
  };
  const view = scene.levels[key.z] ?? scene.levels[scene.levels.length - 1]!;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
  // The pattern is anchored to the world: tile (tx, ty) starts tx x 256 px along it.
  paper.setTransform(new DOMMatrix().translate(-key.tx * TILE_SIZE, -key.ty * TILE_SIZE));
  const mottle = (path: Path2D | null, amount: number): void => {
    ctx.globalAlpha = amount;
    ctx.fillStyle = paper;
    if (path) ctx.fill(path);
    else ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    ctx.globalAlpha = 1;
  };

  // Sea.
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  mottle(null, SEA_MOTTLE);

  const coast = loopsPath(view.coasts, f);
  if (coast) {
    // Water-lines, cut off at the land by painting the land over them.
    const rl = rippleLayer(TILE_SIZE, loopsPath(view.coastsCoarse, f) ?? coast, RIPPLES);
    ctx.drawImage(rl, 0, 0);
    ctx.fillStyle = LAND;
    ctx.fill(coast);
    mottle(coast, LAND_MOTTLE);
  }

  const lakes = loopsPath(view.lakes, f);
  if (lakes) {
    ctx.fillStyle = SEA;
    ctx.fill(lakes);
    mottle(lakes, SEA_MOTTLE);
    // One water-line inside the shore: the ring around the shore, kept to the lake.
    // A lake too small to hold a ring inside its shore gets none.
    const ringed = loopsPath(view.lakes, f, LAKE_RIPPLE_MIN_EXTENT);
    if (ringed) {
      const s = rippleLayer(TILE_SIZE, ringed, [LAKE_RIPPLE]).getContext("2d")!;
      s.globalCompositeOperation = "destination-in";
      s.globalAlpha = 1;
      s.fill(ringed);
      s.globalCompositeOperation = "source-over";
      ctx.drawImage(scratch!, 0, 0);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = LAKE_SHORE_WIDTH;
    ctx.stroke(lakes);
  }

  drawRivers(ctx, view.rivers, f);

  // Terrain symbols over the rivers, before the coast's ink; every tile stacks the glyphs that
  // reach it in the same order, so what crosses a tile border joins.
  drawGlyphs(ctx, glyphIndexFor(scene.glyphs, dims).forTile(key), (x, y) => [
    (x - f.left) * f.scale,
    (y - f.top) * f.scale,
  ]);

  if (coast) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = COAST_WIDTH;
    ctx.stroke(coast);
  }
  ctx.restore();
}
