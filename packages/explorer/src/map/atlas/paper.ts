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

/**
 * The coarse unevenness: lattices of 3, 5, 9 and 17 cells per texture (none a power of two, so
 * no two share an alignment), with the weight on the finer ones so no blotch dominates, all
 * read through a slowly bending domain so the lattices' axes do not show.
 */
function unevenness(): Noise {
  const [bendX, bendY] = [periodicNoise(6, 11), periodicNoise(6, 12)];
  const [a, b, c] = [periodicNoise(3, 1), periodicNoise(5, 2), periodicNoise(9, 5)];
  const [d, e, f] = [periodicNoise(17, 6), periodicNoise(41, 3), periodicNoise(128, 4)];
  return (x, y) => {
    const wx = (bendX(x, y) - 0.5) * 0.05 * PAPER_SIZE;
    const wy = (bendY(x, y) - 0.5) * 0.05 * PAPER_SIZE;
    // Wrapping keeps the warped coordinates inside the period, so the texture stays seamless.
    const u = wrapped(x + wx);
    const v = wrapped(y + wy);
    return (
      0.06 * a(u, v) +
      0.1 * b(u, v) +
      0.2 * c(u, v) +
      0.28 * d(u, v) +
      0.2 * e(u, v) +
      0.16 * f(u, v)
    );
  };
}

/**
 * The paper's mottling as 512 x 512 RGBA pixels: pale blotches and a few darker stains of
 * several sizes, plus a fine grain, as transparent ink over any base colour. Fixed seed, no
 * random source, and seamless: every layer wraps at the texture's edge.
 */
export function paperPixels(): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(PAPER_SIZE * PAPER_SIZE * 4));
  const uneven = unevenness();
  for (let y = 0; y < PAPER_SIZE; y++) {
    for (let x = 0; x < PAPER_SIZE; x++) {
      const v = (uneven(x, y) - 0.5) * 3.4 + (hash(x, y, 9) - 0.5) * 0.22;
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

export type Paper = Uint8ClampedArray<ArrayBuffer>;

let made: Paper | null = null;
let cached: CanvasPattern | null = null;

/** The texture's pixels if they have been made here: whoever has them can hand them on. */
export const madePaper = (): Paper | null => made;

/** Takes the texture from a worker or from the page, so that it is not made twice. */
export function givePaper(pixels: Paper): void {
  made = pixels;
}

/** The seamless 512 px paper pattern, made once per session. */
export function createPaperPattern(ctx: CanvasRenderingContext2D): CanvasPattern {
  if (cached) return cached;
  made ??= paperPixels();
  const canvas = makeCanvas(PAPER_SIZE, PAPER_SIZE);
  const c = context2d(canvas);
  if (!c) throw new Error("A 2D canvas is not available");
  c.putImageData(new ImageData(made, PAPER_SIZE, PAPER_SIZE), 0, 0);
  const pattern = ctx.createPattern(canvas, "repeat");
  if (!pattern) throw new Error("The paper pattern could not be created");
  cached = pattern;
  return pattern;
}
