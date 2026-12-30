import type { Point, Viewport } from "./camera.js";

/** The ring in the middle of the view: its diameter, CSS px. */
const RING_PX = 14;
/** A pointer has to move so far, CSS px, to take over from the keys: a browser tells of one that rests, too. */
const MOVED_PX = 2;

/**
 * What the reader aims at: where the pointer is or, while the keys are used, the middle of the
 * view, which a ring marks then. Any use of the pointer hides the ring.
 */
export class Aim {
  private pointer: Point | null = null;
  private isRing = false;

  /** `onAim` hears of the point aimed at, or null for none. `redraw` is called when the ring comes or goes. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly middle: () => Point,
    private readonly onAim: (at: Point | null) => void,
    private readonly redraw: () => void,
  ) {
    canvas.addEventListener("focus", this.onFocus);
    canvas.addEventListener("blur", this.onBlur);
    if (document.activeElement === canvas) this.onFocus();
  }

  stop(): void {
    this.canvas.removeEventListener("focus", this.onFocus);
    this.canvas.removeEventListener("blur", this.onBlur);
  }

  /** The view has moved under what is aimed at. */
  tell(): void {
    const at = this.isRing ? this.middle() : this.pointer;
    if (at !== null) this.onAim(at);
  }

  /** The keys aim at the middle from now on, or the pointer does again. */
  byKeys(isRing: boolean): void {
    if (isRing === this.isRing) return;
    this.isRing = isRing;
    this.canvas.dataset.reticle = isRing ? "on" : "off";
    if (isRing || this.pointer !== null) this.tell();
    else this.onAim(null);
    this.redraw();
  }

  /** Where the pointer is now, dragging or not; null once it has left. */
  point(at: Point | null, isDragging: boolean): void {
    const was = this.pointer;
    this.pointer = at;
    if (at === null) {
      // The ring, if shown, still says what is in the middle.
      if (!this.isRing) this.onAim(null);
      return;
    }
    if (was === null || Math.abs(at.x - was.x) + Math.abs(at.y - was.y) > MOVED_PX)
      this.byKeys(false);
    if (!isDragging) this.tell();
  }

  /** The ring, if there is one, in ink on a halo of paper, so that it reads on land, sea and names alike. */
  draw(ctx: CanvasRenderingContext2D, vp: Viewport, paper: string, ink: string): void {
    if (!this.isRing) return;
    ctx.beginPath();
    ctx.arc(vp.widthCss / 2, vp.heightCss / 2, RING_PX / 2, 0, 2 * Math.PI);
    ctx.lineWidth = 4;
    ctx.strokeStyle = paper;
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
  }

  // Focus from the keyboard (Tab, or given back by a page closed with Escape) shows the ring;
  // focus from a click does not.
  private readonly onFocus = (): void => {
    let isVisible = false;
    try {
      isVisible = this.canvas.matches(":focus-visible");
    } catch {
      // An engine without the selector: only a key shows the ring.
    }
    if (isVisible) this.byKeys(true);
  };
  private readonly onBlur = (): void => this.byKeys(false);
}
