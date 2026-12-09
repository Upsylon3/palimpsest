import { cradleLandmassIds } from "../peoples/peoples";
import type { World } from "../world/types";

/** What a finished history comes to at the present, for the CLI and the calibration tests. */
export interface HistoryStats {
  /** Settlements standing at the present. */
  settlements: number;
  /** Population of the largest of them, 0 when there are none. */
  largestSettlement: number;
  /** Peoples alive at the present. */
  peoplesAlive: number;
  /** Peoples that ever lived: the founders and every daughter. */
  peoplesTotal: number;
  /** Provinces on cradle-sized landmasses (the continents). */
  cradleProvinces: number;
  /** Of those, the provinces whose people live there at the present. */
  settledProvinces: number;
  /** Realms that ever existed. */
  realmsEver: number;
  /** Realms standing at the present. */
  realmsAlive: number;
  /**
   * The median lifespan of the realms that ever existed, in years: a realm still standing counts
   * up to the present (censored at `historyYears`). 0 when there were none.
   */
  medianRealmLifespan: number;
}

/** The present-day settlement count, the largest settlement, the peoples and how much of the continents is settled. */
export function historyStats(world: World): HistoryStats {
  const last = world.society.history.snapshots.at(-1);
  if (last === undefined) {
    return {
      settlements: 0,
      largestSettlement: 0,
      peoplesAlive: 0,
      peoplesTotal: world.society.peoples.length,
      cradleProvinces: 0,
      settledProvinces: 0,
      realmsEver: 0,
      realmsAlive: 0,
      medianRealmLifespan: 0,
    };
  }
  let settlements = 0;
  let largest = 0;
  for (let i = 0; i < last.settlementAlive.length; i++) {
    if (last.settlementAlive[i] !== 1) continue;
    settlements++;
    largest = Math.max(largest, last.settlementPopulation[i]!);
  }

  let peoplesAlive = 0;
  for (const alive of last.peopleAlive) if (alive === 1) peoplesAlive++;

  const continent = cradleLandmassIds(world);
  let cradleProvinces = 0;
  let settledProvinces = 0;
  for (const p of world.provinces.provinces) {
    if (!continent.has(p.landmass)) continue;
    cradleProvinces++;
    if (last.provincePeople[p.id]! >= 0) settledProvinces++;
  }
  const history = world.society.history;
  let realmsAlive = 0;
  for (const alive of last.realmAlive) if (alive === 1) realmsAlive++;
  const lifespans = history.realms
    .map((r) => (r.ended >= 0 ? r.ended : history.years) - r.founded)
    .sort((a, b) => a - b);
  const medianRealmLifespan = lifespans.length === 0 ? 0 : lifespans[lifespans.length >> 1]!;

  return {
    settlements,
    largestSettlement: largest,
    peoplesAlive,
    peoplesTotal: world.society.peoples.length,
    cradleProvinces,
    settledProvinces,
    realmsEver: history.realms.length,
    realmsAlive,
    medianRealmLifespan,
  };
}
