import { context2d, makeCanvas, type AnyCanvas } from "../canvas.js";
import type { WorldSize } from "../camera.js";
import { baseScale, TILE_SIZE, tileSizeKm, type TileKey, type TileLook } from "../tiles.js";
import type { ClimateGrid } from "./climate.js";
import { clipPolygon } from "./clip.js";
import type { Bounds, LevelView, LoopView, RiverView } from "./level-view.js";
import {
  COAST_WIDTH,
  INK,
  LAKE_RIPPLE,
  LAKE_SHORE_WIDTH,
  LAND,
  LAND_MOTTLE,
  PAINTED_SEA,
  PAINTED_SEA_MOTTLE,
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
import { shadeOf, type HeightGrid } from "./relief.js";
import type { AtlasScene } from "./scene.js";

let scratch: AnyCanvas | null = null;
function scratchContext(size: number): CanvasRenderingContext2D {
  if (!scratch) scratch = makeCanvas(size, size);
  if (scratch.width !== size) {
    scratch.width = size;
    scratch.height = size;
  }
  const c = context2d(scratch);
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
): AnyCanvas {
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

/** The shade of the hills is drawn at this many samples a tile and scaled up: it is soft anyway. */
const SHADE_SAMPLES = TILE_SIZE / 2;
let shadeCanvas: AnyCanvas | null = null;

/** The light and shade of the ground over the land of a tile. */
function drawShade(
  ctx: CanvasRenderingContext2D,
  heights: HeightGrid,
  land: Path2D,
  f: Frame,
): void {
  // One sample more on every side, so that scaling up joins with the neighbouring tiles.
  const n = SHADE_SAMPLES + 2;
  const px = f.size / SHADE_SAMPLES;
  const pxKm = px / f.scale;
  shadeCanvas ??= makeCanvas(n, n);
  const c = context2d(shadeCanvas);
  if (!c) throw new Error("A 2D canvas is not available");
  c.putImageData(new ImageData(shadeOf(heights, f.left - pxKm, f.top - pxKm, pxKm, n), n, n), 0, 0);
  ctx.save();
  ctx.clip(land);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(shadeCanvas, -px, -px, n * px, n * px);
  ctx.restore();
}

/** Each world's picture of its climates, painted once. */
const climatePictures = new WeakMap<ClimateGrid, AnyCanvas>();

/** The land of a tile in the colours of its climates, or in the one of the paper. */
function drawLand(
  ctx: CanvasRenderingContext2D,
  climate: ClimateGrid | null,
  land: Path2D,
  f: Frame,
): void {
  ctx.fillStyle = LAND;
  ctx.fill(land);
  if (!climate) return;
  const { width, height, step, rgba } = climate;
  let picture = climatePictures.get(climate);
  if (!picture) {
    picture = makeCanvas(width, height);
    const c = context2d(picture);
    if (!c) throw new Error("A 2D canvas is not available");
    c.putImageData(new ImageData(rgba, width, height), 0, 0);
    climatePictures.set(climate, picture);
  }
  // The whole picture at the tile's scale, not a part of it: so it goes on across tile borders.
  // The middle of its pixel (i, j) belongs at (i * step, j * step).
  const px = step * f.scale;
  const at = (corner: number): number => -corner * f.scale - px / 2;
  ctx.save();
  ctx.clip(land);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(picture, at(f.left), at(f.top), width * px, height * px);
  ctx.restore();
}

/** A tile about to be painted: where it lies, and the paper anchored to the world. */
interface Sheet {
  ctx: CanvasRenderingContext2D;
  f: Frame;
  /** The paper's blotches over a shape, or over the whole tile. */
  mottle: (path: Path2D | null, amount: number) => void;
  sea: string;
  seaMottle: number;
}

function sheetOf(
  ctx: CanvasRenderingContext2D,
  dims: WorldSize,
  key: TileKey,
  paper: CanvasPattern,
  look: TileLook,
): Sheet {
  const km = tileSizeKm(key.z, dims);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
  // The pattern is anchored to the world: tile (tx, ty) starts tx x 256 px along it.
  paper.setTransform(new DOMMatrix().translate(-key.tx * TILE_SIZE, -key.ty * TILE_SIZE));
  return {
    ctx,
    f: {
      left: key.tx * km,
      top: key.ty * km,
      scale: baseScale(dims) * 2 ** key.z,
      size: TILE_SIZE,
    },
    mottle: (path, amount) => {
      ctx.globalAlpha = amount;
      ctx.fillStyle = paper;
      if (path) ctx.fill(path);
      else ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      ctx.globalAlpha = 1;
    },
    sea: look === "atlas" ? SEA : PAINTED_SEA,
    seaMottle: look === "atlas" ? SEA_MOTTLE : PAINTED_SEA_MOTTLE,
  };
}

/** The sea with its water-lines, and the land: coloured by climate, shaded by height, or neither. */
function paintGround(
  { ctx, f, mottle, sea, seaMottle }: Sheet,
  view: LevelView,
  coast: Path2D | null,
  { heights, climate }: { heights: HeightGrid | null; climate: ClimateGrid | null },
): void {
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  mottle(null, seaMottle);
  if (!coast) return;
  // Water-lines, cut off at the land by painting the land over them.
  const rl = rippleLayer(TILE_SIZE, loopsPath(view.coastsCoarse, f) ?? coast, RIPPLES);
  ctx.drawImage(rl, 0, 0);
  drawLand(ctx, climate, coast, f);
  mottle(coast, LAND_MOTTLE);
  if (heights) drawShade(ctx, heights, coast, f);
}

function paintLakes({ ctx, f, mottle, sea, seaMottle }: Sheet, view: LevelView): void {
  const lakes = loopsPath(view.lakes, f);
  if (!lakes) return;
  ctx.fillStyle = sea;
  ctx.fill(lakes);
  mottle(lakes, seaMottle);
  // One water-line inside the shore: the ring around the shore, kept to the lake.
  // A lake too small to hold a ring inside its shore gets none.
  const ringed = loopsPath(view.lakes, f, LAKE_RIPPLE_MIN_EXTENT);
  if (ringed) {
    const s = context2d(rippleLayer(TILE_SIZE, ringed, [LAKE_RIPPLE]))!;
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

function inkCoast(ctx: CanvasRenderingContext2D, coast: Path2D | null): void {
  if (!coast) return;
  ctx.strokeStyle = INK;
  ctx.lineWidth = COAST_WIDTH;
  ctx.stroke(coast);
}

/**
 * Paints one tile of the atlas into a TILE_SIZE canvas: sea with water-lines off the coasts,
 * land, lakes, rivers, terrain symbols and the inked coastline, on mottled parchment. Everything is drawn in
 * device px at the tile's scale; the scene's lines are simplified for the level and clipped to
 * the tile plus a margin, so neighbouring tiles join without seams. In the painted looks the land is
 * shaded instead of coloured by its climates, and the water is blue-grey; the plain one leaves the
 * terrain symbols out.
 */
export function renderTile(
  ctx: CanvasRenderingContext2D,
  scene: AtlasScene,
  dims: WorldSize,
  key: TileKey,
  paper: CanvasPattern,
  look: TileLook,
): void {
  const painted = look !== "atlas";
  const view = scene.levels[key.z] ?? scene.levels[scene.levels.length - 1]!;
  ctx.save();
  const sheet = sheetOf(ctx, dims, key, paper, look);
  const { f } = sheet;
  const coast = loopsPath(view.coasts, f);
  // On a painted map every colour says something: the ground lends it none of its own.
  paintGround(sheet, view, coast, {
    heights: painted ? scene.heights : null,
    climate: painted ? null : scene.climate,
  });
  paintLakes(sheet, view);
  drawRivers(ctx, view.rivers, f);
  // Terrain symbols over the rivers, before the coast's ink; every tile stacks the glyphs that
  // reach it in the same order, so what crosses a tile border joins.
  if (look !== "painted") {
    drawGlyphs(ctx, glyphIndexFor(scene.glyphs, dims).forTile(key), (x, y) => [
      (x - f.left) * f.scale,
      (y - f.top) * f.scale,
    ]);
  }
  inkCoast(ctx, coast);
  ctx.restore();
}

/**
 * One tile of a world in the making, as the finished map will have it, in two parts: its ground
 * with light and shade on the hills, in the colours of its climates for the atlas, and the lakes
 * and coasts that go over it, on a clear canvas.
 */
export function renderBareTile(
  ground: CanvasRenderingContext2D,
  ink: CanvasRenderingContext2D,
  view: LevelView,
  land: Pick<AtlasScene, "heights" | "climate">,
  dims: WorldSize,
  key: TileKey,
  paper: CanvasPattern,
  look: TileLook,
): void {
  const { heights } = land;
  const climate = look === "atlas" ? land.climate : null;
  for (const ctx of [ground, ink]) {
    ctx.save();
    const sheet = sheetOf(ctx, dims, key, paper, look);
    const coast = loopsPath(view.coasts, sheet.f);
    if (ctx === ground) paintGround(sheet, view, coast, { heights, climate });
    else {
      ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
      paintLakes(sheet, view);
      inkCoast(ctx, coast);
    }
    ctx.restore();
  }
}
