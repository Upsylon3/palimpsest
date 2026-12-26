import type { Plan } from "@palimpsest/core";
import { AWNINGS, FELT, PLANKS_SHADED, ROOFS, STONE, STONE_SHADED, YARD } from "./palette.js";
import {
  Batches,
  ByColour,
  chanceAt,
  drawBeasts,
  ink,
  mix,
  type Point,
  type Sheet,
} from "./sheet.js";
import { drawCrowns, type Crown } from "./trees.js";

export type RoofKind = Plan["manners"][number]["roof"];

/** A plot, and the point of it `along` its front from the middle and `back` from the street. */
export interface Lot {
  x: number;
  y: number;
  front: number;
  depth: number;
  at(along: number, back: number): Point;
}

/** A house on a plot: its middle, its size along the street and away from it, and its ridge. */
export interface House {
  along: number;
  back: number;
  wide: number;
  deep: number;
  ridgeAlong: boolean;
  /** A number from 0 to 1 that picks the shade of its roof, and one that varies it. */
  shade: number;
  chance: number;
}

/** From which scales on chimneys and what roofs are laid with can be made out, CSS px per metre. */
const CHIMNEYS_FROM = 1.6;
const LAID_FROM = 2.3;
/** Up to which scale the ink lies only round a row of houses, and from which one round each. */
const ROWS_UNTIL = 0.3;
const HOUSES_FROM = 0.7;

/** Which of the four shades of its kind a roof has: the first are the usual ones. */
const shadeOf = (n: number): number => (n < 0.36 ? 0 : n < 0.64 ? 1 : n < 0.86 ? 2 : 3);

const half = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const part = (p: Point, q: Point, t: number): Point => [mix(p[0], q[0], t), mix(p[1], q[1], t)];

/** Many roofs, gathered by colour, so that they are drawn in one go each. */
export class Roofs {
  private readonly edges = new Batches();
  private readonly shadows = new Batches();
  private readonly sides = new ByColour();
  private readonly courses = new Batches();
  private readonly ridges = new Batches();
  private readonly chimneys = new Batches();
  private readonly smoke = new Batches();
  private readonly fences = new Batches();
  private readonly beasts: Point[] = [];
  private readonly trees: Crown[] = [];

  constructor(private readonly scale: number) {}

  add(lot: Lot, roof: RoofKind, house: House): void {
    const { along, back, wide, deep, ridgeAlong, chance } = house;
    const [w, d] = [wide / 2, deep / 2];
    const a = lot.at(along - w, back - d);
    const b = lot.at(along + w, back - d);
    const e = lot.at(along + w, back + d);
    const f = lot.at(along - w, back + d);
    const [lit, shaded] = ROOFS[roof][shadeOf(house.shade)]!;
    this.outline([a, b, e, f], 1.3, 1.6);
    if (roof === "mud") return this.flat([a, b, e, f], lit, shaded, chance);
    // The four corners from one end of the ridge round: two eaves with a gable between them.
    const [p, q, r, s] = ridgeAlong ? [a, b, e, f] : [f, a, b, e];
    const [from, to] = [half(p, s), half(q, r)];
    const one: Point[] = [p, q, to, from];
    const two: Point[] = [from, to, r, s];
    // The light comes from the north-west, as it does on the map.
    const facing = (side: Point[]): number => side[0]![0] + side[0]![1] + side[2]![0] + side[2]![1];
    const oneLit = facing(one) < facing(two);
    this.sides.of(lit).add(oneLit ? one : two);
    this.sides.of(shaded).add(oneLit ? two : one);
    const { scale } = this;
    if (scale > 0.9) this.ridges.add([from, to]);
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (scale > CHIMNEYS_FROM && chance < 0.62 && wide * deep > 38) {
      const [x, y] = part(from, to, chance < 0.31 ? 0.16 : 0.82);
      const [ux, uy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
      const at = (u: number, v: number): Point => [x + ux * u - uy * v, y + uy * u + ux * v];
      const stack = [at(-0.6, -0.5), at(0.6, -0.5), at(0.6, 0.5), at(-0.6, 0.5)];
      this.chimneys.add(stack);
      this.smoke.add([at(-0.25, -0.2), at(0.25, -0.2), at(0.25, 0.2), at(-0.25, 0.2)]);
    }
    if (scale < LAID_FROM) return;
    if (roof === "thatch") {
      // Straw runs down from the ridge.
      const n = Math.max(3, Math.round(long / 1.2));
      for (let k = 1; k < n; k++) {
        const t = (k + 0.5 * (chanceAt(p[0] + k, p[1]) - 0.5)) / n;
        this.courses.add([part(part(from, to, t), part(p, q, t), 0.24), part(p, q, t)]);
        this.courses.add([part(part(from, to, t), part(s, r, t), 0.24), part(s, r, t)]);
      }
      return;
    }
    const rows = Math.max(2, Math.round(Math.hypot(p[0] - from[0], p[1] - from[1]) / 1.05));
    for (let k = 1; k < rows; k++) {
      this.courses.add([part(from, p, k / rows), part(to, q, k / rows)]);
      this.courses.add([part(from, s, k / rows), part(to, r, k / rows)]);
    }
  }

  /** A flat roof behind its parapet, with its hatch, and perhaps a cloth for shade. */
  private flat(corners: readonly Point[], lit: string, shaded: string, chance: number): void {
    this.sides.of(lit).add(corners);
    if (this.scale < 0.8) return;
    const [a, b, e, f] = corners as [Point, Point, Point, Point];
    const middle = half(a, e);
    const long = Math.hypot(a[0] - e[0], a[1] - e[1]);
    const inner = corners.map((p) => part(p, middle, Math.min(0.3, 1.5 / long)));
    this.courses.add(inner);
    // Inside, the parapet towards the light throws its shade on the roof.
    inner.forEach((p, i) => {
      const q = inner[(i + 1) % 4]!;
      const [mx, my] = half(p, q);
      if (mx + my - middle[0] - middle[1] > -0.35 * long * 0.5) return;
      this.sides.of(shaded).add([p, q, part(q, middle, 0.16), part(p, middle, 0.16)]);
    });
    const at = (u: number, v: number): Point => part(part(a, b, u), part(f, e, u), v);
    if (chance < 0.5) {
      const [u, v] = [0.22 + 0.4 * chance, 0.66];
      this.sides
        .of(shaded)
        .add([at(u, v), at(u + 0.14, v), at(u + 0.14, v + 0.16), at(u, v + 0.16)]);
    } else if (chance > 0.8) {
      const cloth = AWNINGS[Math.floor(chance * 97) % AWNINGS.length]!;
      this.sides.of(cloth).add([at(0.5, 0.2), at(0.84, 0.2), at(0.84, 0.52), at(0.5, 0.52)]);
    }
  }

  /** A round hut, half in the shade. */
  addRound(lot: Lot, roof: RoofKind, along: number, back: number, r: number, shade: number): void {
    const [x, y] = lot.at(along, back);
    const ring = (from: number, count: number, k: number): Point[] =>
      Array.from({ length: count }, (_, i) => {
        const turn = ((i + from) * Math.PI) / 8;
        return [x + Math.cos(turn) * r * k, y + Math.sin(turn) * r * k];
      });
    const [lit, shaded] = ROOFS[roof][shadeOf(shade)]!;
    this.outline(ring(0, 16, 1), 1.1, 1.3);
    this.sides.of(lit).add(ring(0, 16, 1));
    this.sides.of(shaded).add([...ring(-2, 9, 1), [x, y]]);
    if (this.scale < LAID_FROM) return;
    for (let k = 0; k < 12; k++) {
      const turn = (k * Math.PI) / 6;
      const [dx, dy] = [Math.cos(turn) * r, Math.sin(turn) * r];
      this.courses.add([
        [x + 0.2 * dx, y + 0.2 * dy],
        [x + 0.95 * dx, y + 0.95 * dy],
      ]);
    }
  }

  /** A felt tent, half in the shade, with the smoke hole at its top. */
  addTent(lot: Lot, along: number, back: number, r: number): void {
    const [x, y] = lot.at(along, back);
    const ring = (from: number, count: number, k: number): Point[] =>
      Array.from({ length: count }, (_, i) => {
        const turn = ((i + from) * Math.PI) / 8;
        return [x + Math.cos(turn) * r * k, y + Math.sin(turn) * r * k];
      });
    this.outline(ring(0, 16, 1), 1.1, 1.3);
    this.sides.of(FELT[0]).add(ring(0, 16, 1));
    this.sides.of(FELT[1]).add([...ring(-2, 9, 1), [x, y]]);
    this.edges.add(ring(0, 16, 0.2));
  }

  /** A fold: a ring of hurdles on trodden ground with animals in it. */
  addFold(lot: Lot, along: number, back: number, r: number, turned: number): void {
    const [x, y] = lot.at(along, back);
    const ring = Array.from({ length: 14 }, (_, i): Point => [
      x + Math.cos(i * 0.4488) * r,
      y + Math.sin(i * 0.4488) * r,
    ]);
    this.sides.of(YARD).add(ring);
    this.fences.add(ring);
    const many = 5 + Math.floor(r);
    for (let k = 0; k < many; k++) {
      const turn = k * 2.4 + turned * 6;
      const far = r * 0.78 * Math.sqrt((k + 0.5) / many);
      this.beasts.push([x + Math.cos(turn) * far, y + Math.sin(turn) * far]);
    }
  }

  /** A tower house: walls of stone round a small roof, and the long shadow of its height. */
  addTower(
    lot: Lot,
    roof: RoofKind,
    along: number,
    back: number,
    wide: number,
    shade: number,
  ): void {
    const box = (k: number): Point[] => {
      const r = (wide / 2) * k;
      return [
        lot.at(along - r, back - r),
        lot.at(along + r, back - r),
        lot.at(along + r, back + r),
        lot.at(along - r, back + r),
      ];
    };
    const [lit, shaded] = ROOFS[roof][shadeOf(shade)]!;
    this.outline(box(1), 3.2, 3.9);
    this.sides.of(STONE).add(box(1));
    const [x, y] = lot.at(along, back);
    const top = box(0.62);
    top.forEach((p, i) => {
      const q = top[(i + 1) % 4]!;
      const isLit = p[0] + q[0] + p[1] + q[1] < 2 * (x + y);
      this.sides.of(isLit ? lit : shaded).add([p, q, [x, y]]);
    });
    this.edges.add(top);
  }

  /** A boat drawn up on land. */
  addBoat(lot: Lot, along: number, back: number, long: number): void {
    const hull = [
      [0, -0.5],
      [0.14, -0.22],
      [0.17, 0.08],
      [0.1, 0.42],
      [-0.1, 0.42],
      [-0.17, 0.08],
      [-0.14, -0.22],
    ].map(([a, b]) => lot.at(along + a! * long, back + b! * long));
    this.outline(hull, 0.7, 0.8);
    this.sides.of(PLANKS_SHADED).add(hull);
  }

  /** A fruit tree or a shade tree by the house. */
  addTree(at: Point, r: number, chance: number): void {
    this.trees.push({ x: at[0], y: at[1], r, chance });
  }

  draw(sheet: Sheet): void {
    const { c, scale, px } = sheet;
    drawCrowns(sheet, this.trees);
    if (scale > 0.25) this.shadows.fill(c, ink(0.28));
    const each = Math.min(1, Math.max(0, (scale - ROWS_UNTIL) / (HOUSES_FROM - ROWS_UNTIL)));
    if (each < 1) this.edges.stroke(c, ink(0.85 * (1 - each)), 1.2 + 0.15 * px);
    this.sides.fill(c);
    if (scale > 0.8) this.courses.stroke(c, ink(0.17), 0.5 * px);
    this.ridges.stroke(c, "rgba(255, 246, 220, 0.5)", Math.max(0.4, 0.9 * px));
    if (each > 0) this.edges.stroke(c, ink(0.8 * each), sheet.fine(0.75));
    this.chimneys.fill(c, STONE_SHADED);
    this.chimneys.stroke(c, ink(0.75), 0.5 * px);
    this.smoke.fill(c, ink(0.7));
    c.setLineDash([1.6 * px, 1.1 * px]);
    this.fences.stroke(c, ink(0.75), 0.8 * px);
    c.setLineDash([]);
    if (scale > 0.45) drawBeasts(sheet, this.beasts);
  }

  private outline(points: readonly Point[], dx: number, dy: number): void {
    this.edges.add(points);
    this.shadows.add(points, dx, dy);
  }
}
