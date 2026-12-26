import type { StreamFactory } from "../rng/streams";
import { Buckets, middleOf, mix, span, type Point } from "./geometry";
import { woodsOf, type Ground } from "./ground";
import type { Habits } from "./habits";

/** A field: its corners, how it is used, and in which years. */
export interface Field {
  corners: Point[];
  /** The way its furrows run, and what grows there: 0 to 1, told apart by the drawing. */
  furrow: Point;
  use: number;
  /** Metres from the middle, uneven: a field is worked while the place needs land that far out. */
  reach: number;
}

export interface Tree {
  x: number;
  y: number;
  /** The field it stands in, felled while that is worked; -1. */
  field: number;
}

/** How much farther than others the farthest fields may lie that are worked at the same time. */
const UNEVEN = 0.45;
/** The steepest slope that is worked, on terraces. */
const STEEPEST = 0.5;
/** How many fields of the lattice are as long as two. */
const DOUBLE = 0.24;
/** The edges between rings of fields: how uneven at most, and over how many widths of a field. */
const WAVES = { high: 0.42, long: 8 };

/**
 * The fields around a place that are ever worked, by those who reach `farthest` metres: parcels on
 * a bent lattice, or set round it, by the habit of its people.
 */
export function fieldsOf(
  ground: Ground,
  habits: Habits,
  dir: Point,
  farthest: number,
  streams: StreamFactory,
): Field[] {
  const rng = streams("fields");
  const [n1, n2, n3] = ground.noise;
  const { half, core } = ground;
  const [cx, cy] = core;
  const long = habits.parcel * Math.sqrt(habits.lot);
  const wide = habits.parcel / Math.sqrt(habits.lot);
  const bend = 48 + 240 * habits.wind;
  const jitter = habits.jitter * 0.72;
  // Terraces: on steep land the lattice follows the heights, but not so closely that it would fold
  // where the slope is as steep as fields can be.
  const terrace = ground.rough > 0.25 ? Math.min(5 * ground.rough, 0.9 / STEEPEST) : 0;
  const out: Field[] = [];
  const add = (corners: Point[], along: boolean): void => {
    const [x, y] = middleOf(corners);
    const use = rng.next();
    const turn = rng.chance(0.75);
    if (Math.abs(x) > half * 1.1 || Math.abs(y) > half * 1.1) return;
    const reach = span(x - cx, y - cy) / (1 + UNEVEN * n2(x / 500, y / 500));
    if (reach > farthest || !turnsRound(corners, along ? 1 : -1)) return;
    const [sx, sy] = ground.slope(x, y);
    if (ground.inSea(x, y) || span(sx, sy) > (terrace > 0 ? STEEPEST : 0.34)) return;
    const [a, b, , d] = corners as [Point, Point, Point, Point];
    const side = turn === along ? [b[0] - a[0], b[1] - a[1]] : [d[0] - a[0], d[1] - a[1]];
    const l = span(side[0]!, side[1]!) || 1;
    out.push({
      corners,
      furrow: [side[0]! / l, side[1]! / l],
      use,
      reach,
    });
  };
  // As far as the corners of the plan, or as far as anyone goes to work.
  const far = Math.min(half * 1.5, farthest * (1 + UNEVEN) + long);
  if (habits.radial) {
    // Rings of strips. The edge between two rings is the same line for both, in waves so long that
    // the straight ends of the strips keep to it, though each ring has strips of its own.
    const uneven = Math.min(jitter, WAVES.high);
    const edge = (j: number, [x, y]: Point): Point => {
      const r = 40 + j * long;
      const f = r / (WAVES.long * wide);
      const w = 1 + 0.16 * n3(x * 1.7, y * 1.7 + 9);
      const at = (r + n2(x * f + 5.3 * j, y * f) * uneven * long) * w;
      return [cx + x * at, cy + y * at];
    };
    const rings = Math.ceil(far / long);
    for (let j = 0; j < rings; j++) {
      const parts = Math.max(8, Math.round((6.283 * (40 + (j + 0.5) * long)) / wide));
      const ways = Array.from({ length: parts }, (_, i) =>
        turned((i + n1(i * 0.77 + 0.3, j * 0.77 + 0.6) * uneven) / parts),
      );
      ways.forEach((a, i) => {
        const b = ways[(i + 1) % parts]!;
        const [inner, outer] = [
          [edge(j, a), edge(j, b)] as const,
          [edge(j + 1, b), edge(j + 1, a)],
        ];
        // A way is left open between two rings.
        const short = (p: Point, q: Point): Point => [mix(p[0], q[0], 0.03), mix(p[1], q[1], 0.03)];
        add([...inner, short(outer[0]!, inner[1]), short(outer[1]!, inner[0])], false);
      });
    }
    return out;
  }
  const M = Math.ceil((far + bend) / wide);
  const K = Math.ceil((far + bend) / long);
  const keyOf = (i: number, j: number): number => (j + M) * 4096 + i + K;
  const doubles = new Set<number>();
  for (let j = -M; j < M; j++)
    for (let i = -K; i < K; i++) {
      if (!rng.chance(DOUBLE)) continue;
      doubles.add(keyOf(i, j));
      i++;
    }
  const node = (i: number, j: number): Point => {
    const u = (i + n1(i * 0.77 + 0.3, j * 0.77 + 0.6) * jitter) * long;
    const v = (j + n2(i * 0.77 + 0.8, j * 0.77 + 0.1) * jitter) * wide;
    const a = u + bend * n3(u / 700, v / 700);
    let b = v + bend * n3(u / 700 + 40, v / 700);
    const at = (): Point => [cx + dir[0] * a - dir[1] * b, cy + dir[1] * a + dir[0] * b];
    if (terrace > 0) b += terrace * (ground.height(...at()) - ground.height(...core));
    return at();
  };
  /** Whether a node of the lattice lies within a side of a double field, and not at its corner. */
  const isWithin = (i: number, j: number): boolean =>
    doubles.has(keyOf(i - 1, j)) || doubles.has(keyOf(i - 1, j - 1));
  const corners = new Map<number, Point>();
  /** A corner of fields. It keeps to the straight side of a double field, as all beside that do. */
  const cornerAt = (i: number, j: number): Point => {
    const key = keyOf(i, j);
    let at = corners.get(key);
    if (at === undefined) {
      let [from, to] = [i, i];
      while (isWithin(from, j)) from--;
      while (isWithin(to, j)) to++;
      const [a, b] = [node(from, j), node(to, j)];
      const t = to > from ? (i - from) / (to - from) : 0;
      corners.set(key, (at = [mix(a[0], b[0], t), mix(a[1], b[1], t)]));
    }
    return at;
  };
  for (let j = -M; j < M; j++)
    for (let i = -K; i < K; i++) {
      if (doubles.has(keyOf(i - 1, j))) continue;
      const to = i + (doubles.has(keyOf(i, j)) ? 2 : 1);
      add([cornerAt(i, j), cornerAt(to, j), cornerAt(to, j + 1), cornerAt(i, j + 1)], true);
    }
  return out;
}

/** Whether an outline turns the same way at every corner. Where the lattice folds, one does not. */
const turnsRound = (corners: readonly Point[], way: 1 | -1): boolean =>
  corners.every(([x, y], i) => {
    const [ax, ay] = corners.at(i - 1)!;
    const [bx, by] = corners[(i + 1) % corners.length]!;
    return way * ((x - ax) * (by - y) - (y - ay) * (bx - x)) > 0;
  });

/** The direction at a share of a full turn, by quarters and half angles: the same everywhere. */
function turned(share: number): Point {
  const t = (share * 4 + 8) % 4;
  const quarter = Math.floor(t);
  const u = t - quarter;
  const k = 1 + u * u;
  const [c, s] = [(1 - u * u) / k, (2 * u) / k];
  const all: Point[] = [
    [c, s],
    [-s, c],
    [-c, -s],
    [s, -c],
  ];
  return all[quarter]!;
}

function holds(corners: readonly Point[], x: number, y: number): boolean {
  let left = false;
  let right = false;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i]!;
    const [bx, by] = corners[(i + 1) % 4]!;
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0) left = true;
    else right = true;
  }
  return !(left && right);
}

/** Trees where the land grows them: in groves by chance, nowhere in water or on `taken` ground. */
export function treesOf(
  ground: Ground,
  fields: readonly Field[],
  radius: number,
  taken: (x: number, y: number) => boolean,
): Tree[] {
  const [n1, n2, n3] = ground.noise;
  const { half } = ground;
  const woods = woodsOf(ground.biome);
  const near = new Buckets<number>(160, half);
  fields.forEach((f, i) => {
    let x = 0;
    let y = 0;
    for (const p of f.corners) {
      x += p[0] / 4;
      y += p[1] / 4;
    }
    const r = Math.max(...f.corners.map((p) => span(p[0] - x, p[1] - y)));
    for (let a = x - r; a <= x + r + 159; a += 160)
      for (let b = y - r; b <= y + r + 159; b += 160)
        near.add(Math.min(a, x + r), Math.min(b, y + r), i);
  });
  const [cx, cy] = ground.core;
  const step = Math.max(15, (2 * radius) / 90);
  const out: Tree[] = [];
  for (let gy = cy - radius; gy < cy + radius; gy += step) {
    for (let gx = cx - radius; gx < cx + radius; gx += step) {
      const x = gx + n2(gx / 5.3, gy / 5.3 + 9) * step;
      const y = gy + n1(gx / 5.3 + 9, gy / 5.3) * step;
      const grove = 0.5 + 0.9 * n3(x / 330, y / 330 + 70) + 0.35 * n3(x / 90, y / 90);
      if (grove > 0.04 + woods * 0.9 || Math.abs(x) > ground.half || Math.abs(y) > ground.half)
        continue;
      if (ground.water(x, y) > -5 || taken(x, y)) continue;
      let field = -1;
      near.some(x, y, 1, (i) => {
        if (!holds(fields[i]!.corners, x, y)) return false;
        field = i;
        return true;
      });
      out.push({ x, y, field });
    }
  }
  return out;
}

/** How far out a place works its land for so many people, metres: some 0.6 ha each, times `acre`. */
export const farmedReach = (people: number, acre: number): number =>
  Math.max(230 * Math.sqrt(acre), Math.sqrt((people * 6000 * acre) / 3.14159));
