import { CRADLE_LANDMASS_KM2 } from "../peoples/peoples";
import type { World } from "../world/types";

/** What a finished history comes to at the present, for the CLI and the calibration tests. */
export interface HistoryStats {
  /** Settlements standing at the present. */
  settlements: number;
  /** Population of the largest of them, 0 when there are none. */
  largestSettlement: number;
  /** Provinces on cradle-sized landmasses (the continents). */
  cradleProvinces: number;
  /** Of those, the provinces whose people live there at the present. */
  settledProvinces: number;
}

/** The present-day settlement count, the largest settlement and how much of the continents is settled. */
export function historyStats(world: World): HistoryStats {
  const last = world.society.history.snapshots.at(-1);
  if (last === undefined) {
    return { settlements: 0, largestSettlement: 0, cradleProvinces: 0, settledProvinces: 0 };
  }
  let settlements = 0;
  let largest = 0;
  for (let i = 0; i < last.settlementAlive.length; i++) {
    if (last.settlementAlive[i] !== 1) continue;
    settlements++;
    largest = Math.max(largest, last.settlementPopulation[i]!);
  }

  const masses = world.geography.landmasses;
  const biggest = masses.reduce((m, l) => Math.max(m, l.areaKm2), 0);
  const minArea = Math.min(CRADLE_LANDMASS_KM2, biggest / 2);
  const continent = new Set(masses.filter((m) => m.areaKm2 >= minArea).map((m) => m.id));
  let cradleProvinces = 0;
  let settledProvinces = 0;
  for (const p of world.provinces.provinces) {
    if (!continent.has(p.landmass)) continue;
    cradleProvinces++;
    if (last.provincePeople[p.id]! >= 0) settledProvinces++;
  }
  return { settlements, largestSettlement: largest, cradleProvinces, settledProvinces };
}
