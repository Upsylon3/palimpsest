/** Noise over a map, read by its cells, so that a flat map and a round one ask for it alike. */
import { fbm, fbm3, ridged, ridged3 } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import { createNoise3D } from "../noise/noise3";
import type { Prng } from "../rng/prng";
import type { FlatMeshData, MeshData, RoundMeshData } from "./mesh";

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
/** How far ridges bend, in waves, and where the other parts of the bend are read. */
const BEND = 0.6;
const BEND_OCTAVES = 3;
const BEND_ASIDE: NoiseOptions = { shift: [31.7, 47.3] };
const BEND_AGAIN: NoiseOptions = { shift: [71.9, 13.1] };

export const createMapNoise = (mesh: MeshData, rng: Prng): MapNoise =>
  mesh.kind === "flat" ? flatNoise(mesh, rng) : roundNoise(mesh, rng);

function flatNoise({ x, y }: FlatMeshData, rng: Prng): MapNoise {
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

/** Noise that fills space, read where the ground of the planet passes through it: no seam, no pole. */
function roundNoise({ spaceX, spaceY, spaceZ }: RoundMeshData, rng: Prng): MapNoise {
  const noise = createNoise3D(rng);
  return {
    at(cell, km, octaves, o) {
      const x = spaceX[cell]! / km;
      const y = spaceY[cell]! / km;
      const z = spaceZ[cell]! / km;
      if (o === undefined) return fbm3(noise, x, y, z, octaves);
      const [u, v] = o.shift ?? NOWHERE_ELSE;
      return fbm3(noise, x + u, y + v, z, octaves, o.lacunarity, o.gain);
    },
    ridges(cell, km, octaves, warp) {
      const x = spaceX[cell]! / km + BEND * warp.at(cell, km, BEND_OCTAVES);
      const y = spaceY[cell]! / km + BEND * warp.at(cell, km, BEND_OCTAVES, BEND_ASIDE);
      const z = spaceZ[cell]! / km + BEND * warp.at(cell, km, BEND_OCTAVES, BEND_AGAIN);
      return ridged3(noise, x, y, z, octaves);
    },
  };
}
