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
 * The place of a kind of name in `INDEX_KINDS`. A name record says "sea" or "ocean" where the entity
 * kind says "water", and "continent" where it says "landmass"; every other word is the same. A given
 * name, which many characters carry, has none (`GIVEN_SLOT`). A kind the table lacks is a bug, so it
 * throws.
 */
function slotOf(kind: NameKind | EntityKind): number {
  if (kind === "given") return GIVEN_SLOT;
  const entity: EntityKind =
    kind === "sea" || kind === "ocean" ? "water" : kind === "continent" ? "landmass" : kind;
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

/** Rows of event ids in the making: one for each entity of a kind. */
class Rows {
  /** The latest event of each row: an event that names an entity twice stands in its row once. */
  private readonly last: Int32Array;
  private readonly rows: number[] = [];
  private readonly events: number[] = [];

  constructor(count: number) {
    this.last = new Int32Array(count).fill(-1);
  }

  /** Adds an event to the rows of `ids`, and leaves out those that have none, such as -1. */
  add(event: number, ids: Iterable<number>): void {
    for (const id of ids) {
      if (id < 0 || id >= this.last.length || this.last[id] === event) continue;
      this.last[id] = event;
      this.rows.push(id);
      this.events.push(event);
    }
  }

  finish(): Csr {
    const start = new Int32Array(this.last.length + 1);
    for (const id of this.rows) start[id + 1]!++;
    for (let id = 0; id < this.last.length; id++) start[id + 1]! += start[id]!;
    const items = new Int32Array(this.rows.length);
    const fill = start.slice(0, -1);
    this.rows.forEach((id, i) => {
      items[fill[id]!++] = this.events[i]!;
    });
    return { start, items };
  }
}

/** The rows of events in `WorldIndex`, in one walk over the log. */
function eventRows(world: World) {
  const { society } = world;
  const h = society.history;
  const rows = {
    byRealm: new Rows(h.realms.length),
    bySettlement: new Rows(h.settlements.length),
    byProvince: new Rows(world.provinces.provinces.length),
    byPeople: new Rows(society.peoples.length),
    byWar: new Rows(h.wars.length),
    byLanguage: new Rows(society.languages.length),
    byCharacter: new Rows(h.characters.length),
    byDynasty: new Rows(h.dynasties.length),
    byReligion: new Rows(h.religions.length),
    byLandmark: new Rows(h.landmarks.length),
    byRoute: new Rows(h.routes.length),
    byEpidemic: new Rows(h.epidemics.length),
    byInnovation: new Rows(INNOVATIONS.length),
    byVolcano: new Rows(society.features.volcano.length),
    byBook: new Rows(h.books.length),
    byTreasure: new Rows(h.treasures.length),
    byRoad: new Rows(h.roads.length),
    byGood: new Rows(GOODS.length),
  };
  const bySubject: Partial<Record<SubjectKind, Rows>> = {
    character: rows.byCharacter,
    dynasty: rows.byDynasty,
    religion: rows.byReligion,
    landmark: rows.byLandmark,
    route: rows.byRoute,
    epidemic: rows.byEpidemic,
    innovation: rows.byInnovation,
    volcano: rows.byVolcano,
    book: rows.byBook,
    treasure: rows.byTreasure,
    road: rows.byRoad,
  };
  const notable: number[] = [];

  for (const e of h.events) {
    rows.byRealm.add(e.id, e.realms);
    rows.bySettlement.add(e.id, PLACE_EVENTS.has(e.type) ? placesStruck(e) : e.settlements);
    rows.byProvince.add(e.id, [e.province, ...e.provinces]);
    rows.byPeople.add(e.id, e.peoples);
    rows.byWar.add(e.id, e.wars);
    if (e.type === "people-founded" || e.type === "people-split") {
      const spoken = e.peoples.map((p) => society.peoples[p]?.languageId ?? -1);
      rows.byLanguage.add(e.id, spoken);
    }
    for (const x of e.subjects) bySubject[x.kind]?.add(e.id, [x.id]);
    // A character's deeds are also the events it acted in, and an innovation's history every
    // realm that learned it.
    rows.byCharacter.add(e.id, [e.actor]);
    for (const x of e.effects)
      if (x.kind === "innovation" || x.kind === "secret")
        rows.byInnovation.add(e.id, [x.innovation]);
    for (const c of e.causes)
      if (c.kind === "condition" && c.code === "learned-from-book")
        rows.byBook.add(e.id, [c.value]);
    rows.byGood.add(e.id, goodsIn(h, e));
    if (e.notable) notable.push(e.id);
  }

  const finished = Object.entries(rows).map(([name, x]) => [name, x.finish()]);
  return {
    ...(Object.fromEntries(finished) as Record<keyof typeof rows, Csr>),
    notable: Int32Array.from(notable),
  };
}

/** Builds the index of a finished world. It reads the world and never changes it. */
export function buildWorldIndex(world: World): WorldIndex {
  const s = world.society;
  const h = s.history;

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
  GOODS.forEach((g, i) => other(g, "good", i));
  INNOVATIONS.forEach((x, i) => {
    if (h.innovations[i]?.year !== undefined && h.innovations[i]!.year >= 0) {
      other(x.phrase.replace(/^the /, ""), "innovation", i);
    }
  });

  return {
    ...eventRows(world),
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
