import { STAGES, type WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useRef, useState } from "react";
import { GenerationCancelled, startGeneration, type GenerationResult } from "../worker/client.js";
import { GENERATION_STEPS, addTicker, historyLine } from "./stages.js";
import { paintPreview } from "./preview-paint.js";

interface Props {
  input: WorldSettingsInput;
  onCancel: () => void;
  onDone: (result: GenerationResult) => void;
}

export function GenerationScreen({ input, onCancel, onDone }: Props) {
  // Stages finished so far: the one at this index is running.
  const [finished, setFinished] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // The year the history has reached and the latest lines of its ticker, with a number each so a
  // line that repeats an earlier one still gets a key of its own.
  const [year, setYear] = useState<{ year: number; years: number } | null>(null);
  const [ticker, setTicker] = useState<{ id: number; text: string }[]>([]);
  const lineId = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const callbacks = useRef({ onDone });
  callbacks.current = { onDone };

  useEffect(() => {
    const handle = startGeneration(input, (event, preview) => {
      // A year report from inside the history stage does not finish that stage.
      setFinished(event.year === undefined ? event.stageIndex + 1 : event.stageIndex);
      if (event.year !== undefined && event.years !== undefined) {
        setYear({ year: event.year, years: event.years });
        const added = event.ticker ?? [];
        if (added.length > 0) {
          const fresh = added.map((text) => ({ id: lineId.current++, text }));
          setTicker((shown) => addTicker(shown, fresh));
        }
      }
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

  const current = GENERATION_STEPS[finished];
  const historyStep = STAGES.indexOf("history");
  return (
    <main className="screen generating">
      <h1>Palimpsest</h1>
      {/* Only this line is live, so a screen reader hears the stage change, not the whole list. */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {failure === null && current !== undefined
          ? `Step ${finished + 1} of ${GENERATION_STEPS.length}: ${current}`
          : ""}
      </p>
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
          {GENERATION_STEPS.map((label, i) => {
            const state =
              i < finished ? "done" : i === finished && !failure ? "current" : "waiting";
            return (
              <li
                key={label}
                className={i === historyStep ? `${state} history` : state}
                aria-current={state === "current" ? "step" : undefined}
              >
                {label}
                {i === historyStep && state === "current" && year !== null
                  ? `: ${historyLine(year.year, year.years)}`
                  : ""}
              </li>
            );
          })}
        </ol>
      </div>
      {/* Not live: a screen reader hears the status line above, not a line every few years. The
          list is there from the start, empty and hidden from screen readers, so the room it takes
          is reserved and Cancel does not move down when the history begins. */}
      <ul className="ticker" aria-label="Recent events" aria-hidden={year === null || undefined}>
        {ticker.map((line) => (
          <li key={line.id} title={line.text}>
            {line.text}
          </li>
        ))}
      </ul>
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
