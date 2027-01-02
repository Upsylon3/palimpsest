import { useEffect, useRef } from "react";
import {
  cameraAt,
  cameraFor,
  clearOf,
  fitCamera,
  flightPath,
  middleOf,
  panBy,
  pinchCamera,
  screenToWorld,
  within,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Bounds,
  type Camera,
  type Inset,
  type Point,
  type Viewport,
} from "./camera.js";
import { Aim } from "./aim.js";
import { followSize } from "./follow-size.js";
import { followGestures, PastTheEnd } from "./gestures.js";
import { pressKey, type MapKeys } from "./map-keys.js";
import { createMapPainter, cssVar, type MapLayers } from "./map-painter.js";
import { lessMotion } from "./motion.js";
import { ZoomButtons } from "./ZoomButtons.js";

/**
 * Where the camera is asked to go: to a point (km), at the zoom it has or at its closest; only as
 * far as it takes to have a point (km), or what is in the middle (null), clear of the panels; back
 * by as much as it made way for a panel that is gone; to a part of the map, which it zooms to fit
 * (null for the whole map); or, at once, to a view it had.
 */
export type MapGoal =
  | { x: number; y: number; isClosest?: boolean }
  | { clear: Point | null }
  | { comesBack: true }
  | { bounds: Bounds | null }
  | { camera: Camera };

/** A new key is a new request. */
export type MapFlight = { key: number } & MapGoal;

export interface MapViewProps extends MapKeys, MapLayers {
  world: { width: number; height: number };
  /** Changes when the exclusions do (a panel appears, say), so the labels are drawn again. */
  labelRedrawKey?: unknown;
  /** The pointer's position in km, or NaN twice when it leaves. */
  onHover?: (x: number, y: number) => void;
  /** A click (not the end of a drag or half of a double click) at a point of the map, km. */
  onPick?: ((x: number, y: number) => void) | undefined;
  /**
   * The reader zooms in at a point (km) where the map is at its closest already: with the wheel or
   * two fingers there, or (`click`) by a double click there or a button or key, about the middle.
   */
  onZoomPast?: (x: number, y: number, by: "wheel" | "click" | "pinch") => void;
  /** Something lies over the whole map: it draws nothing until it can be seen again. */
  hidden?: boolean;
  /**
   * Asks the camera to fly somewhere. `inset` is read when it sets off and gives the CSS px of the
   * map the panels cover, so the place comes to the middle of what is left in view.
   */
  flyTo?: (MapFlight & { inset?: () => Inset }) | null;
  /** The camera the map opens with and that shows the whole of it: `fitCamera` when left out. */
  home?: (vp: Viewport) => Camera;
  /** The camera has arrived where `flyTo` asked. */
  onLanded?: () => void;
  /**
   * The reader moves the map: a press, the wheel, a zoom button or a key. It ends a flight, if the
   * map `wasFlying`.
   */
  onTakenOver?: (wasFlying: boolean) => void;
  /** A frame showed every tile in view in the state asked for (the year, the view). */
  onDrawn?: () => void;
  onCameraChange?: (c: Camera) => void;
}

/** The factor of one press of a zoom button or of the + and - keys. */
const ZOOM_STEP = 1.5;
const PAPER = "#f3ecd8";
/** How long the camera takes to pan to a page's place, ms (at once when motion is reduced). */
const PAN_MS = 320;
/** How long it takes to fly to a part of the map and zoom to it, ms. */
const FLY_MS = 1200;

const NO_INSET: Inset = { left: 0, top: 0, right: 0, bottom: 0 };

export function MapView(all: MapViewProps) {
  const { world, flyTo, hidden = false, labelRedrawKey } = all;
  const { drawTile, look, drawOverlay, labels, labelExclusions, labelInRealm } = all;
  const { drawHighlights } = all;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelCanvasRef = useRef<HTMLCanvasElement>(null);
  const props = useRef(all);
  props.current = all;
  // Set by the effect: zooms about the centre of the view by a factor.
  const zoomCentre = useRef<(factor: number) => void>(() => {});
  // Set by the effect: flies the camera somewhere, at once when motion is reduced.
  const fly = useRef<(to: MapFlight, inset?: Inset) => void>(() => {});
  // Set by the effect: asks for a frame, so a new drawing function is picked up while idle.
  const requestFrame = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const labelCanvas = labelCanvasRef.current;
    const labelCtx = labelCanvas?.getContext("2d") ?? null;
    let vp: Viewport = { widthCss: 0, heightCss: 0, dpr: 1 };
    let camera: Camera | null = null;
    let raf = 0;
    let disposed = false;
    const paper = cssVar("--paper", PAPER);
    const ink = cssVar("--ink", "rgb(58, 44, 30)");

    const schedule = (): void => {
      if (raf || disposed) return;
      raf = requestAnimationFrame(frame);
    };
    requestFrame.current = schedule;
    const painter = createMapPainter(canvas, labelCanvas, world, paper, schedule);
    if (!painter) return;

    const centre = (): Point => ({ x: vp.widthCss / 2, y: vp.heightCss / 2 });
    // The hover reports what the pointer is on, or the ring that marks the middle while the keys
    // move the map; Enter picks it.
    const aim = new Aim(
      canvas,
      centre,
      (at) => {
        if (at === null) return props.current.onHover?.(NaN, NaN);
        if (!camera) return;
        const { x, y } = screenToWorld(camera, vp, at.x, at.y);
        props.current.onHover?.(x, y);
      },
      schedule,
    );

    const whole = (): Camera => props.current.home?.(vp) ?? fitCamera(world, vp);
    const setCamera = (next: Camera): void => {
      camera = next;
      props.current.onCameraChange?.(next);
      aim.tell();
      schedule();
    };

    function frame(): void {
      raf = 0;
      if (disposed || !camera || props.current.hidden) return;
      const { pending, whole } = painter!.draw(camera, vp, props.current);
      if (labelCtx) aim.draw(labelCtx, vp, paper, ink);
      // Only keep going while tiles are still missing; an idle map runs no loop.
      if (pending) schedule();
      if (whole) props.current.onDrawn?.();
    }

    const onSize = (next: Viewport): void => {
      vp = next;
      if (!camera) camera = whole();
      else {
        const lim = zoomLimits(world, vp);
        camera = { ...camera, scale: Math.min(lim.max, Math.max(lim.min, camera.scale)) };
      }
      props.current.onCameraChange?.(camera);
      // The window changed under a still pointer: what it points at has too.
      aim.tell();
      schedule();
    };

    let flight = 0;
    const stopFlight = (): void => {
      if (flight) cancelAnimationFrame(flight);
      flight = 0;
    };
    /** The reader moves the map: a flight ends where it is. */
    const takeOver = (): void => {
      const wasFlying = flight !== 0;
      stopFlight();
      props.current.onTakenOver?.(wasFlying);
    };
    const past = new PastTheEnd();
    const zoomBy = (at: Point, factor: number, by: "wheel" | "click"): void => {
      if (!camera) return;
      const limits = zoomLimits(world, vp);
      if (factor > 1 && camera.scale >= limits.max) {
        if (past.push(factor, by)) zoomPast(at, by);
        return;
      }
      past.within();
      setCamera(within(zoomAt(camera, vp, at.x, at.y, factor, limits), camera, world));
    };
    const zoomPast = (at: Point, by: "wheel" | "click" | "pinch"): void => {
      const { x, y } = screenToWorld(camera!, vp, at.x, at.y);
      props.current.onZoomPast?.(x, y, by);
    };
    const stopFollowing = followGestures(canvas, {
      press: (moves) => {
        aim.byKeys(false);
        if (moves) takeOver();
      },
      point: (at, dragging) => aim.point(at, dragging),
      drag: (dx, dy) => {
        if (camera) setCamera(panBy(camera, dx, dy, world));
      },
      pinch: (before, after) => {
        if (!camera) return;
        const limits = zoomLimits(world, vp);
        const [from, to] = [before, after].map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)) as [
          number,
          number,
        ];
        const middle = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
        if (camera.scale < limits.max || to <= from) past.within();
        else if (past.push(to / from, "pinch")) return zoomPast(middle, "pinch");
        setCamera(within(pinchCamera(camera, vp, before, after, limits), camera, world));
      },
      zoom: zoomBy,
      // It picks the point it is on.
      click: (at) => {
        if (!camera) return;
        const { x, y } = screenToWorld(camera, vp, at.x, at.y);
        props.current.onPick?.(x, y);
      },
    });
    zoomCentre.current = (factor) => {
      takeOver();
      zoomBy(centre(), factor, "click");
    };

    // How far the map has made way for the panels: from its middle to the point that has what was
    // there, or would have it, CSS px.
    let aside: Point = { x: 0, y: 0 };
    // A flight at the same zoom is a short pan, and any other a longer way out and in. One to a
    // place ends with it in the middle of what the panels leave in view.
    // A touch of the map or a key that moves it ends the flight.
    fly.current = (to, inset = NO_INSET) => {
      if (!camera) return;
      stopFlight();
      const from = camera;
      const middle = centre();
      const free = middleOf(vp, inset);
      let ends: Point = { x: free.x - middle.x, y: free.y - middle.y };
      let goal: Camera;
      let isPan = false;
      if ("camera" in to) {
        goal = to.camera;
        ends = aside;
      } else if ("bounds" in to) {
        goal = to.bounds === null ? whole() : cameraFor(to.bounds, vp, inset, world);
        if (to.bounds === null) ends = { x: 0, y: 0 };
      } else if ("x" in to) {
        isPan = !to.isClosest;
        goal = cameraAt(to, free, isPan ? from.scale : zoomLimits(world, vp).max, vp);
      } else {
        isPan = true;
        if ("clear" in to) {
          const { sx, sy } =
            to.clear === null
              ? { sx: middle.x, sy: middle.y }
              : worldToScreen(from, vp, to.clear.x, to.clear.y);
          const seen = clearOf({ x: sx, y: sy }, vp, inset);
          ends = { x: aside.x + seen.x - sx, y: aside.y + seen.y - sy };
        }
        const { centerX: x, centerY: y } = from;
        const at = { x: middle.x + ends.x - aside.x, y: middle.y + ends.y - aside.y };
        goal = cameraAt({ x, y }, at, from.scale, vp);
      }
      aside = ends;
      let ms = FLY_MS;
      const path = flightPath(from, goal, vp);
      // It sets off and lands gently.
      let along = (t: number): Camera => path(t * t * (3 - 2 * t));
      if (isPan) {
        ms = PAN_MS;
        along = (t) => {
          const k = 1 - (1 - t) ** 3;
          return {
            ...from,
            centerX: from.centerX + (goal.centerX - from.centerX) * k,
            centerY: from.centerY + (goal.centerY - from.centerY) * k,
          };
        };
      }
      const land = (): void => {
        flight = 0;
        setCamera(goal);
        props.current.onLanded?.();
      };
      // At once where less motion is asked for, or when the map is there already.
      const [a, b] = [worldToScreen(from, vp, goal.centerX, goal.centerY), goal.scale / from.scale];
      const there =
        Math.hypot(a.sx - vp.widthCss / 2, a.sy - vp.heightCss / 2) < 1 && Math.abs(b - 1) < 0.01;
      if (there || lessMotion() || "camera" in to) {
        land();
        return;
      }
      const t0 = performance.now();
      const step = (now: number): void => {
        const t = (now - t0) / ms;
        if (t >= 1) return land();
        setCamera(along(Math.max(0, t)));
        flight = requestAnimationFrame(step);
      };
      flight = requestAnimationFrame(step);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!camera || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = 0.1;
      switch (e.key) {
        case "Enter": {
          // Picks what is under the ring, as a click there would.
          aim.byKeys(true);
          const w = screenToWorld(camera, vp, vp.widthCss / 2, vp.heightCss / 2);
          props.current.onPick?.(w.x, w.y);
          break;
        }
        case "+":
        case "=":
          zoomBy(centre(), ZOOM_STEP, "click");
          break;
        case "-":
        case "_":
          zoomBy(centre(), 1 / ZOOM_STEP, "click");
          break;
        case "ArrowLeft":
          setCamera(panBy(camera, vp.widthCss * step, 0, world));
          break;
        case "ArrowRight":
          setCamera(panBy(camera, -vp.widthCss * step, 0, world));
          break;
        case "ArrowUp":
          setCamera(panBy(camera, 0, vp.heightCss * step, world));
          break;
        case "ArrowDown":
          setCamera(panBy(camera, 0, -vp.heightCss * step, world));
          break;
        default:
          pressKey(e, props.current);
          return;
      }
      takeOver();
      aim.byKeys(true);
      e.preventDefault();
    };
    canvas.addEventListener("keydown", onKeyDown);
    const stopSizing = followSize(labelCanvas ? [canvas, labelCanvas] : [canvas], onSize);

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      stopSizing();
      stopFlight();
      stopFollowing();
      aim.stop();
      zoomCentre.current = () => {};
      fly.current = () => {};
      requestFrame.current = () => {};
      canvas.removeEventListener("keydown", onKeyDown);
      painter.dispose();
    };
  }, [world]);

  // A new request to fly somewhere.
  const flyKey = flyTo?.key;
  useEffect(() => {
    const to = props.current.flyTo;
    if (to) fly.current(to, to.inset?.());
  }, [flyKey]);

  // A new drawing function (another year, say) is noticed by the next frame; make sure one comes.
  useEffect(
    () => requestFrame.current(),
    [
      drawTile,
      look,
      drawOverlay,
      labels,
      labelExclusions,
      labelRedrawKey,
      labelInRealm,
      drawHighlights,
      hidden,
    ],
  );

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        tabIndex={0}
        data-reticle="off"
        aria-label="Map of the world. Drag to pan, scroll or pinch to zoom. With the keyboard, arrow keys move, plus and minus zoom, Enter opens what is at the centre, Y types a year, Space plays the years and stops them, 1 to 7 show realms, faiths, peoples, wealth, population, trade or the land, and P turns from the painted map to the classic one and back. Question mark lists every key."
      />
      <canvas ref={labelCanvasRef} className="label-canvas" aria-hidden="true" />
      <ZoomButtons
        className="map-zoom"
        onZoom={(inwards) => zoomCentre.current(inwards ? ZOOM_STEP : 1 / ZOOM_STEP)}
      />
    </>
  );
}
