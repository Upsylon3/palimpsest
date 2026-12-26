import { createPaperPattern, madePaper, type Paper } from "./atlas/paper.js";
import { renderTile } from "./atlas/render-tile.js";
import type { TileScene } from "./atlas/scene.js";
import type { WorldSize } from "./camera.js";
import { context2d } from "./canvas.js";
import { TILE_SIZE, keyOf, type TileKey, type TileLook } from "./tiles.js";

/**
 * To the tile worker: the scene (once, its buffers transferred), the tiles the map wants now (best
 * first, replacing any earlier list; `epoch` changes when the map forgets its tiles), or one tile
 * asked for apart from the map (`id` names the answer).
 */
export type ToTileWorker =
  | { type: "scene"; scene: TileScene; size: WorldSize }
  | { type: "want"; epoch: number; keys: TileKey[]; look: TileLook }
  | { type: "one"; id: number; key: TileKey; look: TileLook };

/**
 * From the tile worker: that it is running (sent once, first, before it has the scene), the paper's
 * texture (once, for other workers to have it), a tile drawn, or the error its drawing threw.
 */
export type FromTileWorker =
  | { type: "ready" }
  | { type: "paper"; paper: Paper }
  | { type: "tile"; epoch: number; key: TileKey; bitmap?: ImageBitmap; error?: string }
  | { type: "one"; id: number; bitmap?: ImageBitmap; error?: string };

/** Draws one base tile with the same `renderTile` the main thread uses, into an OffscreenCanvas. */
export function drawTileBitmap(
  scene: TileScene,
  size: WorldSize,
  key: TileKey,
  look: TileLook,
): ImageBitmap {
  const canvas = new OffscreenCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = context2d(canvas);
  if (!ctx) throw new Error("no 2D context for the tile");
  renderTile(ctx, scene, size, key, createPaperPattern(ctx), look);
  return canvas.transferToImageBitmap();
}

/**
 * The tile worker's behaviour, apart from the worker itself: it draws one tile per step and
 * yields between steps (`later`), so a new list from the map replaces the queue before the next
 * tile. A one-off request goes before the map's tiles. Each answer carries the epoch of the list
 * it was drawn for, so the map can drop the answers to a list it has given up.
 */
export function createTileHandler(
  post: (message: FromTileWorker, transfer: Transferable[]) => void,
  later: (step: () => void) => void,
  draw: typeof drawTileBitmap = drawTileBitmap,
): (message: ToTileWorker) => void {
  let scene: TileScene | null = null;
  let size: WorldSize = { width: 1, height: 1 };
  let epoch = 0;
  let queue: TileKey[] = [];
  let look: TileLook = "painted";
  const ones: { id: number; key: TileKey; look: TileLook }[] = [];
  let scheduled = false;
  let isPaperTold = false;

  const drawn = (key: TileKey, look: TileLook): { bitmap?: ImageBitmap; error?: string } => {
    try {
      if (!scene) throw new Error("the tile worker has no scene");
      return { bitmap: draw(scene, size, key, look) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  };
  const step = (): void => {
    scheduled = false;
    const paper = madePaper();
    if (paper !== null && !isPaperTold) {
      isPaperTold = true;
      post({ type: "paper", paper }, []);
    }
    const one = ones.shift();
    if (one) {
      const r = drawn(one.key, one.look);
      post({ type: "one", id: one.id, ...r }, r.bitmap ? [r.bitmap] : []);
    } else {
      const key = queue.shift();
      if (key) {
        const r = drawn(key, look);
        post({ type: "tile", epoch, key, ...r }, r.bitmap ? [r.bitmap] : []);
      }
    }
    pump();
  };
  const pump = (): void => {
    if (scheduled || (ones.length === 0 && queue.length === 0)) return;
    scheduled = true;
    later(step);
  };

  return (message) => {
    if (message.type === "scene") {
      scene = message.scene;
      size = message.size;
    } else if (message.type === "want") {
      epoch = message.epoch;
      look = message.look;
      const seen = new Set<string>();
      queue = message.keys.filter((k) => !seen.has(keyOf(k)) && seen.add(keyOf(k)));
    } else {
      ones.push({ id: message.id, key: message.key, look: message.look });
    }
    pump();
  };
}
