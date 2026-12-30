import { kmApart } from "../geometry/place";
import type {
  EventType,
  GovernmentForm,
  History,
  HistoryEvent,
  Reign,
  War,
} from "../history/types";
import { WorkedOut, oneByOne } from "../list/worked-out";
import type { World } from "../world/types";

/** From `year` on, by event `event`, something has `id` (-1 for none). */
export interface Hold {
  year: number;
  id: number;
  event: number;
}

/** From `year` on, by event `event`, something holds `count` provinces. */
export interface Count {
  year: number;
  count: number;
  event: number;
}

/**
 * A finished history read once, as the detectors need it: what each place, realm, people and faith
 * went through, in order. Every list runs from the earliest to the latest.
 */
export interface Chronicle {
  world: World;
  history: History;
  /** The events of these types, in the order of the log. */
  of(...types: EventType[]): HistoryEvent[];
  /** The present. */
  years: number;
  /** Per province: its rulers, its peoples and its faiths. */
  owners: Hold[][];
  peoples: Hold[][];
  faiths: Hold[][];
  /** Per province: the events that took it in war, the battles fought in it, its famines. */
  captures: number[][];
  battles: number[][];
  famines: number[][];
  /** Per province: the great plagues that reached it, by epidemic. */
  plagues: number[][];
  /** Per realm: the provinces it held, its government, capitals, overlords and faiths. */
  sizes: Count[][];
  forms: { year: number; form: GovernmentForm }[][];
  capitals: Hold[][];
  overlords: Hold[][];
  beliefs: Hold[][];
  /** Per realm: the wars it fought, its reigns, and the events that usurped its throne. */
  wars: War[][];
  reigns: Reign[][];
  usurpations: number[][];
  /** Per people and per faith: the provinces it held. */
  peopleSizes: Count[][];
  faithSizes: Count[][];
  /** By year, the provinces where someone lived at its end, and the realms that stood. */
  settled: Int32Array;
  standing: Int32Array;
  /** Per province, the largest settlement it ever had, which stands for the place; -1 for none. */
  topTown: Int32Array;
  /** Per settlement: the most people a snapshot counts in it, in what year, and its highest role. */
  heights: { people: number; year: number; role: number }[];
  /** Per innovation, the realms that learned it, in order. */
  learned: Hold[][];
}

/** The last entry of `list` at or before `year`, undefined before the first. */
export function entryAt<T extends { year: number }>(
  list: readonly T[],
  year: number,
): T | undefined {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.year <= year) lo = mid + 1;
    else hi = mid;
  }
  return list[lo - 1];
}

/** What `list` says for `year`: an id, -1 before the first entry. */
export const idAt = (list: readonly Hold[], year: number): number => entryAt(list, year)?.id ?? -1;

/** How many provinces `list` counts in `year`. */
export const countAt = (list: readonly Count[], year: number): number =>
  entryAt(list, year)?.count ?? 0;

/** The most provinces `list` ever counts and the first year it does. */
export function peakOf(list: readonly Count[]): { count: number; year: number } {
  let best = { count: 0, year: list[0]?.year ?? 0 };
  for (const { count, year } of list) if (count > best.count) best = { count, year };
  return best;
}

/** The year something ended, or the present while it lasts. */
export const endOf = (c: Pick<Chronicle, "years">, ended: number): number =>
  ended < 0 ? c.years : ended;

/** A world is no smaller than this many provinces when a share of it is measured. */
const WORLD = 100;

/**
 * How many provinces a share of the world is measured against in `year`: the settled ones, and
 * never fewer than a third of all or than `WORLD`, so that nobody rules half the world when ten
 * provinces are it.
 */
export const worldAt = (c: Chronicle, year: number): number =>
  Math.max(c.settled[year]!, Math.ceil(c.owners.length / 3), WORLD);

/** The largest part of the world that `list` ever counts: measured, as a true share, and when. */
export function widest(
  c: Chronicle,
  list: readonly Count[],
): { value: number; share: number; year: number; count: number } {
  let best = { value: 0, share: 0, year: 0, count: 0 };
  list.forEach(({ year, count }, i) => {
    if (list[i + 1]?.year === year) return;
    const value = count / worldAt(c, year);
    if (value > best.value) best = { value, share: count / c.settled[year]!, year, count };
  });
  return best;
}

/** The reign of `realm` under way in `year` (the one that began last), undefined for none. */
export function reignIn(c: Chronicle, realm: number, year: number): Reign | undefined {
  let found: Reign | undefined;
  for (const r of c.reigns[realm] ?? []) {
    if (r.start > year) break;
    if (r.end < 0 || r.end >= year) found = r;
  }
  return found;
}

const conquests = new WeakMap<Chronicle, Map<number, number[]>>();

/** The provinces taken in war in each reign, as events. */
export function conquestsOf(c: Chronicle): Map<number, number[]> {
  const known = conquests.get(c);
  if (known !== undefined) return known;
  const out = new Map<number, number[]>();
  for (const id of c.captures.flat().sort((a, b) => a - b)) {
    const e = c.history.events.get(id)!;
    const reign = reignIn(c, e.realms[0]!, e.year);
    if (reign === undefined) continue;
    const list = out.get(reign.id);
    if (list === undefined) out.set(reign.id, [id]);
    else list.push(id);
  }
  conquests.set(c, out);
  return out;
}

/** For the lists of all provinces, the provinces that each id ever has. */
const everHeld = new WeakMap<readonly (readonly Hold[])[], Map<number, number[]>>();

/** The provinces that `holds` (one list per province) gives to `id` in `year`. */
export function provincesWith(
  holds: readonly (readonly Hold[])[],
  id: number,
  year: number,
): number[] {
  let ever = everHeld.get(holds);
  if (ever === undefined) {
    ever = new Map();
    for (let p = 0; p < holds.length; p++) {
      for (const holder of new Set(holds[p]!.map((h) => h.id))) {
        const list = ever.get(holder);
        if (list === undefined) ever.set(holder, [p]);
        else list.push(p);
      }
    }
    everHeld.set(holds, ever);
  }
  return (ever.get(id) ?? []).filter((p) => idAt(holds[p]!, year) === id);
}

/** The distance between the seats of two provinces, km. */
export function kmBetween(world: World, a: number, b: number): number {
  const { provinces } = world.provinces;
  return kmApart(world.geography.mesh, provinces[a]!.seat, provinces[b]!.seat);
}

const lists = <T>(n: number): T[][] => Array.from({ length: n }, () => []);

/** Adds a change of `id` to a province's or a realm's list, unless nothing changes. */
function change(list: Hold[], year: number, id: number, event: number): number | null {
  const before = list.at(-1)?.id ?? -1;
  if (before === id) return null;
  list.push({ year, id, event });
  return before;
}

/** One province more or less for `id`. */
function count(sizes: Count[][], id: number, by: 1 | -1, year: number, event: number): void {
  const list = sizes[id];
  if (list === undefined) return;
  list.push({ year, count: (list.at(-1)?.count ?? 0) + by, event });
}

/** The chronicle of a world, read from its events once and kept. */
export const chronicles = new WorkedOut(function* (world: World): Generator<void, Chronicle> {
  const history = world.society.history;
  const provinces = world.provinces.provinces.length;
  const realms = history.realms.length;
  const c: Chronicle = {
    world,
    history,
    of: (...types) => history.events.of(...types),
    years: history.years,
    owners: lists(provinces),
    peoples: lists(provinces),
    faiths: lists(provinces),
    captures: lists(provinces),
    battles: lists(provinces),
    famines: lists(provinces),
    plagues: lists(provinces),
    sizes: lists(realms),
    forms: lists(realms),
    capitals: lists(realms),
    overlords: lists(realms),
    beliefs: lists(realms),
    wars: lists(realms),
    reigns: lists(realms),
    usurpations: lists(realms),
    peopleSizes: lists(world.society.peoples.length),
    faithSizes: lists(history.religions.length),
    settled: new Int32Array(history.years + 1),
    standing: new Int32Array(history.years + 1),
    topTown: new Int32Array(provinces).fill(-1),
    heights: history.settlements.map((s) => ({ people: 0, year: s.founded, role: 0 })),
    learned: lists(history.innovations.length),
  };
  yield* readEvents(c);
  yield* readEntities(c);
  return c;
});

export const chronicleOf = (world: World): Chronicle => chronicles.of(world);

function* readEvents(c: Chronicle): Generator<void, void> {
  let settled = 0;
  let year = 0;
  yield* oneByOne(c.history.events, (e) => {
    for (; year < e.year; year++) c.settled[year] = settled;
    for (const x of e.effects) {
      if (x.kind === "owner") {
        const before = change(c.owners[x.province]!, e.year, x.realm, e.id);
        if (before === null) continue;
        count(c.sizes, before, -1, e.year, e.id);
        count(c.sizes, x.realm, 1, e.year, e.id);
      } else if (x.kind === "people") {
        const before = change(c.peoples[x.province]!, e.year, x.people, e.id);
        if (before === null) continue;
        settled += (x.people >= 0 ? 1 : 0) - (before >= 0 ? 1 : 0);
        count(c.peopleSizes, before, -1, e.year, e.id);
        count(c.peopleSizes, x.people, 1, e.year, e.id);
      } else if (x.kind === "province-religion") {
        const before = change(c.faiths[x.province]!, e.year, x.religion, e.id);
        if (before === null) continue;
        count(c.faithSizes, before, -1, e.year, e.id);
        count(c.faithSizes, x.religion, 1, e.year, e.id);
      } else if (x.kind === "government") {
        c.forms[x.realm]!.push({ year: e.year, form: x.form });
      } else if (x.kind === "capital") {
        change(c.capitals[x.realm]!, e.year, x.settlement, e.id);
      } else if (x.kind === "overlord") {
        change(c.overlords[x.realm]!, e.year, x.overlord, e.id);
      } else if (x.kind === "realm-religion") {
        change(c.beliefs[x.realm]!, e.year, x.religion, e.id);
      } else if (x.kind === "settlement-role") {
        const height = c.heights[x.settlement]!;
        height.role = Math.max(height.role, x.role);
      } else if (x.kind === "innovation") {
        c.learned[x.innovation]!.push({ year: e.year, id: x.realm, event: e.id });
      }
    }
    if (e.type === "province-conquered") c.captures[e.province]!.push(e.id);
    else if (e.type === "battle") c.battles[e.province]?.push(e.id);
    else if (e.type === "famine") for (const p of e.provinces) c.famines[p]!.push(e.id);
    else if (e.type === "usurpation") c.usurpations[e.realms[0]!]!.push(e.id);
  });
  for (; year <= c.years; year++) c.settled[year] = settled;
}

function* readEntities(c: Chronicle): Generator<void, void> {
  const h = c.history;
  for (const r of h.realms) {
    const end = r.ended < 0 ? c.years + 1 : r.ended;
    for (let y = r.founded; y < end; y++) c.standing[y]!++;
  }
  for (const w of h.wars) {
    for (const r of [w.attacker, w.defender, ...w.attackerAllies, ...w.defenderAllies]) {
      c.wars[r]!.push(w);
    }
  }
  for (const r of h.reigns) c.reigns[r.realm]!.push(r);
  yield;
  for (const list of c.reigns) list.sort((a, b) => a.start - b.start || a.id - b.id);
  for (const e of h.epidemics) {
    if (e.kind === "great") for (const p of new Set(e.provinces)) c.plagues[p]!.push(e.id);
  }
  for (const s of h.snapshots) {
    yield;
    for (const [i, height] of c.heights.entries()) {
      const people = s.settlementPopulation[i]!;
      if (people > height.people) [height.people, height.year] = [people, s.year];
    }
  }
  for (const s of h.settlements) {
    const top = c.topTown[s.province]!;
    if (top < 0 || c.heights[s.id]!.people > c.heights[top]!.people) c.topTown[s.province] = s.id;
  }
}
