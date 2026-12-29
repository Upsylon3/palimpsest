import type { FlatGeography } from "@palimpsest/core";

/** The heights of a world on a square grid, small enough to travel with the atlas scene. */
export interface HeightGrid {
  width: number;
  height: number;
  /** Km between two samples. Sample (i, j) lies at ((i - 2) * step, (j - 2) * step). */
  step: number;
  /** Metres, row by row. */
  metres: Float32Array;
}

/** Samples of margin on the west and north side, so that the spline never runs off the grid. */
const MARGIN = 2;
/** The sea floor counts as this deep: the shading of a coast must not show the depths. */
const SEA_FLOOR = -60;
/** How far a cell's height reaches, in cell spacings. */
const REACH = 1.9;

/**
 * The heights of the cells spread over a grid, smooth from one cell to the next. Its step is
 * `share` of a cell's size: half of it keeps all there is, a whole one is made four times as fast.
 */
export function buildHeightGrid(
  { mesh, elevation }: Pick<FlatGeography, "mesh" | "elevation">,
  share = 0.5,
): HeightGrid {
  const spacing = Math.sqrt((mesh.width * mesh.height) / mesh.cellCount);
  const step = share * spacing;
  const width = Math.ceil(mesh.width / step) + 2 * MARGIN + 1;
  const height = Math.ceil(mesh.height / step) + 2 * MARGIN + 1;
  const metres = new Float32Array(width * height);
  const weight = new Float32Array(width * height);
  const reach = REACH * spacing;
  for (let c = 0; c < mesh.cellCount; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const value = Math.max(SEA_FLOOR, elevation[c]!);
    const i0 = Math.max(0, Math.ceil((x - reach) / step) + MARGIN);
    const i1 = Math.min(width - 1, Math.floor((x + reach) / step) + MARGIN);
    const j0 = Math.max(0, Math.ceil((y - reach) / step) + MARGIN);
    const j1 = Math.min(height - 1, Math.floor((y + reach) / step) + MARGIN);
    for (let j = j0; j <= j1; j++) {
      const dy = (j - MARGIN) * step - y;
      for (let i = i0; i <= i1; i++) {
        const dx = (i - MARGIN) * step - x;
        const q = 1 - (dx * dx + dy * dy) / (reach * reach);
        if (q <= 0) continue;
        const w = q * q * q * q;
        metres[j * width + i]! += w * value;
        weight[j * width + i]! += w;
      }
    }
  }
  for (let i = 0; i < metres.length; i++) {
    metres[i] = weight[i]! > 0 ? metres[i]! / weight[i]! : 0;
  }
  return { width, height, step, metres };
}

function hash(x: number, y: number, octave: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(octave, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 24;
}

/** 256 directions for the gradient noise. */
const DIRECTIONS = Float32Array.from({ length: 512 }, (_, i) => {
  const turn = ((i >> 1) / 256) * 2 * Math.PI;
  return i % 2 === 0 ? Math.cos(turn) : Math.sin(turn);
});

/** Gradient noise at (x, y): its value and its slope in x and y, left in `noise`. */
const noise = new Float64Array(3);
function noiseAt(x: number, y: number, octave: number): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx * (fx - 2) + 1);
  const dv = 30 * fy * fy * (fy * (fy - 2) + 1);
  const a = 2 * hash(x0, y0, octave);
  const b = 2 * hash(x0 + 1, y0, octave);
  const c = 2 * hash(x0, y0 + 1, octave);
  const d = 2 * hash(x0 + 1, y0 + 1, octave);
  const ax = DIRECTIONS[a]!;
  const ay = DIRECTIONS[a + 1]!;
  const bx = DIRECTIONS[b]!;
  const by = DIRECTIONS[b + 1]!;
  const cx = DIRECTIONS[c]!;
  const cy = DIRECTIONS[c + 1]!;
  const dx = DIRECTIONS[d]!;
  const dy = DIRECTIONS[d + 1]!;
  const va = ax * fx + ay * fy;
  const vb = bx * (fx - 1) + by * fy;
  const vc = cx * fx + cy * (fy - 1);
  const vd = dx * (fx - 1) + dy * (fy - 1);
  const k = va - vb - vc + vd;
  noise[0] = va + u * (vb - va) + v * (vc - va) + u * v * k;
  noise[1] =
    ax + u * (bx - ax) + v * (cx - ax) + u * v * (ax - bx - cx + dx) + du * (vb - va + v * k);
  noise[2] =
    ay + u * (by - ay) + v * (cy - ay) + u * v * (ay - by - cy + dy) + dv * (vc - va + u * k);
}

/** The longest wave of the detail between the cells, km: a few cells. */
const LONGEST = 46;
const OCTAVES = 8;
/** Octaves shorter than this many pixels would only be noise. */
const SHORTEST_PX = 2.4;

/**
 * The shape of the ground between the cells, about -1 to 1. Each octave is turned against the last,
 * so that no grid shows, and is weaker where the ground is steep already, as worn mountains are.
 * The two longest waves are plain hills, the shorter ones run into crests, a little blunt.
 */
function detailAt(xKm: number, yKm: number, pxKm: number): number {
  let x = xKm / LONGEST;
  let y = yKm / LONGEST;
  let length = LONGEST;
  let size = 1;
  let sum = 0;
  let slopeX = 0;
  let slopeY = 0;
  for (let k = 0; k < OCTAVES && length > SHORTEST_PX * pxKm; k++) {
    noiseAt(x, y, 31 + k);
    const n = noise[0]!;
    const crest = Math.sqrt(n * n + 0.012);
    const hills = k < 2;
    const turn = hills ? 1 : -n / crest;
    slopeX += turn * noise[1]! * 1.3;
    slopeY += turn * noise[2]! * 1.3;
    sum += (size * (hills ? 0.9 * n : 0.3 - crest)) / (1 + 0.7 * (slopeX ** 2 + slopeY ** 2));
    size /= 2;
    length /= 2;
    const turned = 2 * (0.8 * x - 0.6 * y);
    y = 2 * (0.6 * x + 0.8 * y);
    x = turned;
  }
  return sum;
}

/** Height of the detail in metres: low hills everywhere, up to this much more in high mountains. */
const DETAIL_LOW = 90;
const DETAIL_HIGH = 2600;
/** Metres between which the ground turns from hills into mountains. */
const HILLS_END = 120;
const MOUNTAINS_FULL = 1820;
/** How many times higher than it is the ground looks to the light. */
const EXAGGERATION = 9;

/** The weights of the four samples around a point `t` of the way from the second to the third. */
function spline(t: number): readonly [number, number, number, number] {
  const u = 1 - t;
  return [
    (u * u * u) / 6,
    (3 * t * t * t - 6 * t * t + 4) / 6,
    (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6,
    (t * t * t) / 6,
  ];
}

/**
 * The shade on `n` by `rows` pixels of `pxKm` km each, from the corner (left, top) in km, with light
 * from the north-west: RGBA, brown where a slope turns away from the light, pale where it faces
 * it, clear where it is flat. It is stronger on a small-scale map, where slopes are averaged out.
 */
export function shadeOf(
  grid: HeightGrid,
  left: number,
  top: number,
  pxKm: number,
  n: number,
  rows = n,
): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, step, metres } = grid;
  // Heights with one pixel more on every side, for the slopes.
  const side = n + 2;
  const heights = new Float32Array(side * (rows + 2));
  const columns = new Int32Array(side);
  const across: (readonly [number, number, number, number])[] = [];
  for (let i = 0; i < side; i++) {
    const at = (left + (i - 0.5) * pxKm) / step + MARGIN;
    const cell = Math.floor(at);
    columns[i] = cell - 1;
    across.push(spline(at - cell));
  }
  const first = columns[0]!;
  const row = new Float32Array(columns[side - 1]! + 4 - first);
  for (let j = 0; j < rows + 2; j++) {
    const yKm = top + (j - 0.5) * pxKm;
    const at = yKm / step + MARGIN;
    const cell = Math.floor(at);
    const down = spline(at - cell);
    row.fill(0);
    for (let q = 0; q < 4; q++) {
      const line = Math.min(height - 1, Math.max(0, cell - 1 + q)) * width;
      for (let k = 0; k < row.length; k++) {
        row[k]! += down[q]! * metres[line + Math.min(width - 1, Math.max(0, first + k))]!;
      }
    }
    for (let i = 0; i < side; i++) {
      const w = across[i]!;
      const k = columns[i]! - first;
      const base = w[0] * row[k]! + w[1] * row[k + 1]! + w[2] * row[k + 2]! + w[3] * row[k + 3]!;
      const high = Math.min(1, Math.max(0, (base - HILLS_END) / (MOUNTAINS_FULL - HILLS_END)));
      const rough = DETAIL_LOW + DETAIL_HIGH * high * high * (3 - 2 * high);
      heights[j * side + i] = base + rough * detailAt(left + (i - 0.5) * pxKm, yKm, pxKm);
    }
  }
  const out = new Uint8ClampedArray(4 * n * rows);
  const steepness = EXAGGERATION / 1000 / (2 * pxKm);
  const flat = Math.SQRT1_2;
  const shadow = Math.min(1.6, Math.max(1.05, 1.4 + 0.1 * Math.log2(pxKm)));
  const light = 0.88 * shadow;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const c = (j + 1) * side + i + 1;
      const gx = (heights[c + 1]! - heights[c - 1]!) * steepness;
      const gy = (heights[c + side]! - heights[c - side]!) * steepness;
      const lit = ((gx + gy) / 2 + flat) / Math.sqrt(1 + gx * gx + gy * gy) - flat;
      const p = 4 * (j * n + i);
      if (lit < 0) {
        out[p] = 84;
        out[p + 1] = 62;
        out[p + 2] = 44;
        out[p + 3] = 255 * Math.min(0.62, -lit * shadow);
      } else {
        out[p] = 255;
        out[p + 1] = 252;
        out[p + 2] = 238;
        out[p + 3] = 255 * Math.min(0.6, lit * light);
      }
    }
  }
  return out;
}
