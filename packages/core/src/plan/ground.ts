import { Biome } from "../biomes/biomes";
import type { Settlement } from "../history/types";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { dexp } from "../math/dmath";
import { createNoise2D, type Noise2D } from "../noise/gradient-noise";
import type { StreamFactory } from "../rng/streams";
import type { World } from "../world/types";
import { Buckets, clamp, span, toStretch, type Point } from "./geometry";

/** A river or a stream across a plan. */
export interface River {
  line: Point[];
  /** Metres from bank to bank. */
  width: number;
}

/** The land a settlement stands on, in metres, with the slope, the coast and the rivers of its own cell. */
export interface Ground {
  /** Metres from the middle to each edge of the plan. */
  half: number;
  /** The grid of the two fields below: `cells` a side, `step` metres each, (cells + 1)^2 corners by rows. */
  cells: number;
  step: number;
  high: Float32Array;
  /** Metres into the sea or the lake; negative on land. */
  sea: Float32Array;
  rivers: River[];
  /** Whether there is a sea or a lake at all, and whether it is the sea. */
  shore: boolean;
  coast: boolean;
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
  /** Whether a point lies in the sea or a lake. */
  inSea(x: number, y: number): boolean;
  /** Whether nothing can be built or paved there without a bridge: the sea, or a river wider than 8 m. */
  barred(x: number, y: number): boolean;
  /** The way to the nearest water and whether there is any near: a vector of about length 1, else 0. */
  toWater(x: number, y: number): Point;
  /** Three even noises for whoever needs one, the same for the same place. */
  noise: readonly [Noise2D, Noise2D, Noise2D];
}

/** A river's width in metres for its discharge in m³/s. */
const widthOf = (discharge: number): number => Math.max(7, 4.2 * Math.sqrt(discharge));

/** From here on a river counts for the water of a point, metres. */
const RIVER_REACH = 160;

function unit(x: number, y: number): Point {
  const l = span(x, y) || 1;
  return [x / l, y / l];
}

/** A line from `a` to `b` that bends through `via` and winds more the flatter the land is. */
function course(
  a: Point,
  via: Point,
  b: Point,
  width: number,
  flat: number,
  noise: Noise2D,
): Point[] {
  const wave = Math.max(260, width * 9);
  const swing = wave * (0.24 + 0.53 * flat);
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
  return out;
}

/** Splits the middle of a river into two arms round an island `gap` metres wide. */
function round(river: River, gap: number, reach: number): River[] {
  const { line, width } = river;
  let near = 0;
  line.forEach(([x, y], i) => {
    if (span(x, y) < span(line[near]![0], line[near]![1])) near = i;
  });
  const arm = (side: number): Point[] =>
    line.map(([x, y], i) => {
      const [px, py] = line[Math.max(0, i - 1)]!;
      const [qx, qy] = line[Math.min(line.length - 1, i + 1)]!;
      const [ux, uy] = unit(qx - px, qy - py);
      const [cx, cy] = line[near]!;
      const t = clamp(1 - span(x - cx, y - cy) / reach, 0, 1);
      const out = (gap / 2 + width * 0.3) * Math.min(1, t * 2.2) * side;
      return [x - uy * out, y + ux * out];
    });
  return [
    { line: arm(1), width: width * 0.62 },
    { line: arm(-1), width: width * 0.62 },
  ];
}

/**
 * The land around a settlement: its cell's slope, coast and rivers at their true directions and
 * size, with everything smaller than a cell drawn by chance. `brook` asks for a stream where the
 * map has none, which is too small for it, and `high` for a height to build on.
 */
export function groundOf(
  world: World,
  settlement: Settlement,
  half: number,
  streams: StreamFactory,
  brook: boolean,
  high: boolean,
): Ground {
  const g = world.geography;
  const m = g.mesh;
  const { downhill, discharge, lakeOf } = g.hydrology;
  const c = settlement.cell;
  const rng = streams("ground");
  const noise = [
    createNoise2D(streams("noise-1")),
    createNoise2D(streams("noise-2")),
    createNoise2D(streams("noise-3")),
  ] as const;
  const [n1, n2, n3] = noise;

  const base = Math.max(0, g.elevation[c]!);
  const around: { cell: number; u: Point; km: number; wet: boolean; up: number }[] = [];
  let coast = false;
  for (let i = m.neighborStart[c]!; i < m.neighborStart[c + 1]!; i++) {
    const cell = m.neighborList[i]!;
    const dx = m.x[cell]! - m.x[c]!;
    const dy = m.y[cell]! - m.y[c]!;
    const sea = g.isLand[cell] !== 1 && g.elevation[cell]! < 0;
    if (sea) coast = true;
    around.push({
      cell,
      u: unit(dx, dy),
      km: span(dx, dy),
      wet: sea || lakeOf[cell]! >= 0,
      up: Math.max(0, g.elevation[cell]!) - base,
    });
  }
  let gx = 0;
  let gy = 0;
  let uneven = 0;
  let mean = 0;
  for (const o of around) {
    gx += (2 * o.up * o.u[0]) / o.km / around.length;
    gy += (2 * o.up * o.u[1]) / o.km / around.length;
    uneven += Math.abs(o.up) / around.length;
    mean += o.up / around.length;
  }
  const rough = Math.min(1, uneven / 350);
  const hill = high || mean <= -60;
  const swell = 4 + 75 * rough;
  const knoll = high ? clamp(52 - mean * 0.3, 40, 90) : hill ? Math.min(70, -mean * 0.35) : 0;
  const knollAt: Point = [rng.range(-160, 160), rng.range(-160, 160)];
  const knollSize = rng.range(260, 620) * (high ? 0.75 : 1);

  // Rivers: from the largest one that flows in to where the cell drains, past the middle.
  const rivers: River[] = [];
  const flat = 1 - Math.min(1, rough * 2.2);
  const out = around.find((o) => o.cell === downhill[c]);
  const flows = discharge[c]! >= RIVER_MIN_DISCHARGE && out !== undefined;
  const bank = 45 + rng.range(0, 90);
  const far = half * 1.7;
  if (flows || brook) {
    const ins = around
      .filter((o) => downhill[o.cell] === c && discharge[o.cell]! >= RIVER_MIN_DISCHARGE)
      .sort((a, b) => discharge[b.cell]! - discharge[a.cell]!);
    const width = flows ? widthOf(discharge[c]!) : rng.range(2.5, 6);
    // A brook runs down the slope, or by chance on level land.
    const chance = unit(rng.range(-1, 1), rng.range(-1, 1));
    const to: Point = flows ? out.u : span(gx, gy) > 0.5 ? unit(-gx, -gy) : chance;
    const from: Point = ins[0]?.u ?? unit(-to[0] + 0.5 * chance[0], -to[1] + 0.5 * chance[1]);
    // It passes on the inner side of its own bend.
    const side: Point =
      span(from[0] + to[0], from[1] + to[1]) > 0.25
        ? unit(from[0] + to[0], from[1] + to[1])
        : rng.chance(0.5)
          ? [-to[1], to[0]]
          : [to[1], -to[0]];
    const off = width / 2 + bank;
    const via: Point = [side[0] * off, side[1] * off];
    const main: River = {
      line: course(
        [from[0] * far, from[1] * far],
        via,
        [to[0] * far, to[1] * far],
        width,
        flat,
        n2,
      ),
      width,
    };
    if (width >= 38 && rng.chance(0.3))
      rivers.push(
        ...round(main, rng.range(0.5, 1.6) * Math.min(240, width * 2), rng.range(500, 900)),
      );
    else rivers.push(main);
    for (const o of ins.slice(1, 3)) {
      const join = main.line[rng.int(124, 160)]!;
      const w = widthOf(discharge[o.cell]!);
      const via2: Point = [
        join[0] * 0.5 + o.u[0] * far * 0.22,
        join[1] * 0.5 + o.u[1] * far * 0.22,
      ];
      rivers.push({
        line: course([o.u[0] * far, o.u[1] * far], via2, join, w, flat, n2),
        width: w,
      });
    }
  }

  // The coast: beyond a line across each wet side, bent by bays and capes.
  const wet = around.filter((o) => o.wet);
  const facing = (a: Point): number => {
    let sum = 0;
    for (const o of wet) sum += a[0] * o.u[0] + a[1] * o.u[1];
    return sum;
  };
  let lead = 0;
  wet.forEach((o, i) => {
    if (facing(o.u) > facing(wet[lead]!.u)) lead = i;
  });
  const near = 70 + rng.range(0, 170);
  const bay = rng.range(-0.5, 1) * 150;
  const swing = rng.range(0.15, 0.6);
  const lines = wet.map((o, i) => {
    const r = rng.next();
    return { u: o.u, at: i === lead ? near : near + 60 + r * r * Math.min(1500, half * 1.1) };
  });
  const [sx, sy] = unit(
    wet.reduce((s, o) => s + o.u[0], 0),
    wet.reduce((s, o) => s + o.u[1], 0),
  );
  const cells = clamp(Math.round((2 * half) / 14), 90, 220);
  const step = (2 * half) / cells;
  const row = cells + 1;
  const heights = new Float32Array(row * row);
  const sea = new Float32Array(row * row).fill(-9999);
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const x = -half + i * step;
      const y = -half + j * step;
      const k = j * row + i;
      const kx = (x - knollAt[0]) / knollSize;
      const ky = (y - knollAt[1]) / knollSize;
      heights[k] =
        ((gx * x + gy * y) / 1000) * 1.6 +
        swell * n1(x / 900, y / 900) +
        swell * 0.35 * n1(x / 310 + 9, y / 310) +
        (knoll > 0 ? knoll * dexp(-(kx * kx + ky * ky)) : 0);
      if (lines.length === 0) continue;
      let v = -9999;
      for (const l of lines) v = Math.max(v, x * l.u[0] + y * l.u[1] - l.at);
      const along = (y * sx - x * sy) / 380;
      const cove = Math.max(0, 1 - along * along);
      if (v > -300) v += bay * cove * cove;
      sea[k] =
        v +
        85 * n3(x / 420, y / 420) +
        26 * n3(x / 130, y / 130 + 5) +
        Math.min(half, 900) * swing * n3(x / (half * 1.3) + 3, y / (half * 1.3));
    }
  }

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
  const reaches = new Buckets<{ a: Point; b: Point; half: number }>(80, half);
  for (const r of rivers) {
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!;
      const b = r.line[i]!;
      const n = Math.max(1, Math.ceil(span(b[0] - a[0], b[1] - a[1]) / 60));
      for (let q = 0; q < n; q++) {
        const p = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const mid = p((q + 0.5) / n);
        if (Math.abs(mid[0]) > half * 1.1 || Math.abs(mid[1]) > half * 1.1) continue;
        reaches.add(mid[0], mid[1], { a: p(q / n), b: p((q + 1) / n), half: r.width / 2 });
      }
    }
  }
  const height = (x: number, y: number): number => sample(heights, x, y);
  const shore = lines.length > 0;
  const water = (x: number, y: number): number => {
    let v = shore ? sample(sea, x, y) : -9999;
    reaches.each(x, y, RIVER_REACH + 40, (s) => {
      const d = s.half - toStretch(x, y, s.a, s.b);
      if (d > v && d > -RIVER_REACH) v = d;
    });
    return v;
  };
  const inSea = (x: number, y: number): boolean => shore && sample(sea, x, y) > -4;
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

  let core: Point = [0, 0];
  let best = -Infinity;
  for (let y = -240; y <= 240; y += 20) {
    for (let x = -240; x <= 240; x += 20) {
      const v = water(x, y);
      if (v > -28) continue;
      const [a, b] = slope(x, y);
      const by = (v > -400 ? 60 - Math.abs(-v - 70) * 0.35 : -60) * (high ? 0.3 : 1);
      const score = by - span(a, b) * 380 - span(x, y) * 0.12 + (hill ? height(x, y) * 1.4 : 0);
      if (score > best) {
        best = score;
        core = [x, y];
      }
    }
  }
  return {
    half,
    cells,
    step,
    high: heights,
    sea,
    rivers,
    shore,
    coast,
    hill,
    rough,
    biome: g.biome[c]!,
    core,
    height,
    slope,
    water,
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
