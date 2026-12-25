import type { Plan } from "@palimpsest/core";

/** A point of a plan, m from its middle: x to the east, y to the south. */
export type Point = readonly [number, number];

/** What to draw of a plan: a year, and the part in view. */
export interface Picture {
  year: number;
  /** The point in the middle, m. */
  x: number;
  y: number;
  /** CSS px per metre. */
  scale: number;
  /** CSS px. */
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  dpr: number;
}

const INK = "58, 44, 30";
/** The atlas's ink, as strong as `alpha`. */
export const ink = (alpha: number): string => `rgba(${INK}, ${alpha})`;

/** A canvas set to the metres of a plan, and what every part of the drawing asks of it. */
export class Sheet {
  /** How many metres a CSS pixel is. */
  readonly px: number;
  readonly year: number;
  readonly scale: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;

  constructor(
    readonly c: CanvasRenderingContext2D,
    readonly plan: Plan,
    { year, x, y, scale, width, height, dpr }: Picture,
  ) {
    this.px = 1 / scale;
    this.year = year;
    this.scale = scale;
    this.left = x - width / 2 / scale;
    this.right = x + width / 2 / scale;
    this.top = y - height / 2 / scale;
    this.bottom = y + height / 2 / scale;
    const k = dpr * scale;
    c.setTransform(k, 0, 0, k, -this.left * k, -this.top * k);
    c.lineJoin = "round";
    c.lineCap = "round";
  }

  /** Whether a point is in view, or no farther than `margin` metres outside it. */
  sees(x: number, y: number, margin: number): boolean {
    return (
      x > this.left - margin &&
      x < this.right + margin &&
      y > this.top - margin &&
      y < this.bottom + margin
    );
  }

  /** Adds a line through `points` to the current path. */
  line(points: readonly Point[], closed = false): void {
    points.forEach(([x, y], i) => (i === 0 ? this.c.moveTo(x, y) : this.c.lineTo(x, y)));
    if (closed) this.c.closePath();
  }

  fill(colour: string): void {
    this.c.fillStyle = colour;
    this.c.fill();
  }

  /** Strokes the current path, `width` metres wide. */
  stroke(colour: string, width: number): void {
    this.c.strokeStyle = colour;
    this.c.lineWidth = width;
    this.c.stroke();
  }
}

/** A number from 0 to 1 that belongs to a place: the same whenever and wherever it is drawn. */
export function chanceAt(x: number, y: number): number {
  let h = (Math.imul(Math.round(x * 7), 374761393) + Math.imul(Math.round(y * 7), 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Cattle, sheep or horses from above: a thick short stroke each. */
export function drawBeasts(sheet: Sheet, at: readonly Point[]): void {
  const { c, px } = sheet;
  const r = Math.max(0.5, 0.55 * px);
  c.beginPath();
  for (const [x, y] of at) {
    const turn = chanceAt(x, y) * Math.PI;
    const [dx, dy] = [Math.cos(turn) * r, Math.sin(turn) * r];
    c.moveTo(x - dx, y - dy);
    c.lineTo(x + dx, y + dy);
  }
  sheet.stroke(ink(0.72), 1.7 * r);
}

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** How far a point lies from the segment between `a` and `b`, m. */
export function distanceTo(x: number, y: number, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const along = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}
