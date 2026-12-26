import { chaikinStride } from "../lines/smooth";
import type { RiverLine, Waters } from "../lines/waters";
import type { Noise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import type { Geography } from "../world/types";
import { clamp, mix, span, toStretch, type Point } from "./geometry";
import { seaward } from "./shore";

/** A river or a stream across a plan. */
export interface River {
  line: Point[];
  /** Metres from bank to bank where its line ends, and where it begins. */
  width: number;
  head: number;
}

/** How wide a river is at a point of its line. */
export const widthAt = ({ line, width, head }: River, i: number): number =>
  mix(head, width, line.length < 2 ? 1 : i / (line.length - 1));

/** How far from a place its water may be to be its own, metres. */
const BY_PLACE = 450;

/** How wide the widest river or stream is that flows by a place, metres; 0 where none does. */
export function streamBy(rivers: readonly River[], [x, y]: Point): number {
  let widest = 0;
  for (const river of rivers)
    river.line.forEach((p, i) => {
      if (span(p[0] - x, p[1] - y) < BY_PLACE) widest = Math.max(widest, widthAt(river, i));
    });
  return widest;
}

/** A river's width in metres for its discharge in m³/s: this many times its square root. */
const WIDTH = 4.2;
/** Metres between the points of a river's line. */
const PACE = 30;
/** How far beyond a plan its rivers are still followed, metres. */
const BEYOND = 2500;
/** How long the stream is that a river begins with, above where the map shows it, metres. */
const SPRING = 2600;

export function unit(x: number, y: number): Point {
  const l = span(x, y) || 1;
  return [x / l, y / l];
}

/** The part of a river from one point of its line to another. */
const cut = (river: River, from: number, to: number): River => ({
  line: river.line.slice(from, to + 1),
  head: widthAt(river, from),
  width: widthAt(river, to),
});

/** The place of the point of a line nearest to another. */
export function nearestTo(line: readonly Point[], [x, y]: Point): number {
  let best = 0;
  let least = Infinity;
  line.forEach((p, i) => {
    const far = span(p[0] - x, p[1] - y);
    if (far < least) [best, least] = [i, far];
  });
  return best;
}

/** The parts of a river of the map that come within `far` metres of a point of it (km), and whether they are its first and its last. */
function partsNear(
  { points, widths }: RiverLine,
  at: Point,
  far: number,
  widest: number,
): { river: River; isFirst: boolean; isLast: boolean }[] {
  const n = widths.length;
  const x = (i: number): number => (points[2 * i]! - at[0]) * 1000;
  const y = (i: number): number => (points[2 * i + 1]! - at[1]) * 1000;
  const isNear = (i: number): boolean =>
    Math.max(x(i), x(i + 1)) > -far &&
    Math.min(x(i), x(i + 1)) < far &&
    Math.max(y(i), y(i + 1)) > -far &&
    Math.min(y(i), y(i + 1)) < far;
  const out: { river: River; isFirst: boolean; isLast: boolean }[] = [];
  for (let i = 0; i + 1 < n; i++) {
    if (!isNear(i)) continue;
    const first = i;
    const raw = [x(i), y(i)];
    while (i + 1 < n && isNear(i)) raw.push(x(++i), y(i));
    out.push({
      river: {
        line: evenly(chaikinStride(Float64Array.from(raw), 2, 2, false)),
        head: Math.max(7, widths[first]! * widest),
        width: Math.max(7, widths[i]! * widest),
      },
      isFirst: first === 0,
      isLast: i === n - 1,
    });
  }
  return out;
}

/** Points about `PACE` metres apart along a line of x, y pairs, both its ends among them. */
function evenly(line: Float64Array): Point[] {
  const out: Point[] = [[line[0]!, line[1]!]];
  for (let i = 2; i < line.length; i += 2) {
    const [ax, ay, bx, by] = [line[i - 2]!, line[i - 1]!, line[i]!, line[i + 1]!];
    const steps = Math.max(1, Math.round(span(bx - ax, by - ay) / PACE));
    for (let k = 1; k <= steps; k++) out.push([mix(ax, bx, k / steps), mix(ay, by, k / steps)]);
  }
  return out;
}

/**
 * A line without its kinks: every point moves towards the middle of its neighbours, the more often
 * the wider the river, whose bends are the wider for it.
 */
function eased(line: Point[], width: number): Point[] {
  let out = line;
  for (let round = 4 + (width * width) / 256; round > 0; round--)
    out = out.map(([x, y], i): Point => {
      const [a, b] = [out[i - 1], out[i + 1]];
      return a && b ? [x / 2 + (a[0] + b[0]) / 4, y / 2 + (a[1] + b[1]) / 4] : [x, y];
    });
  return out;
}

/** The way a line goes at its end, over its last 150 m. */
function lastWay(line: readonly Point[]): Point {
  const [end, before] = [line.at(-1)!, line.at(-6) ?? line[0]!];
  return unit(end[0] - before[0], end[1] - before[1]);
}

/** Ends a river well out in the sea or the lake it flows into, by the shortest way from its mouth. */
export function intoSea(line: Point[], sea: (x: number, y: number) => number): Point[] {
  const out = [...line];
  while (out.length > 2 && sea(...out.at(-2)!) > 40) out.pop();
  let [u, v] = lastWay(out);
  for (let i = 0; i < 80 && sea(...out.at(-1)!) < 40; i++) {
    const [x, y] = out.at(-1)!;
    const way = seaward(sea, x, y);
    [u, v] = unit(u + way[0] * 0.35, v + way[1] * 0.35);
    out.push([x + u * PACE, y + v * PACE]);
  }
  return out;
}

/** Ends a side river where it reaches the bank of the one it joins, or else at the nearest point of that. */
function onto(line: Point[], main: readonly River[]): Point[] {
  const nearest = ([x, y]: Point): { off: number; at: Point } => {
    let best = { off: Infinity, at: [x, y] as Point };
    for (const river of main)
      for (let i = 1; i < river.line.length; i++) {
        const [a, b] = [river.line[i - 1]!, river.line[i]!];
        const off = toStretch(x, y, a, b) - widthAt(river, i) / 2;
        if (off < best.off) best = { off, at: a };
      }
    return best;
  };
  for (const [i, p] of line.entries()) {
    const { off, at } = nearest(p);
    if (off < 0) return [...line.slice(0, i + 1), at];
  }
  const { off, at } = nearest(line.at(-1)!);
  return off === Infinity ? line : [...line, at];
}

/** The stream that a river begins with: up the slope from its first point, thinner all the way. */
function springOf(
  river: River,
  up: Point,
  noise: Noise2D,
  sea: (x: number, y: number) => number,
): River {
  const line: Point[] = [river.line[0]!];
  let [u, v] = lastWay(river.line.slice(0, 6).reverse());
  for (let i = 0; i * PACE < SPRING; i++) {
    const [x, y] = line.at(-1)!;
    if (sea(x, y) > -180) break;
    const turn = noise(x / 420 + 7, y / 420) * 0.3;
    [u, v] = unit(u - v * turn + up[0] * 0.06, v + u * turn + up[1] * 0.06);
    line.push([x + u * PACE, y + v * PACE]);
  }
  return { line: line.reverse(), head: 1.5, width: river.head * 0.9 };
}

/** A river that flows round an island `gap` metres wide near one of its points. */
function parted(river: River, near: number, gap: number, reach: number): River[] {
  const { line } = river;
  const [cx, cy] = line[near]!;
  const isBy = (i: number): boolean =>
    i > 0 && i < line.length - 1 && span(line[i]![0] - cx, line[i]![1] - cy) < reach;
  let [from, to] = [near, near];
  while (isBy(from)) from--;
  while (isBy(to)) to++;
  const width = widthAt(river, near);
  const arm = (side: number): River => ({
    line: line.slice(from, to + 1).map(([x, y], k): Point => {
      const [a, b] = [
        line[Math.max(0, from + k - 1)]!,
        line[Math.min(line.length - 1, from + k + 1)]!,
      ];
      const [u, v] = unit(b[0] - a[0], b[1] - a[1]);
      const t = clamp(2.2 * (1 - span(x - cx, y - cy) / reach), 0, 1);
      const off = (gap / 2 + width * 0.3) * t * t * (3 - 2 * t) * side;
      return [x - v * off, y + u * off];
    }),
    head: width * 0.62,
    width: width * 0.62,
  });
  return [cut(river, 0, from), arm(1), arm(-1), cut(river, to, line.length - 1)].filter(
    (r) => r.line.length > 1,
  );
}

/** What the rivers of a plan are drawn from. */
interface Bed {
  geography: Geography;
  waters: Waters;
  /** Where the middle of the plan lies on the map, km, and how far it reaches, metres. */
  at: Point;
  half: number;
  /** The river the place stands at, -1 for none; and the spot where the map has it, metres. */
  own: number;
  home: Point;
  isMouth: boolean;
  /** How level the land is, 0 to 1, and the way up. */
  flat: number;
  up: Point;
  noise: readonly [Noise2D, Noise2D, Noise2D];
  /** Metres out in the sea. */
  sea: (x: number, y: number) => number;
}

/**
 * The rivers of the map that cross a plan, with the bends that a map leaves out: the largest swing
 * the widest, all by one and the same noise, so that they meet where they do on the map. The river
 * of the place itself runs by it as the map has it. `own` is its line, where there is one.
 */
export function riversOf(bed: Bed, rng: Prng): { rivers: River[]; own: River | null } {
  const { geography, waters, at, half, home, flat, up, noise, sea } = bed;
  const widest = WIDTH * Math.sqrt(waters.fullest);
  const parts = waters.rivers.flatMap((r, id) =>
    partsNear(r, at, half + BEYOND, widest).map((part) => ({ ...part, id })),
  );
  const [, n2] = noise;
  const most = Math.max(0, ...parts.map(({ river }) => river.width));
  const wave = Math.max(260, most * 9);
  const swing = wave * (0.2 + 0.28 * flat);
  const bent = ([x, y]: Point): Point => {
    const far = Math.min(1, span(x - home[0], y - home[1]) / (wave * 1.2)) * swing;
    return [x + n2(x / wave, y / wave) * far, y + n2(x / wave + 31, y / wave) * far];
  };

  const done = new Map<number, River[]>();
  let own: River | null = null;
  for (const { id, river, isFirst, isLast } of parts) {
    const { endsIn, joins } = geography.hydrology.rivers[id]!;
    let line = eased(river.line.map(bent), river.width);
    const isHere = ([x, y]: Point): boolean => Math.abs(x) < half && Math.abs(y) < half;
    const { leavesLake } = waters.rivers[id]!;
    if (isFirst && leavesLake && isHere(line[0]!)) line = intoSea(line.reverse(), sea).reverse();
    if (isLast && endsIn === "river") line = onto(line, done.get(joins) ?? []);
    else if (isLast && endsIn !== "basin" && isHere(line.at(-1)!)) line = intoSea(line, sea);
    const whole = { ...river, line };
    let pieces = [whole];
    if (id === bed.own) {
      const near = nearestTo(line, home);
      const width = widthAt(whole, near);
      if (own === null || span(line[near]![0] - home[0], line[near]![1] - home[1]) < 200)
        own = whole;
      if (!bed.isMouth && width >= 38 && rng.chance(0.3)) {
        const gap = rng.range(0.5, 1.6) * Math.min(240, width * 2);
        pieces = parted(whole, near, gap, rng.range(500, 900));
      }
    }
    if (isFirst && !leavesLake && isHere(line[0]!)) pieces.unshift(springOf(whole, up, n2, sea));
    done.set(id, [...(done.get(id) ?? []), ...pieces]);
  }
  const rivers = [...done.values()].flat().flatMap((r) => within(r, half * 1.1));
  return { rivers, own };
}

/** The parts of a river that lie within `reach` metres of the middle, each with one point beyond. */
function within(river: River, reach: number): River[] {
  const { line } = river;
  const isIn = ([x, y]: Point): boolean => Math.abs(x) < reach && Math.abs(y) < reach;
  const out: River[] = [];
  for (let i = 0; i < line.length; i++) {
    if (!isIn(line[i]!)) continue;
    const from = Math.max(0, i - 1);
    while (i + 1 < line.length && isIn(line[i]!)) i++;
    if (i > from) out.push(cut(river, from, i));
  }
  return out;
}

/** Per corner of a grid the metres to the bank of the nearest river, `most` where there is none so near. */
export function toRivers(
  rivers: readonly River[],
  half: number,
  cells: number,
  most: number,
): Float32Array {
  const step = (2 * half) / cells;
  const row = cells + 1;
  const far = new Float32Array(row * row).fill(most);
  const index = (v: number): number => clamp(Math.round((v + half) / step), 0, cells);
  // Every fourth point of a line is near enough.
  for (const river of rivers)
    for (let i = 0; i + 1 < river.line.length; i += 4) {
      const to = Math.min(river.line.length - 1, i + 4);
      const [a, b] = [river.line[i]!, river.line[to]!];
      const wide = widthAt(river, i) / 2;
      const reach = most + wide;
      const [i0, i1] = [Math.min(a[0], b[0]) - reach, Math.max(a[0], b[0]) + reach].map(index);
      const [j0, j1] = [Math.min(a[1], b[1]) - reach, Math.max(a[1], b[1]) + reach].map(index);
      for (let j = j0!; j <= j1!; j++)
        for (let k = i0!; k <= i1!; k++) {
          const d = toStretch(-half + k * step, -half + j * step, a, b) - wide;
          if (d < far[j * row + k]!) far[j * row + k] = Math.max(0, d);
        }
    }
  return far;
}

/** A line from `a` to `b` that bends through `via` and winds more the flatter the land is. */
export function course(
  a: Point,
  via: Point,
  b: Point,
  width: number,
  flat: number,
  noise: Noise2D,
): Point[] {
  const wave = Math.max(260, width * 9);
  const swing = wave * (0.2 + 0.28 * flat);
  /** From an end to the bend, straight at first: `t` 0 at the end, 1 at the bend. */
  const run = (end: Point, t: number, i: 0 | 1): number => {
    const v = 1 - t;
    return end[i] * v * v + 2 * t * v * (via[i] * 0.75 + end[i] * 0.25) + via[i] * t * t;
  };
  const out: Point[] = [];
  for (let k = 0; k <= 240; k++) {
    const t = k / 120;
    const end = t <= 1 ? a : b;
    const x = run(end, t <= 1 ? t : 2 - t, 0);
    const y = run(end, t <= 1 ? t : 2 - t, 1);
    const far = Math.min(1, span(x - via[0], y - via[1]) / (wave * 1.2));
    out.push([
      x + noise(x / wave, y / wave) * swing * far,
      y + noise(x / wave + 31, y / wave) * swing * far,
    ]);
  }
  return eased(out, width);
}
