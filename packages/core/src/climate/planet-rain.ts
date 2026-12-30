/**
 * Rain over a planet. The wind there comes from no edge: it goes round and round. So the air is
 * carried on until nothing changes any more, once for each of a few seasons.
 */
import type { RoundMesh } from "../geometry/mesh";
import { wayTo } from "../geometry/place";
import { dexp } from "../math/dmath";
import {
  MM_PER_UNIT_PER_KM,
  OROGRAPHIC_RATE,
  RECHARGE_LENGTH,
  prevailingWind,
  seaCapacity,
} from "./air";
import { smooth } from "./smooth";

/**
 * The share of its moisture that air loses over land, per km, and the largest share of that rain
 * which returns to it. The lands of a planet are wider than a map, and more of it gets farther.
 */
const BASE_RATE = 0.00045;
const RECYCLING_MAX = 0.75;
/** Mean temperatures at which nothing of that rain returns, and all that can, °C. */
const RETURNS = [-15, 15] as const;
/** The seas cool this much for every degree that the air is below MILD, °C. */
const SEA_COOLS = 0.4;
const MILD = 10;
/**
 * The winds follow the sun: how many degrees north of their mean place they lie, through half a
 * year. Without that the lines where winds meet would show, as dry stripes all the way round.
 */
const SEASONS = [-9, -3, 3, 9] as const;
/**
 * Air rises at the equator and sinks around 25 degrees, and storms carry rain from warmer seas far
 * towards the poles, where the cold air alone would bring next to none: where, how wide, and how
 * much more or less falls there.
 */
const BELTS = [
  [0, 10, 0.9],
  [25, 8, -0.6],
  [62, 13, 3],
] as const;
/**
 * The slopes that air climbs are those of the ground smoothed over so many km: with every small one
 * the rain would hang on how narrow the cells are.
 */
const SLOPE_KM = 50;
/** Air is settled when it changes by less than this from one round to the next, in units of moisture. */
const SETTLED = 0.0005;

/** What the wind of one season does. */
interface Season {
  /** Per neighbour of each cell the share of the air that comes from there, 0 when not upwind. */
  from: Float32Array;
  /** Per cell the share of its moisture that the air keeps, what a sea adds, and the mm that fall. */
  keeps: Float32Array;
  adds: Float32Array;
  falls: Float32Array;
}

/** Rain in mm a year. `windLatitude` is the latitude that the wind of each cell goes by. */
export function rainOverPlanet(
  mesh: RoundMesh,
  elevation: Float32Array,
  windLatitude: Float64Array,
  temperature: Float32Array,
): Float64Array {
  const n = mesh.cellCount;
  const ground = groundFor(mesh, elevation);
  const season: Season = {
    from: new Float32Array(mesh.neighborList.length),
    keeps: new Float32Array(n),
    adds: new Float32Array(n),
    falls: new Float32Array(n),
  };
  const moisture = new Float32Array(n);
  const arrives = new Float32Array(n);
  const rain = new Float64Array(n);
  for (const north of SEASONS) {
    blow(season, mesh, elevation, ground, windLatitude, temperature, north);
    settle(season, mesh, upwindFirst(mesh, season.from), moisture, arrives);
    for (let c = 0; c < n; c++) rain[c]! += (arrives[c]! * season.falls[c]!) / SEASONS.length;
  }
  for (let c = 0; c < n; c++) rain[c]! *= beltAt(windLatitude[c]!);
  return rain;
}

/** The ground that air climbs, m: the sea is level. */
function groundFor(mesh: RoundMesh, elevation: Float32Array): Float64Array {
  const ground = Float64Array.from(elevation, (m) => Math.max(0, m));
  let [km2, cells] = [0, 0];
  for (let c = 0; c < mesh.cellCount; c++) {
    if (elevation[c]! < 0) continue;
    km2 += mesh.area[c]!;
    cells++;
  }
  if (cells > 0) smooth(mesh, ground, SLOPE_KM, Math.sqrt(km2 / cells));
  return ground;
}

function beltAt(latitude: number): number {
  let share = 1;
  for (const [middle, width, more] of BELTS) {
    const off = (Math.abs(latitude) - middle) / width;
    share += more * dexp(-off * off);
  }
  return share;
}

/** Works out what the winds do while they lie so many degrees north of their mean place. */
function blow(
  { from, keeps, adds, falls }: Season,
  mesh: RoundMesh,
  elevation: Float32Array,
  ground: Float64Array,
  windLatitude: Float64Array,
  temperature: Float32Array,
  north: number,
): void {
  const { area, neighborStart, neighborList } = mesh;
  for (let c = 0; c < mesh.cellCount; c++) {
    const wind = prevailingWind(windLatitude[c]! - north);
    let all = 0;
    let rise = 0;
    for (let i = neighborStart[c]!; i < neighborStart[c + 1]!; i++) {
      const m = neighborList[i]!;
      const { east, south } = wayTo(mesh, c, m);
      const km = Math.sqrt(east * east + south * south);
      const upwind = Math.max(0, -(east * wind.x + south * wind.y) / km);
      from[i] = upwind;
      all += upwind;
      rise += (upwind * (ground[c]! - ground[m]!)) / km;
    }
    if (all > 0) for (let i = neighborStart[c]!; i < neighborStart[c + 1]!; i++) from[i]! /= all;

    const air = temperature[c]!;
    const len = Math.sqrt(area[c]!);
    let lost: number;
    if (elevation[c]! < 0) {
      const stays = dexp(-len / RECHARGE_LENGTH);
      keeps[c] = stays;
      adds[c] = (1 - stays) * seaCapacity(air < MILD ? MILD - SEA_COOLS * (MILD - air) : air);
      lost = 1 - dexp(-BASE_RATE * len);
    } else {
      const slope = all > 0 ? Math.max(0, rise / all) : 0;
      lost = 1 - dexp(-(BASE_RATE + OROGRAPHIC_RATE * slope) * len);
      const returns = (air - RETURNS[0]) / (RETURNS[1] - RETURNS[0]);
      keeps[c] = 1 - (1 - RECYCLING_MAX * Math.max(0, Math.min(1, returns))) * lost;
      adds[c] = 0;
    }
    falls[c] = (lost / len) * MM_PER_UNIT_PER_KM;
  }
}

/** The cells in an order in which those upwind of one come before it, but where wind goes in circles. */
function upwindFirst(mesh: RoundMesh, from: Float32Array): Uint32Array {
  const { cellCount: n, neighborStart, neighborList } = mesh;
  const order = new Uint32Array(n);
  const way = new Uint32Array(n);
  const next = neighborStart.slice(0, n);
  const seen = new Uint8Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (seen[start] === 1) continue;
    seen[start] = 1;
    way[0] = start;
    for (let last = 0; last >= 0;) {
      const c = way[last]!;
      let i = next[c]!;
      const end = neighborStart[c + 1]!;
      while (i < end && (from[i] === 0 || seen[neighborList[i]!] === 1)) i++;
      next[c] = i;
      if (i < end) {
        const upwind = neighborList[i]!;
        seen[upwind] = 1;
        way[++last] = upwind;
      } else {
        order[count++] = c;
        last--;
      }
    }
  }
  return order;
}

/**
 * Carries the air along until it is settled. `moisture` is what it has when it leaves each cell, and
 * `arrives` becomes what it has when it comes there. After the first round only the cells next to a
 * change are visited again.
 */
function settle(
  { from, keeps, adds }: Season,
  mesh: RoundMesh,
  order: Uint32Array,
  moisture: Float32Array,
  arrives: Float32Array,
): void {
  const { neighborStart, neighborList } = mesh;
  const open = new Uint8Array(mesh.cellCount).fill(1);
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 0; k < order.length; k++) {
      const c = order[k]!;
      if (open[c] === 0) continue;
      open[c] = 0;
      const [start, end] = [neighborStart[c]!, neighborStart[c + 1]!];
      let comes = 0;
      for (let i = start; i < end; i++) comes += from[i]! * moisture[neighborList[i]!]!;
      arrives[c] = comes;
      const goes = keeps[c]! * comes + adds[c]!;
      if (Math.abs(goes - moisture[c]!) < SETTLED) continue;
      moisture[c] = goes;
      changed = true;
      for (let i = start; i < end; i++) open[neighborList[i]!] = 1;
    }
  }
}
