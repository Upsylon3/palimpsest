import type { EntityRef } from "@palimpsest/core";
import { sameRef } from "../ui/refs.js";
import { worldToScreen, type Camera, type Viewport } from "./camera.js";
import { drawLabels, LABEL_FONT_FAMILY, type InRealm, type Rect } from "./labels/draw-labels.js";
import type { PlacedLabel } from "./labels/place.js";
import {
  TILE_SIZE,
  PINNED_LEVELS,
  TileCache,
  cacheCapacityFor,
  keyOf,
  pinnedTiles,
  tileLevel,
  allSettled,
  nearestFirst,
  pickTile,
  renderTiles,
  retireTiles,
  tileSizeKm,
  visibleTiles,
  type TileKey,
  type TileLook,
  type TilePick,
  type TileRenderer,
  type TileSource,
} from "./tiles.js";

/** A cached tile: a canvas drawn here, or a bitmap the tile worker drew. */
type Tile = HTMLCanvasElement | ImageBitmap;

/** The names of what is lit, which lie over those of the map. */
export interface LitNames {
  /** What they name: its own name on the map gives way to them. */
  of: readonly EntityRef[];
  /** The boxes they take up, CSS px: the other names keep clear of them. */
  boxes: readonly Rect[];
  draw(): void;
}

/** What a map is drawn from. */
export interface MapLayers {
  /** Paints one tile into a TILE_SIZE x TILE_SIZE canvas, on the main thread. */
  drawTile?: ((ctx: CanvasRenderingContext2D, key: TileKey) => void) | undefined;
  /**
   * Draws the base tiles elsewhere (the tile worker) instead of `drawTile`: the view asks it for
   * the tiles it lacks and draws each as it arrives, so drawing them takes no time here.
   */
  tileSource?: TileSource | null | undefined;
  /**
   * How the base tiles look. When it changes they are drawn again (`drawTile` is a new function
   * then) while the ones in the old look stay on screen until the new ones are ready.
   */
  look?: TileLook | undefined;
  /**
   * Paints one tile of the layer drawn over the base (transparent where there is nothing). A new
   * function means a new state of that layer, such as another year: its tiles are drawn again
   * while the previous ones stay on screen until the new ones are ready. Returning false says the
   * tile came out empty, and it is then kept as one shared blank.
   */
  drawOverlay?: ((ctx: CanvasRenderingContext2D, key: TileKey) => void | boolean) | undefined;
  /**
   * The names to draw at a tile level (and device pixel ratio), over everything, on a canvas of
   * their own sized in CSS px. A new function means another year: the labels are drawn again.
   */
  labels?: ((level: number, dpr: number, scale: number) => readonly PlacedLabel[]) | undefined;
  /** The controls on the map, in CSS px of the map: a label that meets one is not drawn. */
  labelExclusions?: (() => readonly DOMRectReadOnly[]) | undefined;
  /** Whether a point (km) lies in a realm in the year shown: a realm's name slides only within it. */
  labelInRealm?: InRealm | undefined;
  /**
   * Draws what is lit on the label canvas, set to CSS px, every frame: its marks at once, under
   * the names of the map, and what is to go over them when asked (`LitNames.draw`).
   */
  drawHighlights?:
    | ((ctx: CanvasRenderingContext2D, camera: Camera, vp: Viewport, family: string) => LitNames)
    | undefined;
}

export interface MapPainter {
  /**
   * Draws a map as it is now, with the tiles it has. `pending` when it must be asked again for the
   * rest, and `whole` when every tile in view was there, in the state asked for.
   */
  draw(camera: Camera, vp: Viewport, layers: MapLayers): { pending: boolean; whole: boolean };
  /** Lets go of all tiles, for new ones of the same kind. */
  reset(): void;
  dispose(): void;
}

/**
 * The cache holds at least 192 tiles, about 48 MB at 256 KB each (256 x 256 x 4 bytes), and
 * grows to 1.5 x the visible tiles. Large high-dpr screens can reach a few hundred tiles.
 */
const INITIAL_CAPACITY = 192;
/** Time spent rendering tiles in one animation frame. */
const FRAME_BUDGET_MS = 8;

/** A map that lies over something else fades away towards its rim: over so many CSS px. */
export const RIM_PX = 72;
/** How much of it is gone at each part of the way in from there. */
const FADES = [
  [0, 1],
  [0.25, 0.84],
  [0.5, 0.5],
  [0.75, 0.16],
  [1, 0],
] as const;

/**
 * Draws a flat map of `size` km on its canvases: the tiles of the land, those of what lies over it,
 * and the names. `paper` is what is seen beside the map, where its sea goes on; with null nothing
 * is and its rim is soft, so that it can lie over something else. `schedule` asks for the next
 * frame, when a tile from elsewhere arrives.
 */
export function createMapPainter(
  canvas: HTMLCanvasElement,
  labelCanvas: HTMLCanvasElement | null,
  size: { width: number; height: number },
  paper: string | null,
  schedule: () => void,
): MapPainter | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const labelCtx = labelCanvas?.getContext("2d") ?? null;
  const labelFamily = cssVar("--serif", LABEL_FONT_FAMILY);
  /** What it was last asked to draw. */
  let layers: MapLayers = {};

  // A bitmap from the worker holds its pixels until closed: the cache closes those it drops.
  const cache = new TileCache<Tile>(INITIAL_CAPACITY, PINNED_LEVELS, (tile) => {
    if (!(tile instanceof HTMLCanvasElement)) tile.close();
  });
  // Tiles whose drawing failed: not retried (and not logged again) until the cache is reset.
  const failed = new Set<string>();
  // The overlay's own tiles, keyed like the base's. When its drawing function changes the tiles
  // move to `previous` and are drawn in place of the new ones until those are ready, so a change
  // of year never shows a blank map. `previous` is emptied once the new tiles are all there.
  const overlayCache = new TileCache<HTMLCanvasElement>(INITIAL_CAPACITY, PINNED_LEVELS);
  const previousOverlay = new TileCache<HTMLCanvasElement>(INITIAL_CAPACITY, PINNED_LEVELS);
  const overlayFailed = new Set<string>();
  // The base tiles of the look before, standing in for the new ones in the same way.
  const previousBase = new TileCache<Tile>(INITIAL_CAPACITY, PINNED_LEVELS, (tile) => {
    if (!(tile instanceof HTMLCanvasElement)) tile.close();
  });
  let lastLook: TileLook | null = null;
  let lastOverlay: MapLayers["drawOverlay"];
  let lastDraw: MapLayers["drawTile"];
  let dpr = 0;
  // The tile source in use, and the list last asked of it (sent again only when it changes).
  let source: TileSource | null = null;
  let lastWant = "";

  const reset = (): void => {
    cache.clear();
    failed.clear();
    source?.reset();
    lastWant = "";
    overlayCache.clear();
    previousOverlay.clear();
    overlayFailed.clear();
    previousBase.clear();
  };

  const tileRenderer: TileRenderer<HTMLCanvasElement> = {
    create: () => {
      const tile = document.createElement("canvas");
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;
      return { tile, ctx: tile.getContext("2d") };
    },
    draw: (tctx, key) => layers.drawTile?.(tctx, key),
    now: () => performance.now(),
    budgetMs: FRAME_BUDGET_MS,
    report: (key, error) => console.error(`Palimpsest: tile ${keyOf(key)} failed to draw`, error),
  };

  // Tiles from the source are cached as they come; a failure is kept like one drawn here.
  const attachSource = (next: TileSource | null): void => {
    if (source) source.onTile = null;
    source = next;
    reset();
    if (!source) return;
    source.onTile = (key, tile, error) => {
      if (tile) cache.set(key, tile);
      else if (!failed.has(keyOf(key))) {
        failed.add(keyOf(key));
        tileRenderer.report(key, error);
      }
      schedule();
    };
  };

  // Empty overlay tiles (open sea, unowned land with nothing on it) all share this one canvas.
  const blank = document.createElement("canvas");
  blank.width = TILE_SIZE;
  blank.height = TILE_SIZE;
  const overlayRenderer: TileRenderer<HTMLCanvasElement> = {
    ...tileRenderer,
    draw: (tctx, key) => layers.drawOverlay?.(tctx, key),
    blank,
    report: (key, error) =>
      console.error(`Palimpsest: overlay tile ${keyOf(key)} failed to draw`, error),
  };

  /** Draws a picked tile (or the part of a coarser one that covers the key's area) into a rectangle. */
  const drawPicked = (
    pick: TilePick<Tile> | null,
    key: TileKey,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void => {
    if (!pick || pick.tile === blank) return;
    const k = pick.up;
    const part = TILE_SIZE / 2 ** k;
    const sx = (key.tx & (2 ** k - 1)) * part;
    const sy = (key.ty & (2 ** k - 1)) * part;
    ctx.drawImage(pick.tile, sx, sy, part, part, x, y, w, h);
  };

  /** Lets go of the tiles that the new layers no longer have. */
  const take = (next: MapLayers): void => {
    layers = next;
    const { tileSource = null, look = "atlas", drawTile, drawOverlay } = next;
    if (tileSource !== source || lastLook === null) attachSource(tileSource);
    else if (look !== lastLook) {
      retireTiles(cache, previousBase);
      failed.clear();
      source?.reset();
      lastWant = "";
    } else if (drawTile !== lastDraw) reset();
    lastDraw = drawTile;
    lastLook = look;
    if (drawOverlay === lastOverlay) return;
    lastOverlay = drawOverlay;
    // The tiles drawn so far stand in for the new ones; older stand-ins give way to them.
    retireTiles(overlayCache, previousOverlay);
    overlayFailed.clear();
  };

  /** Takes away what lies beside the map, and all the less of it the farther in from its rim. */
  const softenRim = (c: Camera, vp: Viewport): void => {
    const first = worldToScreen(c, vp, 0, 0);
    const last = worldToScreen(c, vp, size.width, size.height);
    const { width: wide, height: high } = canvas;
    const rim = RIM_PX * dpr;
    /** One side, whose rim lies at `at` px along x or y: from there to `inner` the map fades in. */
    const soften = (at: number, inner: number, isAcross: boolean): void => {
      const room = isAcross ? wide : high;
      const [from, to] = inner > at ? [0, Math.min(room, inner)] : [Math.max(0, inner), room];
      if (from >= to) return;
      const fade = isAcross
        ? ctx.createLinearGradient(at, 0, inner, 0)
        : ctx.createLinearGradient(0, at, 0, inner);
      for (const [stop, gone] of FADES) fade.addColorStop(stop, `rgba(0,0,0,${gone})`);
      ctx.fillStyle = fade;
      if (isAcross) ctx.fillRect(from, 0, to - from, high);
      else ctx.fillRect(0, from, wide, to - from);
    };
    ctx.globalCompositeOperation = "destination-out";
    soften(first.sx * dpr, first.sx * dpr + rim, true);
    soften(last.sx * dpr, last.sx * dpr - rim, true);
    soften(first.sy * dpr, first.sy * dpr + rim, false);
    soften(last.sy * dpr, last.sy * dpr - rim, false);
    ctx.globalCompositeOperation = "source-over";
  };

  const draw: MapPainter["draw"] = (c, vp, next) => {
    const frameStart = performance.now();
    take(next);
    if (vp.dpr !== dpr) reset();
    dpr = vp.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (paper === null) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const tiles = visibleTiles(c, vp, size, paper !== null);
    cache.setCapacity(cacheCapacityFor(tiles.length));
    previousBase.setCapacity(cacheCapacityFor(tiles.length));
    // Render missing tiles, those nearest the centre of the view first, within the budget.
    const isMissing = (t: TileKey): boolean => !failed.has(keyOf(t)) && cache.get(t) === undefined;
    const missing = nearestFirst(tiles.filter(isMissing), size, c.centerX, c.centerY);
    // The pinned coarse levels come after the visible tiles, once, within the same budget.
    const coarse = pinnedTiles();
    if (source) {
      // The worker draws them: ask for what is missing when that changes, and wait for it.
      const wanted = [...missing, ...coarse.filter(isMissing)];
      const list = wanted.map(keyOf).join(" ");
      if (list !== lastWant) {
        lastWant = list;
        source.want(wanted, lastLook!);
      }
    } else renderTiles([...missing, ...coarse], cache, failed, tileRenderer);

    // The overlay is drawn after the base, with what is left of the frame's budget (at least
    // one tile, so it always moves on).
    const hasOverlay = layers.drawOverlay !== undefined;
    const overlayMissing = (t: TileKey): boolean =>
      hasOverlay && !overlayFailed.has(keyOf(t)) && overlayCache.get(t) === undefined;
    if (hasOverlay) {
      overlayCache.setCapacity(cacheCapacityFor(tiles.length));
      previousOverlay.setCapacity(cacheCapacityFor(tiles.length));
      const wanted = nearestFirst(tiles.filter(overlayMissing), size, c.centerX, c.centerY);
      renderTiles([...wanted, ...coarse], overlayCache, overlayFailed, {
        ...overlayRenderer,
        budgetMs: Math.max(0, FRAME_BUDGET_MS - (performance.now() - frameStart)),
      });
    }

    // A tile the worker owes is not waited for here: its arrival asks for a frame.
    let pending =
      (!source && coarse.some(isMissing)) || (hasOverlay && coarse.some(overlayMissing));
    // Whether every tile in view is there, in the state asked for.
    let whole = true;
    for (const key of tiles) {
      const km = tileSizeKm(key.z, size);
      const a = worldToScreen(c, vp, key.tx * km, key.ty * km);
      const b = worldToScreen(c, vp, (key.tx + 1) * km, (key.ty + 1) * km);
      // Rounded outwards to whole device pixels, so neighbouring tiles leave no seam.
      const x0 = Math.floor(a.sx * dpr);
      const y0 = Math.floor(a.sy * dpr);
      const x1 = Math.ceil(b.sx * dpr);
      const y1 = Math.ceil(b.sy * dpr);
      // A tile that failed is not waited for: the coarser tile stands in for it.
      if (isMissing(key)) {
        whole = false;
        if (!source) pending = true;
      }
      drawPicked(pickTile(key, [cache, previousBase]), key, x0, y0, x1 - x0, y1 - y0);
      if (!hasOverlay) continue;
      if (overlayMissing(key)) {
        whole = false;
        pending = true;
      }
      // The overlay tile, else the previous state's, else the nearest coarser one of either.
      drawPicked(pickTile(key, [overlayCache, previousOverlay]), key, x0, y0, x1 - x0, y1 - y0);
    }
    if (paper === null) softenRim(c, vp);
    if (allSettled([...tiles, ...coarse], cache, failed)) previousBase.clear();
    // Once every visible overlay tile of the new state is there, the old state's are not needed.
    if (hasOverlay && allSettled([...tiles, ...coarse], overlayCache, overlayFailed)) {
      previousOverlay.clear();
    }

    // The names, on their own canvas in CSS px (the context is scaled by the dpr).
    if (labelCanvas && labelCtx) {
      labelCtx.setTransform(1, 0, 0, 1, 0, 0);
      labelCtx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
      labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const lit = layers.drawHighlights?.(labelCtx, c, vp, labelFamily);
      const names = layers.labels;
      if (names) {
        let placed = names(tileLevel(c.scale, dpr, size), dpr, c.scale);
        let exclusions: readonly Rect[] = layers.labelExclusions?.() ?? [];
        if (lit !== undefined && lit.of.length > 0) {
          placed = placed.filter((p) => !lit.of.some((ref) => sameRef(ref, p.ref)));
          exclusions = [...exclusions, ...lit.boxes];
        }
        drawLabels(labelCtx, placed, c, exclusions, vp, labelFamily, layers.labelInRealm);
      }
      lit?.draw();
    }
    return { pending, whole };
  };

  return {
    draw,
    reset,
    dispose() {
      if (source) source.onTile = null;
      reset();
    },
  };
}

/** What the page's style calls so. */
export function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
