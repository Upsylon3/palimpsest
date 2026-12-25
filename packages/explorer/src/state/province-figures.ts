import { provinceWealth, type ProvinceWealth, type World, type YearState } from "@palimpsest/core";

/** What the wealth view goes by: what each person of a province has, or all of them together. */
export type WealthMeasure = "person" | "all";

/** How rich the provinces are in one year, as it is told: NaN where nobody lives. */
export interface WealthOfYear extends Record<WealthMeasure, Float64Array> {
  /** Per province: what each of its people has beyond the food they eat, in days of food. */
  person: Float64Array;
  /** Per province: the same of them all, in people whom it would feed for a year. */
  all: Float64Array;
  /** What it is made of. */
  from: ProvinceWealth;
}

const densities = new WeakMap<YearState, Float64Array>();
const wealths = new WeakMap<YearState, WealthOfYear>();

/** The people per km² of every province in the year of `state`; NaN where nobody lives. */
export function densityIn(world: World, state: YearState): Float64Array {
  let known = densities.get(state);
  if (known === undefined) {
    known = Float64Array.from(state.provincePopulation, (people, p) =>
      people > 0 ? people / world.provinces.provinces[p]!.areaKm2 : NaN,
    );
    densities.set(state, known);
  }
  return known;
}

/** How rich every province is in the year of `state`, worked out once per state. */
export function wealthIn(world: World, state: YearState): WealthOfYear {
  let known = wealths.get(state);
  if (known === undefined) {
    const from = provinceWealth(world, state);
    const told = (of: (total: number, people: number) => number): Float64Array =>
      Float64Array.from(from.total, (total, p) => {
        const people = state.provincePopulation[p]!;
        // Whole, as it is written: two provinces that read the same are equally rich. No -0.
        return people > 0 ? Math.round(of(total, people)) + 0 : NaN;
      });
    known = { person: told((t, n) => (365 * t) / n), all: told((t) => t), from };
    wealths.set(state, known);
  }
  return known;
}

/** The place of a province among all that have a value, the highest first; those alike share one. */
export function rankIn(values: Float64Array, province: number): { rank: number; of: number } {
  let above = 0;
  let of = 0;
  for (const v of values) {
    if (Number.isNaN(v)) continue;
    of++;
    if (v > values[province]!) above++;
  }
  return { rank: above + 1, of };
}

/** Per province, which of `parts` equal parts it is in by its value (0 the highest); -1 without one. */
export function partsOf(values: Float64Array, parts: number): Int8Array {
  const order = [...values.keys()].filter((p) => !Number.isNaN(values[p]!));
  order.sort((a, b) => values[b]! - values[a]!);
  const out = new Int8Array(values.length).fill(-1);
  order.forEach((p, i) => {
    const before = order[i - 1];
    out[p] =
      before !== undefined && values[before] === values[p]
        ? out[before]!
        : Math.floor((i * parts) / order.length);
  });
  return out;
}
