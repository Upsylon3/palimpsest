import { GOODS, marketGoods } from "../history/goods";
import { captivities } from "../history/held";
import { ownersOf } from "../history/owners";
import { courseKm, roadCourse, roadOpen } from "../history/roads";
import { everyYear, type YearState } from "../history/state";
import { TRADE_INTERVAL } from "../history/trade";
import { warSides, type Book, type History } from "../history/types";
import { WorkedOut, oneByOne } from "../list/worked-out";
import { chronicleOf, conquestsOf, entryAt } from "../stories/chronicle";
import type { EntityKind } from "../text/entity";
import type { World } from "../world/types";

/** What there is a record for, by what holds it and what is counted. */
export type RecordKey =
  | "town-people"
  | "realm-land"
  | "realm-people"
  | "realm-wealth"
  | "realm-age"
  | "realm-wars"
  | "realm-landmarks"
  | "reign"
  | "conqueror"
  | "children"
  | "age"
  | "house-rule"
  | "house-thrones"
  | "faith"
  | "people"
  | "war"
  | "taken"
  | "plague"
  | "route"
  | "road"
  | "market"
  | "landmark"
  | "book"
  | "treasure"
  | "captivity"
  | "prize";

/**
 * Figures of many competitors, each with the first year it was reached. Those of `i` stand at
 * `start[i]` to `start[i + 1]`, the earliest first. A planet has 300,000 people who compete for
 * several records, so they are no objects.
 */
export interface Figures {
  start: Int32Array;
  year: Int32Array;
  value: Float64Array;
}

/** What one record compares, over a whole history. */
export interface Contest {
  key: RecordKey;
  /** What competes for it. */
  kind: EntityKind;
  /** Of each competitor every figure that beat all its own before: years and values both ascend. */
  peaks: Figures;
  /**
   * Writes down the figure of each competitor at the end of the state's year, 0 when it is not there
   * (yet, or any more). Null for a record that nobody holds at one time: how often a province was
   * taken, how many a plague killed.
   */
  now: Now | null;
}

type Now = (s: YearState, out: Float64Array) => void;
type Compared = Pick<Contest, "peaks" | "now">;
/** From one year to another, -1 while it lasts. */
type Span = readonly [from: number, to: number];

/** Where the last figure of competitor `i` up to `year` stands, -1 for none. */
export function lastBy({ start, year: years }: Figures, i: number, year: number): number {
  const first = start[i]!;
  let lo = first;
  let hi = start[i + 1]!;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (years[mid]! <= year) lo = mid + 1;
    else hi = mid;
  }
  return lo > first ? lo - 1 : -1;
}

/** Figures in the making, in any order. */
class Entries {
  private readonly who: number[] = [];
  private readonly year: number[] = [];
  private readonly value: number[] = [];

  /** What nobody has (-1) is left out. */
  add(who: number, year: number, value = 0): void {
    if (who < 0) return;
    this.who.push(who);
    this.year.push(year);
    this.value.push(value);
  }

  /** Those of `n` competitors. What one has in the same year stays in the order in which it came. */
  sorted(n: number): Figures {
    const { who } = this;
    const start = new Int32Array(n + 1);
    for (const i of who) start[i + 1]!++;
    for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
    const year = new Int32Array(who.length);
    const value = new Float64Array(who.length);
    const filled = new Int32Array(n);
    for (let k = 0; k < who.length; k++) {
      const first = start[who[k]!]!;
      let at = first + filled[who[k]!]!++;
      for (; at > first && year[at - 1]! > this.year[k]!; at--) {
        year[at] = year[at - 1]!;
        value[at] = value[at - 1]!;
      }
      year[at] = this.year[k]!;
      value[at] = this.value[k]!;
    }
    return { start, year, value };
  }

  /** Of these, those that beat all that their competitor had before. */
  rising(n: number): Figures {
    const { start, year, value } = this.sorted(n);
    const kept = new Int32Array(n + 1);
    let at = 0;
    for (let i = 0; i < n; i++) {
      let most = 0;
      for (let k = start[i]!; k < start[i + 1]!; k++) {
        if (value[k]! <= most) continue;
        most = value[k]!;
        year[at] = year[k]!;
        value[at++] = most;
      }
      kept[i + 1] = at;
    }
    return { start: kept, year: year.slice(0, at), value: value.slice(0, at) };
  }
}

/** Spans of years that competitors have, in any order. */
class Spans {
  readonly who: number[] = [];
  readonly from: number[] = [];
  readonly to: number[] = [];

  add(who: number, from: number, to: number): void {
    this.who.push(who);
    this.from.push(from);
    this.to.push(to);
  }
}

const isBetween = (from: number, to: number, year: number): boolean =>
  from <= year && (to < 0 || to > year);
const underWay = ([from, to]: Span, year: number): boolean => isBetween(from, to, year);

/** How many places have a copy of a book in `year`. */
const copiesIn = (b: Book, year: number): number =>
  b.copies.filter((c) => isBetween(c.from, c.until, year)).length;

/**
 * Several figures that can change in any year, from the state of each. Of a rise that goes on year
 * after year only the end is kept: until then the best is always the figure of the year itself.
 */
function* yearly<K extends string>(
  h: History,
  figures: Record<K, readonly [n: number, now: Now]>,
): Generator<void, Record<K, Compared>> {
  const runs = (Object.entries(figures) as [K, readonly [number, Now]][]).map(
    ([key, [n, now]]) => ({
      ...{ key, n, now, entries: new Entries() },
      ...{ values: new Float64Array(n), most: new Float64Array(n), reached: new Int32Array(n) },
    }),
  );
  for (const s of everyYear(h)) {
    for (const { n, now, entries, values, most, reached } of runs) {
      now(s, values);
      for (let i = 0; i < n; i++) {
        const value = values[i]!;
        if (value <= most[i]!) continue;
        if (most[i]! > 0 && reached[i]! < s.year - 1) entries.add(i, reached[i]!, most[i]!);
        most[i] = value;
        reached[i] = s.year;
      }
    }
    yield;
  }
  const out = {} as Record<K, Compared>;
  for (const { key, n, now, entries, most, reached } of runs) {
    for (let i = 0; i < n; i++) if (most[i]! > 0) entries.add(i, reached[i]!, most[i]!);
    out[key] = { peaks: entries.sorted(n), now };
  }
  return out;
}

/** Things that add up one by one, each in its year; now for the competitors still `here`. */
function counted(
  n: number,
  things: Entries,
  here: (s: YearState) => (id: number) => boolean,
): Compared {
  const peaks = things.sorted(n);
  const { start, value } = peaks;
  for (let i = 0; i < n; i++)
    for (let k = start[i]!; k < start[i + 1]!; k++) value[k] = k - start[i]! + 1;
  return {
    peaks,
    now: (s, out) => {
      const isHere = here(s);
      for (let i = 0; i < n; i++) {
        const at = lastBy(peaks, i, s.year);
        out[i] = at >= 0 && isHere(i) ? value[at]! : 0;
      }
    },
  };
}

/** The longest span of each competitor: once it is over, and until then the years so far. */
function longest(n: number, { who, from, to }: Spans): Compared {
  const over = new Entries();
  who.forEach((i, k) => {
    if (to[k]! >= 0) over.add(i, to[k]!, to[k]! - from[k]!);
  });
  return {
    peaks: over.rising(n),
    now: (s, out) => {
      out.fill(0, 0, n);
      for (let k = 0; k < who.length; k++) {
        if (!isBetween(from[k]!, to[k]!, s.year)) continue;
        out[who[k]!] = Math.max(out[who[k]!]!, s.year - from[k]!);
      }
    },
  };
}

/** The years with at least one of `spans` under way, as spans that never meet. */
function joined(spans: readonly Span[]): Span[] {
  const out: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last === undefined || (last[1] >= 0 && last[1] < from)) out.push([from, to]);
    else if (last[1] >= 0) last[1] = to < 0 ? -1 : Math.max(last[1], to);
  }
  return out;
}

/** The years of each competitor's spans together, counted as `longest` counts one. */
function inAll(spans: readonly (readonly Span[])[]): Compared {
  const apart = spans.map(joined);
  const sums = new Entries();
  apart.forEach((list, i) => {
    let total = 0;
    // A reign over in the year it began adds no year, and so no record.
    for (const [from, to] of list) if (to > from) sums.add(i, to, (total += to - from));
  });
  const peaks = sums.sorted(spans.length);
  return {
    peaks,
    now: (s, out) =>
      apart.forEach((list, i) => {
        const span = list.find((x) => underWay(x, s.year));
        const at = lastBy(peaks, i, s.year);
        out[i] = span === undefined ? 0 : (at < 0 ? 0 : peaks.value[at]!) + s.year - span[0];
      }),
  };
}

/** The most of each competitor's spans under way at the end of one year. */
function atOnce(spans: readonly (readonly Span[])[]): Compared {
  const many = (list: readonly Span[], year: number): number =>
    list.reduce((n, x) => (underWay(x, year) ? n + 1 : n), 0);
  const entries = new Entries();
  spans.forEach((list, i) => {
    for (const [from] of list) entries.add(i, from, many(list, from));
  });
  return {
    peaks: entries.rising(spans.length),
    now: (s, out) => spans.forEach((list, i) => (out[i] = many(list, s.year))),
  };
}

/** What the provinces of each holder add up to. */
const sumOf =
  (holder: (s: YearState) => Int32Array, value: (s: YearState, p: number) => number): Now =>
  (s, out) => {
    out.fill(0);
    holder(s).forEach((id, p) => {
      if (id >= 0) out[id]! += value(s, p);
    });
  };

/** What each record of a world compares, worked out once and kept. */
export const contests = new WorkedOut(function* (world: World): Generator<void, Contest[]> {
  const c = chronicleOf(world);
  const h = c.history;
  const n = {
    towns: h.settlements.length,
    realms: h.realms.length,
    people: h.characters.length,
    houses: h.dynasties.length,
  };
  const land = (s: YearState): Int32Array => s.provinceOwner;
  const people = (s: YearState, p: number): number => s.provincePopulation[p]!;
  const byYear = yield* yearly(h, {
    towns: [
      n.towns,
      (s, out) => s.settlementPopulation.forEach((v, i) => (out[i] = v * s.settlementAlive[i]!)),
    ],
    land: [n.realms, sumOf(land, () => 1)],
    subjects: [n.realms, sumOf(land, people)],
    wealth: [
      n.realms,
      (s, out) => s.realmWealth.forEach((v, i) => (out[i] = v * s.realmAlive[i]!)),
    ],
    followers: [h.religions.length, sumOf((s) => s.provinceReligion, people)],
    peoples: [world.society.peoples.length, sumOf((s) => s.provincePeople, people)],
  });

  const lives = new Spans();
  const children = new Entries();
  yield* oneByOne(h.characters, ({ id, born, died, father, mother }) => {
    lives.add(id, born, died);
    children.add(father, born);
    children.add(mother, born);
  });
  const living = (s: YearState) => (id: number) =>
    isBetween(lives.from[id]!, lives.to[id]!, s.year);
  const alive = (s: YearState) => (realm: number) => s.realmAlive[realm] === 1;
  const ruling = (s: YearState) => {
    const rulers = new Set(s.realmRuler);
    return (id: number) => rulers.has(id);
  };
  const always = () => () => true;

  const realms = new Spans();
  for (const { id, founded, ended } of h.realms) realms.add(id, founded, ended);
  const wars = new Entries();
  c.wars.forEach((list, realm) => list.forEach((w) => wars.add(realm, w.started)));
  const works = new Entries();
  const landmarks = new Spans();
  for (const { id, builder, built, ruined } of h.landmarks) {
    if (built < 0) continue;
    works.add(builder, built);
    landmarks.add(id, built, ruined);
  }
  const reigns = new Spans();
  const houses: Span[][] = h.dynasties.map(() => []);
  for (const { ruler, dynasty, start, end } of h.reigns) {
    reigns.add(ruler, start, end);
    houses[dynasty]?.push([start, end]);
  }
  yield;
  const conquests = new Entries();
  for (const [reign, events] of conquestsOf(c))
    for (const e of events) conquests.add(h.reigns[reign]!.ruler, h.events.year(e));
  yield;
  const prisons = new Spans();
  for (const { ruler, from, to } of captivities(h)) prisons.add(ruler, from, to);
  const taken = new Entries();
  c.captures.forEach((list, p) => list.forEach((e) => taken.add(p, h.events.year(e))));
  yield;

  const sides = h.wars.map((w) => warSides(w).flat().length);
  const joinedIn = new Entries();
  const prizes = new Entries();
  for (const { id, started, good } of h.wars) {
    joinedIn.add(id, started, sides[id]!);
    prizes.add(good, started);
  }
  const deaths = new Entries();
  for (const { id, ended, deaths: died } of h.epidemics)
    if (ended >= 0) deaths.add(id, ended, died);
  const volumes = new Entries();
  for (const { id, opened, closed, volume } of h.routes) {
    let most = 0;
    volume.forEach((value, k) => {
      const year = k * TRADE_INTERVAL;
      if (value > most && isBetween(opened, closed, year)) volumes.add(id, year, (most = value));
    });
  }
  yield;
  const courses = new Entries();
  for (const [i, r] of h.roads.entries()) {
    for (const x of r.courses) courses.add(i, x.year, courseKm(world, x));
    yield;
  }
  const goods = marketGoods(h.routes);
  yield;
  const markets = new Entries();
  for (const [town, list] of goods) for (const x of list) markets.add(town, x.year, x.goods.length);
  const copies = new Entries();
  h.books.forEach((b, i) => {
    for (const { from } of b.copies) copies.add(i, from, copiesIn(b, from));
  });
  const owners = h.treasures.map((t) => ownersOf(h, t).map((o): Span => [o.from, o.until]));
  const owned = new Entries();
  owners.forEach((list, i) => list.forEach(([from]) => owned.add(i, from)));
  yield;
  const reign = longest(n.people, reigns);
  yield;
  const conqueror = counted(n.people, conquests, ruling);
  yield;
  const parent = counted(n.people, children, living);
  yield;
  const age = longest(n.people, lives);
  yield;

  return [
    { key: "town-people", kind: "settlement", ...byYear.towns },
    { key: "realm-land", kind: "realm", ...byYear.land },
    { key: "realm-people", kind: "realm", ...byYear.subjects },
    { key: "realm-wealth", kind: "realm", ...byYear.wealth },
    { key: "realm-age", kind: "realm", ...longest(n.realms, realms) },
    { key: "realm-wars", kind: "realm", ...counted(n.realms, wars, alive) },
    { key: "realm-landmarks", kind: "realm", ...counted(n.realms, works, alive) },
    { key: "reign", kind: "character", ...reign },
    { key: "conqueror", kind: "character", ...conqueror },
    { key: "children", kind: "character", ...parent },
    { key: "age", kind: "character", ...age },
    { key: "house-rule", kind: "dynasty", ...inAll(houses) },
    { key: "house-thrones", kind: "dynasty", ...atOnce(houses) },
    { key: "faith", kind: "religion", ...byYear.followers },
    { key: "people", kind: "people", ...byYear.peoples },
    {
      key: "war",
      kind: "war",
      peaks: joinedIn.sorted(h.wars.length),
      now: (s, out) => sides.forEach((many, i) => (out[i] = s.warActive[i]! * many)),
    },
    {
      key: "taken",
      kind: "province",
      ...counted(c.captures.length, taken, always),
      now: null,
    },
    { key: "plague", kind: "epidemic", peaks: deaths.sorted(h.epidemics.length), now: null },
    {
      key: "route",
      kind: "route",
      peaks: volumes.sorted(h.routes.length),
      now: (s, out) =>
        h.routes.forEach((r, i) => {
          out[i] = s.routeActive[i]! * r.volume[Math.floor(s.year / TRADE_INTERVAL)]!;
        }),
    },
    {
      key: "road",
      kind: "road",
      peaks: courses.rising(h.roads.length),
      now: (s, out) =>
        h.roads.forEach((r, i) => {
          out[i] = roadOpen(r, s.year) ? courseKm(world, roadCourse(r, s.year)) : 0;
        }),
    },
    {
      key: "market",
      kind: "settlement",
      peaks: markets.rising(n.towns),
      now: (s, out) => {
        out.fill(0, 0, n.towns);
        for (const [town, list] of goods) out[town] = entryAt(list, s.year)?.goods.length ?? 0;
      },
    },
    { key: "landmark", kind: "landmark", ...longest(h.landmarks.length, landmarks) },
    {
      key: "book",
      kind: "book",
      peaks: copies.rising(h.books.length),
      now: (s, out) => h.books.forEach((b, i) => (out[i] = copiesIn(b, s.year))),
    },
    {
      key: "treasure",
      kind: "treasure",
      ...counted(
        owners.length,
        owned,
        (s) => (id) => owners[id]!.some((span) => underWay(span, s.year)),
      ),
    },
    { key: "captivity", kind: "character", ...longest(n.people, prisons) },
    { key: "prize", kind: "good", ...counted(GOODS.length, prizes, always), now: null },
  ];
});

export const contestsOf = (world: World): Contest[] => contests.of(world);
