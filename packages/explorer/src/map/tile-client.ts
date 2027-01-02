import type { AtlasScene } from "./atlas/scene.js";
import type { WorldSize } from "./camera.js";
import type { FromTileWorker, ToTileWorker } from "./tile-worker.js";
import type { TileKey, TileLook, TileSource } from "./tiles.js";
import { transferablesOf } from "../worker/transfer.js";

/** The base tiles from a worker of their own, which holds the atlas scene. */
export interface WorkerTiles extends TileSource {
  /** One tile drawn apart from the map's list (for tests and timing). */
  drawOne(key: TileKey, look: TileLook): Promise<ImageBitmap>;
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
 * The tiles of a map that a worker draws: what the map asks goes to `send`, and what the worker
 * answers comes back by `hear`. `fail` tells whoever waits for a tile that none will come.
 */
export function tilesFrom(send: (message: Exclude<ToTileWorker, { type: "scene" }>) => void): {
  tiles: Omit<WorkerTiles, "terminate">;
  hear: (message: Extract<FromTileWorker, { type: "tile" | "one" }>) => void;
  fail: () => void;
} {
  let epoch = 0;
  let wanted: TileLook = "painted";
  let nextId = 1;
  const asked = new Map<
    number,
    { resolve: (b: ImageBitmap) => void; reject: (e: Error) => void }
  >();
  const tiles: Omit<WorkerTiles, "terminate"> = {
    onTile: null,
    want: (keys, look) => {
      wanted = look;
      send({ type: "want", epoch, keys: keys.map((k) => ({ ...k })), look });
    },
    reset: () => {
      epoch++;
      send({ type: "want", epoch, keys: [], look: wanted });
    },
    drawOne: (key, look) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        asked.set(id, { resolve, reject });
        send({ type: "one", id, key: { ...key }, look });
      }),
  };
  return {
    tiles,
    hear(m) {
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
    },
    fail() {
      for (const { reject } of asked.values()) reject(new Error("the tile worker failed"));
      asked.clear();
    },
  };
}

/**
 * Starts the tile worker and, once it reports that it runs, hands it the scene but for its shores
 * and rivers. The buffers are transferred, not copied, so the main thread can no longer draw from
 * the scene: call this only once per scene. Returns null where tiles cannot be drawn in a worker. A worker that fails
 * before it runs never gets the scene: `onFail` is called, and the page draws the tiles itself.
 * One that fails later has the scene, so the tiles it has not drawn stay missing.
 */
export function startTileWorker(
  scene: AtlasScene,
  size: WorldSize,
  onFail: () => void,
): WorkerTiles | null {
  if (!workerTilesAvailable()) return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL("./tile.worker.ts", import.meta.url), { type: "module" });
  } catch (error) {
    console.error("Palimpsest: the tile worker could not start", error);
    return null;
  }
  // Messages wait until the worker runs; the scene goes first.
  let running = false;
  let dead = false;
  const waiting: [ToTileWorker, Transferable[]][] = [];
  const send = (message: ToTileWorker, transfer: Transferable[] = []): void => {
    if (dead) return;
    if (running) worker.postMessage(message, transfer);
    else waiting.push([message, transfer]);
  };

  const { tiles, hear, fail } = tilesFrom((message) => send(message));
  worker.onmessage = (e: MessageEvent<FromTileWorker>) => {
    const m = e.data;
    if (m.type === "ready") {
      running = true;
      const { glyphs, levels, heights, climate } = scene;
      const drawn = { glyphs, levels, heights, climate };
      worker.postMessage(
        { type: "scene", scene: drawn, size } satisfies ToTileWorker,
        transferablesOf(drawn),
      );
      for (const [message, transfer] of waiting.splice(0)) worker.postMessage(message, transfer);
      return;
    }
    hear(m);
  };
  worker.onerror = (e) => {
    console.error("Palimpsest: the tile worker failed", e.message || "(it could not load)");
    fail();
    if (running) return;
    dead = true;
    worker.terminate();
    onFail();
  };
  const terminate = (): void => {
    dead = true;
    worker.terminate();
  };
  return Object.assign(tiles, { terminate });
}
