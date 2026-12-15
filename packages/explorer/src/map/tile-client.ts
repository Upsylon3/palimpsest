import type { AtlasScene } from "./atlas/scene.js";
import type { WorldSize } from "./camera.js";
import type { FromTileWorker, ToTileWorker } from "./tile-worker.js";
import type { TileKey, TileSource } from "./tiles.js";
import { transferablesOf } from "../worker/transfer.js";

/** The base tiles from a worker of their own, which holds the atlas scene. */
export interface WorkerTiles extends TileSource {
  /** One tile drawn apart from the map's list (for tests and timing). */
  drawOne(key: TileKey): Promise<ImageBitmap>;
  terminate(): void;
}

/**
 * Whether tiles can be drawn in a worker: it needs OffscreenCanvas and ImageBitmap transfer. The
 * address flag `?tiles=main` keeps them on the main thread (for tests and comparison).
 */
export function workerTilesAvailable(): boolean {
  if (new URLSearchParams(window.location.search).get("tiles") === "main") return false;
  return (
    typeof OffscreenCanvas === "function" &&
    typeof OffscreenCanvas.prototype.transferToImageBitmap === "function"
  );
}

/**
 * Starts the tile worker and hands it the scene. The scene's buffers are transferred, not copied,
 * so the main thread can no longer draw from it: call this only once per scene, and only when
 * the worker will draw every tile. Returns null where tiles cannot be drawn in a worker.
 */
export function startTileWorker(scene: AtlasScene, size: WorldSize): WorkerTiles | null {
  if (!workerTilesAvailable()) return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL("./tile.worker.ts", import.meta.url), { type: "module" });
  } catch (error) {
    console.error("Palimpsest: the tile worker could not start", error);
    return null;
  }
  const send = (message: ToTileWorker, transfer: Transferable[] = []): void =>
    worker.postMessage(message, transfer);
  send({ type: "scene", scene, size }, transferablesOf(scene));

  let epoch = 0;
  let nextId = 1;
  const asked = new Map<
    number,
    { resolve: (b: ImageBitmap) => void; reject: (e: Error) => void }
  >();
  const tiles: WorkerTiles = {
    onTile: null,
    want: (keys) => send({ type: "want", epoch, keys: keys.map((k) => ({ ...k })) }),
    reset: () => {
      epoch++;
      send({ type: "want", epoch, keys: [] });
    },
    drawOne: (key) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        asked.set(id, { resolve, reject });
        send({ type: "one", id, key: { ...key } });
      }),
    terminate: () => worker.terminate(),
  };
  worker.onmessage = (e: MessageEvent<FromTileWorker>) => {
    const m = e.data;
    if (m.type === "one") {
      const waiting = asked.get(m.id);
      asked.delete(m.id);
      if (m.bitmap) waiting?.resolve(m.bitmap);
      else waiting?.reject(new Error(m.error ?? "the tile was not drawn"));
      return;
    }
    // An answer to a list the map has given up: its tile is not wanted any more.
    if (m.epoch !== epoch || tiles.onTile === null) {
      m.bitmap?.close();
      return;
    }
    tiles.onTile(m.key, m.bitmap ?? null, m.error);
  };
  worker.onerror = (e) => console.error("Palimpsest: the tile worker failed", e.message);
  return tiles;
}
