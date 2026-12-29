import type { Prng } from "../rng/prng";

/** A noise field in space: pure, deterministic, values in [-1, 1]. */
export type Noise3D = (x: number, y: number, z: number) => number;

/** The middles of the twelve edges of a cube; four of them come twice, to make sixteen. */
const DIRECTIONS = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
  [1, 1, 0],
  [-1, 1, 0],
  [0, -1, 1],
  [0, -1, -1],
] as const;
const GRAD_X = Float64Array.from(DIRECTIONS, (d) => d[0]);
const GRAD_Y = Float64Array.from(DIRECTIONS, (d) => d[1]);
const GRAD_Z = Float64Array.from(DIRECTIONS, (d) => d[2]);

/** Spreads the values as widely as those of the noise in the plane (measured). */
const SPREAD = 1.2;

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise in space, for places on a sphere. The permutation is drawn from `rng` once. */
export function createNoise3D(rng: Prng): Noise3D {
  const base = Array.from({ length: 256 }, (_, i) => i);
  rng.shuffle(base);
  const perm = Uint8Array.from({ length: 512 }, (_, i) => base[i & 255]!);
  const slope = (hash: number, x: number, y: number, z: number): number => {
    const g = perm[hash]! & 15;
    return GRAD_X[g]! * x + GRAD_Y[g]! * y + GRAD_Z[g]! * z;
  };
  return (x, y, z) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const dx = x - fx;
    const dy = y - fy;
    const dz = z - fz;
    const yi = fy & 255;
    const zi = fz & 255;
    const a = perm[fx & 255]! + yi;
    const b = perm[(fx & 255) + 1]! + yi;
    const a0 = perm[a]! + zi;
    const a1 = perm[a + 1]! + zi;
    const b0 = perm[b]! + zi;
    const b1 = perm[b + 1]! + zi;
    const u = fade(dx);
    const v = fade(dy);
    const w = fade(dz);
    const mix = (from: number, to: number, t: number): number => from + t * (to - from);
    const low = mix(
      mix(slope(a0, dx, dy, dz), slope(b0, dx - 1, dy, dz), u),
      mix(slope(a1, dx, dy - 1, dz), slope(b1, dx - 1, dy - 1, dz), u),
      v,
    );
    const high = mix(
      mix(slope(a0 + 1, dx, dy, dz - 1), slope(b0 + 1, dx - 1, dy, dz - 1), u),
      mix(slope(a1 + 1, dx, dy - 1, dz - 1), slope(b1 + 1, dx - 1, dy - 1, dz - 1), u),
      v,
    );
    return Math.max(-1, Math.min(1, mix(low, high, w) * SPREAD));
  };
}
