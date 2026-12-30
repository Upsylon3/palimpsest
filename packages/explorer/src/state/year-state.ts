import { statesOf, type World, type YearState } from "@palimpsest/core";

/** The realm that owns a province in `state`, or -1 when nobody does or the owner is not alive. */
export function ownerOf(
  state: Pick<YearState, "provinceOwner" | "realmAlive">,
  province: number,
): number {
  const r = state.provinceOwner[province] ?? -1;
  return r >= 0 && state.realmAlive[r] === 1 ? r : -1;
}

/**
 * The realm whose sphere a realm is in: its overlord's overlord and so on, as far as they live
 * (a realm with no living overlord is its own).
 */
export function sphereOf(
  state: { realmOverlord: ArrayLike<number>; realmAlive: ArrayLike<number> },
  realm: number,
): number {
  let r = realm;
  for (let step = 0; step < 8; step++) {
    const o = state.realmOverlord[r] ?? -1;
    if (o < 0 || o === realm || state.realmAlive[o] !== 1) break;
    r = o;
  }
  return r;
}

/** Whether `realm` is `lord` or below it, over any number of overlords, living or not. */
export function isUnder(
  state: { realmOverlord: ArrayLike<number> },
  realm: number,
  lord: number,
): boolean {
  for (let r = realm, step = 0; r >= 0 && step < 8; r = state.realmOverlord[r] ?? -1, step++) {
    if (r === lord) return true;
  }
  return false;
}

/** How many years `createYearStates` keeps by default. */
export const YEAR_STATES_KEPT = 8;

export interface YearStatesStats {
  hits: number;
  misses: number;
  /** The years held now. */
  size: number;
}

export interface YearStates {
  (year: number): YearState;
  readonly stats: YearStatesStats;
}

/**
 * A memo of `stateAt` for one world that keeps the `capacity` most recently asked years. Asking
 * for a year again returns the very same object (which the overlay's symbol cache and the labels'
 * site cache are keyed by), and a year past the capacity evicts the one asked for longest ago.
 * The states are shared, so callers never change them. It does not round or clamp: `stateAt`
 * throws outside [0, years].
 */
export function createYearStates(world: World, capacity: number = YEAR_STATES_KEPT): YearStates {
  const stateAt = statesOf(world.society.history);
  const kept = new Map<number, YearState>();
  const stats: YearStatesStats = { hits: 0, misses: 0, size: 0 };
  const states = (year: number): YearState => {
    const known = kept.get(year);
    if (known !== undefined) {
      // Delete and set again: a Map iterates in insertion order, so the oldest use comes first.
      kept.delete(year);
      kept.set(year, known);
      stats.hits++;
      return known;
    }
    const made = stateAt(year);
    kept.set(year, made);
    stats.misses++;
    while (kept.size > Math.max(1, capacity)) kept.delete(kept.keys().next().value!);
    stats.size = kept.size;
    return made;
  };
  return Object.assign(states, { stats });
}
