import { findRanges } from "../history/features";
import type { YearState } from "../history/state";
import { entryAt } from "../stories/chronicle";
import type { EntityKind, EntityRef } from "../text/entity";
import type { World } from "../world/types";
import { contestsOf, type Peak, type RecordKey } from "./contests";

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
 * until it is beaten, so on a tie the first to reach it is ahead, then the lower id. `figure` may
 * give nothing for one who does not come up to `least`, the figure of the last place.
 */
function ranked(
  kind: EntityKind,
  n: number,
  figure: (id: number, least: number) => Peak | undefined,
): RecordEntry[] {
  const top: RecordEntry[] = [];
  for (let id = 0; id < n; id++) {
    const its = figure(id, top.length < PLACES ? 0 : top[PLACES - 1]!.value);
    if (its === undefined || its.value <= 0) continue;
    const { year, value } = its;
    let place = top.length;
    while (place > 0) {
      const above = top[place - 1]!;
      if (above.value > value || (above.value === value && above.year <= year)) break;
      place--;
    }
    if (place >= PLACES) continue;
    top.splice(place, 0, { ref: { kind, id }, value, year });
    top.length = Math.min(top.length, PLACES);
  }
  return top;
}

/**
 * The record holders at the end of the year of `state`: who has the most of each thing then, and
 * who ever had the most, up to that year. What comes after is not told.
 */
export function recordsAt(world: World, state: YearState): WorldRecord[] {
  const { year } = state;
  return contestsOf(world).map(({ key, kind, peaks, now }) => {
    const values = now?.(state);
    const today = (id: number): Peak => ({ year, value: values?.[id] ?? 0 });
    const best = (id: number, least: number): Peak | undefined => {
      const all = peaks[id]!;
      const mine = values?.[id] ?? 0;
      if (Math.max(mine, all.at(-1)?.value ?? 0) < least) return undefined;
      const before = entryAt(all, year);
      return before !== undefined && before.value >= mine ? before : { year, value: mine };
    };
    return {
      key,
      now: values === undefined ? null : ranked(kind, peaks.length, today),
      ever: ranked(kind, peaks.length, best),
    };
  });
}

/** The largest and longest of the named lands (km²), rivers (km), lakes (km²) and mountains (m). */
export function landRecords(world: World): LandRecord[] {
  const { mesh, elevation, landmasses, hydrology } = world.geography;
  const { landmass, river, lake, range } = world.society.features;
  const ranges = findRanges(world);
  const length = (cells: Int32Array): number => {
    let km = 0;
    for (let i = 1; i < cells.length; i++) {
      const [a, b] = [cells[i - 1]!, cells[i]!];
      const dx = mesh.x[b]! - mesh.x[a]!;
      const dy = mesh.y[b]! - mesh.y[a]!;
      km += Math.sqrt(dx * dx + dy * dy);
    }
    return km;
  };
  const list = (key: LandKey, names: Int32Array, figure: (id: number) => number): LandRecord => ({
    key,
    holders: ranked(key, names.length, (id) => ({
      year: 0,
      value: names[id]! < 0 ? 0 : figure(id),
    })).map(({ ref, value }) => ({ ref, value })),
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
