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

/** Value noise on a lattice of `cells` x `cells` that wraps, so it tiles exactly. */
function periodicNoise(x: number, y: number, cells: number, salt: number): number {
  const fx = (x / PAPER_SIZE) * cells;
  const fy = (y / PAPER_SIZE) * cells;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const at = (i: number, j: number): number => hash(i % cells, j % cells, salt);
  const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
  const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

/**
 * The coarse unevenness: lattices of 3, 5, 9 and 17 cells per texture (none a power of two, so
 * no two share an alignment), with the weight on the finer ones so no blotch dominates, all
 * read through a slowly bending domain so the lattices' axes do not show.
 */
function unevenness(x: number, y: number): number {
  const wx = (periodicNoise(x, y, 6, 11) - 0.5) * 0.05 * PAPER_SIZE;
  const wy = (periodicNoise(x, y, 6, 12) - 0.5) * 0.05 * PAPER_SIZE;
  // Wrapping keeps the warped coordinates inside the period, so the texture stays seamless.
  const u = (((x + wx) % PAPER_SIZE) + PAPER_SIZE) % PAPER_SIZE;
  const v = (((y + wy) % PAPER_SIZE) + PAPER_SIZE) % PAPER_SIZE;
  return (
    0.06 * periodicNoise(u, v, 3, 1) +
    0.1 * periodicNoise(u, v, 5, 2) +
    0.2 * periodicNoise(u, v, 9, 5) +
    0.28 * periodicNoise(u, v, 17, 6) +
    0.2 * periodicNoise(u, v, 41, 3) +
    0.16 * periodicNoise(u, v, 128, 4)
  );
}

/**
 * The paper's mottling as 512 x 512 RGBA pixels: pale blotches and a few darker stains of
 * several sizes, plus a fine grain, as transparent ink over any base colour. Fixed seed, no
 * random source, and seamless: every layer wraps at the texture's edge.
 */
export function paperPixels(): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(PAPER_SIZE * PAPER_SIZE * 4));
  for (let y = 0; y < PAPER_SIZE; y++) {
    for (let x = 0; x < PAPER_SIZE; x++) {
      const v = (unevenness(x, y) - 0.5) * 3.4 + (hash(x, y, 9) - 0.5) * 0.22;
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
  const canvas = document.createElement("canvas");
  canvas.width = PAPER_SIZE;
  canvas.height = PAPER_SIZE;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("A 2D canvas is not available");
  c.putImageData(new ImageData(paperPixels(), PAPER_SIZE, PAPER_SIZE), 0, 0);
  const pattern = ctx.createPattern(canvas, "repeat");
  if (!pattern) throw new Error("The paper pattern could not be created");
  cached = pattern;
  return pattern;
}
