import { kmApart } from "../geometry/place";
import { findRanges } from "../history/features";
import type { YearState } from "../history/state";
import type { EntityKind, EntityRef } from "../text/entity";
import type { World } from "../world/types";
import { contestsOf, lastBy, type RecordKey } from "./contests";

export type { RecordKey };

/** How many places a record has. */
const PLACES = 10;

/** One place in a record: who has it, with what figure, and the first year they had it. */
export interface RecordEntry {
  ref: EntityRef;
  value: number;
  year: number;
}

export interface WorldRecord {
  key: RecordKey;
  /** The most first, in the year of the state; null for a record nobody holds at one time. */
  now: RecordEntry[] | null;
  /** The same for the best each ever did, up to that year. */
  ever: RecordEntry[];
}

/** What the land itself has the most of. It does not change. */
export type LandKey = "landmass" | "river" | "lake" | "range";

export interface LandRecord {
  key: LandKey;
  /** The most first. */
  holders: Omit<RecordEntry, "year">[];
}

/**
 * The first places among `n` competitors, by the figure of each: the most first. A record stands
 * until it is beaten, so on a tie the first to reach it is ahead, then the lower id. `yearOf` tells
 * when one reached its figure.
 */
function ranked(
  kind: EntityKind,
  n: number,
  figures: Float64Array,
  yearOf: (id: number) => number,
): RecordEntry[] {
  const top: RecordEntry[] = [];
  let least = 0;
  for (let id = 0; id < n; id++) {
    const value = figures[id]!;
    if (value <= 0 || value < least) continue;
    const year = yearOf(id);
    let place = top.length;
    while (place > 0) {
      const above = top[place - 1]!;
      if (above.value > value || (above.value === value && above.year <= year)) break;
      place--;
    }
    if (place >= PLACES) continue;
    top.splice(place, 0, { ref: { kind, id }, value, year });
    top.length = Math.min(top.length, PLACES);
    if (top.length === PLACES) least = top[PLACES - 1]!.value;
  }
  return top;
}

/** The figures of one contest, now and at best. They are looked through at once, and not kept. */
let mine = new Float64Array(0);
let best = new Float64Array(0);

/**
 * The record holders at the end of the year of `state`: who has the most of each thing then, and
 * who ever had the most, up to that year. What comes after is not told.
 */
export function recordsAt(world: World, state: YearState): WorldRecord[] {
  const { year } = state;
  return contestsOf(world).map(({ key, kind, peaks, now }) => {
    const n = peaks.start.length - 1;
    if (mine.length < n) [mine, best] = [new Float64Array(n), new Float64Array(n)];
    if (now === null) mine.fill(0, 0, n);
    else now(state, mine);
    const today = now === null ? null : ranked(kind, n, mine, () => year);
    for (let id = 0; id < n; id++) {
      const at = lastBy(peaks, id, year);
      best[id] = at < 0 ? mine[id]! : Math.max(mine[id]!, peaks.value[at]!);
    }
    const reached = (id: number): number => {
      const at = lastBy(peaks, id, year);
      return at >= 0 && peaks.value[at]! >= mine[id]! ? peaks.year[at]! : year;
    };
    return { key, now: today, ever: ranked(kind, n, best, reached) };
  });
}

/** The largest and longest of the named lands (km²), rivers (km), lakes (km²) and mountains (m). */
export function landRecords(world: World): LandRecord[] {
  const { mesh, elevation, landmasses, hydrology } = world.geography;
  const { landmass, river, lake, range } = world.society.features;
  const ranges = findRanges(world);
  const length = (cells: Int32Array): number => {
    let km = 0;
    for (let i = 1; i < cells.length; i++) km += kmApart(mesh, cells[i - 1]!, cells[i]!);
    return km;
  };
  const list = (key: LandKey, names: Int32Array, figure: (id: number) => number): LandRecord => ({
    key,
    holders: ranked(
      key,
      names.length,
      Float64Array.from(names, (name, id) => (name < 0 ? 0 : figure(id))),
      () => 0,
    ).map(({ ref, value }) => ({ ref, value })),
  });
  return [
    list("landmass", landmass, (id) => landmasses[id]!.areaKm2),
    list("river", river, (id) => length(hydrology.rivers[id]!.cells)),
    list("lake", lake, (id) => {
      return hydrology.lakes[id]!.cells.reduce((km2, c) => km2 + mesh.area[c]!, 0);
    }),
    list("range", range, (id) => {
      const cells = ranges.cells.subarray(ranges.start[id], ranges.start[id + 1]);
      return cells.reduce((top, c) => Math.max(top, elevation[c]!), 0);
    }),
  ];
}
