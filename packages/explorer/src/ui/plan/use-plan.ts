import type { EntityRef, Plan, World } from "@palimpsest/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { clamp, worldToScreen, zoomLimits, type Inset, type Point } from "../../map/camera.js";
import type { Spot } from "../../plan/camera.js";
import type { PlanWorker } from "../../plan/plan-client.js";
import type { MapMoved, PlanStage } from "../../plan/stage.js";
import type { FlatView } from "../stage.js";
import type { Flight, MapControls } from "../use-map-state.js";

/** How far off a settlement may be for the map to zoom on into it, CSS px. */
const REACH = { ofPointer: 90, ofMiddle: 160 };

/** The plan that is open, opening or leaving. */
export interface OpenPlan {
  settlement: number;
  leaves: boolean;
  /** The settlement to open once this one has left. */
  next: number | null;
}

/** What opens and closes plans, and what a plan needs of the map. It stays the same object. */
export interface PlanControls {
  open(settlement: number): void;
  /** Goes back to the map, unless what is looked for there (`to`) is the place itself. */
  leave(to?: EntityRef): void;
  /** The map was asked to zoom in at a point (km) where it is at its closest. */
  zoomPast(x: number, y: number, by: "wheel" | "click" | "pinch"): void;
  /** The map has arrived somewhere, or the reader has stopped it. */
  mapRests(): void;

  // For the plan's view
  worker(): PlanWorker;
  /** What is on its canvas, once there is something. */
  stage: { current: PlanStage | null };
  /** Brings a settlement close on the map, unless the reader goes somewhere else meanwhile. */
  approach(settlement: number): Promise<void>;
  /** Whether it is close on the map now, which is then where its plan leads back to. */
  isNear(settlement: number): boolean;
  /** Where on the map a plan grows from: the very place its middle has there. */
  spotOf(plan: Plan): Spot | null;
  /** How much of the screen the panels and the timeline take from the plan. */
  inset(): Inset;
  /** Whether the plan covers the map, which draws nothing then. */
  covers(all: boolean): void;
  moveMap(to: MapMoved | null): void;
  /** Puts the map back where it was when the plan was opened. */
  uncover(): void;
  closed(): void;
  failed(error: unknown): void;
}

interface Around {
  world: World;
  /** The flat map in view, null while there is none. */
  flat: { readonly current: FlatView | null };
  map: MapControls;
  flight: Flight | null;
  screen: { readonly current: HTMLElement | null };
  /** How much of the map the panels cover. */
  inset: () => Inset;
  /** The settlement whose plan a shared link asked for. */
  shared: number | undefined;
  /** Starts the worker that the plans come from. */
  start: () => PlanWorker;
}

/**
 * The plan of a settlement over the map: which one is open, and the way there and back. The map
 * stays where it is under the plan, so that leaving the plan ends at the spot it was opened from.
 */
export function usePlan(around: Around): {
  shown: OpenPlan | null;
  isCovered: boolean;
  problem: string | null;
  dismiss: () => void;
  plan: PlanControls;
} {
  const { world, flat, map, flight, screen, inset, shared, start } = around;
  const settlements = world.society.history.settlements;
  const [shown, setShown] = useState<OpenPlan | null>(() =>
    shared !== undefined && shared < settlements.length
      ? { settlement: shared, leaves: false, next: null }
      : null,
  );
  const [isCovered, setCovered] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const worker = useRef<PlanWorker | null>(null);
  const stage = useRef<PlanStage | null>(null);
  const arrived = useRef(() => {});
  const home = useRef<FlatView | null>(null);
  useEffect(
    () => () => {
      worker.current?.end();
      worker.current = null;
    },
    [],
  );

  const plan = useMemo<PlanControls>(() => {
    /** Whether a settlement is close on the map, and `room` px do not hide it. */
    const isIn = (settlement: number, room: Inset): boolean => {
      const view = flat.current;
      if (view === null || !view.hasPlanOf(settlement)) return false;
      return spotOf(signOf(settlement, view), view, room) !== null;
    };
    /** Where the sign of a settlement stands on a map, km. */
    const signOf = (id: number, { ground: { overlay } }: FlatView): Point => ({
      x: overlay.settlementXY[2 * id]!,
      y: overlay.settlementXY[2 * id + 1]!,
    });
    /** Where a point (km) of a map is on the screen, if it is close and `room` px do not hide it. */
    const spotOf = (point: Point, view: FlatView, room: Inset): Spot | null => {
      const box = screen.current;
      if (box === null) return null;
      const at = view.camera;
      const size = view.ground.world.geography.mesh;
      const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr: 1 };
      const { sx: x, sy: y } = worldToScreen(at, vp, point.x, point.y);
      const isInView =
        x >= room.left &&
        x <= vp.widthCss - room.right &&
        y >= room.top &&
        y <= vp.heightCss - room.bottom;
      const isClose = at.scale >= 0.9 * zoomLimits(size, vp).max;
      return isInView && isClose ? { x, y, scale: at.scale / 1000 } : null;
    };
    const everywhere = { left: 0, top: 0, right: 0, bottom: 0 };
    const open = (settlement: number): void => {
      setProblem(null);
      // On a narrow window a page is a sheet over half of what the plan needs.
      const room = inset();
      if (room.bottom > 0 && screen.current?.querySelector(".page-panel")) map.closePage(true);
      setShown((was) => {
        if (was === null) return { settlement, leaves: false, next: null };
        if (was.settlement === settlement && !was.leaves) return was;
        return { ...was, leaves: true, next: settlement };
      });
    };
    return {
      open,
      leave: (to) =>
        setShown((was) =>
          was === null || (to?.kind === "settlement" && to.id === was.settlement)
            ? was
            : { ...was, leaves: true },
        ),
      zoomPast: (x, y, by) => {
        const view = flat.current;
        if (view === null) return;
        const { year } = map.now.current;
        const reach = (by === "click" ? REACH.ofMiddle : REACH.ofPointer) / view.camera.scale;
        let nearest = -1;
        let least = reach;
        for (const { id, founded } of settlements) {
          const sign = signOf(id, view);
          const far = Math.hypot(sign.x - x, sign.y - y);
          if (founded > year || far > least) continue;
          nearest = id;
          least = far;
        }
        if (nearest >= 0) open(nearest);
      },
      mapRests: () => {
        arrived.current();
        arrived.current = () => {};
      },
      worker: () => (worker.current ??= start()),
      stage,
      approach: async (settlement) => {
        if (isIn(settlement, inset())) return;
        await new Promise<void>((resolve) => {
          arrived.current = resolve;
          map.approach(settlement);
        });
      },
      isNear: (settlement) => {
        home.current = flat.current;
        return isIn(settlement, everywhere);
      },
      spotOf: ({ at, core }) => {
        const middle = { x: (at[0] + core[0]) / 1000, y: (at[1] + core[1]) / 1000 };
        return home.current === null ? null : spotOf(middle, home.current, everywhere);
      },
      inset: () => {
        const room = inset();
        const box = screen.current;
        const bar = box?.querySelector(".bottom-bar")?.getBoundingClientRect();
        const under = bar === undefined ? 0 : box!.getBoundingClientRect().bottom - bar.top;
        return { ...room, bottom: Math.max(room.bottom, under) };
      },
      covers: setCovered,
      moveMap: (to) => {
        for (const canvas of screen.current?.querySelectorAll<HTMLElement>(
          ".map-canvas, .label-canvas, .sheet-layer > canvas",
        ) ?? []) {
          const { style } = canvas;
          if (to === null) {
            style.transformOrigin = style.transform = style.opacity = "";
            continue;
          }
          const { spot, x, y, zoom, along, covered } = to;
          // The names go first: enlarged, they would lie across everything.
          const isNames = canvas.matches(".label-canvas, canvas + canvas");
          const gone = isNames ? 7 * along : covered ** 3;
          style.transformOrigin = `${spot.x}px ${spot.y}px`;
          style.transform = `translate(${x - spot.x}px, ${y - spot.y}px) scale(${zoom})`;
          style.opacity = String(clamp(1 - gone, 0, 1));
        }
      },
      uncover: () => {
        setCovered(false);
        if (home.current !== null) map.goBackTo(home.current.camera);
      },
      closed: () => {
        home.current = null;
        setShown((was) =>
          was === null || was.next === null
            ? null
            : { settlement: was.next, leaves: false, next: null },
        );
      },
      failed: (error) => {
        console.warn("Palimpsest: no plan", error);
        setShown(null);
        setProblem("This plan could not be drawn. Reload the page and try again.");
      },
    };
  }, [flat, map, screen, inset, start, settlements]);

  // The tour flies the map to its next story, or back to the whole map: the plan makes way.
  useEffect(() => {
    if (flight !== null && "whole" in flight) setShown(null);
  }, [flight]);

  // Back on the map: on to the place of the page that is open, if the reader has gone on to
  // another one meanwhile, with the focus where the plan had it.
  const last = useRef(shown);
  useEffect(() => {
    const was = last.current;
    last.current = shown;
    if (shown !== null || was === null) return;
    if (was.leaves) map.backFrom({ kind: "settlement", id: was.settlement });
    if (document.activeElement === document.body)
      screen.current?.querySelector<HTMLElement>(".map-canvas")?.focus({ preventScroll: true });
  }, [shown, map, screen]);

  return { shown, isCovered, problem, dismiss: () => setProblem(null), plan };
}
