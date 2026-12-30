import { useEffect, useRef, useState } from "react";
import { GenerationCancelled, WorldError, startWorld, type WorldRun } from "../worker/client.js";
import type { MadeWorld, StageProgress, WorldSource } from "../worker/protocol.js";
import type { ShowPart } from "../worker/show-parts.js";
import { readFirst } from "./pages/ahead.js";

/**
 * What a screen does with the world once it is there. `kept` settles when it has been stored, and
 * `picture` is the canvas that showed the world in the making, for the map to take its place.
 */
export type OnWorld = (
  made: MadeWorld,
  kept: WorldRun["kept"],
  picture?: HTMLCanvasElement,
) => void;

/**
 * Makes or opens the world of `source` while the calling screen shows: leaving it stops the
 * worker, unless the world is there. Gives the error once it has failed.
 */
export function useWorldRun(
  source: WorldSource,
  onWorld: OnWorld,
  onProgress?: (event: StageProgress, show?: ShowPart[]) => void,
): WorldError | null {
  const [failure, setFailure] = useState<WorldError | null>(null);
  const callbacks = useRef({ onWorld, onProgress });
  callbacks.current = { onWorld, onProgress };
  useEffect(() => {
    let isLeft = false;
    const run = startWorld(source, (event, show) => callbacks.current.onProgress?.(event, show));
    const show = async (): Promise<void> => {
      const made = await run.done;
      if (made.shape === "planet") await readFirst(made.world);
      if (!isLeft) callbacks.current.onWorld(made, run.kept);
    };
    show().catch((error: unknown) => {
      if (error instanceof GenerationCancelled) return;
      setFailure(error instanceof WorldError ? error : new WorldError(String(error)));
    });
    return () => {
      isLeft = true;
      run.cancel();
    };
  }, [source]);
  return failure;
}
