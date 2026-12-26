import type { Plan } from "@palimpsest/core";
import { createPaperPattern, PAPER_SIZE } from "../../map/atlas/paper.js";
import type { MapStyle } from "../../map/style.js";
import { WATERS, type Water } from "./palette.js";

/** A point of a plan, m from its middle: x to the east, y to the south. */
export type Point = readonly [number, number];

/** What to draw of a plan: a year, and the part in view. */
export interface Part {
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

/** A picture of a part, with water as the map has it that the reader comes from. */
export interface Picture extends Part {
  style: MapStyle;
}

const INK = "58, 44, 30";
/** The atlas's ink, as strong as `alpha`. */
export const ink = (alpha: number): string => `rgba(${INK}, ${alpha})`;

/** A canvas set to the metres of a plan, and what every part of the drawing asks of it. */
export class Sheet {
  /** How many metres a CSS pixel is, and how many device pixels it has. */
  readonly px: number;
  readonly dpr: number;
  readonly year: number;
  readonly scale: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** Device pixels per metre. */
  private readonly k: number;
  readonly water: Water;

  constructor(
    readonly c: CanvasRenderingContext2D,
    readonly plan: Plan,
    { year, x, y, scale, width, height, dpr, style }: Picture,
  ) {
    this.water = WATERS[style];
    this.px = 1 / scale;
    this.dpr = dpr;
    this.year = year;
    this.scale = scale;
    this.left = x - width / 2 / scale;
    this.right = x + width / 2 / scale;
    this.top = y - height / 2 / scale;
    this.bottom = y + height / 2 / scale;
    this.k = dpr * scale;
    c.setTransform(this.k, 0, 0, this.k, -this.left * this.k, -this.top * this.k);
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

  /** The same for the box round a line or an outline. */
  seesAny(points: readonly Point[], margin: number): boolean {
    let [west, east, north, south] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of points) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      north = Math.min(north, y);
      south = Math.max(south, y);
    }
    return (
      east > this.left - margin &&
      west < this.right + margin &&
      south > this.top - margin &&
      north < this.bottom + margin
    );
  }

  /**
   * How wide the ink round a building is, m: `width` CSS px, and finer from far off, or it would
   * hide the building.
   */
  fine(width: number): number {
    return Math.min(width * this.px, 0.35 + 0.22 * this.px);
  }

  /** Adds a line through `points` to the current path. */
  line(points: readonly Point[], closed = false): void {
    trace(this.c, points, closed);
  }

  /**
   * Lays the paper's blotches and grain over what is clipped, as strong as `amount`. They keep
   * their place on the land and are as fine at every zoom.
   */
  mottle(amount: number): void {
    const { c, k, left, top } = this;
    const paper = createPaperPattern(c);
    const at = (metres: number): number => -Math.round(metres * k) % PAPER_SIZE;
    paper.setTransform(new DOMMatrix().translate(at(left), at(top)));
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = amount;
    c.fillStyle = paper;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.restore();
  }

  /**
   * Lets `draw` put small pictures down pixel for pixel, each with the point that lies `off` device
   * pixels from its corner on a point of the plan.
   */
  stamp(
    draw: (put: (image: CanvasImageSource, off: number, x: number, y: number) => void) => void,
  ): void {
    const { c, k, left, top } = this;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    draw((image, off, x, y) =>
      c.drawImage(image, Math.round((x - left) * k) - off, Math.round((y - top) * k) - off),
    );
    c.restore();
  }

  /** The ink of the lines on the water, as strong as `alpha`. */
  waterInk(alpha: number): string {
    return `rgba(${this.water.ink}, ${alpha})`;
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

type Pen = Pick<Path2D, "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath">;

/** Adds a line through `points` to a path. */
export function trace(pen: Pen, points: readonly Point[], closed = false): void {
  points.forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  if (closed) pen.closePath();
}

/** Adds a curve to a path that runs along `points` without a corner. */
export function curve(pen: Pen, points: readonly Point[], closed = false): void {
  const n = points.length;
  if (n < 3) return trace(pen, points, closed);
  const between = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = closed ? between(points[n - 1]!, points[0]!) : points[0]!;
  pen.moveTo(start[0], start[1]);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const at = points[i]!;
    const next = points[(i + 1) % n]!;
    const to = !closed && i === n - 2 ? next : between(at, next);
    pen.quadraticCurveTo(at[0], at[1], to[0], to[1]);
  }
  if (closed) pen.closePath();
}

/** A line beside another, `off` metres to its right as it runs. */
export function shifted(line: readonly Point[], off: number): Point[] {
  return line.map(([x, y], i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / long) * off, y + ((b[0] - a[0]) / long) * off];
  });
}

/** How many outlines one path holds: many small paths are drawn far sooner than one with them all. */
const BATCH = 60;

/** Outlines that are drawn alike. */
export class Batches {
  readonly paths: Path2D[] = [];
  private count = 0;

  /** The path that the next outline belongs in. */
  next(): Path2D {
    if (this.count++ % BATCH === 0) this.paths.push(new Path2D());
    return this.paths.at(-1)!;
  }

  add(points: readonly Point[], dx = 0, dy = 0): void {
    const path = this.next();
    points.forEach(([x, y], i) =>
      i === 0 ? path.moveTo(x + dx, y + dy) : path.lineTo(x + dx, y + dy),
    );
    path.closePath();
  }

  addRound(x: number, y: number, r: number): void {
    const path = this.next();
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, 2 * Math.PI);
  }

  fill(c: CanvasRenderingContext2D, colour: string): void {
    c.fillStyle = colour;
    for (const path of this.paths) c.fill(path);
  }

  stroke(c: CanvasRenderingContext2D, colour: string, width: number): void {
    c.strokeStyle = colour;
    c.lineWidth = width;
    for (const path of this.paths) c.stroke(path);
  }
}

/** Batches by their colour, in the order in which the colours came. */
export class ByColour {
  private readonly all = new Map<string, Batches>();

  of(colour: string): Batches {
    let batches = this.all.get(colour);
    if (batches === undefined) this.all.set(colour, (batches = new Batches()));
    return batches;
  }

  fill(c: CanvasRenderingContext2D): void {
    for (const [colour, batches] of this.all) batches.fill(c, colour);
  }
}

/** A number from 0 to 1 that belongs to a place: the same whenever and wherever it is drawn. */
export function chanceAt(x: number, y: number): number {
  let h = (Math.imul(Math.round(x * 7), 374761393) + Math.imul(Math.round(y * 7), 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** An even noise from 0 to 1 that changes over a length of 1. */
export function noiseAt(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const a = u * u * (3 - 2 * u);
  const north = mix(chanceAt(i, j), chanceAt(i + 1, j), a);
  const south = mix(chanceAt(i, j + 1), chanceAt(i + 1, j + 1), a);
  return mix(north, south, v * v * (3 - 2 * v));
}

/** Fills `out` with that noise along a row of points: from (x, y) on, each `step` farther on. */
export function noiseAlong(out: Float32Array, x: number, y: number, step: number): void {
  const j = Math.floor(y);
  const v = y - j;
  const b = v * v * (3 - 2 * v);
  let [cell, west, east] = [NaN, 0, 0];
  for (let k = 0; k < out.length; k++) {
    const i = Math.floor(x + k * step);
    if (i !== cell) {
      cell = i;
      west = mix(chanceAt(i, j), chanceAt(i, j + 1), b);
      east = mix(chanceAt(i + 1, j), chanceAt(i + 1, j + 1), b);
    }
    const u = x + k * step - i;
    out[k] = mix(west, east, u * u * (3 - 2 * u));
  }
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
