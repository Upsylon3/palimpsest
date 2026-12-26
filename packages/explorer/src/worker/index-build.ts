import {
  PLACE_EVENTS,
  bookTitle,
  CRAFTS,
  GOODS,
  roadName,
  foldName,
  placesStruck,
  reignsOf,
  regnalNumber,
  settlementNameAt,
  INNOVATIONS,
  type EntityKind,
  type Good,
  type HistoryEvent,
  type Landmark,
  type NameKind,
  type SubjectKind,
  type World,
} from "@palimpsest/core";

/** Rows of ids in compressed form: row `i` is `items[start[i] .. start[i + 1])`. */
export interface Csr {
  start: Int32Array;
  items: Int32Array;
}

/**
 * The kinds of entity a name can belong to, indexed by `WorldIndex.names.kind` and
 * `WorldIndex.others.kind`. There is no entry for a world, an event, a war, a route or an
 * epidemic: none of them has a name record of its own, and search lists them by kind word.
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
  "dynasty",
  "religion",
  "landmark",
  "range",
  "character",
  "innovation",
  "volcano",
  "book",
  "road",
  "good",
  "treasure",
];

/**
 * The slot of a given name: no entry of `INDEX_KINDS`, since many characters carry one. Search
 * finds characters through `WorldIndex.others` instead.
 */
const GIVEN_SLOT = 255;

/**
 * The place of a kind of name in `INDEX_KINDS`. A name record says "sea" where the entity kind
 * says "water"; every other word is the same. A given name, which many characters carry, has
 * none (`GIVEN_SLOT`). A kind the table lacks is a bug, so it throws.
 */
function slotOf(kind: NameKind | EntityKind): number {
  if (kind === "given") return GIVEN_SLOT;
  const entity: EntityKind = kind === "sea" ? "water" : kind;
  const slot = INDEX_KINDS.indexOf(entity);
  if (slot < 0) throw new Error(`index-build: "${kind}" is not one of the index kinds`);
  return slot;
}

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
  /** Event ids (ascending) per subject of each kind (`HistoryEvent.subjects`). */
  byCharacter: Csr;
  byDynasty: Csr;
  byReligion: Csr;
  byLandmark: Csr;
  byRoute: Csr;
  byEpidemic: Csr;
  byInnovation: Csr;
  byVolcano: Csr;
  /** Those of a book are its writing, the loss of its last copy and what others learned from it. */
  byBook: Csr;
  byTreasure: Csr;
  byRoad: Csr;
  byGood: Csr;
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
  /**
   * What search finds entities by when they have no name record of their own: every character by
   * its given name, with the regnal number of its first reign (0 for none); a tomb or a statue by
   * the given name of the ruler it honours; a house named after
   * its seat by the seat's name when it was founded; an innovation by its phrase without "the".
   * `kind` indexes `INDEX_KINDS`.
   */
  others: {
    folded: string[];
    kind: Uint8Array;
    id: Int32Array;
    regnal: Int32Array;
  };
}

/** Event ids per subject, in two passes over the log: count the rows, then fill them. */
/**
 * The goods that an event is about, by their place in `GOODS`: what a source gives, a craft makes
 * or a great road brings, what the invention behind a craft makes, what a route turned to.
 */
function goodsIn(h: World["society"]["history"], e: HistoryEvent): number[] {
  const out: (Good | undefined)[] = [];
  const madeWith = (i: number): Good | undefined =>
    CRAFTS.find((c) => c.takes !== null && c.takes === INNOVATIONS[i]?.id)?.good;
  for (const x of e.effects) {
    if (x.kind === "war-active") out.push(GOODS[h.wars[x.war]!.good]);
    else if (x.kind === "source") out.push(h.sources[x.source]?.good);
    else if (x.kind === "craft") out.push(h.crafts[x.craft]?.good);
    else if (x.kind === "road") out.push(h.roads[x.road]?.good);
    else if (x.kind === "secret" || (x.kind === "innovation" && e.type === "innovation-appeared"))
      out.push(madeWith(x.innovation));
  }
  if (e.type === "route-turned")
    for (const x of e.subjects)
      if (x.kind === "route")
        out.push(h.routes[x.id]?.cargo.find((c) => c.year === e.year)?.goods[0]);
  return out.flatMap((g) => (g === undefined ? [] : [GOODS.indexOf(g)]));
}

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

/**
 * Event ids per subject (`HistoryEvent.subjects`, for a character the events whose `actor` it
 * is too, and for an innovation those with an `innovation` effect of it), one `Csr` for each kind with a count in `rows`,
 * as `eventsBy` builds them, in two passes over the log for all the kinds together.
 */
function eventsBySubject(
  events: readonly HistoryEvent[],
  rows: Partial<Record<SubjectKind, number>>,
): Partial<Record<SubjectKind, Csr>> {
  const tables = new Map<SubjectKind, { start: Int32Array; last: Int32Array }>();
  for (const [kind, count] of Object.entries(rows) as [SubjectKind, number][]) {
    tables.set(kind, { start: new Int32Array(count + 1), last: new Int32Array(count).fill(-1) });
  }
  const each = (visit: (start: Int32Array, kind: SubjectKind, id: number, e: number) => void) => {
    const take = (e: HistoryEvent, kind: SubjectKind, id: number): void => {
      const t = tables.get(kind);
      if (t === undefined || id < 0 || id >= t.last.length || t.last[id] === e.id) return;
      t.last[id] = e.id;
      visit(t.start, kind, id, e.id);
    };
    for (const e of events) {
      for (const x of e.subjects) take(e, x.kind, x.id);
      // A character's deeds are also the events it acted in, and an innovation's history every
      // realm that learned it.
      take(e, "character", e.actor);
      for (const x of e.effects)
        if (x.kind === "innovation" || x.kind === "secret") take(e, "innovation", x.innovation);
      for (const c of e.causes)
        if (c.kind === "condition" && c.code === "learned-from-book") take(e, "book", c.value);
    }
  };
  each((start, _, id) => start[id + 1]!++);
  const fills = new Map<SubjectKind, { items: Int32Array; fill: Int32Array }>();
  for (const [kind, t] of tables) {
    const n = t.last.length;
    for (let i = 0; i < n; i++) t.start[i + 1]! += t.start[i]!;
    fills.set(kind, { items: new Int32Array(t.start[n]!), fill: t.start.slice(0, n) });
    t.last.fill(-1);
  }
  each((_, kind, id, e) => {
    const f = fills.get(kind)!;
    f.items[f.fill[id]!++] = e;
  });
  const out: Partial<Record<SubjectKind, Csr>> = {};
  for (const [kind, t] of tables) out[kind] = { start: t.start, items: fills.get(kind)!.items };
  return out;
}

/** Builds the index of a finished world. It reads the world and never changes it. */
export function buildWorldIndex(world: World): WorldIndex {
  const s = world.society;
  const h = s.history;

  const byRealm = eventsBy(h.events, h.realms.length, (e) => e.realms);
  const bySettlement = eventsBy(h.events, h.settlements.length, (e) =>
    PLACE_EVENTS.has(e.type) ? placesStruck(e) : e.settlements,
  );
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
  const subjects = eventsBySubject(h.events, {
    character: h.characters.length,
    dynasty: h.dynasties.length,
    religion: h.religions.length,
    landmark: h.landmarks.length,
    route: h.routes.length,
    epidemic: h.epidemics.length,
    innovation: INNOVATIONS.length,
    volcano: s.features.volcano.length,
    book: h.books.length,
    road: h.roads.length,
    treasure: h.treasures.length,
  });
  const byCharacter = subjects.character!;
  const byDynasty = subjects.dynasty!;
  const byReligion = subjects.religion!;
  const byLandmark = subjects.landmark!;
  const byRoute = subjects.route!;
  const byEpidemic = subjects.epidemic!;
  const byInnovation = subjects.innovation!;
  const byVolcano = subjects.volcano!;
  const byBook = subjects.book!;
  const byTreasure = subjects.treasure!;
  const byRoad = subjects.road!;
  const byGood = eventsBy(h.events, h.goods, (e) => goodsIn(h, e));
  const notable = Int32Array.from(h.events.filter((e) => e.notable).map((e) => e.id));

  // Every record starts as nobody's, with the kind its own record gives; the holders then claim
  // theirs. A record held twice (not made by the generator) stays with its first holder.
  const count = s.names.length;
  const kind = new Uint8Array(count);
  const id = new Int32Array(count).fill(-1);
  s.names.forEach((r, i) => {
    kind[i] = slotOf(r.kind);
  });
  const claim = (nameId: number, k: number, holder: number): void => {
    if (nameId < 0 || nameId >= count || id[nameId]! >= 0) return;
    kind[nameId] = k;
    id[nameId] = holder;
  };
  s.peoples.forEach((p) => claim(p.nameId, slotOf("people"), p.id));
  s.languages.forEach((l) => claim(l.nameId, slotOf("language"), l.id));
  // Every name a settlement went by finds it, the former ones too.
  h.settlements.forEach((x) => x.names.forEach((n) => claim(n.nameId, slotOf("settlement"), x.id)));
  s.features.province.forEach((n, p) => claim(n, slotOf("province"), p));
  h.realms.forEach((r) => claim(r.nameId, slotOf("realm"), r.id));
  s.features.landmass.forEach((n, l) => claim(n, slotOf("landmass"), l));
  s.features.waterBody.forEach((n, w) => claim(n, slotOf("water"), w));
  s.features.lake.forEach((n, l) => claim(n, slotOf("lake"), l));
  s.features.river.forEach((n, r) => claim(n, slotOf("river"), r));
  s.features.range.forEach((n, r) => claim(n, slotOf("range"), r));
  s.features.volcano.forEach((n, v) => claim(n, slotOf("volcano"), v));
  h.dynasties.forEach((d) => claim(d.nameId, slotOf("dynasty"), d.id));
  h.religions.forEach((r) => claim(r.nameId, slotOf("religion"), r.id));
  // A tomb or a statue has the name of its ruler, which others may bear too: see `others`.
  const honours = (l: Landmark): boolean => s.names[l.nameId]?.kind === "given";
  h.landmarks.forEach((l) => {
    if (!honours(l)) claim(l.nameId, slotOf("landmark"), l.id);
  });
  h.treasures.forEach((t) => claim(t.nameId, slotOf("treasure"), t.id));

  const others = {
    folded: [] as string[],
    kind: [] as number[],
    id: [] as number[],
    regnal: [] as number[],
  };
  const other = (text: string | undefined, k: EntityKind, holder: number, regnal = 0): void => {
    if (text === undefined) return;
    others.folded.push(foldName(text));
    others.kind.push(slotOf(k));
    others.id.push(holder);
    others.regnal.push(regnal);
  };
  for (const c of h.characters) {
    const first = reignsOf(h, c.id)[0];
    other(
      s.names[c.nameId]?.text,
      "character",
      c.id,
      first === undefined ? 0 : regnalNumber(s, first),
    );
  }
  for (const l of h.landmarks) if (honours(l)) other(s.names[l.nameId]!.text, "landmark", l.id);
  for (const d of h.dynasties) {
    if (d.nameId >= 0) continue;
    other(s.names[settlementNameAt(h, d.seat, d.founded)]?.text, "dynasty", d.id);
  }
  // With its article: "lake" alone asks for the lakes, not for "The Lake and the Hill".
  for (const b of h.books) other(bookTitle(world, b.id), "book", b.id);
  for (const r of h.roads) other(roadName(world, r.id), "road", r.id);
  GOODS.slice(0, h.goods).forEach((g, i) => other(g, "good", i));
  INNOVATIONS.forEach((x, i) => {
    if (h.innovations[i]?.year !== undefined && h.innovations[i]!.year >= 0) {
      other(x.phrase.replace(/^the /, ""), "innovation", i);
    }
  });

  return {
    byRealm,
    bySettlement,
    byProvince,
    byPeople,
    byWar,
    byLanguage,
    byCharacter,
    byDynasty,
    byReligion,
    byLandmark,
    byRoute,
    byEpidemic,
    byInnovation,
    byVolcano,
    byBook,
    byTreasure,
    byRoad,
    byGood,
    notable,
    names: {
      text: s.names.map((r) => r.text),
      folded: s.names.map((r) => foldName(r.text)),
      kind,
      id,
      coined: Int32Array.from(s.names, (r) => r.coinedYear),
    },
    others: {
      folded: others.folded,
      kind: Uint8Array.from(others.kind),
      id: Int32Array.from(others.id),
      regnal: Int32Array.from(others.regnal),
    },
  };
}
