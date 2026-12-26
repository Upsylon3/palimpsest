import { GOODS, type Good } from "../history/goods";
import type { Prng } from "../rng/prng";
import { widthAt } from "./rivers";
import type { StreamFactory } from "../rng/streams";
import { createNoise2D, type Noise2D } from "../noise/gradient-noise";
import {
  Buckets,
  Queue,
  clamp,
  grown,
  hull,
  inside,
  meets,
  mix,
  overlap,
  paced,
  span,
  toStretch,
  type Point,
} from "./geometry";
import { straightOver } from "./crossings";
import type { Ground } from "./ground";
import type { Habits } from "./habits";
import type { Act, BurialGround } from "./record";
import type { Road } from "./roads";
import { DIKE_WIDE, dikeOf, fromHills } from "./waterworks";

/** Metres between two points of a street. */
export const STEP = 8;

export type StreetKind = "road" | "street" | "lane" | "place" | "ring";

export interface Street {
  id: number;
  kind: StreetKind;
  line: Point[];
  /** The last of its points in use; what lies beyond was given up. */
  last: number;
  width: number;
  /** 0 for a street with plots all along, 1 for one across, from which such streets leave. */
  family: 0 | 1;
  /** The street it leaves and at which point; -1 for none. And the one it runs into. */
  from: number;
  at: number;
  to: number;
  toAt: number;
  /** How far each point is from the middle, by streets, in metres. */
  far: number[];
  /** Where side streets may leave: points on its right (0) and on its left (1). */
  gaps: [number[], number[]];
  /** The sides with plots: 1 right, -1 left. */
  sides: readonly (1 | -1)[];
  /** The first year in which it may be built along (a ring road waits for the walls to go). */
  open: number;
}

/** A plot: `x`, `y` is the middle of its front, `ux`, `uy` the way along it; it lies on `side`. */
export interface Lot {
  x: number;
  y: number;
  ux: number;
  uy: number;
  side: 1 | -1;
  front: number;
  depth: number;
  street: number;
  /** The point of its street nearest to it. */
  at: number;
  heart: number;
  /** The lower, the sooner it is built on. */
  cost: number;
  corners: Point[];
  mx: number;
  my: number;
  r: number;
  /** The years in which it may be built on. */
  open: number;
  until: number;
  /** What ended it, as an event; -1. */
  end: number;
  gone: boolean;
}

/** Something a town grows round: its first farms, and every quarter. */
export interface Heart {
  at: Point;
  year: number;
  event: number;
  /** The way its straight streets run. */
  dir: Point;
  habits: Habits;
  people: number;
  regular: number;
  ring: number;
  axis: number;
  block: number;
  side: number;
  depth: number;
  front: number;
  gap: number;
  /** Metres it reaches; Infinity for the place itself. */
  reach: number;
  base: number;
  /** The act that brought it, for a quarter. */
  act: (Act & { kind: "quarter" }) | null;
}

export type SiteKind =
  | "place"
  | "temple"
  | "castle"
  | "palace"
  | "monastery"
  | "shrine"
  | "tomb"
  | "lighthouse"
  | "standing-stones"
  | "school"
  | "statue"
  | "arena"
  | "observatory"
  | "dike"
  | "aqueduct"
  | "watermill"
  | "windmill"
  | "workshop"
  | "graves"
  | BurialGround;

/** How long and wide the workshops of a craft are, metres. */
const WORKSHOP_SIZES: Partial<Record<Good, readonly [number, number]>> = {
  arms: [27, 13],
  cloth: [36, 14],
  glass: [24, 16],
  silk: [34, 14],
  sugar: [28, 13],
  paper: [27, 11],
  porcelain: [38, 13],
};

/** Ground kept for something that is not a house. */
export interface Site {
  kind: SiteKind;
  polygon: Point[];
  at: Point;
  /** The way it faces, and its size along that and across. */
  dir: Point;
  long: number;
  wide: number;
  from: number;
  event: number;
  /** The landmark, epidemic or religion it is of, or for a workshop what it makes (`GOODS`); -1. */
  of: number;
  /** The first year it is no more, when that comes before the end of the place. */
  until?: number;
  /** Metres of arches that bring the water in, for an aqueduct. */
  arches?: number;
  /** For the place a market is held on: the event that granted it, and its year. */
  market: { year: number; event: number } | null;
}

export interface Ring {
  polygon: Point[];
  /** Where a road leaves by it. */
  gates: { at: Point; dir: Point; road: number }[];
  /** What it was built as, and what it became on the same line. */
  phases: { wall: "palisade" | "stone" | "bastion"; year: number; event: number }[];
  until: number;
  landmark: number;
  base: number;
}

interface Paving {
  street: Street | null;
  i: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  half: number;
}

interface Seed {
  x: number;
  y: number;
  dx: number;
  dy: number;
  from: number;
  at: number;
  far: number;
  family: 0 | 1;
  kind: StreetKind;
}

export interface TownInput {
  ground: Ground;
  roads: Road[];
  habits: Habits;
  people: number;
  founded: number;
  event: number;
  /** The most houses it ever has. */
  most: number;
  streams: StreamFactory;
  habitsOf(people: number): Habits;
  landmarkKind(id: number): string;
}

const alongness = (o: Paving, dx: number, dy: number): number => Math.abs(o.dx * dx + o.dy * dy);

/** The turn of `f` by quarters that comes nearest to a way. */
function turned(f: Point, vx: number, vy: number): Point {
  let best = -2;
  let out = f;
  for (const p of [f, [-f[1], f[0]], [-f[0], -f[1]], [f[1], -f[0]]] as Point[]) {
    const d = p[0] * vx + p[1] * vy;
    if (d > best) {
      best = d;
      out = p;
    }
  }
  return out;
}

/**
 * The streets and plots of a settlement, for all its years. Streets leave the roads and each other
 * and follow a field of directions, which the shore, the slope, walls and the manner of each quarter
 * bend; they keep a block's distance and join where they meet. Plots line them, each with a cost:
 * the cheapest are built on first.
 */
export class Town {
  readonly streets: Street[] = [];
  readonly lots: Lot[] = [];
  readonly hearts: Heart[] = [];
  readonly sites: Site[] = [];
  readonly rings: Ring[] = [];
  private paving: Buckets<Paving>;
  /** The plots that have not been given up, and the radius of the widest of them. */
  private plots: Buckets<Lot>;
  private widest = 0;
  /** How far apart the bulges and dents of its outline are, metres. */
  private readonly wave: number;
  private heap = new Queue();
  private seeds: Seed[] = [];
  private readonly rng: Prng;
  private readonly lotRng: Prng;
  private readonly siteRng: Prng;
  private readonly bend: Noise2D;
  /** How closely streets may follow each other; loosened when a town runs out of room. */
  private tight = 0.7;
  /** 1 for a village of farms, 0 for a town; and how crowded a large one is. */
  readonly rural: number;
  readonly crowd: number;

  constructor(private readonly o: TownInput) {
    this.paving = new Buckets(24, o.ground.half);
    this.wave = clamp(9 * Math.sqrt(o.most), 110, 800);
    this.plots = new Buckets(32, o.ground.half);
    this.rng = o.streams("streets");
    this.lotRng = o.streams("plots");
    this.siteRng = o.streams("sites");
    this.bend = createNoise2D(o.streams("bend"));
    this.rural = clamp(1 - (o.most - 90) / 420, 0, 1);
    this.crowd = Math.sqrt(clamp((o.most - 350) / 5000, 0, 1));
    this.found();
  }

  // --- What the place grows round

  private heart(
    at: Point,
    dir: Point,
    habits: Habits,
    people: number,
    more: Partial<Heart> = {},
  ): Heart {
    const { rural, crowd } = this;
    const heart: Heart = {
      at,
      dir,
      habits,
      people,
      year: this.o.founded,
      event: this.o.event,
      regular: habits.regular,
      ring: habits.ring,
      axis: habits.axis,
      block: habits.block * (1 - 0.25 * crowd),
      side: habits.side,
      depth: Math.max(13, (habits.depth * (1 + 0.35 * rural) + 5 * rural) * (1 - 0.42 * crowd)),
      front: Math.max(5.5, (habits.front * (1 + 0.55 * rural) + 5 * rural) * (1 - 0.36 * crowd)),
      gap: clamp(habits.gap * (1 - 0.85 * crowd) + 0.22 * rural, 0, 0.75),
      reach: Infinity,
      base: 0,
      act: null,
      ...more,
    };
    this.hearts.push(heart);
    return heart;
  }

  private heartAt(x: number, y: number): number {
    let quarter = -1;
    let near = 1;
    let main = 0;
    let best = Infinity;
    for (let i = 0; i < this.hearts.length; i++) {
      const h = this.hearts[i]!;
      const d = span(x - h.at[0], y - h.at[1]);
      if (h.reach < Infinity) {
        if (d / h.reach < near) {
          near = d / h.reach;
          quarter = i;
        }
      } else if (h.base + d < best) {
        best = h.base + d;
        main = i;
      }
    }
    return quarter >= 0 ? quarter : main;
  }

  /**
   * Metres from `h` as they count for those who build: a place spreads farther to one side than to
   * another, so that no edge of it is a circle.
   */
  private wayFrom(h: Heart, x: number, y: number): number {
    const [n1, , n3] = this.o.ground.noise;
    const wave = h.reach < Infinity ? h.reach * 1.1 : this.wave;
    const lean = 0.62 * n1(x / wave + 3, y / wave) + 0.24 * n3((3 * x) / wave, (3 * y) / wave + 5);
    return span(x - h.at[0], y - h.at[1]) * (1 + clamp(lean, -0.4, 0.6));
  }

  /** How much it takes to live there: the way to the middle, or beyond the walls to the next gate. */
  private costAt(x: number, y: number): number {
    const h = this.hearts[this.heartAt(x, y)]!;
    if (h.reach < Infinity) return h.base + this.wayFrom(h, x, y);
    const ring = this.rings.at(-1);
    if (ring !== undefined && !inside(ring.polygon, x, y)) {
      let gate = Infinity;
      for (const g of ring.gates) gate = Math.min(gate, span(x - g.at[0], y - g.at[1]));
      return ring.base + (gate === Infinity ? 200 : gate) * 0.9 + 30;
    }
    let best = Infinity;
    for (const o of this.hearts)
      if (o.reach === Infinity) best = Math.min(best, o.base + this.wayFrom(o, x, y));
    return best;
  }

  // --- The field of directions

  /** The way streets run at a point; a quarter turn of it is as good. */
  private lie(x: number, y: number): Point {
    const { ground } = this.o;
    const h = this.hearts[this.heartAt(x, y)]!;
    let a = 0;
    let b = 0;
    const add = (ux: number, uy: number, k: number): void => {
      const l = span(ux, uy);
      if (l < 1e-9) return;
      const c = ux / l;
      const s = uy / l;
      const c2 = c * c - s * s;
      const s2 = 2 * c * s;
      a += (c2 * c2 - s2 * s2) * k;
      b += 2 * c2 * s2 * k;
    };
    add(x - h.at[0], y - h.at[1], (0.15 + h.ring * 1.3) * (1 - h.regular * 0.7));
    add(h.dir[0], h.dir[1], 0.25 + h.regular * 1.7);
    const w = ground.water(x, y);
    if (w > -160) {
      const q = ground.toWater(x, y);
      add(q[0], q[1], 1.6 * (1 + w / 160));
    }
    const [sx, sy] = ground.slope(x, y);
    const steep = span(sx, sy);
    if (steep > 0.03) add(sx, sy, Math.min(2.2, steep * 14));
    for (const ring of this.rings) {
      for (let i = 0; i < ring.polygon.length; i++) {
        const p = ring.polygon[i]!;
        const q = ring.polygon[(i + 1) % ring.polygon.length]!;
        if (Math.abs(x - p[0]) > 260 || Math.abs(y - p[1]) > 260) continue;
        const d = toStretch(x, y, p, q);
        if (d < 70) add(q[0] - p[0], q[1] - p[1], 1.8 * (1 - d / 70));
      }
    }
    // Back from four times the angle to the angle itself.
    const half = (c: number, s: number): Point => {
      const u = Math.sqrt(Math.max(0, (1 + c) / 2));
      const v = Math.sqrt(Math.max(0, (1 - c) / 2));
      return [u, s < 0 ? -v : v];
    };
    const l = span(a, b) || 1;
    const two = half(a / l, b / l);
    const [c, s] = half(two[0], two[1]);
    const t = this.bend(x / 170, y / 170) * (1 - h.regular) * 1.1;
    const k = 1 / Math.sqrt(1 + t * t);
    return [(c - s * t) * k, (s + c * t) * k];
  }

  // --- Streets

  private live(o: Paving): boolean {
    return o.street === null || o.i <= o.street.last;
  }

  private pave(
    line: Point[],
    kind: StreetKind,
    family: 0 | 1,
    width: number,
    more: Partial<Street> = {},
    start = 0,
  ): Street {
    let far = start;
    const street: Street = {
      id: this.streets.length,
      kind,
      line,
      last: line.length - 1,
      width,
      family,
      from: -1,
      at: -1,
      to: -1,
      toAt: -1,
      far: line.map((p, i) => {
        if (i > 0) far += span(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]);
        return far;
      }),
      gaps: [[], []],
      sides: [1, -1],
      open: 0,
      ...more,
    };
    this.streets.push(street);
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const l = span(b[0] - a[0], b[1] - a[1]) || 1;
      const dx = (b[0] - a[0]) / l;
      const dy = (b[1] - a[1]) / l;
      this.paving.add(p[0], p[1], { street, i, x: p[0], y: p[1], dx, dy, half: width / 2 });
      // Plots in its way go.
      this.plots.each(p[0], p[1], 60, (lot) => {
        if (!lot.gone && this.within(lot, p[0], p[1], width / 2 - 0.4)) lot.gone = true;
      });
    });
    return street;
  }

  /** Whether a point lies in a plot, or within `m` metres of it. */
  private within(lot: Lot, x: number, y: number, m: number): boolean {
    const dx = x - lot.x;
    const dy = y - lot.y;
    const a = dx * lot.ux + dy * lot.uy;
    const b = (dy * lot.ux - dx * lot.uy) * lot.side;
    return Math.abs(a) < lot.front / 2 + m && b > -m && b < lot.depth + m;
  }

  /** Chooses where side streets may leave a street. */
  private branch(street: Street): void {
    const { rng, rural } = this;
    if (street.kind === "place") return;
    const skip = street.kind === "road" ? 0.04 + 0.2 * this.hearts[0]!.axis : 0.03;
    ([0, 1] as const).forEach((side) => {
      if (!street.sides.includes(side === 0 ? 1 : -1)) return;
      let left = -1;
      for (let i = 1; i < street.line.length; i++) {
        const p = street.line[i]!;
        const h = this.hearts[this.heartAt(p[0], p[1])]!;
        const every = street.family === 0 ? h.block : 2 * h.depth + 6;
        if (left < 0) left = every * rng.range(0.35, 0.95);
        left -= STEP;
        if (left > 0) continue;
        left = every * mix(rng.range(0.72, 1.35), 1, h.regular);
        if (!rng.chance(skip + 0.4 * rural * (0.3 + h.axis))) street.gaps[side].push(i);
      }
    });
  }

  /** Puts the ends and gaps no street has left yet among those to grow from. */
  private reseed(): void {
    this.heap = new Queue();
    this.seeds = [];
    const taken = new Set<string>();
    for (const t of this.streets)
      if (t.last > 0 && t.from >= 0) taken.add(`${t.from}/${t.at}/${this.sideOf(t)}`);
    for (const t of this.streets) this.sow(t, taken);
  }

  private sideOf(t: Street): number {
    const parent = this.streets[t.from]!;
    const [px, py] = parent.line[t.at]!;
    const a = parent.line[Math.max(0, t.at - 1)]!;
    const b = parent.line[Math.min(parent.line.length - 1, t.at + 1)]!;
    const q = t.line[Math.min(2, t.line.length - 1)]!;
    return (b[0] - a[0]) * (q[1] - py) - (b[1] - a[1]) * (q[0] - px) > 0 ? 0 : 1;
  }

  private sow(street: Street, taken: ReadonlySet<string> | null): void {
    const { line, last } = street;
    const push = (seed: Seed): void => {
      const h = this.hearts[this.heartAt(seed.x, seed.y)]!;
      this.seeds.push(seed);
      const more = seed.kind === "lane" ? 18 : 0;
      this.heap.push(
        this.costAt(seed.x, seed.y) * (1.1 - 0.5 * h.axis) +
          seed.far * (0.1 + 0.4 * h.axis) +
          this.rng.range(0, 40) +
          more,
        this.seeds.length - 1,
      );
    };
    ([0, 1] as const).forEach((side) => {
      for (const i of street.gaps[side]) {
        if (i > last || taken?.has(`${street.id}/${i}/${side}`) === true) continue;
        const p = line[i]!;
        const q = line[i - 1]!;
        const l = span(p[0] - q[0], p[1] - q[1]) || 1;
        const s = side === 0 ? 1 : -1;
        push({
          x: p[0],
          y: p[1],
          dx: (-(p[1] - q[1]) / l) * s,
          dy: ((p[0] - q[0]) / l) * s,
          from: street.id,
          at: i,
          far: street.far[i]!,
          family: street.family === 0 ? 1 : 0,
          kind: street.kind === "road" || street.kind === "ring" ? "street" : "lane",
        });
      }
    });
    // A street that simply ended goes on from there.
    if (street.to < 0 && street.from >= 0 && last > 1) {
      const p = line[last]!;
      const q = line[last - 1]!;
      const l = span(p[0] - q[0], p[1] - q[1]) || 1;
      push({
        x: p[0],
        y: p[1],
        dx: (p[0] - q[0]) / l,
        dy: (p[1] - q[1]) / l,
        from: street.id,
        at: last,
        far: street.far[last]!,
        family: street.family,
        kind: street.kind,
      });
    }
  }

  private closed(x: number, y: number): boolean {
    const { ground } = this.o;
    const edge = ground.half * 0.95;
    if (Math.abs(x) > edge || Math.abs(y) > edge || ground.barred(x, y)) return true;
    for (const s of this.sites) {
      if (span(x - s.at[0], y - s.at[1]) < s.long && inside(s.polygon, x, y)) return true;
    }
    return this.paving.some(x, y, 8, (o) => o.street === null && span(o.x - x, o.y - y) < 8);
  }

  /** Lets a street grow from a seed until it meets another or has nowhere to go. */
  private grow(seed: Seed): Street | null {
    const { ground } = this.o;
    const h = this.hearts[this.heartAt(seed.x + seed.dx * 20, seed.y + seed.dy * 20)]!;
    const apart = (seed.family === 0 ? 2 * h.depth + 6 : h.block) * this.tight;
    let { x, y } = seed;
    let vx = seed.dx;
    let vy = seed.dy;
    const own = (o: Paving): boolean =>
      o.street !== null && o.street.id === seed.from && Math.abs(o.i - seed.at) < 6;
    const beside = (px: number, py: number, dx: number, dy: number): boolean =>
      this.paving.some(
        px,
        py,
        apart,
        (o) =>
          this.live(o) &&
          !own(o) &&
          span(o.x - px, o.y - py) < apart &&
          alongness(o, dx, dy) > 0.78,
      );
    const f0 = turned(this.lie(x + vx * 14, y + vy * 14), vx, vy);
    if (beside(x + f0[0] * 24, y + f0[1] * 24, f0[0], f0[1])) return null;
    const line: Point[] = [[x, y]];
    const limit = h.side * this.rng.range(0.6, 1.5) * (seed.kind === "lane" ? 0.8 : 1.2);
    let to = -1;
    let toAt = -1;
    const meet = (px: number, py: number, r: number): Paving | null => {
      let hit: Paving | null = null;
      let near = r;
      this.paving.each(px, py, r, (o) => {
        if (o.street === null || !this.live(o) || own(o)) return;
        const d = span(o.x - px, o.y - py);
        if (d < near) {
          near = d;
          hit = o;
        }
      });
      return hit;
    };
    for (let gone = 0; ; gone += STEP) {
      const f = turned(this.lie(x, y), vx, vy);
      const nx = x + f[0] * STEP;
      const ny = y + f[1] * STEP;
      if (this.closed(nx, ny)) break;
      const [sx, sy] = ground.slope(nx, ny);
      if (Math.abs(sx * f[0] + sy * f[1]) > 0.32) break;
      vx = f[0];
      vy = f[1];
      const hit = meet(nx, ny, 10);
      if (hit !== null && line.length > 1) {
        line.push([hit.x, hit.y]);
        to = hit.street!.id;
        toAt = hit.i;
        break;
      }
      if (line.length > 3 && beside(nx, ny, vx, vy)) break;
      line.push([nx, ny]);
      x = nx;
      y = ny;
      if (gone > limit) break;
    }
    // One that stops short of the next street reaches it, unless blind lanes are the custom.
    if (to < 0 && line.length > 2 && !this.rng.chance(h.habits.alley)) {
      const ahead = meet(x + vx * 22, y + vy * 22, 26);
      if (ahead !== null) {
        const d = span(ahead.x - x, ahead.y - y);
        const forward = ((ahead.x - x) * vx + (ahead.y - y) * vy) / (d || 1);
        const steps = Math.max(1, Math.round(d / STEP));
        const way = Array.from({ length: steps }, (_, i): Point => {
          const t = (i + 1) / steps;
          return [x + (ahead.x - x) * t, y + (ahead.y - y) * t];
        });
        if (forward > 0.5 && !way.some((p) => this.closed(p[0], p[1]))) {
          line.push(...way);
          to = ahead.street!.id;
          toAt = ahead.i;
        }
      }
    }
    if (line.length < (to >= 0 ? 3 : 5)) return null;
    const width = seed.kind === "street" ? 5.2 : 3.8;
    return this.pave(
      line,
      seed.kind,
      seed.family,
      width,
      { from: seed.from, at: seed.at, to, toAt },
      seed.far,
    );
  }

  // --- Plots

  private cornersOf(p: Pick<Lot, "x" | "y" | "ux" | "uy" | "side">, f: number, d: number): Point[] {
    const at = (a: number, b: number): Point => [
      p.x + p.ux * a - p.uy * p.side * b,
      p.y + p.uy * a + p.ux * p.side * b,
    ];
    return [at(-f / 2, 0), at(f / 2, 0), at(f / 2, d), at(-f / 2, d)];
  }

  /** Whether a plot has room there. What says no most often, and is cheap to ask, comes first. */
  private fits(corners: Point[], street: number): boolean {
    const { ground } = this.o;
    const mx = (corners[0]![0] + corners[2]![0]) / 2;
    const my = (corners[0]![1] + corners[2]![1]) / 2;
    const points: Point[] = [...corners, [mx, my]];
    for (const [x, y] of points)
      if (Math.abs(x) > ground.half || Math.abs(y) > ground.half) return false;
    const r = span(corners[0]![0] - corners[2]![0], corners[0]![1] - corners[2]![1]) / 2;
    const taken = this.plots.some(
      mx,
      my,
      r + Math.min(60, this.widest),
      (o) => !o.gone && span(o.mx - mx, o.my - my) < r + o.r && overlap(corners, o.corners, 0.35),
    );
    if (taken) return false;
    const [ax, ay] = corners[0]!;
    const f = span(corners[1]![0] - ax, corners[1]![1] - ay);
    const d = span(corners[3]![0] - ax, corners[3]![1] - ay);
    const ux = (corners[1]![0] - ax) / f;
    const uy = (corners[1]![1] - ay) / f;
    const wx = (corners[3]![0] - ax) / d;
    const wy = (corners[3]![1] - ay) / d;
    const paved = this.paving.some(mx, my, r + 9, (o) => {
      if (!this.live(o) || o.street?.id === street) return false;
      const a = (o.x - ax) * ux + (o.y - ay) * uy;
      const b = (o.x - ax) * wx + (o.y - ay) * wy;
      const m = o.half - 0.3;
      return a > -m && a < f + m && b > -m && b < d + m;
    });
    if (paved) return false;
    for (const s of this.sites) {
      if (span(mx - s.at[0], my - s.at[1]) < r + s.long && overlap(corners, s.polygon, 0.3))
        return false;
    }
    const [sx, sy] = ground.slope(mx, my);
    if (span(sx, sy) > 0.45) return false;
    return points.every(([x, y]) => ground.water(x, y) <= -3);
  }

  /** Lays plots along both sides of a street wherever there is room for them. */
  private divide(street: Street): void {
    const { lotRng: rng, rural } = this;
    const { line, last } = street;
    const total = last * STEP;
    for (const side of street.sides) {
      const gaps = street.gaps[side === 1 ? 0 : 1];
      let along = street.kind === "road" || street.kind === "place" ? 0 : 2;
      let count = 0;
      for (let turn = 0; turn < 4000; turn++) {
        const [cx, cy] = line[Math.min(last, Math.floor(along / STEP))]!;
        const heart = this.heartAt(cx, cy);
        const h = this.hearts[heart]!;
        const front = h.front * rng.range(0.78, 1.3);
        const mid = along + front / 2;
        if (mid >= total) break;
        const gap = gaps.find((i) => i * STEP > along - 3 && i * STEP < along + front + 3);
        if (gap !== undefined && street.kind !== "place") {
          along = gap * STEP + 3.2;
          continue;
        }
        const i = Math.min(last - 1, Math.floor(mid / STEP));
        const t = mid / STEP - i;
        const a = line[i]!;
        const b = line[i + 1]!;
        const before = line[Math.max(0, i - 1)]!;
        const after = line[Math.min(last, i + 2)]!;
        const l = span(after[0] - before[0], after[1] - before[1]) || 1;
        const ux = (after[0] - before[0]) / l;
        const uy = (after[1] - before[1]) / l;
        const off = street.width / 2 + h.habits.setback * 0.3;
        const x = a[0] + (b[0] - a[0]) * t - uy * side * off;
        const y = a[1] + (b[1] - a[1]) * t + ux * side * off;
        const deep = h.depth * rng.range(0.82, 1.1);
        let corners: Point[] | null = null;
        let depth = 0;
        for (const k of [1, 0.8, 0.62, 0.48, 0.36]) {
          depth = Math.max(9, deep * k);
          const c = this.cornersOf({ x, y, ux, uy, side }, front, depth);
          if (this.fits(c, street.id)) {
            corners = c;
            break;
          }
          if (deep * k < 9) break;
        }
        if (corners === null) {
          along += front * 0.4;
          continue;
        }
        const mx = (corners[0]![0] + corners[2]![0]) / 2;
        const my = (corners[0]![1] + corners[2]![1]) / 2;
        // Every second and third plot waits: the edge of a place is loose, its middle fills up later.
        const wait = [0, 1, 0.5][count++ % 3]! * mix(26, 46, rural);
        const lot: Lot = {
          x,
          y,
          ux,
          uy,
          side,
          front,
          depth,
          street: street.id,
          at: Math.round(mid / STEP),
          heart,
          cost:
            this.costAt(mx, my) * (1.1 - 0.5 * h.axis) * (street.kind === "road" ? 0.84 : 1) +
            street.far[i]! * (0.1 + 0.4 * h.axis) +
            rng.range(0, 34) +
            wait +
            (street.kind === "lane" ? 10 : 0),
          corners,
          mx,
          my,
          r: span(corners[0]![0] - corners[2]![0], corners[0]![1] - corners[2]![1]) / 2,
          open: Math.max(street.open, h.reach < Infinity ? h.year : 0),
          until: Infinity,
          end: -1,
          gone: false,
        };
        this.lots.push(lot);
        this.plots.add(mx, my, lot);
        this.widest = Math.max(this.widest, lot.r);
        const apart = h.habits.scatter * rural * rng.range(0, 3.2) * front;
        along += front + 0.2 + apart;
      }
    }
  }

  /** How many plots are free to build on that cost less than `bound`. */
  private free(bound: number): number {
    let n = 0;
    for (const l of this.lots) if (!l.gone && l.until === Infinity && l.cost < bound) n++;
    return n;
  }

  /**
   * Grows streets and plots until there is room for so many houses. What costs least comes first,
   * and only plots about as near as a place of that size reaches count: roads run on to the edge of
   * the plan, but a town fills up its middle before it follows them.
   */
  growTo(houses: number): void {
    const want = houses * 1.1 + 4;
    const h = this.hearts[0]!;
    const plot = h.front * (h.depth + 5) * 1.3;
    let bound = this.farthest + 1.3 * Math.sqrt((want * plot) / 3.14) + 40;
    let room = this.free(bound);
    while (room < want) {
      if (this.heap.size === 0 || this.heap.first > bound) {
        if (bound < this.o.ground.half * 6) bound *= 1.1;
        else {
          // Out of room: streets may come closer to each other, and leave the old ones elsewhere.
          if (this.tight < 0.34) return;
          this.tight *= 0.8;
          bound /= 2;
          for (const t of this.streets) if (t.last > 2) this.branch(t);
          this.reseed();
        }
        room = this.free(bound);
        continue;
      }
      const seed = this.seeds[this.heap.pop()]!;
      if (seed.at > this.streets[seed.from]!.last) continue;
      const street = this.grow(seed);
      if (street === null) continue;
      const before = this.lots.length;
      this.branch(street);
      this.divide(street);
      this.sow(street, null);
      for (let i = before; i < this.lots.length; i++) if (this.lots[i]!.cost < bound) room++;
      if (room >= want) room = this.free(bound);
    }
  }

  /** What it costs to live just outside the last walls: the cost of a compact place begins there anew. */
  private get farthest(): number {
    return (this.rings.at(-1)?.base ?? 0) * 0.6;
  }

  /** The plots that hold the first so many houses. */
  first(houses: number): Lot[] {
    return this.lots
      .filter((l) => !l.gone && l.until === Infinity)
      .sort((a, b) => a.cost - b.cost)
      .slice(0, houses);
  }

  /** Gives up every street and plot that so many houses have no use for yet, to grow anew from there. */
  private prune(used: readonly Lot[]): void {
    const keep = new Set(used);
    for (const l of this.lots) if (!keep.has(l) && l.until === Infinity) l.gone = true;
    // Nobody asks for the plots that are gone, and a town that is laid out often leaves many.
    this.plots = new Buckets(32, this.o.ground.half);
    this.widest = 0;
    for (const l of this.lots) {
      if (l.gone) continue;
      this.plots.add(l.mx, l.my, l);
      this.widest = Math.max(this.widest, l.r);
    }
    const need = this.streets.map((t) =>
      t.kind === "road" || t.kind === "place" || t.kind === "ring" ? t.line.length - 1 : 0,
    );
    for (const l of used) need[l.street] = Math.max(need[l.street]!, l.at + 1);
    // From the youngest to the oldest: a street in use needs the one it leaves, up to there.
    for (let i = this.streets.length - 1; i >= 0; i--) {
      const t = this.streets[i]!;
      if (t.last <= 0) continue;
      if (need[i]! > 0 && t.from >= 0) need[t.from] = Math.max(need[t.from]!, t.at);
    }
    for (const t of this.streets) {
      if (t.last <= 0 || need[t.id]! >= t.last - 5) continue;
      t.last = Math.min(t.last, need[t.id]!);
      t.to = -1;
      t.toAt = -1;
    }
    this.tight = Math.max(this.tight, 0.55);
  }

  /** Lays plots and side streets again where something was given up. */
  private regrow(): void {
    this.reseed();
    for (const t of this.streets) if (t.last > 0) this.divide(t);
  }

  // --- The founding

  private found(): void {
    const { ground, roads, habits, people, most, event, founded } = this.o;
    const rng = this.siteRng;
    const { core } = ground;
    const main = roads[0]?.line;
    const ahead = main?.[Math.min(main.length - 1, 14)];
    const water = ground.toWater(core[0], core[1]);
    const any: Point = [rng.range(-1, 1), rng.range(-1, 1)];
    const way: Point =
      ahead !== undefined
        ? [ahead[0] - core[0], ahead[1] - core[1]]
        : span(water[0], water[1]) > 0.3
          ? [-water[1], water[0]]
          : any;
    const l = span(way[0], way[1]) || 1;
    const dir: Point = [way[0] / l, way[1] / l];
    this.heart(core, dir, habits, people);
    // A village often began as a few farms apart.
    const farms = most < 330 ? rng.int(0, 3) : rng.int(0, 1);
    for (let i = 0; i < farms; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const [x, y] = this.around(core, 70, 230);
        if (this.wet(x, y, 20) || this.hearts.some((h) => span(h.at[0] - x, h.at[1] - y) < 70))
          continue;
        this.heart([x, y], dir, habits, people, { base: rng.range(0, 45) });
        break;
      }
    }
    // The open place in the middle: a green, a market, or a mere crossing.
    if (habits.open > 0) {
      const size = habits.open * (0.6 + Math.min(1.5, most / 1100));
      this.place(core, dir, size * Math.sqrt(habits.openLong), size / Math.sqrt(habits.openLong), {
        from: founded,
        event,
      });
    }
    for (const r of roads) {
      const line = paced(r.line, STEP, ground.half * 1.35);
      let k = 0;
      const met = (p: Point): Paving | null => {
        let hit: Paving | null = null;
        this.paving.some(p[0], p[1], 9, (o) => {
          if (span(o.x - p[0], o.y - p[1]) >= 9 || o.street === null) return false;
          hit = o;
          return true;
        });
        return hit;
      };
      let last: Paving | null = null;
      const place = this.sites.find((s) => s.kind === "place");
      while (k < line.length - 1) {
        const hit = met(line[k]!);
        if (hit === null && !(place !== undefined && inside(place.polygon, ...line[k]!))) break;
        if (hit !== null) last = hit;
        k++;
      }
      const own = line.slice(Math.max(0, k - 1));
      const on: Paving | null = last;
      if (own.length > 3)
        this.pave(
          own,
          "road",
          0,
          7.5,
          on === null ? {} : { from: (on as Paving).street!.id, at: (on as Paving).i },
          Math.max(0, k - 1) * STEP,
        );
    }
    if (!this.streets.some((t) => t.kind === "road")) {
      // Nobody lives near by: a street of its own, across the middle.
      const f = this.lie(core[0], core[1]);
      const line: Point[] = [];
      for (let i = -14; i <= 14; i++) {
        const p: Point = [core[0] + f[0] * i * STEP, core[1] + f[1] * i * STEP];
        if (!ground.barred(p[0], p[1])) line.push(p);
      }
      if (line.length > 3) this.pave(line, "road", 0, 6);
    }
    for (const h of this.hearts.slice(1)) this.yard(h, 5);
    for (const t of [...this.streets]) this.branch(t);
    for (const t of [...this.streets]) this.divide(t);
    this.reseed();
  }

  /** A place about `from`, at a distance between `near` and `far`. */
  private around(from: Point, near: number, far: number): Point {
    const rng = this.siteRng;
    const u = rng.range(-1, 1);
    const v = rng.range(-1, 1);
    const l = span(u, v) || 1;
    const r = rng.range(near, far);
    return [from[0] + (u / l) * r, from[1] + (v / l) * r];
  }

  private wet(x: number, y: number, margin: number): boolean {
    const { ground } = this.o;
    const [sx, sy] = ground.slope(x, y);
    return (
      Math.abs(x) > ground.half * 0.86 ||
      Math.abs(y) > ground.half * 0.86 ||
      ground.water(x, y) > -margin ||
      span(sx, sy) > 0.3
    );
  }

  /** The first street of a farm or a quarter, and a way from it to the nearest street there is. */
  private yard(h: Heart, reach: number): void {
    const { ground } = this.o;
    const [cx, cy] = h.at;
    let near: Paving | null = null;
    let best = Infinity;
    this.paving.each(cx, cy, 900, (o) => {
      const d = span(o.x - cx, o.y - cy);
      if (o.street !== null && this.live(o) && d < best) {
        best = d;
        near = o;
      }
    });
    const f = this.lie(cx, cy);
    const line: Point[] = [];
    for (let i = -reach; i <= reach; i++) {
      const p: Point = [cx + f[0] * i * STEP, cy + f[1] * i * STEP];
      if (!this.closed(p[0], p[1])) line.push(p);
    }
    const start = h.base * 0.5;
    if (line.length > 4 && best > 14) this.pave(line, "street", 0, 5.2, {}, start);
    const to = near as Paving | null;
    if (to === null || best < 26 || best > 700) return;
    // Over a river it takes a bridge, across the sea there is no way.
    const steps = Math.ceil(best / STEP);
    const way: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p: Point = [to.x + (cx - to.x) * t, to.y + (cy - to.y) * t];
      if (ground.inSea(p[0], p[1])) return;
      way.push(p);
    }
    const over = straightOver(way, ground, []);
    this.pave(over, "street", 1, 5.2, { from: to.street!.id, at: to.i }, start);
  }

  /** Keeps an open place free, with a street round it that is built on along its outer side. */
  private place(
    at: Point,
    dir: Point,
    long: number,
    wide: number,
    more: Pick<Site, "from" | "event"> & { market?: Site["market"] },
  ): Site {
    const h = this.hearts[this.heartAt(at[0], at[1])]!;
    const { openRound } = h.habits;
    const polygon: Point[] = [];
    const corners: Point[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const skew = this.siteRng.range(-0.35, 0.35) * (1 - h.regular);
    const taper = this.siteRng.range(-0.55, 0.55) * (1 - h.regular);
    for (let i = 0; i < 32; i++) {
      const e = Math.floor(i / 8);
      const t = (i % 8) / 8;
      let u = mix(corners[e]![0], corners[(e + 1) % 4]![0], t);
      let v = mix(corners[e]![1], corners[(e + 1) % 4]![1], t);
      if (openRound > 0.5) {
        const l = span(u, v);
        u /= l;
        v /= l;
      } else {
        v *= 1 + taper * u * 0.6;
        u += skew * v;
      }
      // It stops short of the water.
      const x = dir[0] * u * long - dir[1] * v * wide;
      const y = dir[1] * u * long + dir[0] * v * wide;
      let k = 1;
      while (k > 0.2 && this.o.ground.water(at[0] + x * k, at[1] + y * k) > -10) k -= 0.05;
      polygon.push([at[0] + x * k, at[1] + y * k]);
    }
    const site: Site = {
      kind: "place",
      polygon,
      at,
      dir,
      long: Math.max(long, wide) * 1.5,
      wide,
      of: -1,
      market: null,
      ...more,
    };
    this.sites.push(site);
    const round = paced([...polygon, polygon[0]!], STEP);
    if (round.length > 4) this.pave(round, "place", 0, 5, { sides: [-1] }, 0);
    return site;
  }

  // --- What happens to it

  /** Takes in what an act of a year asks of streets and plots; `houses` is what stood at most by then. */
  take(act: Act, houses: number): void {
    if (act.kind === "damage" || act.kind === "temple") return;
    this.growTo(houses);
    const used = this.first(houses);
    if (act.kind === "quarter") this.quarter(act, used, houses);
    else if (act.kind === "walls") this.walls(act, used);
    else if (act.kind === "market") this.market(act, used, houses);
    else this.build(act, used);
  }

  /** How far the houses reach from the middle: all but the farthest twentieth. */
  private reachOf(used: readonly Lot[]): number {
    const [cx, cy] = this.o.ground.core;
    const d = used.map((l) => span(l.mx - cx, l.my - cy)).sort((a, b) => a - b);
    return d[Math.floor(d.length * 0.95)] ?? 40;
  }

  private quarter(act: Act & { kind: "quarter" }, used: readonly Lot[], houses: number): void {
    const { ground, roads } = this.o;
    const rng = this.siteRng;
    const habits = act.people >= 0 ? this.o.habitsOf(act.people) : this.hearts[0]!.habits;
    const people = act.people >= 0 ? act.people : this.hearts[0]!.people;
    const size = clamp(Math.round(houses * 0.14), 7, 320);
    const kind = act.quarter;
    const grand = kind === "court" ? 1.6 : kind === "craft" ? 0.78 : 1;
    const draft = this.heart([0, 0], [1, 0], habits, people);
    this.hearts.pop();
    draft.front *= grand;
    draft.depth *= grand > 1 ? 1.3 : grand;
    const reach = Math.sqrt((size * draft.front * (draft.depth + 5) * 1.7) / 3.14) * 1.2 + 18;
    const R = this.reachOf(used);
    const from = kind !== "craft" && act.of >= 0 ? roads.find((r) => r.to === act.of) : undefined;
    let best: Point | null = null;
    let top = -Infinity;
    for (let i = 0; i < 90; i++) {
      const [x, y] = this.around(ground.core, R * 0.45, R * 1.3 + reach);
      if (this.wet(x, y, 16)) continue;
      let inWay = 0;
      let near = Infinity;
      for (const l of used) {
        const d = span(l.mx - x, l.my - y);
        if (d < near) near = d;
        if (d < reach * 0.75) inWay++;
      }
      if (inWay > size * 0.35 + 2) continue;
      let score = rng.range(0, 1.2) - inWay * 0.25 - Math.max(0, near - reach) / 25;
      const w = -ground.water(x, y);
      const d = span(x - ground.core[0], y - ground.core[1]) || 1;
      if (kind === "harbour") score += w < 320 ? 4 - Math.abs(w - reach * 0.7) / 30 : -4;
      else if (kind === "crossing") score += this.beyondRiver(x, y) ? 4 : 0;
      else if (kind === "craft") score += w < 90 ? 1.5 : 0;
      else if (kind === "court") score += ground.height(x, y) / 14;
      if (from !== undefined)
        score +=
          (2.4 * ((x - ground.core[0]) * from.way[0] + (y - ground.core[1]) * from.way[1])) / d;
      if (
        kind !== "harbour" &&
        this.paving.some(x, y, 40, (o) => o.street?.kind === "road" && span(o.x - x, o.y - y) < 40)
      )
        score += 1.2;
      for (const h of this.hearts.slice(1))
        if (h.act !== null && span(h.at[0] - x, h.at[1] - y) < h.reach + reach * 0.7) score -= 3;
      if (score > top) {
        top = score;
        best = [x, y];
      }
    }
    if (best === null) return;
    this.prune(used);
    const w = ground.toWater(best[0], best[1]);
    const main = this.hearts[0]!.dir;
    const u: Point = [rng.range(-1, 1), rng.range(-1, 1)];
    const own = span(u[0], u[1]) || 1;
    const dir: Point =
      kind === "harbour" && span(w[0], w[1]) > 0.3
        ? [w[0], w[1]]
        : rng.chance(0.4)
          ? main
          : [u[0] / own, u[1] / own];
    const far = used.at(-1)?.cost ?? 0;
    const h = this.heart(best, dir, habits, people, {
      year: act.year,
      event: act.event,
      act,
      reach,
      base: far * 0.4,
      front: draft.front,
      depth: draft.depth,
      regular: clamp(
        kind === "court" ? 0.7 + habits.regular * 0.3 : habits.regular + rng.range(-0.25, 0.6),
        0,
        1,
      ),
      ring: habits.ring * 0.4,
      axis: 0.25,
    });
    const lines = this.streets.length;
    this.yard(h, Math.max(4, Math.round((reach * 0.7) / STEP)));
    for (const t of this.streets.slice(lines)) this.branch(t);
    this.regrow();
  }

  /** Whether a river too wide to step over lies between a point and the middle. */
  private beyondRiver(x: number, y: number): boolean {
    const { ground } = this.o;
    const [cx, cy] = ground.core;
    for (let i = 1; i < 24; i++) {
      const t = i / 24;
      const px = cx + (x - cx) * t;
      const py = cy + (y - cy) * t;
      if (ground.barred(px, py) && !ground.inSea(px, py)) return true;
    }
    return false;
  }

  private walls(act: Act & { kind: "walls" }, used: readonly Lot[]): void {
    const last = this.rings.at(-1);
    const phase = { wall: act.wall, year: act.year, event: act.event };
    if (last !== undefined && !act.wider) {
      last.phases.push(phase);
      return;
    }
    const polygon = this.round(used, act.wall === "palisade" ? 9 : 14);
    if (polygon === null) return;
    if (last !== undefined) last.until = act.year + 12;
    this.prune(used);
    // Roads leave by gates; everything else ends at the walls.
    const ring: Ring = {
      polygon,
      gates: [],
      phases: [phase],
      until: Infinity,
      landmark: act.landmark,
      base: used.at(-1)?.cost ?? 0,
    };
    for (const t of this.streets) {
      let was = t.last >= 0 && inside(polygon, ...t.line[0]!);
      for (let i = 1; i <= t.last; i++) {
        const is = inside(polygon, ...t.line[i]!);
        if (is === was) continue;
        if (t.kind === "road") {
          const p = t.line[i]!;
          const q = t.line[i - 1]!;
          const l = span(p[0] - q[0], p[1] - q[1]) || 1;
          const s = was ? 1 : -1;
          const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          if (ring.gates.every((g) => span(g.at[0] - at[0], g.at[1] - at[1]) > 40))
            ring.gates.push({
              at,
              dir: [((p[0] - q[0]) / l) * s, ((p[1] - q[1]) / l) * s],
              road: t.id,
            });
          was = is;
        } else {
          t.last = Math.max(0, i - 2);
          t.to = -1;
          break;
        }
      }
    }
    this.rings.push(ring);
    const thick = act.wall === "palisade" ? 5 : 9;
    for (let i = 0; i < polygon.length; i++) {
      for (const p of paced([polygon[i]!, polygon[(i + 1) % polygon.length]!], 6)) {
        if (ring.gates.some((g) => span(g.at[0] - p[0], g.at[1] - p[1]) < 9)) continue;
        this.paving.add(p[0], p[1], {
          street: null,
          i: 0,
          x: p[0],
          y: p[1],
          dx: 0,
          dy: 0,
          half: thick,
        });
        this.plots.each(p[0], p[1], 60, (lot) => {
          if (lot.gone || lot.until < Infinity || !this.within(lot, p[0], p[1], thick - 2)) return;
          lot.until = act.year;
          lot.end = act.event;
        });
      }
    }
    // Where the last walls stood a street runs now, and is built on.
    if (last !== undefined) {
      const line = paced([...last.polygon, last.polygon[0]!], STEP).filter(
        (p) => !this.o.ground.barred(p[0], p[1]),
      );
      if (line.length > 6) {
        const old = new Buckets<Paving>(24, this.o.ground.half);
        for (const t of this.streets)
          t.line.forEach((p, i) => {
            const a = t.line[Math.max(0, i - 1)]!;
            const b = t.line[Math.min(t.line.length - 1, i + 1)]!;
            const l = span(b[0] - a[0], b[1] - a[1]) || 1;
            old.add(p[0], p[1], {
              street: t,
              i,
              x: p[0],
              y: p[1],
              dx: (b[0] - a[0]) / l,
              dy: (b[1] - a[1]) / l,
              half: t.width / 2,
            });
          });
        this.paving = old;
        for (let i = 0; i < polygon.length; i++)
          for (const p of paced([polygon[i]!, polygon[(i + 1) % polygon.length]!], 6))
            if (!ring.gates.some((g) => span(g.at[0] - p[0], g.at[1] - p[1]) < 9))
              this.paving.add(p[0], p[1], {
                street: null,
                i: 0,
                x: p[0],
                y: p[1],
                dx: 0,
                dy: 0,
                half: thick,
              });
        const street = this.pave(line, "ring", 0, 9, { open: act.year + 14 }, ring.base * 0.6);
        this.branch(street);
      }
    }
    this.regrow();
  }

  /** A line round so many houses, `margin` metres off, along the shore where there is water; null for too few. */
  private round(used: readonly Lot[], margin: number): Point[] | null {
    // Those that live farthest out along the roads stay outside.
    const near = used.slice(0, Math.ceil(used.length * 0.9));
    if (near.length < 12) return null;
    const { ground } = this.o;
    const N = 72;
    let cx = 0;
    let cy = 0;
    for (const l of near) {
      cx += l.mx / near.length;
      cy += l.my / near.length;
    }
    if (ground.water(cx, cy) > -10) [cx, cy] = ground.core;
    const ways: Point[] = [];
    let u: Point = [1, 0];
    for (let i = 0; i < N; i++) {
      ways.push(u);
      // A turn by 5 degrees.
      u = [
        u[0] * 0.9961946980917455 - u[1] * 0.08715574274765817,
        u[1] * 0.9961946980917455 + u[0] * 0.08715574274765817,
      ];
    }
    const r = new Float64Array(N).fill(28);
    // Its open places lie within, and the temple.
    const far = this.reachOf(near);
    const open = this.sites.filter(
      (s) =>
        (s.kind === "place" || s.kind === "temple") &&
        span(s.at[0] - ground.core[0], s.at[1] - ground.core[1]) < far,
    );
    for (const corners of [...near.map((l) => l.corners), ...open.map((s) => s.polygon)]) {
      for (const [x, y] of corners) {
        const d = span(x - cx, y - cy);
        for (let i = 0; i < N; i++) {
          const w = ways[i]!;
          if (((x - cx) * w[0] + (y - cy) * w[1]) / d > 0.9945) r[i] = Math.max(r[i]!, d + margin);
        }
      }
    }
    const lived = r.slice();
    // No deep dents: a wall runs straight past them.
    const at = (i: number): number => r[(i + N) % N]!;
    for (let round = 0; round < 4; round++) {
      const next = r.slice();
      for (let i = 0; i < N; i++) {
        for (const k of [1, 2, 4, 7]) {
          const a = at(i - k);
          const b = at(i + k);
          const c = ways[k]![0];
          next[i] = Math.max(next[i]!, ((2 * a * b * c) / (a + b)) * 0.97);
        }
      }
      r.set(next);
    }
    const out: Point[] = [];
    const size = r.reduce((s, v) => s + v / N, 0);
    const every = size > 500 ? 3 : size > 200 ? 4 : 6;
    for (let i = 0; i < N; i += every) {
      const w = ways[i]!;
      let d = 0;
      let beyond = 0;
      for (let k = 0; k < every; k++) {
        d = Math.max(d, at(i + k) * 0.55 + at(i) * 0.45);
        beyond = Math.max(beyond, lived[(i + k) % N]! - margin);
      }
      // Back from the water, unless there are houses beyond it.
      for (let t = Math.max(30, beyond > 40 ? beyond : 0); t < d; t += 8) {
        if (ground.inSea(cx + w[0] * t, cy + w[1] * t)) {
          d = t - 8;
          break;
        }
      }
      while (d > 40 && ground.water(cx + w[0] * d, cy + w[1] * d) > -7) d -= 5;
      out.push([cx + w[0] * d, cy + w[1] * d]);
    }
    return this.skirted(out, cx, cy);
  }

  /** A line of walls round a middle, with a bend where it would run through a building or a square. */
  private skirted(line: Point[], cx: number, cy: number): Point[] {
    const sites = this.sites.map((s) => ({ ...s, polygon: hull(s.polygon) }));
    for (let tries = 0; tries < 3; tries++) {
      const hit = sites.filter((s) => meets(line, s.polygon, 3));
      if (hit.length === 0) break;
      for (const s of hit) {
        const outline = grown(s.polygon, 5);
        const round = inside(outline, cx, cy);
        const l = span(s.at[0] - cx, s.at[1] - cy) || 1;
        const [ux, uy] = round ? [1, 0] : [(s.at[0] - cx) / l, (s.at[1] - cy) / l];
        // Grows with the angle from the way to the site.
        const turn = ([x, y]: Point): number => {
          const a = (x - cx) * ux + (y - cy) * uy;
          const b = (y - cy) * ux - (x - cx) * uy;
          const k = b / (Math.abs(a) + Math.abs(b) || 1);
          return a >= 0 ? k : b >= 0 ? 2 - k : -2 - k;
        };
        const corners = [...outline].sort((p, q) => turn(p) - turn(q));
        const first = corners[0]!;
        const last = corners.at(-1)!;
        const beyond = (p: Point): number =>
          (last[1] - first[1]) * (p[0] - first[0]) - (last[0] - first[0]) * (p[1] - first[1]);
        const far = corners.filter((p) => p === first || p === last || beyond(p) > 0);
        const near = corners.filter((p) => p === first || p === last || beyond(p) < 0);
        // It takes in what belongs to the town, and otherwise passes on the drier side.
        const wet = (side: Point[]): number =>
          side.filter((p) => this.o.ground.water(p[0], p[1]) > 0).length;
        const out =
          round ||
          s.kind === "place" ||
          s.kind === "temple" ||
          s.kind === "palace" ||
          (wet(far) === wet(near) ? inside(line, s.at[0], s.at[1]) : wet(far) < wet(near));
        const side = round ? outline : out ? far : near;
        const fan: Point[] = round ? outline : [[cx, cy], ...side];
        line = [
          ...line.filter(
            (p) =>
              (!round && (turn(p) < turn(first) || turn(p) > turn(last))) ||
              inside(fan, p[0], p[1]) !== out,
          ),
          ...side.filter((p) => inside(line, p[0], p[1]) !== out),
        ].sort((p, q) => turn(p) - turn(q));
      }
    }
    return line;
  }

  private market(act: Act & { kind: "market" }, used: readonly Lot[], houses: number): void {
    const { ground } = this.o;
    const middle = this.sites.find((s) => s.kind === "place");
    const grant = { year: act.year, event: act.event };
    const size = 20 + 16 * Math.min(2.4, houses / 500);
    // A village green serves; a town that has none, or a narrow one, gets a market at its edge.
    if (middle !== undefined && (houses < 260 || middle.wide >= size * 0.7)) {
      middle.market = grant;
      return;
    }
    const R = this.reachOf(used);
    let best: { at: Point; dir: Point } | null = null;
    let top = -Infinity;
    for (const t of this.streets) {
      if (t.kind !== "road") continue;
      for (let i = 4; i < t.last - 2; i += 3) {
        const [x, y] = t.line[i]!;
        const d = span(x - ground.core[0], y - ground.core[1]);
        if (d < R * 0.35 || d > R * 1.25 || this.wet(x, y, size)) continue;
        const inWay = used.filter((l) => span(l.mx - x, l.my - y) < size * 1.3).length;
        const near = this.sites.some((s) => span(s.at[0] - x, s.at[1] - y) < s.long + size * 1.6);
        const score =
          -inWay / Math.sqrt(houses) -
          Math.abs(d - R * 0.85) / R +
          (near ? -9 : 0) +
          this.siteRng.range(0, 0.8);
        if (score <= top) continue;
        const a = t.line[i - 1]!;
        const b = t.line[i + 1]!;
        const l = span(b[0] - a[0], b[1] - a[1]) || 1;
        top = score;
        best = { at: [x, y], dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
      }
    }
    if (best === null) return;
    this.prune(used);
    const long = size * this.siteRng.range(1.1, 1.9);
    const site = this.place(best.at, best.dir, long, size * 0.72, {
      ...grant,
      from: act.year,
      market: grant,
    });
    this.clear(site, act.year, act.event);
    this.regrow();
  }

  /** Pulls down what stands on a site from a year on. */
  private clear(site: Site, year: number, event: number): void {
    this.plots.each(site.at[0], site.at[1], site.long + 60, (lot) => {
      if (lot.gone || lot.until < Infinity || !overlap(lot.corners, site.polygon, 0.3)) return;
      lot.until = year;
      lot.end = event;
    });
  }

  /** The best of some spots for a building of a size; null when there is none. */
  private spot(
    long: number,
    wide: number,
    near: number,
    far: number,
    used: readonly Lot[],
    score: (x: number, y: number) => number,
  ): { at: Point; dir: Point; polygon: Point[] } | null {
    const { ground } = this.o;
    let best: { at: Point; dir: Point; polygon: Point[] } | null = null;
    let top = -Infinity;
    for (let i = 0; i < 70; i++) {
      const at = this.around(ground.core, near, far);
      const [x, y] = at;
      if (this.wet(x, y, wide * 0.5)) continue;
      const f = this.lie(x, y);
      const dir: Point = this.siteRng.chance(0.5) ? f : [-f[1], f[0]];
      const polygon = this.box(at, dir, long, wide);
      if (polygon.some((p) => ground.water(p[0], p[1]) > -2) || this.walled(polygon)) continue;
      if (this.taken(polygon)) continue;
      const r = span(long, wide) / 2;
      let cut = 0;
      this.paving.each(x, y, r + 6, (o) => {
        if (this.live(o) && inside(polygon, o.x, o.y))
          cut += o.street === null || o.street.kind === "road" ? 9 : 1;
      });
      if (cut >= 9) continue;
      let houses = 0;
      for (const l of used)
        if (span(l.mx - x, l.my - y) < r + l.r && overlap(l.corners, polygon, 0.3)) houses++;
      const s = score(x, y) - cut * 0.35 - houses * 0.12 + this.siteRng.range(0, 0.6);
      if (s > top) {
        top = s;
        best = { at, dir, polygon };
      }
    }
    return best;
  }

  /** Room for something small on an open place of the town, to one side of its middle if it can be. */
  private onSquare(size: number): { at: Point; dir: Point; polygon: Point[] } | null {
    const built = this.sites.filter((s) => s.kind !== "place");
    for (const { kind, at, dir, long, polygon: square } of this.sites) {
      if (kind !== "place") continue;
      for (const k of [0.3, -0.3, 0]) {
        const spot: Point = [at[0] + dir[0] * k * long, at[1] + dir[1] * k * long];
        const polygon = this.box(spot, dir, size, size);
        if (!polygon.every((p) => inside(square, p[0], p[1]))) continue;
        if (!built.some((s) => overlap(polygon, s.polygon, 0))) return { at: spot, dir, polygon };
      }
    }
    return null;
  }

  /** Whether something else than houses stands on a place, or did. */
  private taken(polygon: readonly Point[]): boolean {
    return this.sites.some((s) => overlap(polygon, s.polygon, 0));
  }

  /** Whether the walls run through a place. */
  private walled(polygon: readonly Point[]): boolean {
    const ring = this.rings.at(-1);
    return ring !== undefined && meets(ring.polygon, polygon, 3);
  }

  private box(at: Point, dir: Point, long: number, wide: number): Point[] {
    const p = (a: number, b: number): Point => [
      at[0] + (dir[0] * a * long - dir[1] * b * wide) / 2,
      at[1] + (dir[1] * a * long + dir[0] * b * wide) / 2,
    ];
    return [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
  }

  /** Keeps the ground for a building, a mill or a burial ground. */
  private build(
    act: Exclude<Act, { kind: "damage" | "temple" | "walls" | "quarter" | "market" }>,
    used: readonly Lot[],
  ): void {
    const { ground } = this.o;
    const R = this.reachOf(used);
    const [cx, cy] = ground.core;
    const high = (x: number, y: number): number => ground.height(x, y) / 16;
    const by = (x: number, y: number): number => -span(x - cx, y - cy) / (R + 60);
    const add = (
      kind: SiteKind,
      long: number,
      wide: number,
      spot: { at: Point; dir: Point; polygon: Point[] } | null,
      of: number,
    ): void => {
      if (spot === null) return;
      const site: Site = {
        kind,
        ...spot,
        long: span(long, wide) / 2 + 2,
        wide,
        from: act.year,
        event: act.event,
        of,
        market: null,
      };
      if ("until" in act) site.until = act.until;
      this.sites.push(site);
      this.clear(site, act.year, act.event);
    };
    /** A place on the bank of a river, with a wheel in the water. */
    const bank = (
      long: number,
      wide: number,
    ): { at: Point; dir: Point; polygon: Point[] } | null => {
      let best: { at: Point; dir: Point; polygon: Point[] } | null = null;
      let top = -Infinity;
      for (const r of ground.rivers) {
        for (let i = 2; i + 2 < r.line.length; i++) {
          const [px, py] = r.line[i]!;
          const d = span(px - cx, py - cy);
          if (d < 50 || d > R * 1.2 + 260) continue;
          const a = r.line[i - 1]!;
          const b = r.line[i + 1]!;
          const l = span(b[0] - a[0], b[1] - a[1]) || 1;
          const s = (cx - px) * -(b[1] - a[1]) + (cy - py) * (b[0] - a[0]) > 0 ? 1 : -1;
          const off = widthAt(r, i) / 2 + wide / 2 + 0.5;
          const at: Point = [
            px - ((b[1] - a[1]) / l) * s * off,
            py + ((b[0] - a[0]) / l) * s * off,
          ];
          const score = -Math.abs(d - R * 0.8) / 90 + this.siteRng.range(0, 1);
          if (score <= top || ground.inSea(at[0], at[1])) continue;
          const dir: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          const polygon = this.box(at, dir, long, wide);
          if (this.walled(polygon) || this.taken(polygon)) continue;
          top = score;
          best = { at, dir, polygon };
        }
      }
      return best;
    };
    if (act.kind === "graves") {
      const s = clamp(16 + Math.sqrt(used.length) * 1.7, 20, 90);
      add(
        "graves",
        s * 1.3,
        s,
        this.spot(s * 1.3, s, R * 0.9 + s, R * 1.35 + s + 50, used, by),
        act.epidemic,
      );
      return;
    }
    if (act.kind === "burial") {
      const n = Math.sqrt(used.length);
      switch (act.ground) {
        case "graveyard":
        case "mounds": {
          const isLow = act.ground === "graveyard";
          const s = isLow ? clamp(9 + n * 0.8, 13, 44) : clamp(14 + n * 1.1, 20, 62);
          const [near, far] = isLow ? [R * 0.75 + s, R * 1.2 + s + 40] : [R + s, R * 1.45 + s + 90];
          const [long, wide] = [s * 1.35, s];
          add(act.ground, long, wide, this.spot(long, wide, near, far, used, by), act.religion);
          return;
        }
        // Down by the water, if there is any.
        case "pyres":
          add(
            act.ground,
            26,
            17,
            bank(26, 17) ?? this.spot(26, 17, R + 20, R * 1.4 + 80, used, by),
            act.religion,
          );
          return;
        // Up on a height, so far out that the town does not grow round it.
        case "tower":
          add(act.ground, 22, 22, this.spot(22, 22, R + 280, R + 760, used, high), act.religion);
          return;
      }
    }
    if (act.kind === "mill") {
      if (act.wind) {
        add("windmill", 14, 14, this.spot(14, 14, R + 40, R * 1.3 + 260, used, high), -1);
        return;
      }
      add("watermill", 15, 9, bank(15, 9), -1);
      return;
    }
    if (act.kind === "craft") {
      const good = GOODS[act.good]!;
      const [long, wide] = WORKSHOP_SIZES[good] ?? [24, 12];
      // Weavers sell at the market; furnaces stand at the edge, and what needs water by the river.
      const inside = good === "cloth" || good === "silk";
      const spot =
        good === "paper" || good === "sugar" ? (bank(long, wide) ?? undefined) : undefined;
      const [near, far] = inside ? [20, R * 0.6 + 30] : [R * 0.6 + 20, R * 1.3 + 120];
      add("workshop", long, wide, spot ?? this.spot(long, wide, near, far, used, by), act.good);
      return;
    }
    const kind = this.o.landmarkKind(act.landmark);
    const S = Math.min(1, used.length / 1500);
    switch (kind) {
      case "castle":
        add(
          kind,
          58 + 40 * S,
          46 + 34 * S,
          this.spot(58 + 40 * S, 46 + 34 * S, R * 0.5, R * 1.15 + 50, used, high),
          act.landmark,
        );
        break;
      case "palace":
        add(
          kind,
          70 + 60 * S,
          44 + 30 * S,
          this.spot(70 + 60 * S, 44 + 30 * S, R * 0.2, R + 40, used, by),
          act.landmark,
        );
        break;
      case "temple":
        add(
          kind,
          58 + 34 * S,
          30 + 16 * S,
          this.spot(
            58 + 34 * S,
            30 + 16 * S,
            20,
            R * 0.6 + 30,
            used,
            (x, y) => high(x, y) + 2 * by(x, y),
          ),
          act.landmark,
        );
        break;
      case "monastery":
        add(kind, 62, 52, this.spot(62, 52, R * 0.8 + 30, R * 1.3 + 160, used, by), act.landmark);
        break;
      case "lighthouse":
        add(
          kind,
          11,
          11,
          this.spot(11, 11, R * 0.4, R * 1.5 + 200, used, (x, y) =>
            ground.water(x, y) > -40 ? 5 : ground.water(x, y) / 40,
          ),
          act.landmark,
        );
        break;
      case "standing-stones":
        add(kind, 40, 40, this.spot(40, 40, R + 40, R * 1.3 + 180, used, high), act.landmark);
        break;
      case "school":
        add(kind, 46, 38, this.spot(46, 38, R * 0.15, R * 0.9 + 30, used, by), act.landmark);
        break;
      case "arena":
        add(
          kind,
          64 + 30 * S,
          50 + 24 * S,
          this.spot(64 + 30 * S, 50 + 24 * S, R * 0.4, R * 1.15 + 60, used, by),
          act.landmark,
        );
        break;
      case "observatory":
        add(kind, 18, 18, this.spot(18, 18, R * 0.2, R * 0.95 + 40, used, high), act.landmark);
        break;
      case "statue":
        add(
          kind,
          6,
          6,
          this.onSquare(6) ?? this.spot(6, 6, 4, R * 0.6 + 30, used, by),
          act.landmark,
        );
        break;
      case "dike": {
        // Along the shore, but not over what stands there already.
        const stretches = dikeOf(ground, clamp(R * 1.1 + 60, 140, 620)).map(([a, b]) => {
          const long = span(b[0] - a[0], b[1] - a[1]) || 1;
          const at: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const dir: Point = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
          return { long, at, dir, polygon: this.box(at, dir, long, DIKE_WIDE) };
        });
        for (const { long, ...spot } of stretches.filter((x) => !this.taken(x.polygon)))
          add(kind, long, DIKE_WIDE, spot, act.landmark);
        break;
      }
      case "aqueduct": {
        const isFree = (at: Point): boolean => {
          const foot = this.box(at, [1, 0], 14, 14);
          return !this.wet(at[0], at[1], 8) && !this.walled(foot) && !this.taken(foot);
        };
        const way = fromHills(ground, used, isFree);
        if (way === null) break;
        const { at, dir, long } = way;
        add(kind, 9, 9, { at, dir, polygon: this.box(at, dir, 9, 9) }, act.landmark);
        this.sites.at(-1)!.arches = long;
        break;
      }
      case "tomb":
        add(kind, 26, 22, this.spot(26, 22, R * 0.5, R * 1.2 + 60, used, by), act.landmark);
        break;
      default:
        add("shrine", 17, 13, this.spot(17, 13, 20, R * 0.9 + 20, used, by), act.landmark);
    }
  }

  /** Keeps the ground for the place of worship, as large as it ever gets, by the habit of the people. */
  worship(from: number, event: number, size: number): void {
    const { habits, ground } = this.o;
    const [long, wide] = [
      [18, 14],
      [40, 25],
      [82, 46],
    ][size]!;
    const place = this.sites.find((s) => s.kind === "place");
    const [cx, cy] = ground.core;
    const on = place !== undefined && habits.temple < 0.34 && place.wide > wide! * 0.9;
    const put = (spot: { at: Point; dir: Point; polygon: Point[] }): void => {
      const site: Site = {
        kind: "temple",
        ...spot,
        long: span(long!, wide!) / 2 + 2,
        wide: wide!,
        from,
        event,
        of: -1,
        market: null,
      };
      this.sites.push(site);
      this.plots.each(site.at[0], site.at[1], site.long + 60, (lot) => {
        if (!lot.gone && overlap(lot.corners, site.polygon, 0.3)) lot.gone = true;
      });
    };
    if (on) {
      put({ at: place.at, dir: place.dir, polygon: this.box(place.at, place.dir, long!, wide!) });
      return;
    }
    const score = (x: number, y: number): number =>
      habits.temple < 0.67
        ? -span(x - cx, y - cy) / 18
        : ground.height(x, y) / 3 - span(x - cx, y - cy) / 70;
    // Where there is no room close by, between rivers and roads, it stands farther out.
    let far = habits.temple < 0.67 ? 90 + long! : 200;
    let spot = this.spot(long!, wide!, 14, far, [], score);
    for (; spot === null && far < 900; far *= 1.5)
      spot = this.spot(long!, wide!, 14, far, [], score);
    if (spot !== null) put(spot);
  }
}
