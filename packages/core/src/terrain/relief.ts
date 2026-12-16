/**
 * The relief each boundary type makes from the spread of its influence: mountain belts, trenches,
 * rifts, ridges and island arcs. Part of the elevation stage (elevation.ts).
 */
import type { Mesh } from "../geometry/mesh";
import { dexp } from "../math/dmath";
import { fbm } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import { CONTINENT_COLLISION, ISLAND_ARC, OCEAN_CONTINENT_LAND } from "./boundary-stress";
import type { Spread } from "./spread";

/** Trenches, rifts and ridges: amplitude and e-folding length (km) of an exponential falloff. */
const AMPLITUDE = [0, 0, 0, -0.3, 0, -0.25, 0.15];
const LENGTH = [1, 1, 1, 100, 1, 150, 200];
// Island arcs: a narrow submarine ridge (a Gaussian of half-width ARC_WIDTH km on the boundary)
// that only breaks the surface where an island noise of scale ARC_ISLAND_KM rises from
// ARC_ISLAND_FROM to ARC_ISLAND_TO, so arcs become chains of separate islands instead of long
// plateaus.
const ARC = 2.0;
const ARC_WIDTH = 50;
export const ARC_ISLAND_KM = 110;
export const ARC_ISLAND_FROM = 0.15;
export const ARC_ISLAND_TO = 0.4;
// Mountain belts (continent collisions, and the land side of ocean-continent boundaries): a narrow
// crest, a Gaussian of half-width CREST_WIDTH km centred CREST_OFFSET km inland of the boundary,
// over a broad, lower belt of hills falling off exponentially (BELT_LENGTH km) on both sides of it.
// The edge of a continental plate lies on the margin, below the sea, so a coastal range stands well
// inland of its ocean-continent boundary.
const CREST = [0, 1.0, 0.8, 0, 0, 0, 0];
const CREST_OFFSET = [0, 0, 220, 0, 0, 0, 0];
const CREST_WIDTH = [1, 80, 70, 1, 1, 1, 1];
const BELT = [0, 0.3, 0.25, 0, 0, 0, 0];
const BELT_LENGTH = [1, 250, 200, 1, 1, 1, 1];
/**
 * Mountain belts saturate with the convergence speed v as v (1 + STRESS_HALF) / (v + STRESS_HALF):
 * full height at speed 1, and still most of it at slow boundaries, so a range keeps its height
 * along the boundary instead of peaking where the plates meet fastest.
 */
const STRESS_HALF = 0.25;
/** Influence reaches zero at this many e-folding lengths of its own type. */
const CUTOFF_LENGTHS = 4;
const CUTOFF_FLOOR = dexp(-CUTOFF_LENGTHS);

/** Exponential falloff with e-folding length `length`, reaching zero at CUTOFF_LENGTHS lengths. */
function falloff(d: number, length: number): number {
  return Math.max(0, (dexp(-d / length) - CUTOFF_FLOOR) / (1 - CUTOFF_FLOOR));
}

/** Plate-boundary relief: `uplift` for belts, trenches, rifts and ridges, `arc` for island arcs. */
export interface Relief {
  uplift: Float64Array;
  arc: Float64Array;
}

/** Uplift with a warped distance (not yet blurred). */
export function boundaryRelief(mesh: Mesh, rng: Prng, spread: Spread): Relief {
  const n = mesh.cellCount;
  const { dist, done, srcStress, srcType } = spread;
  const warp = createNoise2D(rng.fork("warp"));
  const massif = createNoise2D(rng.fork("massif"));
  const uplift = new Float64Array(n);
  const arc = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    if (done[c] === 0) continue;
    const t = srcType[c]!;
    const w = 1 + 0.35 * fbm(warp, mesh.x[c]! / 400, mesh.y[c]! / 400, 3);
    const dw = Math.max(0, dist[c]! * w);
    const strength = Math.abs(srcStress[c]!);
    let value: number;
    if (t === CONTINENT_COLLISION || t === OCEAN_CONTINENT_LAND) {
      const off = dw - CREST_OFFSET[t]!;
      const q = off / CREST_WIDTH[t]!;
      // Peaks and saddles along the crest.
      const along = 0.7 + 0.6 * fbm(massif, mesh.x[c]! / 350, mesh.y[c]! / 350, 3);
      const height =
        CREST[t]! * along * dexp(-q * q) + BELT[t]! * falloff(Math.abs(off), BELT_LENGTH[t]!);
      value = ((strength * (1 + STRESS_HALF)) / (strength + STRESS_HALF)) * height;
    } else if (t === ISLAND_ARC) {
      const q = dw / ARC_WIDTH;
      arc[c] = ((ARC * strength * (1 + STRESS_HALF)) / (strength + STRESS_HALF)) * dexp(-q * q);
      value = 0;
    } else {
      value = AMPLITUDE[t]! * strength * falloff(dw, LENGTH[t]!);
    }
    uplift[c] = value;
  }
  return { uplift, arc };
}
