import type { Place } from "@palimpsest/core";
import { useEffect, useRef } from "react";
import { Aim } from "../map/aim.js";
import { clamp, middleOf, type Inset, type Point, type Viewport } from "../map/camera.js";
import { followSize } from "../map/follow-size.js";
import { followGestures } from "../map/gestures.js";
import { labelStep } from "../map/labels/at.js";
import { LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import { pressKey, type MapKeys } from "../map/map-keys.js";
import { lessMotion } from "../map/motion.js";
import { ZoomButtons } from "../map/ZoomButtons.js";
import type { GlobeColours } from "./colours.js";
import { NameBrush, NameKeeper } from "./draw-names.js";
import type { GlobeFaces } from "./faces.js";
import {
  dragGlobe,
  globeLimits,
  globeOver,
  globeWith,
  isUpright,
  placeUnder,
  stepGlobe,
  turnPath,
  zoomGlobe,
  type GlobeCamera,
} from "./globe-camera.js";
import type { GlobeName } from "./globe-names.js";
import type { GlobeLook } from "./look.js";
import { createPainter } from "./painter.js";

/**
 * Where the globe is asked to turn: to a place, as near as it is or so near; to the whole of it, as
 * it lies; or, at once, to a view it had.
 */
export type GlobeGoal = { at: Place; kmPerPx?: number } | { whole: true } | { camera: GlobeCamera };

/** A new key is a new request. */
export type GlobeFlight = { key: number } & GlobeGoal;

export interface GlobeViewProps extends MapKeys {
  faces: GlobeFaces;
  /** Another table means another year or view. */
  colours: GlobeColours;
  look: GlobeLook;
  /** The names for a reader this near. Another function means another year or view. */
  names?: (kmPerPx: number) => readonly GlobeName[];
  /** The years play, one after the other. */
  isPlaying?: boolean;
  /** Something lies over the whole globe: it draws nothing until it can be seen again. */
  hidden?: boolean;
  /** What the globe opens with in its middle, the whole of it in view. */
  home: Place;
  /** `inset` is read when it sets off: the CSS px that panels cover, to which the place comes clear. */
  flyTo?: (GlobeFlight & { inset?: () => Inset }) | null;
  /** The place under the pointer, or null beside the globe. */
  onHover?: (place: Place | null) => void;
  /** A click (not the end of a drag or half of a double click) on a place. */
  onPick?: (place: Place) => void;
  /** The globe has arrived where `flyTo` asked. */
  onLanded?: () => void;
  /** The reader turns the globe or zooms, which ends a flight if there was one. */
  onTakenOver?: (wasFlying: boolean) => void;
  /** A frame showed the colours asked for. */
  onDrawn?: () => void;
  onCameraChange?: (camera: GlobeCamera, vp: Viewport) => void;
}

/** The factor of one press of a zoom button or of the + and - keys, and the way of an arrow key. */
const ZOOM_STEP = 1.5;
const KEY_STEP = 0.1;
/** How long the globe turns to a place close by, ms, and to one far away or much nearer. */
const PAN_MS = 320;
const FLY_MS = 1200;
/** The globe rests when nothing has moved it for so long, ms. Then north turns up in so long. */
const REST_MS = 120;
const RIGHT_MS = 340;
/** While the years play the names are placed anew no sooner than this, ms. */
const NAMES_MS = 150;

const NO_INSET: Inset = { left: 0, top: 0, right: 0, bottom: 0 };

const cssVar = (name: string, fallback: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** A globe that the reader turns, with its names. */
export function GlobeView(all: GlobeViewProps) {
  const { faces, colours, look, names, isPlaying, hidden, flyTo } = all;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const namesRef = useRef<HTMLCanvasElement>(null);
  const props = useRef(all);
  props.current = all;
  // Set by the effect, for what is asked from outside it.
  const zoomCentre = useRef<(factor: number) => void>(() => {});
  const fly = useRef<(to: GlobeFlight, inset?: Inset) => void>(() => {});
  const requestFrame = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const over = namesRef.current;
    const ctx = over?.getContext("2d");
    if (!canvas || !over || !ctx) return;
    const { radius } = faces;
    const painter = createPainter(canvas, faces);
    const brush = new NameBrush(ctx, cssVar("--serif", LABEL_FONT_FAMILY));
    const keeper = new NameKeeper();
    const paper = cssVar("--paper", "#f3ecd8");
    const ink = cssVar("--ink", "rgb(58, 44, 30)");

    let vp: Viewport = { widthCss: 0, heightCss: 0, dpr: 1 };
    let camera: GlobeCamera | null = null;
    let raf = 0;
    let coloured: GlobeColours | null = null;
    let placed: { by: GlobeViewProps["names"]; step: number; since: number } | null = null;
    let written: readonly GlobeName[] = [];
    /** Turns the globe on, a frame at a time, until it has arrived. */
    let flight: ((now: number) => void) | null = null;
    /** Whether `flyTo` asked for it, and not only north that turns up. */
    let isAsked = false;
    let movedAt = -Infinity;
    let resting = 0;
    let isHeld = false;
    let pointer: Point = { x: 0, y: 0 };

    const schedule = (): void => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const centre = (): Point => ({ x: vp.widthCss / 2, y: vp.heightCss / 2 });
    // The hover reports what the pointer is on, or the ring in the middle while the keys are used.
    const aim = new Aim(
      canvas,
      centre,
      (at) => {
        const place = at && camera && placeUnder(camera, vp, radius, at);
        props.current.onHover?.(place);
      },
      schedule,
    );

    /** Once nothing moves the globe any more, north turns up and the last picture is a fine one. */
    const rest = (): void => {
      movedAt = -Infinity;
      if (camera !== null && !isHeld && flight === null && !isUpright(camera))
        travel(globeOver(camera.at, camera.kmPerPx), RIGHT_MS);
      else schedule();
    };
    const restSoon = (): void => {
      clearTimeout(resting);
      resting = window.setTimeout(rest, REST_MS);
    };
    const setCamera = (next: GlobeCamera): void => {
      camera = next;
      movedAt = performance.now();
      restSoon();
      props.current.onCameraChange?.(next, vp);
      aim.tell();
      schedule();
    };

    function frame(now: number): void {
      raf = 0;
      if (camera === null || props.current.hidden === true) return;
      flight?.(now);
      const { look, names, isPlaying = false } = props.current;
      if (props.current.colours !== coloured) painter.colour((coloured = props.current.colours));
      const isMoving = isPlaying || now - movedAt < REST_MS;
      painter.draw(camera, vp, look, isMoving);

      const { step, scale } = labelStep(1 / camera.kmPerPx);
      if (placed === null || placed.by !== names || placed.step !== step) {
        const isDue = !isPlaying || placed?.step !== step || now - placed.since >= NAMES_MS;
        if (isDue) {
          written = names?.(1 / scale) ?? [];
          placed = { by: names, step, since: now };
        } else schedule();
      }
      const { dpr } = vp;
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.clearRect(0, 0, over!.width, over!.height);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const share = 1 - (look.under?.share ?? 0);
      const shown = keeper.at(written, now, lessMotion());
      if (share > 0) brush.write(shown, camera, vp, radius, share);
      aim.draw(ctx!, vp, paper, ink);
      if (flight !== null || keeper.isChanging(now)) schedule();
      props.current.onDrawn?.();
    }

    const onSize = (next: Viewport): void => {
      const isWhole = camera === null || camera.kmPerPx >= globeLimits(vp, radius).farthest * 0.999;
      vp = next;
      const { closest, farthest } = globeLimits(vp, radius);
      setCamera(
        camera === null
          ? globeOver(props.current.home, farthest)
          : { ...camera, kmPerPx: isWhole ? farthest : clamp(camera.kmPerPx, closest, farthest) },
      );
    };

    /** Turns the globe to another view in so many ms, or at once where less motion is asked for. */
    const travel = (goal: GlobeCamera, ms: number, land: () => void = () => {}): void => {
      flight = null;
      isAsked = false;
      const arrive = (): void => {
        flight = null;
        setCamera(goal);
        land();
      };
      if (ms === 0 || lessMotion()) return arrive();
      const path = turnPath(camera!, goal, vp, radius);
      let since: number | null = null;
      flight = (now) => {
        const t = (now - (since ??= now)) / ms;
        // It sets off and lands gently.
        if (t < 1) setCamera(path(t * t * (3 - 2 * t)));
        else arrive();
      };
      schedule();
    };
    fly.current = (to, inset = NO_INSET) => {
      if (camera === null) return;
      const from = camera;
      const { closest, farthest } = globeLimits(vp, radius);
      let goal = globeOver(from.at, farthest);
      if ("camera" in to) goal = to.camera;
      else if ("at" in to) {
        const kmPerPx = clamp(to.kmPerPx ?? from.kmPerPx, closest, farthest);
        goal = globeWith(to.at, middleOf(vp, inset), kmPerPx, vp, radius);
      }
      const near = from.at.x * goal.at.x + from.at.y * goal.at.y + from.at.z * goal.at.z;
      const far = (Math.acos(clamp(near, -1, 1)) * radius) / goal.kmPerPx / vp.widthCss;
      const nearer = Math.log2(from.kmPerPx / goal.kmPerPx) / 3;
      const length = Math.min(1, Math.hypot(far, nearer));
      const isThere = far * vp.widthCss < 1 && Math.abs(nearer) < 0.005;
      const ms = "camera" in to || isThere ? 0 : PAN_MS + (FLY_MS - PAN_MS) * length;
      travel(goal, ms, () => props.current.onLanded?.());
      isAsked = true;
    };

    /** The reader turns the globe: a flight ends where it is. */
    const takeOver = (): void => {
      const wasFlying = flight !== null && isAsked;
      flight = null;
      props.current.onTakenOver?.(wasFlying);
    };
    const zoomBy = (at: Point, factor: number): void => {
      if (camera !== null) setCamera(zoomGlobe(camera, vp, radius, at, factor));
    };
    zoomCentre.current = (factor) => {
      takeOver();
      zoomBy(centre(), factor);
    };
    const stopFollowing = followGestures(canvas, {
      press: (moves) => {
        aim.byKeys(false);
        if (!moves) return;
        isHeld = true;
        takeOver();
      },
      release: () => {
        isHeld = false;
        restSoon();
      },
      point: (at, isDragging) => {
        if (at !== null) pointer = at;
        aim.point(at, isDragging);
      },
      drag: (dx, dy) => {
        if (camera === null) return;
        const from = { x: pointer.x - dx, y: pointer.y - dy };
        setCamera(dragGlobe(camera, vp, radius, from, pointer));
      },
      pinch: (before, after) => {
        if (camera === null) return;
        const middle = ([a, b]: typeof before): Point => ({
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
        const apart = ([a, b]: typeof before): number => Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const turned = dragGlobe(camera, vp, radius, middle(before), middle(after));
        setCamera(zoomGlobe(turned, vp, radius, middle(after), apart(after) / apart(before)));
      },
      zoom: zoomBy,
      click: (at) => {
        const place = camera && placeUnder(camera, vp, radius, at);
        if (place !== null) props.current.onPick?.(place);
      },
    });
    const onKeyDown = (e: KeyboardEvent): void => {
      if (camera === null || e.ctrlKey || e.metaKey || e.altKey) return;
      const [across, along] = [KEY_STEP * vp.widthCss, KEY_STEP * vp.heightCss];
      const step = (right: number, up: number) => () =>
        setCamera(stepGlobe(camera!, radius, right, up));
      const act = {
        ArrowLeft: step(-across, 0),
        ArrowRight: step(across, 0),
        ArrowUp: step(0, along),
        ArrowDown: step(0, -along),
        "+": () => zoomBy(centre(), ZOOM_STEP),
        "=": () => zoomBy(centre(), ZOOM_STEP),
        "-": () => zoomBy(centre(), 1 / ZOOM_STEP),
        _: () => zoomBy(centre(), 1 / ZOOM_STEP),
        Home: () => travel(globeOver(camera!.at, globeLimits(vp, radius).farthest), PAN_MS),
        // Picks what is under the ring, as a click there would.
        Enter: () => props.current.onPick?.(camera!.at),
      }[e.key];
      if (act === undefined) return pressKey(e, props.current);
      e.preventDefault();
      takeOver();
      act();
      aim.byKeys(true);
    };
    canvas.addEventListener("keydown", onKeyDown);
    requestFrame.current = schedule;
    const stopSizing = followSize([over, canvas], onSize);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(resting);
      stopSizing();
      stopFollowing();
      aim.stop();
      canvas.removeEventListener("keydown", onKeyDown);
      zoomCentre.current = () => {};
      fly.current = () => {};
      requestFrame.current = () => {};
      painter.dispose();
    };
  }, [faces]);

  // A new request to turn somewhere.
  const flyKey = flyTo?.key;
  useEffect(() => {
    const to = props.current.flyTo;
    if (to) fly.current(to, to.inset?.());
  }, [flyKey]);

  // Another year or look is taken up by the next frame: this makes sure that one comes.
  useEffect(() => requestFrame.current(), [colours, look, names, isPlaying, hidden]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        tabIndex={0}
        data-reticle="off"
        aria-label="Globe of the world. Drag to turn it, scroll or pinch to zoom. With the keyboard, arrow keys turn it, plus and minus zoom, Home shows the whole globe, Enter opens what is at the centre, Y types a year, Space plays the years and stops them, 1 to 7 show realms, faiths, peoples, wealth, population, trade or the land, and P turns from the painted globe to the classic one and back. Question mark lists every key."
      />
      <canvas ref={namesRef} className="label-canvas" aria-hidden="true" />
      <ZoomButtons
        className="map-zoom"
        onZoom={(inwards) => zoomCentre.current(inwards ? ZOOM_STEP : 1 / ZOOM_STEP)}
      />
    </>
  );
}
