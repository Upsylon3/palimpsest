/** Noise over a map, read by its cells, so that a flat map and a round one ask for it alike. */
import { fbm, ridged } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import type { MeshData } from "./mesh";

export interface NoiseOptions {
  /** Reads the noise elsewhere, in waves: two fields from one noise. */
  shift?: readonly [number, number];
  lacunarity?: number;
  gain?: number;
}

export interface MapNoise {
  /** Waves at most `km` wide, in [-1, 1]. */
  at(cell: number, km: number, octaves: number, o?: NoiseOptions): number;
  /** Ridges `km` apart, bent by `warp`, in [0, 1]. */
  ridges(cell: number, km: number, octaves: number, warp: MapNoise): number;
}

const NOWHERE_ELSE = [0, 0] as const;
/** How far ridges bend, in waves, and where the second half of the bend is read. */
const BEND = 0.6;
const BEND_OCTAVES = 3;
const BEND_ASIDE: NoiseOptions = { shift: [31.7, 47.3] };

export function createMapNoise(mesh: MeshData, rng: Prng): MapNoise {
  if (mesh.kind !== "flat") throw new Error("a round map has no noise yet");
  const { x, y } = mesh;
  const noise = createNoise2D(rng);
  return {
    at(cell, km, octaves, o) {
      if (o === undefined) return fbm(noise, x[cell]! / km, y[cell]! / km, octaves);
      const [east, south] = o.shift ?? NOWHERE_ELSE;
      const [u, v] = [x[cell]! / km + east, y[cell]! / km + south];
      return fbm(noise, u, v, octaves, o.lacunarity, o.gain);
    },
    ridges(cell, km, octaves, warp) {
      const rx = x[cell]! / km + BEND * warp.at(cell, km, BEND_OCTAVES);
      const ry = y[cell]! / km + BEND * warp.at(cell, km, BEND_OCTAVES, BEND_ASIDE);
      return ridged(noise, rx, ry, octaves);
    },
  };
}
