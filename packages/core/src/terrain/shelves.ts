/**
 * What lies under and in the sea of a planet: shelves around its lands, and chains of islands over
 * hot spots. A flat map has neither: there the sea deepens from the coast on.
 */
import { createMapNoise } from "../geometry/map-noise";
import type { RoundMesh } from "../geometry/mesh";
import { kmBetween, onGround, placeOf, type Place } from "../geometry/place";
import { EARTH_RADIUS_KM } from "../geometry/round-mesh";
import { TAU, dcos, dpow, dsin } from "../math/dmath";
import type { Prng } from "../rng/prng";
import type { PlateMap } from "./plates";

/** Depth of the sea at the border of the continental crust, m. */
const SHELF_DEPTH = 200;
/** How far beyond it the slope to the deep sea reaches, km. */
const SLOPE_KM = 90;

/**
 * Lays shelves around the lands: over continental crust (`signed` > 0, km from its border) the sea
 * deepens evenly from the coast, at raw height `sea`, to the border, at `rim`. From there the
 * ground slopes down to the deep sea.
 */
export function layShelves(
  heights: Float32Array,
  raw: Float64Array,
  signed: Float64Array,
  { sea, rim }: { sea: number; rim: number },
): void {
  for (let c = 0; c < heights.length; c++) {
    if (raw[c]! >= sea || signed[c]! <= -SLOPE_KM) continue;
    const shelf = -SHELF_DEPTH * Math.min(1, (sea - raw[c]!) / Math.max(0.05, sea - rim));
    const down = Math.min(1, Math.max(0, -signed[c]! / SLOPE_KM));
    heights[c] = Math.max(heights[c]!, shelf + (heights[c]! - shelf) * down);
  }
}

/** An island of a chain: its middle, how far its coast lies from there, km, and its height, m. */
export interface Isle extends Place {
  km: number;
  peak: number;
}

const CHAINS = {
  /** Chains on a planet as large as the Earth, and islands in each. */
  count: [4, 8],
  isles: [5, 9],
  /** From one island to the next, and how far one stands off the line, km. */
  apart: [150, 400],
  aside: 40,
  /** Hot spots lie so far from land and from each other at least, km. */
  fromLand: 600,
  between: 1500,
  /** The youngest island: its size, km, and height, m. The oldest is this share as wide. */
  km: [35, 60],
  peak: [2500, 4200],
  worn: 0.25,
  tries: 200,
} as const;

/**
 * Chains of islands: a hot spot under the open sea raises one after another while its plate moves
 * over it, so they lie along the way the plate goes, the first the youngest and largest. `toLand`
 * is how far each cell lies from land, km.
 */
export function planChains(
  mesh: RoundMesh,
  { plateOf, plates }: PlateMap,
  toLand: Float64Array,
  rng: Prng,
): Isle[][] {
  const size = mesh.radius / EARTH_RADIUS_KM;
  const wanted = Math.max(1, Math.round(rng.range(...CHAINS.count) * size * size));
  const chains: Isle[][] = [];
  for (let t = 0; t < CHAINS.tries && chains.length < wanted; t++) {
    const from = rng.int(0, mesh.cellCount - 1);
    const plate = plates[plateOf[from]!]!;
    const isFree =
      !plate.continental &&
      toLand[from]! >= CHAINS.fromLand &&
      chains.every(([first]) => kmBetween(mesh, first!, placeOf(mesh, from)) >= CHAINS.between);
    if (!isFree || plate.axis === undefined) continue;
    const chain = chainFrom(mesh, from, plate.axis, rng, (c) => {
      return plateOf[c] === plateOf[from] && toLand[c]! >= CHAINS.fromLand / 3;
    });
    if (chain.length >= CHAINS.isles[0] - 2) chains.push(chain);
  }
  return chains;
}

function chainFrom(
  mesh: RoundMesh,
  from: number,
  axis: Place,
  rng: Prng,
  isFree: (cell: number) => boolean,
): Isle[] {
  const count = rng.int(CHAINS.isles[0], CHAINS.isles[1]);
  const [km, peak] = [rng.range(...CHAINS.km), rng.range(...CHAINS.peak)];
  const { x, y, z } = placeOf(mesh, from);
  // The plate turns about its axis: `along` is what does not move, `out` and `ahead` span the turn.
  const size = Math.sqrt(axis.x * axis.x + axis.y * axis.y + axis.z * axis.z);
  const [ax, ay, az] = [axis.x / size, axis.y / size, axis.z / size];
  const dot = x * ax + y * ay + z * az;
  const along = { x: dot * ax, y: dot * ay, z: dot * az };
  const out = { x: x - along.x, y: y - along.y, z: z - along.z };
  const ahead = { x: ay * z - az * y, y: az * x - ax * z, z: ax * y - ay * x };
  const reach = Math.sqrt(out.x * out.x + out.y * out.y + out.z * out.z);
  const chain: Isle[] = [];
  let gone = 0;
  for (let i = 0; i < count; i++) {
    const turn = gone / Math.max(1, reach);
    const [c, s] = [dcos(turn), dsin(turn)];
    const off = rng.range(-CHAINS.aside, CHAINS.aside);
    const at = onGround(
      mesh,
      along.x + c * out.x + s * ahead.x + off * ax,
      along.y + c * out.y + s * ahead.y + off * ay,
      along.z + c * out.z + s * ahead.z + off * az,
    );
    if (turn > TAU / 2 || !isFree(mesh.cellAt(at))) break;
    const age = i / (count - 1);
    chain.push({
      ...at,
      km: km * (1 - (1 - CHAINS.worn) * age),
      peak: peak * dpow(1 - 0.8 * age, 1.5),
    });
    gone += rng.range(...CHAINS.apart);
  }
  return chain;
}

/** How ragged an island is, and in waves of what size, km. */
const RAGGED = 0.5;
const RAGGED_KM = 60;
/** So many times its size its coast lies from its middle at most. */
export const ISLE_REACH = 1 / (1 - RAGGED);
/** The sea floor an island rises from, m, and how many times its own size its foot is wide. */
const FLOOR = -3500;
const FOOT = 3;

/** Raises the islands from the sea floor. */
export function raiseIsles(
  mesh: RoundMesh,
  heights: Float32Array,
  isles: readonly Isle[],
  rng: Prng,
): void {
  const noise = createMapNoise(mesh, rng);
  for (const isle of isles) {
    const cells = [mesh.cellAt(isle)];
    const seen = new Set(cells);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      const away = kmBetween(mesh, placeOf(mesh, c), isle) / isle.km;
      if (away > FOOT) continue;
      const d = away * (1 + RAGGED * noise.at(c, RAGGED_KM, 3));
      const height =
        d < 1 ? isle.peak * dpow(1 - d, 1.4) : FLOOR * Math.min(1, (d - 1) / (FOOT - 1));
      heights[c] = Math.max(heights[c]!, height);
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (!seen.has(nb)) cells.push(nb);
        seen.add(nb);
      }
    }
  }
}
