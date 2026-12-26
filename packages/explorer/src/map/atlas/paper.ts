import { context2d, makeCanvas } from "../canvas.js";

export const PAPER_SIZE = 512;
const SEED = 0x5eed1e57;

/** A 32-bit integer hash to [0, 1). */
function hash(x: number, y: number, salt: number): number {
  let h =
    (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1) ^ SEED) >>>
    0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

type Noise = (x: number, y: number) => number;

/** A coordinate that lies less than one period outside the texture, inside it. */
const wrapped = (u: number): number =>
  u < 0 ? u + PAPER_SIZE : u >= PAPER_SIZE ? u - PAPER_SIZE : u;

/** Value noise on a lattice of `cells` x `cells` that wraps, so it tiles exactly. */
function periodicNoise(cells: number, salt: number): Noise {
  const lattice = new Float64Array(cells * cells);
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) lattice[j * cells + i] = hash(i, j, salt);
  return (x, y) => {
    const fx = (x / PAPER_SIZE) * cells;
    const fy = (y / PAPER_SIZE) * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const x1 = x0 + 1 === cells ? 0 : x0 + 1;
    const above = y0 * cells;
    const below = y0 + 1 === cells ? 0 : above + cells;
    const top = lattice[above + x0]! * (1 - sx) + lattice[above + x1]! * sx;
    const bottom = lattice[below + x0]! * (1 - sx) + lattice[below + x1]! * sx;
    return top * (1 - sy) + bottom * sy;
  };
}

/** What changes slowly is worked out at every so many pixels, and evenly in between. */
const COARSE = 4;
const CORNERS = PAPER_SIZE / COARSE;

/** A noise at the corners of a coarse grid, and the values between them along one row at a time. */
class CoarseNoise {
  private readonly at = new Float32Array(CORNERS * CORNERS);
  private readonly row = new Float32Array(CORNERS + 1);
  private y = -1;

  constructor(noise: Noise) {
    for (let j = 0; j < CORNERS; j++)
      for (let i = 0; i < CORNERS; i++) this.at[j * CORNERS + i] = noise(i * COARSE, j * COARSE);
  }

  goTo(y: number): void {
    if (y === this.y) return;
    this.y = y;
    const j = Math.floor(y / COARSE);
    const t = y / COARSE - j;
    const [above, below] = [j * CORNERS, ((j + 1) % CORNERS) * CORNERS];
    for (let i = 0; i <= CORNERS; i++) {
      const k = i % CORNERS;
      this.row[i] = this.at[above + k]! * (1 - t) + this.at[below + k]! * t;
    }
  }

  read(x: number): number {
    const i = x >> 2;
    const t = (x & 3) / COARSE;
    return this.row[i]! * (1 - t) + this.row[i + 1]! * t;
  }
}

/**
 * Fills `out` with the unevenness of a row of the paper: lattices of 3, 5, 9 and 17 cells per
 * texture (none a power of two, so no two share an alignment), with the weight on the finer ones so
 * no blotch dominates, all read through a slowly bending domain so the lattices' axes do not show.
 */
function unevenness(): (y: number, out: Float32Array) => void {
  const bent = (cells: number, salt: number): CoarseNoise => {
    const noise = periodicNoise(cells, salt);
    return new CoarseNoise((x, y) => (noise(x, y) - 0.5) * 0.05 * PAPER_SIZE);
  };
  const [bendX, bendY] = [bent(6, 11), bent(6, 12)];
  const [a, b, c] = [periodicNoise(3, 1), periodicNoise(5, 2), periodicNoise(9, 5)];
  const [d, e, f] = [periodicNoise(17, 6), periodicNoise(41, 3), periodicNoise(128, 4)];
  // Wrapping keeps the warped coordinates inside the period, so the texture stays seamless.
  const blotches = new CoarseNoise((x, y) => {
    bendX.goTo(y);
    bendY.goTo(y);
    const [u, v] = [wrapped(x + bendX.read(x)), wrapped(y + bendY.read(x))];
    return 0.06 * a(u, v) + 0.1 * b(u, v) + 0.2 * c(u, v) + 0.28 * d(u, v);
  });
  return (y, out) => {
    for (const noise of [bendX, bendY, blotches]) noise.goTo(y);
    for (let x = 0; x < PAPER_SIZE; x++) {
      const u = wrapped(x + bendX.read(x));
      const v = wrapped(y + bendY.read(x));
      out[x] = blotches.read(x) + 0.2 * e(u, v) + 0.16 * f(u, v);
    }
  };
}

/**
 * The paper's mottling as 512 x 512 RGBA pixels: pale blotches and a few darker stains of
 * several sizes, plus a fine grain, as transparent ink over any base colour. Fixed seed, no
 * random source, and seamless: every layer wraps at the texture's edge.
 */
export function paperPixels(): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(PAPER_SIZE * PAPER_SIZE * 4));
  const read = unevenness();
  const uneven = new Float32Array(PAPER_SIZE);
  for (let y = 0; y < PAPER_SIZE; y++) {
    read(y, uneven);
    for (let x = 0; x < PAPER_SIZE; x++) {
      const v = (uneven[x]! - 0.5) * 3.4 + (hash(x, y, 9) - 0.5) * 0.22;
      const o = (y * PAPER_SIZE + x) * 4;
      if (v >= 0) {
        out[o] = 255;
        out[o + 1] = 251;
        out[o + 2] = 236;
        out[o + 3] = Math.min(1, v) * 0.4 * 255;
      } else {
        out[o] = 138;
        out[o + 1] = 112;
        out[o + 2] = 76;
        out[o + 3] = Math.min(1, -v) * 0.16 * 255;
      }
    }
  }
  return out;
}

let cached: CanvasPattern | null = null;

/** The seamless 512 px paper pattern, made once per session. */
export function createPaperPattern(ctx: CanvasRenderingContext2D): CanvasPattern {
  if (cached) return cached;
  const canvas = makeCanvas(PAPER_SIZE, PAPER_SIZE);
  const c = context2d(canvas);
  if (!c) throw new Error("A 2D canvas is not available");
  c.putImageData(new ImageData(paperPixels(), PAPER_SIZE, PAPER_SIZE), 0, 0);
  const pattern = ctx.createPattern(canvas, "repeat");
  if (!pattern) throw new Error("The paper pattern could not be created");
  cached = pattern;
  return pattern;
}
