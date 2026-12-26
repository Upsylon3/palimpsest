import type { Plan } from "@palimpsest/core";
import {
  pinchCamera,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Camera,
  type Inset,
  type Point,
  type Viewport,
} from "../map/camera.js";
import { followGestures, PastTheEnd } from "../map/gestures.js";
import { lessMotion } from "../map/motion.js";
import { flightFrom, heldIn, landingCamera, planLimits, type Spot } from "./camera.js";
import { paperOf } from "./draw/land.js";
import type { Picture } from "./draw/sheet.js";
import type { Drawn } from "./plan-client.js";

/** How long it takes to fly from the map to a plan or back, ms. */
const FLY_MS = 1000;
/** How far a picture reaches beyond the view, CSS px, so that a drag does not uncover its edge. */
const MARGIN = 80;
/** The factor of one press of a zoom button or of the + and - keys. */
const ZOOM_STEP = 1.5;
/** The neat line round the sheet. */
const LINE = "#6b5a44";

/** What the stage tells the page. */
export interface StageEvents {
  onCamera(camera: Camera, vp: Viewport): void;
  /** The reader wants back to the map: they zoomed out from the whole plan, or pressed Escape. */
  onLeave(): void;
  /** A click on a point of the plan, m, at a place in the view, CSS px. */
  onClick(x: number, y: number, at: Point): void;
  /** Whether a click there would tell something. */
  isOver(x: number, y: number, at: Point): boolean;
  /** Drawing failed, and there is nothing to show. */
  onError(error: unknown): void;
  /** During a flight: where the map is under the plan. Null when it is in its place again. */
  moveMap(to: MapMoved | null): void;
}

/** The map during a flight: enlarged by `zoom`, with what lies at the spot at (x, y) now. */
export interface MapMoved {
  spot: Spot;
  x: number;
  y: number;
  zoom: number;
  /** How far the flight is, from 0 at the map to 1 at the plan. */
  along: number;
  /** How far the plan hides the map, from 0 to 1 where it reaches the last corner of the view. */
  covered: number;
}

interface Shot {
  drawn: Drawn;
  picture: Picture;
}

/** Frees the memory of a picture that is not shown any more. */
function forget(shot: Shot | null): void {
  if (shot !== null && "close" in shot.drawn) shot.drawn.close();
}

/**
 * The canvas a plan is shown on. The pictures come from the plan worker, one at a time. Between
 * them the last one is moved and scaled along with the camera, over a coarse one of the whole
 * plan, so that there is always something to see.
 */
export class PlanStage {
  private readonly c: CanvasRenderingContext2D;
  private vp: Viewport = { widthCss: 0, heightCss: 0, dpr: 1 };
  private camera: Camera = { centerX: 0, centerY: 0, scale: 1 };
  private whole: Shot | null = null;
  private near: Shot | null = null;
  private isDrawing = false;
  private isAt: "away" | "flying" | "open" = "away";
  private frame = 0;
  private hasEnded = false;
  private readonly past = new PastTheEnd();
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly plan: Plan,
    private year: number,
    private readonly draw: (picture: Picture) => Promise<Drawn>,
    private readonly on: StageEvents,
  ) {
    this.c = canvas.getContext("2d")!;
    this.measure();
    const observer = new ResizeObserver(() => this.measure());
    observer.observe(canvas);
    const onKey = (e: KeyboardEvent): void => this.key(e);
    canvas.addEventListener("keydown", onKey);
    this.stops.push(
      () => observer.disconnect(),
      () => canvas.removeEventListener("keydown", onKey),
      this.followPointers(),
    );
  }

  /** Flies in from a spot on the map, or is there at once without one. */
  async enter(from: Spot | null, inset: Inset): Promise<void> {
    this.whole = await this.shoot(this.wholePicture());
    if (this.hasEnded) return;
    const goal = landingCamera(this.plan, this.year, this.vp, inset);
    const near = this.shoot(this.nearPicture(goal)).then((shot) => (this.near = shot));
    if (from !== null) await this.fly(from, goal, false);
    await near;
    if (this.hasEnded) return;
    this.isAt = "open";
    this.on.moveMap(null);
    this.setCamera(goal);
  }

  /** Flies out to a spot on the map. */
  async leave(to: Spot | null): Promise<void> {
    if (this.isAt !== "open") return;
    if (to !== null) await this.fly(to, this.camera, true);
    this.isAt = "away";
    this.on.moveMap(null);
  }

  setYear(year: number): void {
    if (year === this.year) return;
    this.year = year;
    this.pump();
  }

  /** Zooms in or out by one step about the middle, as the buttons do. */
  step(inwards: boolean): void {
    this.zoom(this.middle(), inwards ? ZOOM_STEP : 1 / ZOOM_STEP, "click");
  }

  /** Says once more where the camera is, to someone who has just come. */
  tellCamera(): void {
    this.on.onCamera(this.camera, this.vp);
  }

  /** What is in view, for a test to read. */
  view(): { camera: Camera; year: number; isOpen: boolean; isSharp: boolean } {
    const { camera, year } = this;
    const isOpen = this.isAt === "open";
    return { camera, year, isOpen, isSharp: isOpen && !this.isDrawing && this.isSharp() };
  }

  end(): void {
    this.hasEnded = true;
    cancelAnimationFrame(this.frame);
    for (const stop of this.stops) stop();
    for (const shot of [this.whole, this.near]) forget(shot);
    this.on.moveMap(null);
  }

  private measure(): void {
    const { clientWidth: widthCss, clientHeight: heightCss } = this.canvas;
    if (widthCss === 0 || heightCss === 0) return;
    const dpr = window.devicePixelRatio || 1;
    this.vp = { widthCss, heightCss, dpr };
    this.canvas.width = Math.round(widthCss * dpr);
    this.canvas.height = Math.round(heightCss * dpr);
    if (this.isAt === "open") this.setCamera(this.camera);
  }

  private setCamera(camera: Camera): void {
    this.camera = heldIn(camera, this.plan.half, this.vp);
    this.on.onCamera(this.camera, this.vp);
    this.paint();
    this.pump();
  }

  // Pictures

  /** The whole plan, as large as the view and coarse on a fine screen. */
  private wholePicture(): Picture {
    const side = Math.max(this.vp.widthCss, this.vp.heightCss);
    const scale = side / (2 * this.plan.half);
    return { year: this.year, x: 0, y: 0, scale, width: side, height: side, dpr: 1 };
  }

  /** What the camera shows, with a margin, pixel for pixel. */
  private nearPicture(camera = this.camera): Picture {
    const { centerX: x, centerY: y, scale } = camera;
    const { dpr } = this.vp;
    const margin = Math.round(MARGIN * dpr);
    const width = (this.canvas.width + 2 * margin) / dpr;
    const height = (this.canvas.height + 2 * margin) / dpr;
    return { year: this.year, x, y, scale, width, height, dpr };
  }

  private isSharp(): boolean {
    const wanted = this.nearPicture();
    const has = this.near?.picture;
    return (
      has !== undefined &&
      (Object.keys(wanted) as (keyof Picture)[]).every((k) => wanted[k] === has[k])
    );
  }

  private async shoot(picture: Picture): Promise<Shot> {
    return { drawn: await this.draw(picture), picture };
  }

  /** Asks for the next picture that is wanted, unless one is on its way. */
  private pump(): void {
    if (this.isDrawing || this.hasEnded || this.isAt !== "open") return;
    const isNear = !this.isSharp();
    if (!isNear && this.whole?.picture.year === this.year) return;
    this.isDrawing = true;
    this.shoot(isNear ? this.nearPicture() : this.wholePicture()).then(
      (shot) => {
        forget(isNear ? this.near : this.whole);
        if (isNear) this.near = shot;
        else this.whole = shot;
        this.isDrawing = false;
        if (this.hasEnded) return forget(shot);
        if (this.isAt === "open") this.paint();
        this.pump();
      },
      (error: unknown) => {
        this.isDrawing = false;
        this.on.onError(error);
      },
    );
  }

  /** The pictures there are, where the camera has them now. */
  private paint(): void {
    const { c, canvas, camera, plan, vp } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    const corner = worldToScreen(camera, vp, -plan.half, -plan.half);
    const [left, top] = [corner.sx * vp.dpr, corner.sy * vp.dpr];
    const side = 2 * plan.half * camera.scale * vp.dpr;
    c.save();
    c.beginPath();
    c.rect(left, top, side, side);
    c.clip();
    c.fillStyle = paperOf(plan);
    c.fill();
    for (const shot of [this.whole, this.near]) {
      if (shot === null) continue;
      const { x, y, scale, width, height } = shot.picture;
      const by = camera.scale / scale;
      const at = worldToScreen(camera, vp, x, y);
      c.drawImage(
        shot.drawn,
        (at.sx - (width * by) / 2) * vp.dpr,
        (at.sy - (height * by) / 2) * vp.dpr,
        width * by * vp.dpr,
        height * by * vp.dpr,
      );
    }
    c.restore();
    // The neat line round the sheet, where its edges are in view.
    c.strokeStyle = LINE;
    for (const [off, line] of [
      [3, 2],
      [7, 0.75],
    ] as const) {
      c.lineWidth = line * vp.dpr;
      const out = off * vp.dpr;
      c.strokeRect(left - out, top - out, side + 2 * out, side + 2 * out);
    }
  }

  // Flights

  /**
   * Between a spot on the map and a camera of the plan. The map grows with the plan, whose shores
   * and rivers go on in its own, and fades as the plan covers it. The plan's edge is soft until it
   * lies outside the view.
   */
  private fly(spot: Spot, camera: Camera, outwards: boolean): Promise<void> {
    if (lessMotion()) return Promise.resolve();
    this.isAt = "flying";
    const along = flightFrom(spot, camera, this.plan.core, this.vp);
    const start = performance.now();
    return new Promise((resolve) => {
      const step = (now: number): void => {
        if (this.hasEnded) return resolve();
        const done = Math.min(1, Math.max(0, (now - start) / FLY_MS));
        const eased = done * done * (3 - 2 * done);
        const t = outwards ? 1 - eased : eased;
        this.camera = along(t);
        this.paint();
        const covered = this.fade(t);
        const [x, y] = this.plan.core;
        const at = worldToScreen(this.camera, this.vp, x, y);
        const zoom = this.camera.scale / spot.scale;
        this.on.moveMap({ spot, x: at.sx, y: at.sy, zoom, along: t, covered });
        if (done >= 1) resolve();
        else this.frame = requestAnimationFrame(step);
      };
      step(start);
    });
  }

  /**
   * Leaves of the plan only a round patch, soft towards its edge. It stays inside the plan until
   * that is as large as the view, or nearly in its place. Says how much of the view it covers.
   */
  private fade(t: number): number {
    const { c, camera, plan, vp } = this;
    const at = worldToScreen(camera, vp, 0, 0);
    const [x, y] = [at.sx * vp.dpr, at.sy * vp.dpr];
    const [width, height] = [this.canvas.width, this.canvas.height];
    const toEdge = plan.half * camera.scale * vp.dpr;
    const toCorner = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    // It outgrows the plan once the edges are out of view, and in any case at the end.
    const ends = Math.max(0, t - 0.8) * 5;
    const opens = Math.max(1, (1.6 * toEdge) / toCorner) ** 3 + 12 * ends ** 3;
    const solid = 0.55 * toEdge * opens;
    const patch = c.createRadialGradient(x, y, solid, x, y, toEdge * opens);
    patch.addColorStop(0, `rgba(0, 0, 0, ${Math.min(1, t * 5)})`);
    patch.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = patch;
    c.fillRect(0, 0, width, height);
    c.globalCompositeOperation = "source-over";
    return Math.min(1, solid / toCorner);
  }

  // What the reader does

  private middle(): Point {
    return { x: this.vp.widthCss / 2, y: this.vp.heightCss / 2 };
  }

  private zoom(at: Point, factor: number, by: "wheel" | "click"): void {
    if (this.isAt !== "open") return;
    const limits = planLimits(this.plan.half, this.vp);
    if (factor < 1 && this.camera.scale <= limits.min) {
      if (this.past.push(factor, by)) this.on.onLeave();
      return;
    }
    this.past.within();
    this.setCamera(zoomAt(this.camera, this.vp, at.x, at.y, factor, limits));
  }

  private pan(dx: number, dy: number): void {
    if (this.isAt !== "open") return;
    this.setCamera({
      ...this.camera,
      centerX: this.camera.centerX - dx / this.camera.scale,
      centerY: this.camera.centerY - dy / this.camera.scale,
    });
  }

  private followPointers(): () => void {
    return followGestures(this.canvas, {
      press: () => {},
      point: (at, dragging) => {
        if (at === null || dragging || this.isAt !== "open") return;
        const { x, y } = screenToWorld(this.camera, this.vp, at.x, at.y);
        this.canvas.style.cursor = this.on.isOver(x, y, at) ? "pointer" : "";
      },
      drag: (dx, dy) => this.pan(dx, dy),
      pinch: (before, after) => {
        if (this.isAt !== "open") return;
        const limits = planLimits(this.plan.half, this.vp);
        const [from, to] = [before, after].map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)) as [
          number,
          number,
        ];
        if (this.camera.scale > limits.min || to >= from) this.past.within();
        else if (this.past.push(to / from, "pinch")) return this.on.onLeave();
        this.setCamera(pinchCamera(this.camera, this.vp, before, after, limits));
      },
      zoom: (at, factor, by) => this.zoom(at, factor, by),
      click: (at) => {
        if (this.isAt !== "open") return;
        const { x, y } = screenToWorld(this.camera, this.vp, at.x, at.y);
        this.on.onClick(x, y, at);
      },
    });
  }

  private key(e: KeyboardEvent): void {
    if (this.isAt !== "open" || e.ctrlKey || e.metaKey || e.altKey) return;
    const [w, h] = [this.vp.widthCss / 10, this.vp.heightCss / 10];
    const moves: Record<string, () => void> = {
      "+": () => this.step(true),
      "=": () => this.step(true),
      "-": () => this.step(false),
      _: () => this.step(false),
      ArrowLeft: () => this.pan(w, 0),
      ArrowRight: () => this.pan(-w, 0),
      ArrowUp: () => this.pan(0, h),
      ArrowDown: () => this.pan(0, -h),
      Escape: () => this.on.onLeave(),
    };
    const move = moves[e.key];
    if (move === undefined) return;
    e.preventDefault();
    move();
  }
}
