import { foldName, type EntityKind, type HistoryEvent, type World } from "@palimpsest/core";

/** Rows of ids in compressed form: row `i` is `items[start[i] .. start[i + 1])`. */
export interface Csr {
  start: Int32Array;
  items: Int32Array;
}

/**
 * The kinds of entity a name can belong to, indexed by `WorldIndex.names.kind`. There is no entry
 * for a world, an event or a war: none of them has a name record of its own.
 */
export const INDEX_KINDS: readonly EntityKind[] = [
  "people",
  "language",
  "settlement",
  "province",
  "realm",
  "landmass",
  "water",
  "lake",
  "river",
];

/** Lookups the explorer builds once, in the worker, so pages and search never scan the log. */
export interface WorldIndex {
  /** Event ids (ascending) per subject: row `i` lists the events involving realm, settlement, province, people or war `i`. */
  byRealm: Csr;
  bySettlement: Csr;
  byProvince: Csr;
  byPeople: Csr;
  byWar: Csr;
  /**
   * Event ids (ascending) per language: row `i` lists the people-founded and people-split events
   * that involve a people speaking language `i`.
   */
  byLanguage: Csr;
  /** The ids of the notable events, ascending: the world's own page lists them. */
  notable: Int32Array;
  /**
   * One entry per name record, in record order (entry `i` is `society.names[i]`). `folded` is
   * the text in lower case without diacritics, for search. `kind` indexes `INDEX_KINDS` and `id`
   * is the id of the entity of that kind the record names, -1 when no entity holds it.
   */
  names: {
    text: string[];
    folded: string[];
    kind: Uint8Array;
    id: Int32Array;
    /** The year each name was coined (`coinedYear` of the record). */
    coined: Int32Array;
  };
}

/** Event ids per subject, in two passes over the log: count the rows, then fill them. */
function eventsBy(
  events: readonly HistoryEvent[],
  rows: number,
  subjects: (e: HistoryEvent) => readonly number[],
): Csr {
  const start = new Int32Array(rows + 1);
  // `last[id]` is the latest event written to row `id`: an event repeating a subject adds it once.
  const last = new Int32Array(rows).fill(-1);
  for (const e of events) {
    for (const id of subjects(e)) {
      if (id < 0 || id >= rows || last[id] === e.id) continue;
      last[id] = e.id;
      start[id + 1]!++;
    }
  }
  for (let i = 0; i < rows; i++) start[i + 1]! += start[i]!;
  const items = new Int32Array(start[rows]!);
  const fill = start.slice(0, rows);
  last.fill(-1);
  for (const e of events) {
    for (const id of subjects(e)) {
      if (id < 0 || id >= rows || last[id] === e.id) continue;
      last[id] = e.id;
      items[fill[id]!++] = e.id;
    }
  }
  return { start, items };
}

/** Builds the index of a finished world. It reads the world and never changes it. */
export function buildWorldIndex(world: World): WorldIndex {
  const s = world.society;
  const h = s.history;

  const byRealm = eventsBy(h.events, h.realms.length, (e) => e.realms);
  const bySettlement = eventsBy(h.events, h.settlements.length, (e) => e.settlements);
  const byProvince = eventsBy(h.events, world.provinces.provinces.length, (e) => [
    e.province,
    ...e.provinces,
  ]);
  const byPeople = eventsBy(h.events, s.peoples.length, (e) => e.peoples);
  const byWar = eventsBy(h.events, h.wars.length, (e) => e.wars);
  const byLanguage = eventsBy(h.events, s.languages.length, (e) =>
    e.type === "people-founded" || e.type === "people-split"
      ? e.peoples.map((p) => s.peoples[p]?.languageId ?? -1)
      : [],
  );
  const notable = Int32Array.from(h.events.filter((e) => e.notable).map((e) => e.id));

  // Every record starts as nobody's, with the kind its own record gives; the holders then claim
  // theirs. A record held twice (not made by the generator) stays with its first holder.
  const count = s.names.length;
  const kind = new Uint8Array(count);
  const id = new Int32Array(count).fill(-1);
  const kindOf: Record<string, number> = {
    people: 0,
    language: 1,
    settlement: 2,
    province: 3,
    realm: 4,
    landmass: 5,
    sea: 6,
    lake: 7,
    river: 8,
  };
  s.names.forEach((r, i) => {
    kind[i] = kindOf[r.kind] ?? 0;
  });
  const claim = (nameId: number, k: number, holder: number): void => {
    if (nameId < 0 || nameId >= count || id[nameId]! >= 0) return;
    kind[nameId] = k;
    id[nameId] = holder;
  };
  s.peoples.forEach((p) => claim(p.nameId, 0, p.id));
  s.languages.forEach((l) => claim(l.nameId, 1, l.id));
  h.settlements.forEach((x) => claim(x.nameId, 2, x.id));
  s.features.province.forEach((n, p) => claim(n, 3, p));
  h.realms.forEach((r) => claim(r.nameId, 4, r.id));
  s.features.landmass.forEach((n, l) => claim(n, 5, l));
  s.features.waterBody.forEach((n, w) => claim(n, 6, w));
  s.features.lake.forEach((n, l) => claim(n, 7, l));
  s.features.river.forEach((n, r) => claim(n, 8, r));

  return {
    byRealm,
    bySettlement,
    byProvince,
    byPeople,
    byWar,
    byLanguage,
    notable,
    names: {
      text: s.names.map((r) => r.text),
      folded: s.names.map((r) => foldName(r.text)),
      kind,
      id,
      coined: Int32Array.from(s.names, (r) => r.coinedYear),
    },
  };
}
