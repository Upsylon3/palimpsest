import type { Place, SheetPlan } from "@palimpsest/core";
import { useEffect, useRef, type ReactNode } from "react";
import { Aim } from "../map/aim.js";
import { clamp, type Inset, type Point, type Viewport } from "../map/camera.js";
import { followSize } from "../map/follow-size.js";
import { followGestures, PastTheEnd } from "../map/gestures.js";
import { boxesOf, drawLitNames, type LitName } from "../map/highlight/draw.js";
import { labelStep } from "../map/labels/at.js";
import { LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import { pressKey, type MapKeys } from "../map/map-keys.js";
import { cssVar } from "../map/map-painter.js";
import { lessMotion } from "../map/motion.js";
import { ZoomButtons } from "../map/ZoomButtons.js";
import { Passage, type SheetOver } from "../sheets/passage.js";
import { steeringBall, steeringOn, type Steering } from "../sheets/steering.js";
import type { GlobeColours } from "./colours.js";
import {
  besideLit,
  drawLights,
  namesOnGlobe,
  NOTHING_LIT,
  type GlobeLights,
} from "./draw-lights.js";
import { NameBrush, NameKeeper, type DrawnName } from "./draw-names.js";
import type { GlobeFaces } from "./faces.js";
import { globeLimits, globeOver, turnPath, type GlobeCamera } from "./globe-camera.js";
import type { GlobeName } from "./globe-names.js";
import { gazeOf, type GlobeLook } from "./look.js";
import { createPainter } from "./painter.js";

/** Where the globe is asked to turn. A new key is a new request. */
export interface GlobeFlight {
  key: number;
  /**
   * The view it ends with, worked out when it sets off from the one there is, and the sheet which
   * that lies on. Closer than the globe alone can be seen the way there waits for the sheet.
   */
  goal: (
    from: GlobeCamera,
    vp: Viewport,
    steering: Steering,
  ) => { view: GlobeCamera; on: SheetPlan | null };
  /** The globe is there at once. */
  isAtOnce?: boolean;
  /** Whether that sheet does not come any more: then the flight ends where it waits for it. */
  isInVain?: () => boolean;
}

export interface GlobeViewProps extends MapKeys {
  faces: GlobeFaces;
  /** Another table means another year or view. */
  colours: GlobeColours;
  look: Omit<GlobeLook, "under">;
  /** The names for a reader this near. Another function means another year or view. */
  names?: (kmPerPx: number) => readonly GlobeName[];
  /** What is lit over it. `colours` has the lands and the routes of that. */
  lights?: GlobeLights;
  /** How much of the view the panels cover, CSS px: an arrow to what is lit stands clear of them. */
  inset?: () => Inset;
  /** The years play, one after the other. */
  isPlaying?: boolean;
  /** Something lies over the whole globe: it draws nothing until it can be seen again. */
  hidden?: boolean;
  /** What the globe opens with in its middle, the whole of it in view. */
  home: Place;
  flyTo?: GlobeFlight | null;
  /** The sheet that is to lie over the globe: the reader moves that, once it is there. */
  sheet?: SheetOver | null;
  /** The sheets themselves, between the globe and its names. */
  children?: ReactNode;
  /** The globe puts here what asks for its next frame, for a sheet that has more to show. */
  redraw?: { current: () => void };
  /** The place under the pointer, or null beside the globe. */
  onHover?: (place: Place | null) => void;
  /** A click (not the end of a drag or half of a double click) on a place. */
  onPick?: (place: Place) => void;
  /** The reader zooms in at a place where a sheet is at its closest already (`MapView`). */
  onZoomPast?: (place: Place, by: "wheel" | "click" | "pinch") => void;
  /** The globe has arrived where `flyTo` asked. */
  onLanded?: () => void;
  /** The reader turns the globe or zooms, which ends a flight if there was one. */
  onTakenOver?: (wasFlying: boolean) => void;
  /** A frame showed all that is in view in the colours asked for. */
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

const NO_INSET = (): Inset => ({ left: 0, top: 0, right: 0, bottom: 0 });

/** A globe that the reader turns, with its names, and the sheets of its lands. */
export function GlobeView(all: GlobeViewProps) {
  const { faces, colours, look, names, lights, isPlaying, hidden, flyTo, sheet } = all;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const namesRef = useRef<HTMLCanvasElement>(null);
  const props = useRef(all);
  props.current = all;
  // Set by the effect, for what is asked from outside it.
  const zoomCentre = useRef<(factor: number) => void>(() => {});
  const fly = useRef<(to: GlobeFlight) => void>(() => {});
  const requestFrame = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const over = namesRef.current;
    const ctx = over?.getContext("2d");
    if (!canvas || !over || !ctx) return;
    const { radius } = faces;
    const painter = createPainter(canvas, faces);
    const family = cssVar("--serif", LABEL_FONT_FAMILY);
    const brush = new NameBrush(ctx, family);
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
    /** What goes on once the sheet is there that a flight waits for. */
    let waits: { on: SheetPlan; goOn: () => void } | null = null;
    const passage = new Passage(radius);
    /** The sheet that the reader holds, null for the globe, and what a hand does to it. */
    let held: SheetPlan | null = null;
    let steering: Steering = steeringBall(vp, radius);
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
        props.current.onHover?.(at && camera && steering.placeAt(camera, at));
      },
      schedule,
    );

    /**
     * Once nothing moves the globe any more, north turns up, or what is up on the sheet, and the
     * last picture is a fine one.
     */
    const rest = (): void => {
      movedAt = -Infinity;
      if (camera === null) return;
      const lies = steering.righted(camera);
      if (!isHeld && flight === null && lies !== camera) travel(lies, RIGHT_MS);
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
      passage.ask(props.current.sheet ?? null);
      const sheets = passage.draw(camera, vp, now, lessMotion());
      if (passage.held !== held) take(passage.held);
      if (waits !== null && props.current.flyTo?.isInVain?.() === true) {
        waits = null;
        props.current.onLanded?.();
      }
      const { names, isPlaying = false } = props.current;
      const { under } = passage;
      const { dpr } = vp;
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.clearRect(0, 0, over!.width, over!.height);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!sheets.coversAll) {
        if (props.current.colours !== coloured) painter.colour((coloured = props.current.colours));
        const isMoving = isPlaying || sheets.isChanging || now - movedAt < REST_MS;
        painter.draw(camera, vp, { ...props.current.look, under }, isMoving);
      }
      // The names of the globe give way to those of the sheet.
      const share = 1 - (under?.share ?? 0);
      const { lights = NOTHING_LIT, inset = NO_INSET } = props.current;
      const gaze = gazeOf(camera, { ...vp, dpr: 1 }, radius, under);
      drawLights(ctx!, lights, gaze, vp, share);
      let own: readonly DrawnName[] = [];
      if (share > 0) {
        const { step, scale } = labelStep(1 / camera.kmPerPx);
        if (placed === null || placed.by !== names || placed.step !== step) {
          const isDue = !isPlaying || placed?.step !== step || now - placed.since >= NAMES_MS;
          if (isDue) {
            written = names?.(1 / scale) ?? [];
            placed = { by: names, step, since: now };
          } else schedule();
        }
        own = keeper.at(written, now, lessMotion());
        if (keeper.isChanging(now)) schedule();
      }
      // The open sheet names what it has of that itself.
      const [onSheet, elsewhere] = [true, false].map((isOnSheet) => {
        const things = lights.things.filter((thing) => thing.isOnSheet === isOnSheet);
        return things.length === 0 ? [] : namesOnGlobe(things, own, gaze, vp, inset());
      }) as [LitName[], LitName[]];
      const lit = [...onSheet, ...elsewhere];
      const beside = besideLit(own, lit, boxesOf(ctx!, lit, family), gaze, vp);
      if (share > 0) brush.write(beside, camera, vp, radius, share);
      ctx!.globalAlpha = share;
      drawLitNames(ctx!, onSheet, family);
      ctx!.globalAlpha = 1;
      drawLitNames(ctx!, elsewhere, family);
      aim.draw(ctx!, vp, paper, ink);
      if (flight !== null || sheets.isChanging) schedule();
      if (sheets.whole) props.current.onDrawn?.();
    }

    /** The reader has something else in hand from now on. */
    const take = (next: SheetPlan | null): void => {
      held = next;
      steering = next === null ? steeringBall(vp, radius) : steeringOn(next, vp, radius);
      aim.tell();
      restSoon();
      if (waits?.on === next) {
        const { goOn } = waits;
        waits = null;
        goOn();
      }
    };

    const onSize = (next: Viewport): void => {
      const isWhole = camera === null || camera.kmPerPx >= globeLimits(vp, radius).farthest * 0.999;
      vp = next;
      take(held);
      const { farthest } = globeLimits(vp, radius);
      if (camera === null) return setCamera(globeOver(props.current.home, farthest));
      const kmPerPx = isWhole ? farthest : clamp(camera.kmPerPx, steering.kmPerPx, farthest);
      setCamera({ ...camera, kmPerPx });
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
    /** How long it takes to turn from one view to another. */
    const msTo = (from: GlobeCamera, goal: GlobeCamera): number => {
      const [a, b] = [from.at, goal.at];
      const far = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * (radius / goal.kmPerPx);
      const nearer = Math.log2(from.kmPerPx / goal.kmPerPx) / 3;
      if (far < 1 && Math.abs(nearer) < 0.005) return 0;
      return PAN_MS + (FLY_MS - PAN_MS) * Math.min(1, Math.hypot(far / vp.widthCss, nearer));
    };
    fly.current = (to) => {
      waits = null;
      if (camera === null) return;
      const { view, on } = to.goal(camera, vp, steering);
      const { isAtOnce = false } = to;
      const { closest } = globeLimits(vp, radius);
      if (on === null || on === held || isAtOnce || view.kmPerPx >= closest) {
        travel(view, isAtOnce ? 0 : msTo(camera, view), () => props.current.onLanded?.());
      } else {
        const over = { ...view, kmPerPx: closest };
        travel(over, msTo(camera, over), () => {
          waits = { on, goOn: () => fly.current(to) };
          if (held === on) take(on);
        });
      }
      isAsked = true;
    };

    /** The reader turns the globe: a flight ends where it is. */
    const takeOver = (): void => {
      const wasFlying = (flight !== null && isAsked) || waits !== null;
      flight = null;
      waits = null;
      props.current.onTakenOver?.(wasFlying);
    };
    const past = new PastTheEnd();
    /** Zooms in or out, or goes on past the closest that a sheet has (`MapView`). */
    const zoomBy = (at: Point, factor: number, by: "wheel" | "click" | "pinch"): void => {
      if (camera === null) return;
      if (held !== null && factor > 1 && camera.kmPerPx <= steering.kmPerPx * 1.0001) {
        if (past.push(factor, by)) props.current.onZoomPast?.(steering.placeAt(camera, at)!, by);
        return;
      }
      past.within();
      setCamera(steering.zoom(camera, at, factor));
    };
    zoomCentre.current = (factor) => {
      takeOver();
      zoomBy(centre(), factor, "click");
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
        setCamera(steering.drag(camera, { x: pointer.x - dx, y: pointer.y - dy }, pointer));
      },
      pinch: (before, after) => {
        if (camera === null) return;
        const middle = ([a, b]: typeof before): Point => ({
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
        const apart = ([a, b]: typeof before): number => Math.hypot(a.x - b.x, a.y - b.y) || 1;
        setCamera(steering.drag(camera, middle(before), middle(after)));
        zoomBy(middle(after), apart(after) / apart(before), "pinch");
      },
      zoom: zoomBy,
      click: (at) => {
        const place = camera && steering.placeAt(camera, at);
        if (place !== null) props.current.onPick?.(place);
      },
    });
    const onKeyDown = (e: KeyboardEvent): void => {
      if (camera === null || e.ctrlKey || e.metaKey || e.altKey) return;
      const [across, along] = [KEY_STEP * vp.widthCss, KEY_STEP * vp.heightCss];
      const step = (right: number, up: number) => () =>
        setCamera(steering.step(camera!, right, up));
      const act = {
        ArrowLeft: step(-across, 0),
        ArrowRight: step(across, 0),
        ArrowUp: step(0, along),
        ArrowDown: step(0, -along),
        "+": () => zoomBy(centre(), ZOOM_STEP, "click"),
        "=": () => zoomBy(centre(), ZOOM_STEP, "click"),
        "-": () => zoomBy(centre(), 1 / ZOOM_STEP, "click"),
        _: () => zoomBy(centre(), 1 / ZOOM_STEP, "click"),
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
    const { redraw } = props.current;
    if (redraw) redraw.current = schedule;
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
    if (to) fly.current(to);
  }, [flyKey]);

  // Another year or look is taken up by the next frame: this makes sure that one comes.
  useEffect(() => requestFrame.current(), [colours, look, names, lights, isPlaying, hidden, sheet]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        tabIndex={0}
        data-reticle="off"
        aria-label="Globe of the world. Drag to turn it, scroll or pinch to zoom. With the keyboard, arrow keys turn it, plus and minus zoom, Home shows the whole globe, Enter opens what is at the centre, Y types a year, Space plays the years and stops them, 1 to 7 show realms, faiths, peoples, wealth, population, trade or the land, and P turns from the painted globe to the classic one and back. Question mark lists every key."
      />
      {all.children}
      <canvas ref={namesRef} className="label-canvas" aria-hidden="true" />
      <ZoomButtons
        className="map-zoom"
        onZoom={(inwards) => zoomCentre.current(inwards ? ZOOM_STEP : 1 / ZOOM_STEP)}
      />
    </>
  );
}
