import type { Point } from "./camera.js";

/** A press that moves farther than this, CSS px, is a drag and not a click. */
const CLICK_SLOP_PX = 5;
/** A click waits this long, ms, for a second click: a double click zooms and picks nothing. */
const DOUBLE_CLICK_MS = 250;

type Pair = readonly [Point, Point];

/** What the reader does with a mouse or with fingers, at places in CSS px of the canvas. */
export interface Gestures {
  /** A button goes down or the wheel turns; `moves` unless it is a button that moves nothing. */
  press(moves: boolean): void;
  /** No button and no finger is down any more, or the wheel has turned. */
  release?(): void;
  /** Where the pointer is now, dragging or not; null once it has left. */
  point(at: Point | null, dragging: boolean): void;
  drag(dx: number, dy: number): void;
  /** Two fingers were at `before` and are at `after`. */
  pinch(before: Pair, after: Pair): void;
  /** The wheel turned by a little, or a double click. */
  zoom(at: Point, factor: number, by: "wheel" | "click"): void;
  /** A click that ended no drag and began no double click. */
  click(at: Point): void;
}

/**
 * Follows the pointers on a canvas: one drags, two pinch, and lifting one of two goes on as a drag.
 * Returns what stops it.
 */
export function followGestures(canvas: HTMLCanvasElement, to: Gestures): () => void {
  const pointers = new Map<number, Point>();
  // Where the primary pointer went down, and whether it has moved or a second one has joined
  // since: only a press that stayed put is a click.
  let press: { at: Point; still: boolean } | null = null;
  let clickTimer = 0;
  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const cancelClick = (): void => {
    if (clickTimer) clearTimeout(clickTimer);
    clickTimer = 0;
  };

  const onPointerDown = (e: PointerEvent): void => {
    to.press(e.button === 0);
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const at = local(e);
    pointers.set(e.pointerId, at);
    press = pointers.size === 1 ? { at, still: true } : null;
    canvas.style.cursor = "grabbing";
  };
  const onPointerMove = (e: PointerEvent): void => {
    const here = local(e);
    const previous = pointers.get(e.pointerId);
    to.point(here, previous !== undefined);
    if (previous === undefined) return;
    pointers.set(e.pointerId, here);
    if (press && Math.hypot(here.x - press.at.x, here.y - press.at.y) > CLICK_SLOP_PX)
      press.still = false;
    if (pointers.size === 1) to.drag(here.x - previous.x, here.y - previous.y);
    else if (pointers.size === 2) {
      const [[idA, a], [, b]] = [...pointers] as [[number, Point], [number, Point]];
      // Where the pair was before this move: the moved pointer's old place and the other's.
      to.pinch(idA === e.pointerId ? [previous, b] : [a, previous], [a, b]);
    }
  };
  const endDrag = (e: PointerEvent): void => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 0) {
      canvas.style.cursor = "";
      to.release?.();
    } else if (press) press.still = false;
  };
  const onClick = (e: MouseEvent): void => {
    const was = press;
    press = null;
    cancelClick();
    if (!was?.still || e.detail > 1) return;
    const at = local(e);
    clickTimer = window.setTimeout(() => {
      clickTimer = 0;
      to.click(at);
    }, DOUBLE_CLICK_MS);
  };
  const onDoubleClick = (e: MouseEvent): void => {
    cancelClick();
    to.zoom(local(e), 2, "click");
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    to.press(true);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    to.zoom(local(e), 1.0015 ** -(e.deltaY * unit), "wheel");
    if (pointers.size === 0) to.release?.();
  };
  const onLeave = (): void => to.point(null, false);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    cancelClick();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", endDrag);
    canvas.removeEventListener("pointercancel", endDrag);
    canvas.removeEventListener("pointerleave", onLeave);
    canvas.removeEventListener("click", onClick);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("wheel", onWheel);
  };
}

/** A pause this long, ms, ends one turn of the wheel: what follows is meant anew. */
const WHEEL_PAUSE_MS = 200;
/** How far on the wheel must turn after a pause, how far without one, and how far two fingers. */
const MEANT = { afterPause: 1.1, goingOn: 1.8, pinch: 1.35 };

/**
 * Tells when the reader wants to go on past the end of a view's zoom. A button, a key or a double
 * click means it at once. The wheel and two fingers get there on the way as well, so they must
 * begin anew at the end, or go on for long.
 */
export class PastTheEnd {
  private factor = 1;
  private paused = false;
  private last = 0;

  /** The view has zoomed, or moved: it is not at its end, or only just. */
  within(now = performance.now()): void {
    this.factor = 1;
    this.paused = false;
    this.last = now;
  }

  /** Asked to zoom on by `factor` (1.2 and 1/1.2 count alike) where it cannot. */
  push(factor: number, by: "wheel" | "click" | "pinch", now = performance.now()): boolean {
    if (by === "click") return true;
    if (now - this.last > WHEEL_PAUSE_MS) this.paused = true;
    this.last = now;
    this.factor *= Math.max(factor, 1 / factor);
    const enough = by === "pinch" ? MEANT.pinch : this.paused ? MEANT.afterPause : MEANT.goingOn;
    if (this.factor < enough) return false;
    this.within(now);
    return true;
  }
}
