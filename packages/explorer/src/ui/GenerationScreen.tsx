import { STAGES, type World, type WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useRef, useState } from "react";
import type { AtlasScene } from "../map/atlas/scene.js";
import { GenerationCancelled, startGeneration } from "../worker/client.js";
import { STAGE_LABELS } from "./stages.js";
import { paintPreview } from "./preview-paint.js";

interface Props {
  input: WorldSettingsInput;
  onCancel: () => void;
  onDone: (result: { world: World; scene: AtlasScene | null }) => void;
}

export function GenerationScreen({ input, onCancel, onDone }: Props) {
  // Stages finished so far: the one at this index is running.
  const [finished, setFinished] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const callbacks = useRef({ onDone });
  callbacks.current = { onDone };

  useEffect(() => {
    const handle = startGeneration(input, (event, preview) => {
      setFinished(event.stageIndex + 1);
      if (preview && canvas.current) paintPreview(canvas.current, preview);
    });
    handle.done.then(
      (result) => callbacks.current.onDone(result),
      (error: unknown) => {
        if (error instanceof GenerationCancelled) return;
        setFailure(error instanceof Error ? error.message : String(error));
      },
    );
    return () => handle.cancel();
  }, [input]);

  return (
    <main className="screen generating">
      <h1>Palimpsest</h1>
      <div className="generation">
        <canvas
          ref={canvas}
          className="preview"
          width={480}
          height={300}
          role="img"
          aria-label="Elevation preview of the world taking shape"
        />
        <ol className="stages" aria-label="Stages">
          {STAGES.map((stage, i) => {
            const state =
              i < finished ? "done" : i === finished && !failure ? "current" : "waiting";
            return (
              <li
                key={stage}
                className={state}
                aria-current={state === "current" ? "step" : undefined}
              >
                {STAGE_LABELS[stage]}
              </li>
            );
          })}
        </ol>
      </div>
      {failure !== null && (
        <p className="error" role="alert">
          The world could not be generated. {failure}
        </p>
      )}
      <button type="button" onClick={onCancel}>
        {failure !== null ? "Back" : "Cancel"}
      </button>
    </main>
  );
}
