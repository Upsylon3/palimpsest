import type { SimState } from "./simulate";
import type { LandmarkKind } from "./types";

/** Per run and kind of work, the settlements where one stands: neither begun, damaged nor ruined. */
const works = new WeakMap<SimState, Map<LandmarkKind, Set<number>>>();

/** Notes that a work of `kind` in `settlement` stands now, or stands no more. */
export function noteWork(
  state: SimState,
  kind: LandmarkKind,
  settlement: number,
  isStanding: boolean,
): void {
  let kinds = works.get(state);
  if (kinds === undefined) works.set(state, (kinds = new Map()));
  let places = kinds.get(kind);
  if (places === undefined) kinds.set(kind, (places = new Set()));
  if (isStanding) places.add(settlement);
  else places.delete(settlement);
}

/** Whether a work of `kind` stands in `settlement`: a dike that holds, an aqueduct that flows. */
export const worksIn = (state: SimState, kind: LandmarkKind, settlement: number): boolean =>
  works.get(state)?.get(kind)?.has(settlement) === true;
