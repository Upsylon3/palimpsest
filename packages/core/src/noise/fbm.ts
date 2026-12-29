import type { Noise2D } from "./gradient-noise";
import type { Noise3D } from "./noise3";

function checkOctaves(octaves: number): void {
  if (!Number.isInteger(octaves) || octaves < 1) {
    throw new RangeError(`octaves must be an integer >= 1, got ${octaves}`);
  }
}

function checkPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a finite number > 0, got ${value}`);
  }
}

/** Fractal sum of `noise`, normalised to [-1, 1]. */
export function fbm(
  noise: Noise2D,
  x: number,
  y: number,
  octaves: number,
  lacunarity = 2,
  gain = 0.5,
): number {
  checkOctaves(octaves);
  checkPositive("lacunarity", lacunarity);
  checkPositive("gain", gain);
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq + i * 17.31, y * freq + i * 41.87);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return Math.max(-1, Math.min(1, sum / norm));
}

/** `fbm` in space. */
export function fbm3(
  noise: Noise3D,
  x: number,
  y: number,
  z: number,
  octaves: number,
  lacunarity = 2,
  gain = 0.5,
): number {
  checkOctaves(octaves);
  checkPositive("lacunarity", lacunarity);
  checkPositive("gain", gain);
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq + i * 17.31, y * freq + i * 41.87, z * freq + i * 29.53);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return Math.max(-1, Math.min(1, sum / norm));
}

/** Ridged fractal sum of `noise` (lacunarity 2, gain 0.5), in [0, 1]. */
export function ridged(noise: Noise2D, x: number, y: number, octaves: number): number {
  checkOctaves(octaves);
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const r = 1 - Math.abs(noise(x * freq + i * 17.31, y * freq + i * 41.87));
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return Math.max(0, Math.min(1, sum / norm));
}

/** `ridged` in space. */
export function ridged3(noise: Noise3D, x: number, y: number, z: number, octaves: number): number {
  checkOctaves(octaves);
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const r = 1 - Math.abs(noise(x * freq + i * 17.31, y * freq + i * 41.87, z * freq + i * 29.53));
    sum += amp * r * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return Math.max(0, Math.min(1, sum / norm));
}
