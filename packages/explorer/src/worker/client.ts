import type { Stories, World, WorldSettingsInput } from "@palimpsest/core";
import type { AtlasScene } from "../map/atlas/scene.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import type { WorldIndex } from "./index-build.js";
import type { FromWorker, PreviewRaster, StageProgress, ToWorker } from "./protocol.js";

export class GenerationCancelled extends Error {
  constructor() {
    super("Generation cancelled");
    this.name = "GenerationCancelled";
  }
}

export interface GenerationResult {
  world: World;
  scene: AtlasScene;
  overlay: OverlayScene;
  index: WorldIndex;
  stories: Stories;
}

export interface GenerationHandle {
  cancel(): void;
  done: Promise<GenerationResult>;
}

const defaultWorkerFactory = (): Worker =>
  new Worker(new URL("./generate.worker.ts", import.meta.url), { type: "module" });

let nextRunId = 1;

/**
 * Generates a world in a fresh worker. `cancel()` terminates that worker; messages from a
 * finished or cancelled run are ignored.
 */
export function startGeneration(
  input: WorldSettingsInput,
  onProgress: (e: StageProgress, preview?: PreviewRaster) => void,
  workerFactory: () => Worker = defaultWorkerFactory,
): GenerationHandle {
  const runId = nextRunId++;
  let worker: Worker | null = null;
  let settled = false;
  let resolve!: (value: GenerationResult) => void;
  let reject!: (reason: Error) => void;
  const done = new Promise<GenerationResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  const finish = (settle: () => void): void => {
    if (settled) return;
    settled = true;
    const w = worker;
    worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.onmessageerror = null;
      w.terminate();
    }
    settle();
  };

  try {
    const w = workerFactory();
    worker = w;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const message = e.data;
      if (settled || message.runId !== runId) return;
      if (message.type === "progress") {
        if (message.preview) onProgress(message.event, message.preview);
        else onProgress(message.event);
      } else if (message.type === "done") {
        finish(() =>
          resolve({
            world: message.world,
            scene: message.scene,
            overlay: message.overlay,
            index: message.index,
            stories: message.stories,
          }),
        );
      } else {
        finish(() => reject(new Error(message.message)));
      }
    };
    w.onerror = (e: ErrorEvent) => {
      const detail = e.message ? `: ${e.message}` : "";
      // An error event comes both from a worker that fails to load and from one that throws later.
      finish(() => reject(new Error(`The generator failed${detail}`)));
    };
    w.onmessageerror = () => {
      finish(() => reject(new Error("A message from the generator could not be read")));
    };
    const message: ToWorker = { type: "generate", runId, input };
    w.postMessage(message);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    finish(() => reject(new Error(`The generator could not start: ${text}`)));
  }

  return {
    cancel: () => finish(() => reject(new GenerationCancelled())),
    done,
  };
}
