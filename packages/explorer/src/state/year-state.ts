import { stateAt, type World, type YearState } from "@palimpsest/core";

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
  const history = world.society.history;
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
    const made = stateAt(history, year);
    kept.set(year, made);
    stats.misses++;
    while (kept.size > Math.max(1, capacity)) kept.delete(kept.keys().next().value!);
    stats.size = kept.size;
    return made;
  };
  return Object.assign(states, { stats });
}
