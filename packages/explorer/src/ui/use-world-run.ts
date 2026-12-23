import { useEffect, useRef, useState } from "react";
import { GenerationCancelled, WorldError, startWorld, type WorldRun } from "../worker/client.js";
import type { MadeWorld, PreviewRaster, StageProgress, WorldSource } from "../worker/protocol.js";

/** What a screen does with the world once it is there; `kept` settles when it has been stored. */
export type OnWorld = (made: MadeWorld, kept: WorldRun["kept"]) => void;

/**
 * Makes or opens the world of `source` while the calling screen shows: leaving it stops the
 * worker, unless the world is there. Gives the error once it has failed.
 */
export function useWorldRun(
  source: WorldSource,
  onWorld: OnWorld,
  onProgress?: (event: StageProgress, preview?: PreviewRaster) => void,
): WorldError | null {
  const [failure, setFailure] = useState<WorldError | null>(null);
  const callbacks = useRef({ onWorld, onProgress });
  callbacks.current = { onWorld, onProgress };
  useEffect(() => {
    const run = startWorld(source, (event, preview) =>
      callbacks.current.onProgress?.(event, preview),
    );
    run.done.then(
      (made) => callbacks.current.onWorld(made, run.kept),
      (error: unknown) => {
        if (error instanceof GenerationCancelled) return;
        setFailure(error instanceof WorldError ? error : new WorldError(String(error)));
      },
    );
    return () => run.cancel();
  }, [source]);
  return failure;
}
