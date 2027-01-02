import { SIZE_TABLE, isRound, type WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { lessMotion } from "../map/motion.js";
import { lookOf, type MapStyle } from "../map/style.js";
import type { StageProgress, WorldSource } from "../worker/protocol.js";
import { placeOf } from "./show/place.js";
import { Show } from "./show/show.js";
import { TimeLeft, timeLeft } from "./show/time-left.js";
import { GENERATION_STEPS, addTicker, historyLine } from "./stages.js";
import { useWorldRun, type OnWorld } from "./use-world-run.js";

interface Props {
  input: WorldSettingsInput;
  /** The style the finished map opens in. */
  style: MapStyle;
  onCancel: () => void;
  onWorld: OnWorld;
}

/** What the panel tells under the picture. */
interface Told {
  /** Steps finished so far: the one at this index is running. */
  finished: number;
  /** The year the history has reached: "Year 812 of 1500". */
  year: string;
  left: string;
  /** Whole percent done. */
  percent: number;
  /** The latest events, with a number each, so that a line that comes twice has a key of its own. */
  lines: readonly { id: number; text: string }[];
}

const NOTHING_YET: Told = { finished: 0, year: "", left: "", percent: 0, lines: [] };

/** A planet in the making: there is nothing to see yet but what the panel tells. */
class Unseen {
  private told: StageProgress[] = [];
  hear(event: StageProgress): void {
    this.told.push(event);
  }
  frame(): StageProgress[] {
    return this.told.splice(0);
  }
  fit(): void {}
}

/** The panel once the show has reached what the worker told in `events`. */
function after(was: Told, events: readonly StageProgress[], left: string, percent: number): Told {
  let { finished, year, lines } = was;
  for (const event of events) {
    // A year report from inside the history stage does not finish that stage.
    finished = event.year === undefined ? event.stageIndex + 1 : event.stageIndex;
    if (event.year === undefined || event.years === undefined) continue;
    year = historyLine(event.year, event.years);
    const last = lines[lines.length - 1]?.id ?? 0;
    lines = addTicker(
      lines,
      (event.ticker ?? []).map((text, i) => ({ id: last + 1 + i, text })),
    );
  }
  const isSame = events.length === 0 && left === was.left && percent === was.percent;
  return isSame ? was : { finished, year, left, percent, lines };
}

/** A world in the making: the show over the whole window, and a panel that tells how far it is. */
export function GenerationScreen({ input, style, onCancel, onWorld }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<Show | Unseen | null>(null);
  const clock = useRef<TimeLeft | null>(null);
  const [told, setTold] = useState(NOTHING_YET);
  const { size: asked = "standard" } = input;
  const size = isRound(asked) ? null : SIZE_TABLE[asked];
  const source = useMemo<WorldSource>(() => {
    if (size === null) return { from: "seed", input };
    const { innerWidth, innerHeight, devicePixelRatio } = window;
    const { level } = placeOf(size, innerWidth, innerHeight, devicePixelRatio);
    return { from: "seed", input, level };
  }, [input, size]);

  useEffect(() => {
    const picture =
      size === null ? new Unseen() : new Show(canvas.current!, size, lookOf(style), lessMotion());
    const time = new TimeLeft(input, performance.now());
    show.current = picture;
    clock.current = time;
    let frame = requestAnimationFrame(function draw(now) {
      const events = picture.frame(now);
      const { share, seconds } = time.read(performance.now());
      setTold((was) => after(was, events, timeLeft(seconds), Math.floor(100 * share)));
      frame = requestAnimationFrame(draw);
    });
    const resized = new ResizeObserver(() => picture.fit());
    if (canvas.current !== null) resized.observe(canvas.current);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [input, size, style]);

  const failure = useWorldRun(
    source,
    (made, kept) => onWorld(made, kept, canvas.current ?? undefined),
    (event, parts) => {
      clock.current?.hear(event, performance.now());
      show.current?.hear(event, parts);
    },
  );

  const current = GENERATION_STEPS[told.finished];
  return (
    <main className="generating">
      <h1 className="visually-hidden">Palimpsest</h1>
      {size !== null && (
        <canvas
          ref={canvas}
          className="show"
          role="img"
          aria-label="The world taking shape: its land, its peoples and its realms"
        />
      )}
      {/* Only this line is live, so a screen reader hears each step, not every year. */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {failure === null && current !== undefined
          ? `Step ${told.finished + 1} of ${GENERATION_STEPS.length}: ${current}`
          : ""}
      </p>
      <div className="making">
        {failure !== null ? (
          <p className="error" role="alert">
            The world could not be generated. {failure.message}
          </p>
        ) : (
          <>
            <div className="making-head">
              <span className="making-step">{current}</span>
              {/* Never empty, so that nothing below moves when the first words come. */}
              <span className="making-left">
                {[told.year, told.left].filter(Boolean).join(" \u00b7 ") || "\u00a0"}
              </span>
            </div>
            <div
              className="making-bar"
              role="progressbar"
              aria-label="Progress"
              aria-valuenow={told.percent}
            >
              <span style={{ width: `${told.percent}%` }} />
            </div>
          </>
        )}
        <div className="making-foot">
          <ul className="ticker" aria-label="Recent events" aria-hidden={!told.lines.length}>
            {told.lines.map(({ id, text }) => (
              <li key={id} title={text}>
                {text}
              </li>
            ))}
          </ul>
          <button type="button" onClick={onCancel}>
            {failure !== null ? "Back" : "Cancel"}
          </button>
        </div>
      </div>
    </main>
  );
}
