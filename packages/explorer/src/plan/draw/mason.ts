import type { Plan } from "@palimpsest/core";
import { between, landOf, STONE } from "./palette.js";
import { ink, mix, type Point, type Sheet } from "./sheet.js";
import { SHADOW, shadowOf } from "./shadows.js";

export type Work = Plan["works"][number];
/** A colour in the light and in the shade. */
export type Tones = readonly [string, string];
export type Local = readonly [number, number];

/** How long the walls of a great building outlast the place, years. */
const RUIN = 200;
/** Whether a work stands in the year of a sheet, or its ruins do. */
export const stands = ({ plan, year }: Sheet, { from, to }: Work): boolean =>
  from <= year && (to > year || (to === plan.end && year < plan.end + RUIN));

/** From which scale on one can see what a roof is laid with, CSS px per metre. */
const LAID_FROM = 2.3;
const CLEAR = "rgba(0, 0, 0, 0)";

/**
 * Draws the parts of one building from above, each given in metres from its middle, along and
 * across it. The light comes from the north-west, whichever way the building is turned.
 */
export class Mason {
  readonly c: CanvasRenderingContext2D;
  private readonly px: number;

  constructor(
    readonly sheet: Sheet,
    private readonly work: Work,
  ) {
    this.c = sheet.c;
    this.px = sheet.px;
  }

  /** Whether parts of so many metres are large enough to be seen. */
  shows(metres: number): boolean {
    return metres * this.sheet.scale > 2.2;
  }

  /** The way the building faces. */
  get dir(): Point {
    return this.work.dir;
  }

  at(along: number, across: number): Point {
    const { at, dir } = this.work;
    return [at[0] + dir[0] * along - dir[1] * across, at[1] + dir[1] * along + dir[0] * across];
  }

  /** The shadow of a shape so many metres high, from its foot on. */
  shade(points: readonly Local[], height: number): void {
    const { c, sheet } = this;
    c.beginPath();
    sheet.line(
      shadowOf(
        points.map(([a, b]) => this.at(a, b)),
        height,
      ),
      true,
    );
    sheet.fill(SHADOW);
  }

  /** A flat shape, with an inked edge unless that is 0. */
  flat(points: readonly Local[], colour: string, edge = 0.85): void {
    const { c, sheet } = this;
    c.beginPath();
    sheet.line(
      points.map(([a, b]) => this.at(a, b)),
      true,
    );
    sheet.fill(colour);
    if (edge > 0) sheet.stroke(ink(edge), sheet.fine(0.8));
  }

  /** A flat shape that stands so many metres high. */
  block(points: readonly Local[], colour: string, height: number): void {
    this.shade(points, height);
    this.flat(points, colour);
  }

  line(points: readonly Local[], colour: string, width: number): void {
    const { c, sheet } = this;
    c.beginPath();
    sheet.line(points.map(([a, b]) => this.at(a, b)));
    sheet.stroke(colour, width);
  }

  /** A roof over a rectangle, its ridge along the building or across, its ends slanting by `hip` metres. */
  roof(
    [from, to, left, right]: readonly [number, number, number, number],
    tones: Tones,
    { across = false, hip = 0, height = 4 } = {},
  ): void {
    // Drawn as if the ridge ran along it: turned, if it does not.
    const turn = (u: number, v: number): Local => (across ? [v, u] : [u, v]);
    const [a, b, l, r] = across ? [left, right, from, to] : [from, to, left, right];
    const middle = (l + r) / 2;
    const [p, q, s, t] = [turn(a, l), turn(b, l), turn(b, r), turn(a, r)];
    const [one, two] = [turn(a + hip, middle), turn(b - hip, middle)];
    this.shade([p, q, s, t], height);
    this.facet([p, q, two, one], turn(0, -1), tones);
    this.facet([t, s, two, one], turn(0, 1), tones);
    if (hip > 0) {
      this.facet([p, one, t], turn(-1, 0), tones);
      this.facet([q, two, s], turn(1, 0), tones);
    }
    const { px, sheet } = this;
    if (sheet.scale > LAID_FROM) {
      const rows = Math.max(2, Math.round((r - l) / 2 / 1.15));
      const { c } = this;
      c.beginPath();
      for (let k = 1; k < rows; k++)
        for (const [u, v] of [
          [p, q],
          [t, s],
        ] as const) {
          const w = k / rows;
          const [x, y] = [this.at(...u), this.at(...v)];
          const [e, f] = [this.at(...one), this.at(...two)];
          c.moveTo(mix(e[0], x[0], w), mix(e[1], x[1], w));
          c.lineTo(mix(f[0], y[0], w), mix(f[1], y[1], w));
        }
      sheet.stroke(ink(0.15), 0.5 * px);
    }
    this.line([one, two], "rgba(255, 246, 220, 0.55)", Math.max(0.5, px));
    this.flat([p, q, s, t], CLEAR);
  }

  /** Four slopes from a rectangle up to a smaller one, as of a step or a plinth. */
  slopes(outer: readonly Local[], inner: readonly Local[], tones: Tones, height: number): void {
    this.shade(outer, height);
    const middle = [0, 1].map((k) => outer.reduce((sum, p) => sum + p[k]! / outer.length, 0));
    outer.forEach((p, i) => {
      const j = (i + 1) % outer.length;
      const q = outer[j]!;
      const out: Local = [p[0] + q[0] - 2 * middle[0]!, p[1] + q[1] - 2 * middle[1]!];
      this.facet([p, q, inner[j]!, inner[i]!], out, tones);
    });
    this.flat(inner, tones[0], 0.45);
    this.flat(outer, CLEAR);
  }

  /** The battlements along the edge of a wall or a tower. */
  crenels(points: readonly Local[]): void {
    if (!this.shows(1.3)) return;
    const { c, sheet } = this;
    c.beginPath();
    sheet.line(
      points.map(([a, b]) => this.at(a, b)),
      true,
    );
    c.setLineDash([1.3, 1.2]);
    c.lineCap = "butt";
    sheet.stroke(ink(0.4), 0.8);
    c.lineCap = "round";
    c.setLineDash([]);
  }

  /** A roof over a round or many-sided tower, of `sides` slopes to a point. */
  cone(along: number, across: number, r: number, tones: Tones, height = 9, sides = 12): void {
    const ring = this.ring(along, across, r, sides);
    this.shade(ring, height);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % sides]!;
      this.facet(
        [p, q, [along, across]],
        [p[0] + q[0] - 2 * along, p[1] + q[1] - 2 * across],
        tones,
      );
    });
    this.flat(ring, CLEAR);
  }

  /** A dome, smooth and ribbed, with a lantern on a large one. */
  dome(along: number, across: number, r: number, tones: Tones, height = 7): void {
    const { c, px } = this;
    const ring = this.ring(along, across, r, 24);
    this.shade(ring, height);
    const [x, y] = this.at(along, across);
    const round = c.createRadialGradient(x - 0.38 * r, y - 0.42 * r, 0.08 * r, x, y, 1.12 * r);
    round.addColorStop(0, between(tones[0], "#fffaea", 0.55));
    round.addColorStop(0.42, tones[0]);
    round.addColorStop(1, tones[1]);
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = round;
    c.fill();
    this.sheet.stroke(ink(0.85), 0.85 * px);
    if (!this.shows(r / 3)) return;
    c.beginPath();
    for (let k = 0; k < 8; k++) {
      const turn = (k * Math.PI) / 4 + 0.39;
      c.moveTo(x + 0.2 * r * Math.cos(turn), y + 0.2 * r * Math.sin(turn));
      c.lineTo(x + r * Math.cos(turn), y + r * Math.sin(turn));
    }
    this.sheet.stroke(ink(0.16), 0.6 * px);
    this.disc(along, across, 0.17 * r, between(tones[0], "#fffaea", 0.4));
  }

  /** A flat round shape. */
  disc(along: number, across: number, r: number, colour: string, edge = 0.8): void {
    const { c } = this;
    c.beginPath();
    c.arc(...this.at(along, across), r, 0, 2 * Math.PI);
    this.sheet.fill(colour);
    if (edge > 0) this.sheet.stroke(ink(edge), this.sheet.fine(0.8));
  }

  /** A drum of stone, so many metres high. */
  drum(along: number, across: number, r: number, colour: string, height: number): void {
    this.shade(this.ring(along, across, r, 20), height);
    this.disc(along, across, r, colour);
  }

  /** A row of columns or posts from one point to another. */
  columns(from: Local, to: Local, apart: number, r: number, colour = STONE): void {
    if (!this.shows(2 * r)) return;
    const n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / apart));
    for (let k = 0; k <= n; k++)
      this.disc(mix(from[0], to[0], k / n), mix(from[1], to[1], k / n), r, colour, 0.65);
  }

  /** Trees, each by its place and its size. */
  trees(all: readonly (readonly [number, number, number])[]): void {
    const { c, px, sheet } = this;
    const { crowns } = landOf(sheet.plan);
    all.forEach(([along, across, size], i) => {
      const [x, y] = this.at(along, across);
      const r = Math.max(size, 1.2 * px);
      const round = (dx: number, dy: number, k: number, colour: string): void => {
        c.beginPath();
        c.arc(x + dx * r, y + dy * r, k * r, 0, 2 * Math.PI);
        sheet.fill(colour);
      };
      round(0.42, 0.5, 1, "rgba(52, 56, 34, 0.3)");
      round(0, 0, 1, crowns[i % 2]!);
      sheet.stroke(ink(0.4), 0.6 * px);
      round(-0.2, -0.24, 0.56, between(crowns[i % 2]!, "#fbf7dc", 0.3));
    });
  }

  ring(along: number, across: number, r: number, sides: number): Local[] {
    return Array.from({ length: sides }, (_, i): Local => {
      const turn = ((i + 0.5) * 2 * Math.PI) / sides;
      return [along + r * Math.cos(turn), across + r * Math.sin(turn)];
    });
  }

  /** One slope of a roof, in the light or in the shade by the way it falls. */
  private facet(points: readonly Local[], [u, v]: Local, tones: Tones): void {
    const { dir } = this.work;
    const [x, y] = [dir[0] * u - dir[1] * v, dir[1] * u + dir[0] * v];
    const lit = 0.5 - (0.5 * 0.7071 * (x + y)) / (Math.hypot(x, y) || 1);
    this.flat(points, between(tones[1], tones[0], lit), 0);
  }
}

/** The four corners of a rectangle. */
export const box = (from: number, to: number, left: number, right: number): Local[] => [
  [from, left],
  [to, left],
  [to, right],
  [from, right],
];
