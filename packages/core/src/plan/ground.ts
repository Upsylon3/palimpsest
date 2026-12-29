import { Biome } from "../biomes/biomes";
import type { Settlement } from "../history/types";
import type { Spot } from "../lines/spots";
import type { Waters } from "../lines/waters";
import { dexp } from "../math/dmath";
import { createNoise2D, type Noise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import type { StreamFactory } from "../rng/streams";
import type { FlatWorld } from "../world/types";
import { Buckets, clamp, span, toStretch, type Point } from "./geometry";
import {
  course,
  intoSea,
  nearestTo,
  riversOf,
  toRivers,
  unit,
  widthAt,
  type River,
} from "./rivers";
import { islandOf, seaRound, seaward } from "./shore";

/** The land a settlement stands on, in metres, with the slope, the coast and the rivers the map has there. */
export interface Ground {
  /** Where the middle of the plan lies on the map, km. */
  at: Point;
  /** Metres from there to each edge of the plan. */
  half: number;
  /** The grid of the two fields below: `cells` a side, `step` metres each, (cells + 1)^2 corners by rows. */
  cells: number;
  step: number;
  high: Float32Array;
  /** Metres into the sea or the lake; negative on land. */
  sea: Float32Array;
  rivers: River[];
  /** Whether the place lies by the sea or a lake. */
  shore: boolean;
  /** Whether it stands higher than the land around, and how rough that land is, 0 to 1. */
  hill: boolean;
  rough: number;
  biome: number;
  /** The best place to begin: dry, fairly level, near water but not in it. */
  core: Point;
  height(x: number, y: number): number;
  /** The way up and how steep: the metres it climbs in each metre to the east and to the south. */
  slope(x: number, y: number): Point;
  /** Metres into the nearest water; negative on dry land (rivers count from 160 m away). */
  water(x: number, y: number): number;
  /** Metres into the sea or the lake alone; negative on land. */
  offshore(x: number, y: number): number;
  /** Whether a point lies in the sea or a lake. */
  inSea(x: number, y: number): boolean;
  /** Whether nothing can be built or paved there without a bridge: the sea, or a river wider than 8 m. */
  barred(x: number, y: number): boolean;
  /** The way to the nearest water and whether there is any near: a vector of about length 1, else 0. */
  toWater(x: number, y: number): Point;
  /** Three even noises for whoever needs one, the same for the same place. */
  noise: readonly [Noise2D, Noise2D, Noise2D];
}

/** From here on a river counts for the water of a point, metres. */
const RIVER_REACH = 160;
/** How far a plan reaches at the least where a place lies by the water of the map, metres. */
const BY_WATER = 1500;
/** How far from water the land still falls towards it, metres. */
const VALLEY = 900;

/** Eight ways of a compass, and the eight between them. */
const WAYS: readonly Point[] = [
  [1, 0],
  [0.924, 0.383],
  [0.707, 0.707],
  [0.383, 0.924],
].flatMap(([x, y]): Point[] => [
  [x!, y!],
  [-y!, x!],
  [-x!, -y!],
  [y!, -x!],
]);

/** 1 at 0, a quarter at 1, next to nothing from 3 on. */
const fading = (t: number): number => 1 / ((1 + t * t) * (1 + t * t));

/** What is known of the water round a place before it is looked for. */
interface Shores {
  /** The spot where the map has the place, metres, and whether that lies at the sea or a lake. */
  home: Point;
  isMouth: boolean;
  /** The river it stands at. */
  own: River | null;
  /** Metres into the sea or a lake. */
  sea: (x: number, y: number) => number;
}

/**
 * Where a place by the water is looked for, `bank` metres from it: beside its river, on the inner
 * side of a bend or where there is more dry land (`room` metres round); at a mouth a little inland;
 * or else straight behind its shore.
 */
function seatOf({ home, isMouth, own, sea }: Shores, bank: number, room: number, rng: Prng): Point {
  let seat: Point;
  if (own === null) {
    const [u, v] = seaward(sea, ...home);
    seat = [home[0] - u * (bank + 60), home[1] - v * (bank + 60)];
  } else {
    const { line } = own;
    const at = (i: number): Point => line[clamp(i, 0, line.length - 1)]!;
    let i = nearestTo(line, home);
    if (isMouth) {
      const inland = rng.range(110, 260);
      const way = sea(...at(i + 5)) < sea(...at(i - 5)) ? 1 : -1;
      for (let k = 0; k < 30 && sea(...at(i)) > -inland && line[i + way] !== undefined; k++)
        i += way;
    }
    const [x, y] = at(i);
    const [a, b] = [at(i - 4), at(i + 4)];
    const [u, v] = unit(b[0] - a[0], b[1] - a[1]);
    const off = widthAt(own, i) / 2 + bank;
    const [c, d] = [at(i - 33), at(i + 33)];
    const bend = clamp(((c[0] + d[0] - 2 * x) * -v + (c[1] + d[1] - 2 * y) * u) / 400, -1, 1);
    const score = (side: number): number => {
      let dry = 0;
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++) {
          const px = x - v * side * (off + room * 0.6) + (j * room) / 3;
          const py = y + u * side * (off + room * 0.6) + (k * room) / 3;
          if (sea(px, py) < -20) dry++;
        }
      return dry / 49 + bend * side * 0.12;
    };
    const lean = score(1) - score(-1) + rng.range(-0.04, 0.04);
    const side = lean > 0 ? 1 : -1;
    seat = [x - v * side * off, y + u * side * off];
  }
  // Never in the water, however the shore winds: the nearest land will do.
  const [x, y] = seat;
  for (let r = 0; r < 3000; r += 40)
    for (const [u, v] of WAYS) if (sea(x + u * r, y + v * r) < -40) return [x + u * r, y + v * r];
  return seat;
}

/**
 * The land around a settlement: the slope of its cell, the coast and the rivers where the map draws
 * them, at their real size, and everything smaller than that by chance. The place stands at `spot`,
 * and a small island is shown whole. `reach` is how far the plan has to reach for the place itself, metres. `brook` asks for a
 * stream where the map has no river, which is too small for it, and `high` for a height to build on.
 */
export function groundOf(
  world: FlatWorld,
  waters: Waters,
  spot: Spot,
  settlement: Settlement,
  reach: number,
  streams: StreamFactory,
  brook: boolean,
  high: boolean,
): Ground {
  const g = world.geography;
  const m = g.mesh;
  const c = settlement.cell;
  const rng = streams("ground");
  const noise = [
    createNoise2D(streams("noise-1")),
    createNoise2D(streams("noise-2")),
    createNoise2D(streams("noise-3")),
  ] as const;
  const [n1, n2, n3] = noise;

  const base = Math.max(0, g.elevation[c]!);
  const around = m.neighborList.subarray(m.neighborStart[c], m.neighborStart[c + 1]);
  let gx = 0;
  let gy = 0;
  let uneven = 0;
  let mean = 0;
  for (const o of around) {
    const [dx, dy] = [m.x[o]! - m.x[c]!, m.y[o]! - m.y[c]!];
    const [u, v] = unit(dx, dy);
    const km = span(dx, dy);
    const up = Math.max(0, g.elevation[o]!) - base;
    gx += (2 * up * u) / km / around.length;
    gy += (2 * up * v) / km / around.length;
    uneven += Math.abs(up) / around.length;
    mean += up / around.length;
  }
  const rough = Math.min(1, uneven / 350);
  const flat = 1 - Math.min(1, rough * 2.2);
  const hill = high || mean <= -60;
  const swell = 4 + 75 * rough;
  const knoll = high ? clamp(52 - mean * 0.3, 40, 90) : hill ? Math.min(70, -mean * 0.35) : 0;
  let knollAt: Point = [rng.range(-160, 160), rng.range(-160, 160)];
  const knollSize = rng.range(260, 620) * (high ? 0.75 : 1);
  const bank = 45 + rng.range(0, 90);

  // The sheet: round the spot where the map has the place, or round the whole of its island.
  const isByWater = spot.shore || spot.river >= 0;
  const island = spot.shore ? islandOf(waters, m.x[c]!, m.y[c]!) : null;
  const at: Point = island?.at ?? [spot.x, spot.y];
  const half = Math.max(reach, island?.half ?? (isByWater ? BY_WATER : 0));
  const home: Point = [(spot.x - at[0]) * 1000, (spot.y - at[1]) * 1000];
  const cells = clamp(Math.round((2 * half) / (14 + Math.max(0, half - 1000) / 250)), 90, 300);
  const step = (2 * half) / cells;
  const row = cells + 1;
  const sample = (f: Float32Array, x: number, y: number): number => {
    const u = clamp((x + half) / step, 0, cells - 0.001);
    const v = clamp((y + half) / step, 0, cells - 0.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const k = j * row + i;
    return (
      (f[k]! * (1 - a) + f[k + 1]! * a) * (1 - b) +
      (f[k + row]! * (1 - a) + f[k + row + 1]! * a) * b
    );
  };

  // The shore of the map, with the points and coves that it is too coarse for, and a bay or a cape
  // at the place itself.
  const sea = seaRound(waters, at, half, cells);
  const shore = sea.some((v) => v > 0);
  const seaAt = (x: number, y: number): number => (shore ? sample(sea, x, y) : -9999);
  if (shore) {
    const bay = rng.range(-0.5, 1) * 150;
    const [ux, uy] = seaward(seaAt, ...home);
    for (let k = 0; k < sea.length; k++) {
      const x = -half + (k % row) * step;
      const y = -half + Math.floor(k / row) * step;
      const along = ((y - home[1]) * ux - (x - home[0]) * uy) / 380;
      const out = ((x - home[0]) * ux + (y - home[1]) * uy) / 900;
      const cove = Math.max(0, 1 - along * along) * Math.max(0, 1 - out * out);
      sea[k] =
        sea[k]! + bay * cove * cove + 85 * n3(x / 420, y / 420) + 26 * n3(x / 130, y / 130 + 5);
    }
  }

  const { rivers, own } = riversOf(
    {
      geography: g,
      waters,
      at,
      half,
      own: spot.river,
      home,
      isMouth: spot.shore,
      flat,
      up: unit(gx, gy),
      noise,
      sea: seaAt,
    },
    rng,
  );
  const hasWater = shore || rivers.length > 0;
  const seat: Point = isByWater
    ? seatOf(
        { home, isMouth: spot.shore, own, sea: seaAt },
        // A height rises only at some way from the water.
        high ? bank + 90 : bank,
        clamp(reach * 0.5, 350, 1500),
        rng,
      )
    : [0, 0];

  // A brook runs down the slope, or by chance on level land; one by a shore, out to that.
  if (spot.river < 0 && brook) {
    const width = rng.range(2.5, 6);
    const chance = unit(rng.range(-1, 1), rng.range(-1, 1));
    const to: Point = spot.shore
      ? seaward(seaAt, ...home)
      : span(gx, gy) > 0.5
        ? unit(-gx, -gy)
        : chance;
    const from: Point = unit(-to[0] + 0.5 * chance[0], -to[1] + 0.5 * chance[1]);
    // It passes on the inner side of its own bend.
    const side: Point =
      span(from[0] + to[0], from[1] + to[1]) > 0.25
        ? unit(from[0] + to[0], from[1] + to[1])
        : rng.chance(0.5)
          ? [-to[1], to[0]]
          : [to[1], -to[0]];
    const off = width / 2 + bank;
    // It rises within the sheet where the land ends beyond, as on an island.
    let far = half * 1.7;
    for (let d = 200; shore && d < far; d += 50)
      if (seaAt(seat[0] + from[0] * d, seat[1] + from[1] * d) > -120) far = d * 0.7;
    const line = course(
      [seat[0] + from[0] * far, seat[1] + from[1] * far],
      [seat[0] + side[0] * off, seat[1] + side[1] * off],
      [seat[0] + to[0] * half * 1.7, seat[1] + to[1] * half * 1.7],
      width,
      flat,
      n2,
    );
    const head = far < half ? 0.8 : width;
    rivers.push({ line: spot.shore ? intoSea(line, seaAt) : line, width, head });
  }

  // The land: a slope, swells and a height, lower and more even the nearer it is to the water.
  if (isByWater) {
    const [u, v] = unit(seat[0] - home[0], seat[1] - home[1]);
    const [off, loose] = high ? [30, 0.4] : [190, 1];
    knollAt = [seat[0] + knollAt[0] * loose + u * off, seat[1] + knollAt[1] * loose + v * off];
  }
  const rise = clamp(base * 0.25, 4, 80);
  const toRiver = toRivers(rivers, half, cells, VALLEY);
  const heights = sea.map((out, k) => {
    const x = -half + (k % row) * step;
    const y = -half + Math.floor(k / row) * step;
    const kx = (x - knollAt[0]) / knollSize;
    const ky = (y - knollAt[1]) / knollSize;
    const broad = ((gx * x + gy * y) / 1000) * 1.6;
    const uneven = swell * n1(x / 900, y / 900) + swell * 0.35 * n1(x / 310 + 9, y / 310);
    const top = knoll > 0 ? knoll * dexp(-(kx * kx + ky * ky)) : 0;
    if (!hasWater) return broad + uneven + top;
    const inland = shore ? Math.max(0, -out) : VALLEY;
    const off = Math.min(inland, toRiver[k]!);
    return (
      broad +
      uneven * (1 - 0.85 * fading(off / 260)) +
      top * (1 - fading(off / 90)) +
      (shore ? rise * (1 - fading(inland / 600)) : 0) -
      (6 + 24 * rough) * fading(toRiver[k]! / 420)
    );
  });

  const reaches = new Buckets<{ a: Point; b: Point; half: number }>(80, half);
  for (const r of rivers) {
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!;
      const b = r.line[i]!;
      const wide = widthAt(r, i) / 2;
      const n = Math.max(1, Math.ceil(span(b[0] - a[0], b[1] - a[1]) / 60));
      for (let q = 0; q < n; q++) {
        const p = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const mid = p((q + 0.5) / n);
        if (Math.abs(mid[0]) > half * 1.1 || Math.abs(mid[1]) > half * 1.1) continue;
        reaches.add(mid[0], mid[1], { a: p(q / n), b: p((q + 1) / n), half: wide });
      }
    }
  }
  const height = (x: number, y: number): number => sample(heights, x, y);
  const water = (x: number, y: number): number => {
    let v = seaAt(x, y);
    reaches.each(x, y, RIVER_REACH + 40, (s) => {
      const d = s.half - toStretch(x, y, s.a, s.b);
      if (d > v && d > -RIVER_REACH) v = d;
    });
    return v;
  };
  const inSea = (x: number, y: number): boolean => seaAt(x, y) > -4;
  const barred = (x: number, y: number): boolean =>
    inSea(x, y) ||
    reaches.some(x, y, RIVER_REACH, (s) => s.half > 4 && toStretch(x, y, s.a, s.b) < s.half + 4);
  const slope = (x: number, y: number): Point => {
    const e = step * 1.5;
    return [
      (sample(heights, x + e, y) - sample(heights, x - e, y)) / (2 * e),
      (sample(heights, x, y + e) - sample(heights, x, y - e)) / (2 * e),
    ];
  };
  const toWater = (x: number, y: number): Point => {
    const e = 9;
    const at = water(x, y);
    if (at < -400) return [0, 0];
    const dx = water(x + e, y) - water(x - e, y);
    const dy = water(x, y + e) - water(x, y - e);
    // At the edge of a river's reach the difference is a jump, not a slope.
    return Math.abs(dx) > 4 * e || Math.abs(dy) > 4 * e ? [0, 0] : [dx / (2 * e), dy / (2 * e)];
  };

  let core = seat;
  let best = -Infinity;
  for (let y = -240; y <= 240; y += 20) {
    for (let x = -240; x <= 240; x += 20) {
      const [px, py] = [seat[0] + x, seat[1] + y];
      const v = water(px, py);
      if (v > -28) continue;
      const [a, b] = slope(px, py);
      const by = (v > -400 ? 60 - Math.abs(-v - 70) * 0.35 : -60) * (high ? 0.3 : 1);
      const score = by - span(a, b) * 380 - span(x, y) * 0.12 + (hill ? height(px, py) * 1.4 : 0);
      if (score > best) {
        best = score;
        core = [px, py];
      }
    }
  }
  return {
    at,
    half,
    cells,
    step,
    high: heights,
    sea,
    rivers,
    shore,
    hill,
    rough,
    biome: g.biome[c]!,
    core,
    height,
    slope,
    water,
    offshore: seaAt,
    inSea,
    barred,
    toWater,
    noise,
  };
}

/** Whether forest grows in a biome when nobody clears it, 0 (nowhere) to 1 (everywhere). */
export function woodsOf(biome: number): number {
  switch (biome) {
    case Biome.TropicalForest:
      return 0.62;
    case Biome.TemperateForest:
      return 0.55;
    case Biome.Taiga:
      return 0.5;
    case Biome.Wetland:
      return 0.3;
    case Biome.Shrubland:
      return 0.25;
    case Biome.TemperateGrassland:
      return 0.2;
    case Biome.Savanna:
      return 0.2;
    case Biome.Alpine:
      return 0.15;
    default:
      return 0.05;
  }
}
