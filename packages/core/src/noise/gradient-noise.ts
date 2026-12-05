import { TAU, dcos, dsin } from "../math/dmath";
import type { Prng } from "../rng/prng";

/** A 2D noise field: pure, deterministic, values in [-1, 1]. */
export type Noise2D = (x: number, y: number) => number;

const GRADIENT_COUNT = 16;
const SQRT2 = 1.4142135623730951;

const GRAD_X = new Float64Array(GRADIENT_COUNT);
const GRAD_Y = new Float64Array(GRADIENT_COUNT);
for (let k = 0; k < GRADIENT_COUNT; k++) {
  const angle = (k * TAU) / GRADIENT_COUNT;
  GRAD_X[k] = dcos(angle);
  GRAD_Y[k] = dsin(angle);
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Creates a 2D Perlin-style gradient noise. The permutation is drawn from `rng` once,
 * at creation; the returned function is pure and allocation-free.
 */
export function createNoise2D(rng: Prng): Noise2D {
  const base: number[] = [];
  for (let i = 0; i < 256; i++) base.push(i);
  rng.shuffle(base);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255]!;

  return (x, y) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const dx = x - fx;
    const dy = y - fy;
    const xi = fx & 255;
    const yi = fy & 255;

    const a = perm[xi]! + yi;
    const b = perm[xi + 1]! + yi;
    const g00 = perm[perm[a]!]! & 15;
    const g10 = perm[perm[b]!]! & 15;
    const g01 = perm[perm[a + 1]!]! & 15;
    const g11 = perm[perm[b + 1]!]! & 15;

    const n00 = GRAD_X[g00]! * dx + GRAD_Y[g00]! * dy;
    const n10 = GRAD_X[g10]! * (dx - 1) + GRAD_Y[g10]! * dy;
    const n01 = GRAD_X[g01]! * dx + GRAD_Y[g01]! * (dy - 1);
    const n11 = GRAD_X[g11]! * (dx - 1) + GRAD_Y[g11]! * (dy - 1);

    const u = fade(dx);
    const v = fade(dy);
    const top = n00 + u * (n10 - n00);
    const bottom = n01 + u * (n11 - n01);
    const value = (top + v * (bottom - top)) * SQRT2;
    return Math.max(-1, Math.min(1, value));
  };
}
