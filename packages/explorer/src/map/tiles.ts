import type { Camera, Viewport, WorldSize } from "./camera.js";

/**
 * The tile pyramid. Level z covers the map's longer side with 2^z tiles of 256 device px, so a
 * tile spans max(width, height) / 2^z km and level z has baseScale x 2^z device px per km.
 */
export const TILE_SIZE = 256; // device px

export interface TileKey {
  z: number;
  tx: number;
  ty: number;
}

/** Device px per km at z = 0. */
export function baseScale(world: WorldSize): number {
  return TILE_SIZE / Math.max(world.width, world.height);
}

/** The deepest level: 12 px/km at a dpr of up to 4. */
export function maxTileLevel(world: WorldSize): number {
  return Math.max(0, Math.ceil(Math.log2((12 * 4) / baseScale(world)) - 1e-9));
}

/** The coarsest level that is at least as sharp as the screen. */
export function tileLevel(scale: number, dpr: number, world: WorldSize): number {
  const z = Math.ceil(Math.log2((scale * dpr) / baseScale(world)) - 1e-9);
  return Math.min(maxTileLevel(world), Math.max(0, Number.isFinite(z) ? z : 0));
}

/** Edge length of a tile of level z, km. */
export function tileSizeKm(z: number, world: WorldSize): number {
  return Math.max(world.width, world.height) / 2 ** z;
}

/**
 * The tiles of the current level that touch the viewport and, unless `beyondWorld` is set, the
 * map rectangle too. With `beyondWorld` the tiles outside the map (negative or past the last
 * index) are listed as well: they are plain open sea, so the view has no empty band.
 */
export function visibleTiles(
  c: Camera,
  vp: Viewport,
  world: WorldSize,
  beyondWorld = false,
): TileKey[] {
  const z = tileLevel(c.scale, vp.dpr, world);
  const size = tileSizeKm(z, world);
  const halfW = vp.widthCss / 2 / c.scale;
  const halfH = vp.heightCss / 2 / c.scale;
  const lo = beyondWorld ? -Infinity : 0;
  const x0 = Math.max(lo, c.centerX - halfW);
  const x1 = Math.min(beyondWorld ? Infinity : world.width, c.centerX + halfW);
  const y0 = Math.max(lo, c.centerY - halfH);
  const y1 = Math.min(beyondWorld ? Infinity : world.height, c.centerY + halfH);
  if (!(x1 > x0) || !(y1 > y0)) return [];
  const n = 2 ** z;
  const tx0 = beyondWorld ? Math.floor(x0 / size) : Math.max(0, Math.floor(x0 / size));
  const tx1 = beyondWorld ? Math.ceil(x1 / size) - 1 : Math.min(n - 1, Math.ceil(x1 / size) - 1);
  const ty0 = beyondWorld ? Math.floor(y0 / size) : Math.max(0, Math.floor(y0 / size));
  const ty1 = beyondWorld ? Math.ceil(y1 / size) - 1 : Math.min(n - 1, Math.ceil(y1 / size) - 1);
  const tiles: TileKey[] = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) tiles.push({ z, tx, ty });
  }
  return tiles;
}

export function keyOf(k: TileKey): string {
  return `${k.z}/${k.tx}/${k.ty}`;
}

/** Levels 0 and 1 (five tiles) stay in the cache for good: the coarse fallback of every zoom-out. */
export const PINNED_LEVELS = 2;

/** The keys of the pinned levels, coarsest first. */
export function pinnedTiles(): TileKey[] {
  const keys: TileKey[] = [];
  for (let z = 0; z < PINNED_LEVELS; z++) {
    for (let ty = 0; ty < 2 ** z; ty++)
      for (let tx = 0; tx < 2 ** z; tx++) keys.push({ z, tx, ty });
  }
  return keys;
}

/**
 * A least-recently-used cache. `get` and `set` both count as a use. Tiles of the first
 * `pinLevels` levels are never evicted and do not count against the capacity. `onDrop` is given
 * each tile the cache lets go of (evicted, replaced or cleared), to free what it holds.
 */
export class TileCache<T> {
  private readonly map = new Map<string, T>();
  private pinned = 0;

  constructor(
    private capacity: number,
    private readonly pinLevels = 0,
    private readonly onDrop?: (tile: T) => void,
  ) {}

  private isPinned(k: TileKey): boolean {
    return k.z < this.pinLevels;
  }

  get(k: TileKey): T | undefined {
    const key = keyOf(k);
    const v = this.map.get(key);
    if (v === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }

  set(k: TileKey, v: T): void {
    const key = keyOf(k);
    const old = this.map.get(key);
    if (old !== undefined && old !== v) this.onDrop?.(old);
    if (this.map.delete(key) && this.isPinned(k)) this.pinned--;
    this.map.set(key, v);
    if (this.isPinned(k)) this.pinned++;
    this.evict();
  }

  /** Changes the capacity; a smaller one drops the least recently used tiles at once. */
  setCapacity(n: number): void {
    this.capacity = n;
    this.evict();
  }

  private evict(): void {
    if (this.map.size - this.pinned <= this.capacity) return;
    for (const key of this.map.keys()) {
      if (this.map.size - this.pinned <= this.capacity) break;
      if (Number(key.slice(0, key.indexOf("/"))) < this.pinLevels) continue;
      const tile = this.map.get(key)!;
      this.map.delete(key);
      this.onDrop?.(tile);
    }
  }

  /** Every cached tile with its key, least recently used first; reading them does not count as a use. */
  *entries(): IterableIterator<[TileKey, T]> {
    for (const [id, v] of this.map) {
      const [z, tx, ty] = id.split("/").map(Number) as [number, number, number];
      yield [{ z, tx, ty }, v];
    }
  }

  /** Empties the cache without dropping its tiles: they are the caller's now. */
  take(): [TileKey, T][] {
    const all = [...this.entries()];
    this.map.clear();
    this.pinned = 0;
    return all;
  }

  clear(): void {
    if (this.onDrop) for (const tile of this.map.values()) this.onDrop(tile);
    this.map.clear();
    this.pinned = 0;
  }
}

/**
 * How many tiles to keep: at least 192, and 1.5 x the tiles in view so that rendering one
 * never evicts another that is visible (which would make the map redraw forever).
 */
export function cacheCapacityFor(visibleCount: number): number {
  return Math.max(192, Math.ceil(1.5 * visibleCount));
}

export interface TileRenderer<T> {
  /** A fresh tile and its context; the context is null when the browser gives none. */
  create(): { tile: T; ctx: CanvasRenderingContext2D | null };
  /** Paints the tile; a layer that can come out empty returns false to say so (see `blank`). */
  draw(ctx: CanvasRenderingContext2D, key: TileKey): void | boolean;
  /** When `draw` returns false this shared tile is cached instead of the fresh one, which is dropped. */
  blank?: T;
  now(): number;
  budgetMs: number;
  /** Called once for each tile key that failed. */
  report(key: TileKey, error: unknown): void;
}

/**
 * Renders the keys in order into the cache until the time budget is spent. A tile whose drawing
 * throws, or that gets no 2D context, is recorded in `failed` and reported once, and is not
 * cached: the nearest coarser tile shows in its place, and the others still render. Keys in
 * `failed` are never tried again (the caller clears the set when the drawing function changes).
 */
export function renderTiles<T>(
  keys: readonly TileKey[],
  cache: TileCache<T>,
  failed: Set<string>,
  renderer: TileRenderer<T>,
): void {
  const start = renderer.now();
  for (const key of keys) {
    const id = keyOf(key);
    if (failed.has(id) || cache.get(key) !== undefined) continue;
    const { tile, ctx } = renderer.create();
    try {
      if (!ctx) throw new Error("no 2D context for the tile");
      const drew = renderer.draw(ctx, key);
      cache.set(key, drew === false && renderer.blank !== undefined ? renderer.blank : tile);
    } catch (error) {
      failed.add(id);
      renderer.report(key, error);
    }
    if (renderer.now() - start >= renderer.budgetMs) break;
  }
}

/**
 * How the base tiles look: the atlas with its symbols; plain, shaded land for a painted map; or
 * shaded land that has the atlas's symbols as well, for the painted land view, whose colours lie
 * thin over them.
 */
export type TileLook = "atlas" | "painted" | "painted-signs";

/**
 * Base tiles drawn elsewhere (the tile worker) and handed back as they are ready. The map tells it
 * the tiles it is missing, best first, whenever that list changes; each answer comes to `onTile`.
 */
export interface TileSource {
  /** The tiles wanted now, best first, and in which look; replaces the list given before. */
  want(keys: readonly TileKey[], look: TileLook): void;
  /** Forgets the list and drops the answers still on their way (the map cleared its tiles). */
  reset(): void;
  /** Set by the map: a tile, or the error its drawing threw. */
  onTile: ((key: TileKey, tile: ImageBitmap | null, error?: string) => void) | null;
}

/** The tiles ordered by distance of their centre from (x, y), km: those nearest the view's centre first. */
export function nearestFirst(
  tiles: readonly TileKey[],
  world: WorldSize,
  x: number,
  y: number,
): TileKey[] {
  if (tiles.length === 0) return [];
  const size = tileSizeKm(tiles[0]!.z, world);
  const dist = (t: TileKey): number => Math.hypot((t.tx + 0.5) * size - x, (t.ty + 0.5) * size - y);
  return [...tiles].sort((a, b) => dist(a) - dist(b));
}

/** What to draw in the place of a tile: a cached tile and how many levels up it is (0 = the tile itself). */
export interface TilePick<T> {
  tile: T;
  up: number;
}

/**
 * Chooses the tile to draw for `key` from caches listed best first (for the overlay: the current
 * state's, then the previous state's). The tile itself wins, from the first cache that has it; if
 * none does, the nearest coarser tile (its part scaled up) from the first cache that has one.
 * Null when there is nothing to draw.
 */
export function pickTile<T>(
  key: TileKey,
  caches: ReadonlyArray<{ get(k: TileKey): T | undefined }>,
): TilePick<T> | null {
  for (let up = 0; up <= key.z; up++) {
    const at = { z: key.z - up, tx: key.tx >> up, ty: key.ty >> up };
    for (const c of caches) {
      const tile = c.get(at);
      if (tile !== undefined) return { tile, up };
    }
  }
  return null;
}

/**
 * A layer's state changed: every tile of `current` moves to `previous` (newer over older), so the
 * old picture stands in until the new tiles are drawn, even across several changes in a row.
 */
export function retireTiles<T>(current: TileCache<T>, previous: TileCache<T>): void {
  for (const [k, tile] of current.take()) previous.set(k, tile);
}

/** True when every key is cached or has failed: nothing is waited for, so the previous state can go. */
export function allSettled<T>(
  keys: readonly TileKey[],
  cache: TileCache<T>,
  failed: ReadonlySet<string>,
): boolean {
  return keys.every((k) => failed.has(keyOf(k)) || cache.get(k) !== undefined);
}
