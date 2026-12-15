import type { SimContext } from "./simulate";

/** One reign: a character on a realm's throne from `start` to `end` (-1 while it lasts). */
export interface Reign {
  realm: number;
  character: number;
  start: number;
  /** The event that began it: `realm-founded`, `succession` or `usurpation`. */
  startEvent: number;
  end: number;
}

/**
 * Working state the war, life and throne systems share in one run, built by `generateWorld`
 * with the run's systems. Never snapshotted and never module-level; everything in it can be
 * read back from the record, it is kept here so no system scans the log.
 */
export interface Court {
  /** Living characters, ascending ids. */
  living: number[];
  /** Per realm, the heir presumptive the throne system last computed (absent or -1 for none). */
  heir: Map<number, number>;
  /** Per city-state realm, its three leading-house dynasty ids. */
  leadingHouses: Map<number, number[]>;
  /** Victories won per general (character id). */
  victories: Map<number, number>;
  /** Per character, the current marriage id (absent or -1 for none). */
  marriageOf: Map<number, number>;
  /** Per dynasty, its living member count. */
  livingMembers: Map<number, number>;
  /** Per character, their reigns in order. */
  reigns: Map<number, Reign[]>;
  /** Per realm, the characters who ruled it, in order of their reigns. */
  rulers: Map<number, number[]>;
  /** Dynasties any member of which has ruled. */
  ruled: Set<number>;
}

export function createCourt(): Court {
  return {
    living: [],
    heir: new Map(),
    leadingHouses: new Map(),
    victories: new Map(),
    marriageOf: new Map(),
    livingMembers: new Map(),
    reigns: new Map(),
    rulers: new Map(),
    ruled: new Set(),
  };
}

/** Records the start of a reign in the court (the caller records the `ruler` effect). */
export function beginReign(
  court: Court,
  ctx: SimContext,
  realm: number,
  character: number,
  year: number,
  startEvent: number,
): void {
  const list = court.reigns.get(character) ?? [];
  list.push({ realm, character, start: year, startEvent, end: -1 });
  court.reigns.set(character, list);
  const rulers = court.rulers.get(realm) ?? [];
  rulers.push(character);
  court.rulers.set(realm, rulers);
  const dynasty = ctx.society.history.characters[character]!.dynasty;
  if (dynasty >= 0) court.ruled.add(dynasty);
}

/** The reign a character holds now, if any. */
export function currentReign(court: Court, character: number): Reign | undefined {
  const list = court.reigns.get(character);
  const last = list?.[list.length - 1];
  return last !== undefined && last.end < 0 ? last : undefined;
}

/** Ends the character's current reign in `year`; nothing if they hold none. */
export function endReign(court: Court, character: number, year: number): void {
  const reign = currentReign(court, character);
  if (reign !== undefined) reign.end = year;
}

/** Inserts `id` into the ascending list `list`. */
export function insertSorted(list: number[], id: number): void {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]! < id) lo = mid + 1;
    else hi = mid;
  }
  if (list[lo] !== id) list.splice(lo, 0, id);
}

/** Removes `id` from the ascending list `list`, if it is there. */
export function removeSorted(list: number[], id: number): void {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]! < id) lo = mid + 1;
    else hi = mid;
  }
  if (list[lo] === id) list.splice(lo, 1);
}
