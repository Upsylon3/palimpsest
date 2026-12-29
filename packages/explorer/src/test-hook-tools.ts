/**
 * The measuring and probing behind the test hook (`test-hook.ts`): none of it is part of any
 * screen, and it is reached only through the hook, which the production build drops.
 */
import { displayName, type FlatWorld, type YearState } from "@palimpsest/core";
import { screenToWorld, worldToScreen, type Camera, type Viewport } from "./map/camera.js";
import type { OverlayScene } from "./map/overlay/overlay-scene.js";
import { TINTS, symbolsFor } from "./map/overlay/render-overlay.js";
import type { WorkerTiles } from "./map/tile-client.js";
import {
  baseScale,
  tileLevel,
  tileSizeKm,
  TILE_SIZE,
  type TileKey,
  type TileLook,
} from "./map/tiles.js";

type Draw = (ctx: CanvasRenderingContext2D, key: TileKey) => boolean;
type Size = { width: number; height: number };

/** Draws one overlay tile into a scratch canvas, to the last pixel, and returns how long it took, ms. */
export function timeTile(draw: Draw, key: TileKey): number {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext("2d")!;
  const t0 = performance.now();
  draw(ctx, key);
  // Reading a pixel back makes the browser finish the drawing, so the time is the real one.
  ctx.getImageData(0, 0, 1, 1);
  return performance.now() - t0;
}

/** The keys of every tile of the level the whole map fits at in this window. */
export function fitTiles(size: Size): TileKey[] {
  const box = document.querySelector(".map-canvas")!;
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min(box.clientWidth / size.width, box.clientHeight / size.height);
  const z = tileLevel(fit, dpr, size);
  const n = 2 ** z;
  const km = tileSizeKm(z, size);
  const keys: TileKey[] = [];
  for (let ty = 0; ty < Math.min(n, Math.ceil(size.height / km)); ty++) {
    for (let tx = 0; tx < Math.min(n, Math.ceil(size.width / km)); tx++) keys.push({ z, tx, ty });
  }
  return keys;
}

const tintRgb = (): number[][] => TINTS.map((t) => t.match(/\d+/g)!.map(Number));

function scratch(draw: Draw, key: TileKey): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  draw(ctx, key);
  return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
}

/**
 * How many pixels of one overlay tile are a realm's tint: not transparent enough to be an ink
 * line's soft edge, and the colour of one of the palette's tints (ink, and the paper inside a
 * town's ring, are not).
 */
export function countTintPixels(draw: Draw, key: TileKey): number {
  const data = scratch(draw, key);
  const TINT_RGB = tintRgb();
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 40) continue;
    const near = TINT_RGB.some(
      (c) =>
        Math.abs(c[0]! - data[i]!) < 14 &&
        Math.abs(c[1]! - data[i + 1]!) < 14 &&
        Math.abs(c[2]! - data[i + 2]!) < 14,
    );
    if (near) n++;
  }
  return n;
}

/**
 * How many pixels of the tiles at level `z` covering the world differ in strength (alpha, by more
 * than 24 of 255) between `draw` and `drawBare`.
 */
export function pixelsAdded(draw: Draw, drawBare: Draw, size: Size, z: number): number {
  const km = tileSizeKm(z, size);
  let n = 0;
  for (let ty = 0; ty < Math.min(2 ** z, Math.ceil(size.height / km)); ty++) {
    for (let tx = 0; tx < Math.min(2 ** z, Math.ceil(size.width / km)); tx++) {
      const a = scratch(draw, { z, tx, ty });
      const b = scratch(drawBare, { z, tx, ty });
      for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) > 24) n++;
    }
  }
  return n;
}

/** The symbols drawn at the camera's zoom and year that lie in the window, as the hook reports them. */
export function drawnSettlementsOf(
  camera: Camera | null,
  size: Size,
  world: FlatWorld,
  overlay: OverlayScene,
  state: YearState,
): { name: string; role: string; x: number; y: number }[] {
  const box = document.querySelector(".map-canvas");
  if (!camera || !box) return [];
  const dpr = window.devicePixelRatio || 1;
  const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr };
  const level = tileLevel(camera.scale, dpr, size);
  const symbols = symbolsFor(overlay, world, state, level, baseScale(size) * 2 ** level, dpr);
  const shown: { name: string; role: string; x: number; y: number }[] = [];
  for (const sym of symbols) {
    const { sx, sy } = worldToScreen(camera, vp, sym.x, sym.y);
    if (sx < 0 || sy < 0 || sx > vp.widthCss || sy > vp.heightCss) continue;
    const name = displayName(world, { kind: "settlement", id: sym.id }, state.year);
    shown.push({
      name: sym.kind === "ruin" ? `Ruins of ${name}` : name,
      role: sym.kind === "ruin" ? "Ruins" : sym.kind[0]!.toUpperCase() + sym.kind.slice(1),
      x: sx,
      y: sy,
    });
  }
  return shown;
}

const isInk = (d: Uint8ClampedArray, i: number): boolean =>
  d[i + 3]! > 150 && d[i]! < 110 && d[i + 1]! < 100;

/**
 * How many pixels near a point of the window (within 6 CSS px; CSS px from its top-left corner)
 * are ink with the settlement symbols drawn and not without them: the overlay's own tile that
 * holds the point is drawn twice, once as it is (`draw`) and once with no settlement (`drawBare`),
 * and the pixels whose ink differs are counted. Borders, coasts and rivers are in both pictures
 * and cancel out, so only a symbol leaves a count: 0 on open ground, a few pixels under a symbol.
 */
export function symbolInkAt(
  draw: Draw,
  drawBare: Draw,
  camera: Camera | null,
  size: Size,
  x: number,
  y: number,
): number {
  const box = document.querySelector(".map-canvas");
  if (!camera || !box) return 0;
  const dpr = window.devicePixelRatio || 1;
  const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr };
  const km = screenToWorld(camera, vp, x, y);
  const z = tileLevel(camera.scale, dpr, size);
  const tileKm = tileSizeKm(z, size);
  const key = { z, tx: Math.floor(km.x / tileKm), ty: Math.floor(km.y / tileKm) };
  const pxPerKm = baseScale(size) * 2 ** z;
  const cx = (km.x - key.tx * tileKm) * pxPerKm;
  const cy = (km.y - key.ty * tileKm) * pxPerKm;
  // Tile px per CSS px is the level's px per km over the camera's CSS px per km.
  const reach = (6 * pxPerKm) / camera.scale;
  const withSymbols = scratch(draw, key);
  const without = scratch(drawBare, key);
  let differing = 0;
  for (
    let py = Math.max(0, Math.floor(cy - reach));
    py <= Math.min(TILE_SIZE - 1, cy + reach);
    py++
  ) {
    for (
      let px = Math.max(0, Math.floor(cx - reach));
      px <= Math.min(TILE_SIZE - 1, cx + reach);
      px++
    ) {
      const i = 4 * (py * TILE_SIZE + px);
      if (isInk(withSymbols, i) !== isInk(without, i)) differing++;
    }
  }
  return differing;
}

/** A living realm's share of the world's land cells in the year of `state`, with its name. */
export interface RealmShare {
  id: number;
  name: string;
  /** 0..1 */
  share: number;
}

/** Every living realm's share of the world's land cells (cells of its provinces over all land cells), biggest first. */
export function realmLandShares(world: FlatWorld, state: YearState): RealmShare[] {
  const g = world.geography;
  const cells = new Map<number, number>();
  let land = 0;
  for (let c = 0; c < g.mesh.cellCount; c++) {
    if (g.isLand[c] !== 1) continue;
    land++;
    const province = world.provinces.provinceOf[c]!;
    const realm = province < 0 ? -1 : state.provinceOwner[province]!;
    if (realm >= 0 && state.realmAlive[realm] === 1) cells.set(realm, (cells.get(realm) ?? 0) + 1);
  }
  return [...cells.entries()]
    .map(([id, n]) => ({
      id,
      name: displayName(world, { kind: "realm", id }, state.year),
      share: n / land,
    }))
    .sort((a, b) => b.share - a.share || a.id - b.id);
}

/**
 * The share of a realm's land cells that lie under the rectangles (CSS px of the viewport) in
 * the camera's view: 1 for a realm with no land. A realm the hover corner mostly covers cannot
 * have its name drawn clear of it, so the checks of the first view leave it out.
 */
export function realmUnderControls(
  world: FlatWorld,
  state: YearState,
  realm: number,
  camera: Camera,
  vp: Viewport,
  rects: readonly { left: number; top: number; right: number; bottom: number }[],
): number {
  const m = world.geography.mesh;
  let cells = 0;
  let under = 0;
  for (let c = 0; c < m.x.length; c++) {
    const p = world.provinces.provinceOf[c]!;
    if (p < 0 || state.provinceOwner[p] !== realm) continue;
    cells++;
    const { sx, sy } = worldToScreen(camera, vp, m.x[c]!, m.y[c]!);
    if (rects.some((r) => sx >= r.left && sx <= r.right && sy >= r.top && sy <= r.bottom)) under++;
  }
  return cells === 0 ? 1 : under / cells;
}

/** The landmass with the most land cells. */
export function largestLandmass(world: FlatWorld): number {
  const g = world.geography;
  const cells = new Map<number, number>();
  for (let c = 0; c < g.mesh.cellCount; c++) {
    if (g.isLand[c] === 1) cells.set(g.landmassOf[c]!, (cells.get(g.landmassOf[c]!) ?? 0) + 1);
  }
  return [...cells.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1;
}

/**
 * The RGBA bytes of one base tile in base64, drawn by the tile worker when there is one (in `look`)
 * and on the main thread otherwise, so two pages can tell whether both ways draw alike.
 */
export async function atlasTilePixels(
  tiles: WorkerTiles | null,
  draw: ((ctx: CanvasRenderingContext2D, key: TileKey) => void) | undefined,
  key: TileKey,
  look: TileLook,
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext("2d")!;
  if (tiles) {
    const bitmap = await tiles.drawOne(key, look);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
  } else if (draw) draw(ctx, key);
  else throw new Error("no way to draw a base tile");
  const data = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
  let bytes = "";
  for (const byte of data) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}
