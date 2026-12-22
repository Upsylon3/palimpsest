import type { World } from "../world/types";
import { BASELINE_DATA } from "./baseline.data";
import { chronicleOf } from "./chronicle";
import { DETECTORS, type Detector } from "./detectors";

/** The years of history the baseline's worlds have. */
const YEARS = 1500;

/** The shares of worlds whose best value a row keeps, the rarest first. */
export const WORLD_SHARES: readonly number[] = [
  0.002, 0.004, 0.006, 0.008, 0.01, 0.012, 0.016, 0.02, 0.024, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1,
  0.12, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8,
];

/** The shares of all subjects of a kind whose value a row keeps, the rarest first. */
export const SUBJECT_SHARES: readonly number[] = [
  0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1,
];

/** What a detector finds in the baseline's worlds. A 0 stands for "nothing at all". */
export interface BaselineRow {
  /** For each of `WORLD_SHARES`, the value that this share of the worlds reach at their best. */
  worlds: number[];
  /** For each of `SUBJECT_SHARES`, the value that this share of all subjects of the kind reach. */
  subjects: number[];
}

export interface Baseline {
  /** The version of the generator whose worlds it counts. */
  generator: string;
  /** How many worlds it counts. */
  worlds: number;
  /** By detector. */
  rows: Readonly<Record<string, BaselineRow>>;
}

/** What 500 standard worlds hold (`npm run baseline`). */
export const BASELINE: Baseline = BASELINE_DATA;

/**
 * A value as the baseline compares it. A longer history has more time to break records, so its
 * counts and durations are taken per `YEARS`; a shorter one gets no bonus for what it lacks.
 */
export const scaled = (d: Detector, value: number, years: number): number =>
  d.perHistory === true && years > YEARS ? (value * YEARS) / years : value;

/** The rarest share of `shares` whose value in `row` is not above `value`; 0 when even it is. */
function shareOf(row: readonly number[], shares: readonly number[], value: number): number {
  let share = 0;
  for (let i = 0; i < row.length; i++) {
    if (row[i]! <= 0) return share === 0 ? 0 : share;
    if (row[i]! < value) return share;
    share = shares[i]!;
  }
  return 1;
}

/**
 * How rare a (`scaled`) value is: the share of the baseline's worlds that hold something at least
 * as extreme, the share of all subjects of its kind that go as far, and the value as a multiple of
 * a typical world's best. The shares are 0 when nothing went so far, 1 for the commonplace.
 */
export function rarity(
  baseline: Baseline,
  detector: string,
  value: number,
): { worlds: number; subjects: number; past: number } {
  const row = baseline.rows[detector];
  if (row === undefined) return { worlds: 1, subjects: 1, past: 0 };
  const typical = row.worlds[WORLD_SHARES.indexOf(0.5)]!;
  return {
    worlds: shareOf(row.worlds, WORLD_SHARES, value),
    subjects: shareOf(row.subjects, SUBJECT_SHARES, value),
    past: typical <= 0 ? Number.POSITIVE_INFINITY : value / typical,
  };
}

/** What each detector finds in `world`: the value of every subject, for the baseline. */
export function measure(world: World): Record<string, number[]> {
  const c = chronicleOf(world);
  const out: Record<string, number[]> = {};
  for (const d of DETECTORS) {
    const best = new Map<number, number>();
    for (const f of d.find(c)) {
      const value = scaled(d, f.value, c.years);
      if (value > (best.get(f.subject.id) ?? 0)) best.set(f.subject.id, value);
    }
    out[d.id] = [...best.values()].sort((a, b) => b - a);
  }
  return out;
}
