import {
  placesOn,
  type EntityRef,
  type Plan,
  type PlanPlace,
  type World,
  type YearState,
} from "@palimpsest/core";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Point } from "../../map/camera.js";
import { lessMotion } from "../../map/motion.js";
import type { MapStyle } from "../../map/style.js";
import { ZoomButtons } from "../../map/ZoomButtons.js";
import type { Part } from "../../plan/draw/sheet.js";
import { isThere, pick } from "../../plan/pick.js";
import { PlanStage } from "../../plan/stage.js";
import { scaleBar } from "../map-info.js";
import { ROLE_NAMES } from "../pages/facts/common.js";
import { lifeOf, titleOf } from "../pages/facts/index.js";
import { EventRows } from "../pages/PageFrame.js";
import { Sentence } from "../Sentence.js";
import { grouped } from "../text.js";
import { PlanNames, type NamesHandle } from "./PlanNames.js";
import type { PlanControls } from "./use-plan.js";

interface Props {
  world: World;
  /** The state of the year the timeline shows. */
  state: YearState;
  settlement: number;
  /** Set once the reader goes back to the map. */
  leaves: boolean;
  plan: PlanControls;
  /** The style of the map under it. */
  style: MapStyle;
  onTypeYear: () => void;
  onPlay: () => void;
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

/** How far beside a thing a click may be and still mean it, CSS px. */
const SLACK = 9;

/**
 * A settlement up close, over the map: its houses, streets and fields in the year shown. The map
 * flies on into it and back out of it, and the timeline builds and burns it.
 */
export function PlanView(props: Props) {
  const { world, state, settlement, leaves, plan, style, onTypeYear, onPlay } = props;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"opening" | "flying" | "open">("opening");
  const [scale, setScale] = useState(1);
  const names = useRef<NamesHandle>(null);
  const [asked, setAsked] = useState<{ plan: Plan; places: PlanPlace[] } | null>(null);
  const [chosen, setChosen] = useState<PlanPlace | null>(null);
  const year = useRef(state.year);
  year.current = state.year;
  const mapStyle = useRef(style);
  mapStyle.current = style;

  useEffect(() => {
    let isGone = false;
    const show = async (): Promise<void> => {
      const worker = plan.worker();
      // Without a flight the map comes along once the plan is there: before that it would only take
      // the time for land that nobody gets to see.
      const flies = !lessMotion();
      const [details] = await Promise.all([
        worker.open(settlement),
        flies ? plan.approach(settlement) : null,
      ]);
      if (isGone) return;
      // Whoever has gone away from it on the map meanwhile does not want it any more.
      if (flies && !plan.isNear(settlement)) return plan.closed();
      const places = placesOn(world, details);
      setAsked({ plan: details.plan, places });
      const meant = (x: number, y: number, at: Point): PlanPlace | null => {
        const named = names.current?.nameAt(at.x, at.y);
        if (named) return named;
        const slack = SLACK / plan.stage.current!.view().camera.scale;
        return pick(details.plan, places, { x, y, year: year.current, slack });
      };
      const draw = (part: Part) => worker.draw(settlement, { ...part, style: mapStyle.current });
      const stage = new PlanStage(canvas.current!, details.plan, year.current, draw, {
        onCamera: (camera, vp) => {
          setScale(camera.scale);
          names.current?.follow(camera, vp);
        },
        onLeave: plan.leave,
        onClick: (x, y, at) => setChosen(meant(x, y, at)),
        isOver: (x, y, at) => meant(x, y, at) !== null,
        onError: plan.failed,
        moveMap: plan.moveMap,
      });
      plan.stage.current = stage;
      setPhase("flying");
      await stage.enter(flies ? plan.spotOf(details.plan) : null, plan.inset());
      if (isGone) return;
      // The keys go to the plan now, unless the reader is typing or at the timeline; whoever came
      // by the zoom button may go on with it.
      const at = document.activeElement;
      if (at?.matches(".map-zoom button")) root.current?.querySelector("button")?.focus();
      else if (!(at instanceof HTMLInputElement)) canvas.current?.focus({ preventScroll: true });
      setPhase("open");
      if (!flies) {
        await plan.approach(settlement);
        plan.isNear(settlement);
        // In this frame it asks for its tiles, so that they are ready when the reader goes back.
        await new Promise(requestAnimationFrame);
        if (isGone) return;
      }
      plan.covers(true);
    };
    show().catch((error: unknown) => {
      if (!isGone) plan.failed(error);
    });
    return () => {
      isGone = true;
      plan.stage.current?.end();
      plan.stage.current = null;
      plan.worker().closed();
      plan.covers(false);
    };
  }, [world, plan, settlement]);

  useEffect(() => plan.stage.current?.setYear(state.year), [plan, state.year]);
  useEffect(() => {
    if (phase === "open") plan.stage.current?.tellCamera();
  }, [plan, phase]);
  // The list stays the same one while nothing comes or goes, so that its names need no new measure.
  const last = useRef<PlanPlace[]>([]);
  const places = useMemo(() => {
    const now = (asked?.places ?? []).filter((p) => isThere(p, state.year));
    const same = now.length === last.current.length && now.every((p, i) => p === last.current[i]);
    return same ? last.current : (last.current = now);
  }, [asked, state.year]);
  const told = chosen !== null && isThere(chosen, state.year) ? chosen : null;

  useEffect(() => {
    if (!leaves) return;
    const stage = plan.stage.current;
    // Asked before it was there: nothing has to fly back.
    if (stage === null || !stage.view().isOpen) return plan.closed();
    setPhase("flying");
    plan.uncover();
    void stage.leave(plan.spotOf(stage.plan)).then(plan.closed);
  }, [plan, leaves]);

  const ref: EntityRef = { kind: "settlement", id: settlement };
  const name = titleOf(world, ref, state.year);
  const bar = scaleBar(scale, "m");
  return (
    <div ref={root} className={`plan-view plan-${phase}`}>
      <canvas
        ref={canvas}
        className="plan-canvas"
        tabIndex={phase === "open" ? 0 : -1}
        aria-label={`Plan of ${name}. Drag to move, scroll or pinch to zoom; zooming out goes back to the map. With the keyboard, arrow keys move, plus and minus zoom, Y types a year, Space plays the years, and Escape goes back to the map.`}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          const does = { y: onTypeYear, " ": onPlay }[e.key.toLowerCase()];
          if (does === undefined) return;
          e.preventDefault();
          does();
        }}
      />
      {phase === "open" && (
        <PlanNames places={places} chosen={told} onChoose={setChosen} handle={names} />
      )}
      {phase !== "opening" && (
        <ZoomButtons onZoom={(inwards) => plan.stage.current?.step(inwards)} />
      )}
      <div className="plan-card" role="group" aria-label="Settlement">
        <p className="hover-title">{name}</p>
        <p role="status">
          {phase === "opening" ? "Laying out its streets" : lineOf(world, ref, state)}
        </p>
        <button type="button" className="quiet" onClick={() => plan.leave()}>
          Back to the map
        </button>
        <div className="plan-told" role="status">
          {told !== null && (
            <>
              <p className="hover-title">
                {told.ref === null ? (
                  told.label
                ) : (
                  <Sentence parts={[{ ref: told.ref, text: told.label }]} />
                )}
              </p>
              {told.note.length > 0 && (
                <p>
                  <Sentence parts={told.note} />
                </p>
              )}
              {told.events.length > 0 && (
                <EventRows world={world} ids={told.events} later={false} />
              )}
            </>
          )}
        </div>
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
