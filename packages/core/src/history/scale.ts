/**
 * What happens in a world as a whole ("a sickness breaks out once in fifty years") is meant for a flat
 * map, a few countries wide. A planet is as large as some 25 of them, and there each part of it
 * that is as large as one map has its own share of it.
 */
import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import { isRound } from "../world/settings";

/**
 * So many provinces of a planet make one map's worth. It is as much land as a flat map of standard
 * size has: 270 to 460 provinces there, each a third larger.
 */
export const MAP_PROVINCES = 530;

/** How many maps' worth `provinces` of a world are: always 1 on a flat map, 1 at least on a planet. */
export function mapsWorth(
  { settings }: Pick<World, "settings">,
  provinces: number,
  each: number = MAP_PROVINCES,
): number {
  return isRound(settings.size) ? Math.max(1, provinces / each) : 1;
}

/**
 * So many lands of one kind (dry, cold, or simply lived in) have one flat map's share of what strikes
 * them. A blow finds more of them within its reach on a planet, whose dry and cold lands are wide;
 * with this number each of them is struck about as often as on a map.
 */
const MAP_LANDS = 100;

/** How often a year strikes lands: the chance of one blow, less with fewer lands than `enough`. */
export interface Blows {
  yearly: number;
  enough: number;
}

/**
 * Strikes `lands` as often as this year brings it. `blow` picks whom it hits among those that it is
 * given and says who they were, and the next one this year leaves them alone.
 */
export function strikeLands(
  world: Pick<World, "settings">,
  rng: Prng,
  lands: readonly number[],
  { yearly, enough }: Blows,
  blow: (lands: readonly number[]) => readonly number[],
): void {
  if (lands.length === 0) return;
  const chance = yearly * Math.min(1, lands.length / enough);
  let left = lands;
  for (let n = timesIn(rng, chance, mapsWorth(world, lands.length, MAP_LANDS)); n > 0; n--) {
    if (left.length === 0) return;
    const hit = new Set(blow(left));
    left = left.filter((p) => !hit.has(p));
  }
}

/** How often this year something happens that has the chance `yearly` in each of `maps` maps' worth. */
export function timesIn(rng: Prng, yearly: number, maps: number): number {
  let times = 0;
  for (let left = maps; left > 0; left--) if (rng.chance(yearly * Math.min(1, left))) times++;
  return times;
}
