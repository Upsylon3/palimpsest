import type { EntityRef, World, YearState } from "@palimpsest/core";
import { useEffect, useRef, useState } from "react";
import { PlanStage } from "../../plan/stage.js";
import { scaleBar } from "../map-info.js";
import { ROLE_NAMES } from "../pages/facts/common.js";
import { lifeOf, titleOf } from "../pages/facts/index.js";
import { grouped } from "../text.js";
import type { PlanControls } from "./use-plan.js";

interface Props {
  world: World;
  /** The state of the year the timeline shows. */
  state: YearState;
  settlement: number;
  /** Set once the reader goes back to the map. */
  leaves: boolean;
  plan: PlanControls;
  onTypeYear: () => void;
}

/** What a settlement is in a year, in a line. */
function lineOf(world: World, ref: EntityRef, state: YearState): string {
  const life = lifeOf(world, ref, state.year);
  if (life.phase === "unborn") return `Open land until Year ${life.from}`;
  const role = ROLE_NAMES[state.settlementRole[ref.id]!] ?? "Village";
  if (life.phase === "ended")
    return `Ruins of a ${role.toLowerCase()}, abandoned in Year ${life.at}`;
  return `${role} of ${grouped.format(state.settlementPopulation[ref.id]!)} people`;
}

/** The part of the page that has the focus and is about to be covered or taken away. */
const LOSES_FOCUS = ".map-canvas, .map-zoom button, .plan-link";

/**
 * A settlement up close, over the map: its houses, streets and fields in the year shown. The map
 * flies on into it and back out of it, and the timeline builds and burns it.
 */
export function PlanView({ world, state, settlement, leaves, plan, onTypeYear }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"opening" | "flying" | "open">("opening");
  const [scale, setScale] = useState(1);
  const year = useRef(state.year);
  year.current = state.year;

  useEffect(() => {
    let isGone = false;
    const show = async (): Promise<void> => {
      const worker = plan.worker();
      const [details, spot] = await Promise.all([
        worker.open(settlement),
        plan.approach(settlement),
      ]);
      if (isGone) return;
      if (spot === null) return plan.closed();
      const stage = new PlanStage(canvas.current!, details.plan, year.current, worker.draw, {
        onCamera: (camera) => setScale(camera.scale),
        onLeave: plan.leave,
        onClick: () => {},
        onError: plan.failed,
        moveMap: plan.moveMap,
      });
      plan.stage.current = stage;
      setPhase("flying");
      await stage.enter(spot, plan.inset());
      if (isGone) return;
      const at = document.activeElement;
      if (at?.matches(".map-zoom button")) root.current?.querySelector("button")?.focus();
      else if (at === null || at === document.body || at.matches(LOSES_FOCUS))
        canvas.current?.focus({ preventScroll: true });
      setPhase("open");
      plan.covers(true);
    };
    show().catch((error: unknown) => {
      if (!isGone) plan.failed(error);
    });
    return () => {
      isGone = true;
      plan.stage.current?.end();
      plan.stage.current = null;
      plan.covers(false);
    };
  }, [plan, settlement]);

  useEffect(() => plan.stage.current?.setYear(state.year), [plan, state.year]);

  useEffect(() => {
    if (!leaves) return;
    const stage = plan.stage.current;
    // Asked before it was there: nothing has to fly back.
    if (stage === null || !stage.view().isOpen) return plan.closed();
    setPhase("flying");
    void stage.leave(plan.uncover(settlement)).then(plan.closed);
  }, [plan, settlement, leaves]);

  const ref: EntityRef = { kind: "settlement", id: settlement };
  const name = titleOf(world, ref, state.year);
  const bar = scaleBar(scale, "m");
  return (
    <div ref={root} className={`plan-view plan-${phase}`}>
      <canvas
        ref={canvas}
        className="plan-canvas"
        tabIndex={phase === "open" ? 0 : -1}
        aria-label={`Plan of ${name}. Drag to move, scroll or pinch to zoom; zooming out goes back to the map. With the keyboard, arrow keys move, plus and minus zoom, Y types a year, and Escape goes back to the map.`}
        onKeyDown={(e) => {
          if (e.key.toLowerCase() !== "y" || e.ctrlKey || e.metaKey || e.altKey) return;
          e.preventDefault();
          onTypeYear();
        }}
      />
      {phase !== "opening" && (
        <div className="zoom-controls" role="group" aria-label="Zoom">
          <button type="button" className="quiet" onClick={() => plan.stage.current?.step(true)}>
            Zoom in
          </button>
          <button type="button" className="quiet" onClick={() => plan.stage.current?.step(false)}>
            Zoom out
          </button>
        </div>
      )}
      <div className="plan-card" role="group" aria-label="Settlement">
        <p className="hover-title">{name}</p>
        <p role="status">
          {phase === "opening" ? "Laying out its streets" : lineOf(world, ref, state)}
        </p>
        <button type="button" className="quiet" onClick={plan.leave}>
          Back to the map
        </button>
      </div>
      {phase === "open" && (
        <div className="scale-bar" role="group" aria-label="Scale">
          <span className="scale-label">{bar.label}</span>
          <span className="scale-line" style={{ width: `${bar.px}px` }} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
