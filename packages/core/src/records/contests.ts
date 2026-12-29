import { GOODS, marketGoods } from "../history/goods";
import { captivities } from "../history/held";
import { ownersOf } from "../history/owners";
import { courseKm, roadCourse, roadOpen } from "../history/roads";
import { everyYear, stateAt, type YearState } from "../history/state";
import { TRADE_INTERVAL } from "../history/trade";
import { warSides, type Book, type History, type Reign } from "../history/types";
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

/** A figure somebody reached, and the first year they did. */
export interface Peak {
  year: number;
  value: number;
}

/** What one record compares, over a whole history. */
export interface Contest {
  key: RecordKey;
  /** What competes for it. */
  kind: EntityKind;
  /** Per competitor, each figure that beat all its own before: years and values both ascend. */
  peaks: Peak[][];
  /**
   * Per competitor, its figure at the end of the state's year, 0 when it is not there (yet, or any
   * more). Null for a record that nobody holds at one time: how often a province was taken, how
   * many a plague killed.
   */
  now: ((s: YearState) => ArrayLike<number>) | null;
}

type Figures = (s: YearState) => ArrayLike<number>;
/** From one year to another, -1 while it lasts. */
type Span = readonly [from: number, to: number];

/** The figures of `steps` that beat all those before them. */
function peaksOf(steps: Iterable<Peak>): Peak[] {
  const out: Peak[] = [];
  for (const step of steps) if (step.value > (out.at(-1)?.value ?? 0)) out.push(step);
  return out;
}

/** How many places have a copy of a book in `year`. */
const copiesIn = (b: Book, year: number): number =>
  b.copies.filter((c) => underWay([c.from, c.until], year)).length;

/** What `items` hold for each of `n` competitors, those of nobody left out. */
function shared<T, U>(
  n: number,
  items: Iterable<T>,
  of: (item: T) => number | readonly number[],
  what: (item: T) => U,
): U[][] {
  const out: U[][] = Array.from({ length: n }, () => []);
  for (const item of items) {
    const ids = of(item);
    if (typeof ids === "number") out[ids]?.push(what(item));
    else for (const id of ids) out[id]?.push(what(item));
  }
  return out;
}

/**
 * The peaks of several figures over a whole history. Of a rise that goes on year after year only
 * the end is kept: until then the best is always the figure of the year itself.
 */
function peaksOver(h: History, figures: readonly Figures[]): Peak[][][] {
  const runs = figures.map((figure) => {
    const n = figure(stateAt(h, 0)).length;
    const peaks: Peak[][] = Array.from({ length: n }, () => []);
    return { figure, peaks, most: new Float64Array(n), reached: new Int32Array(n) };
  });
  for (const s of everyYear(h)) {
    for (const { figure, peaks, most, reached } of runs) {
      const values = figure(s);
      for (let i = 0; i < values.length; i++) {
        const value = values[i]!;
        if (value <= most[i]!) continue;
        if (most[i]! > 0 && reached[i]! < s.year - 1) {
          peaks[i]!.push({ year: reached[i]!, value: most[i]! });
        }
        most[i] = value;
        reached[i] = s.year;
      }
    }
  }
  for (const { peaks, most, reached } of runs) {
    peaks.forEach((list, i) => {
      if (most[i]! > 0) list.push({ year: reached[i]!, value: most[i]! });
    });
  }
  return runs.map(({ peaks }) => peaks);
}

const inOrder = (years: readonly number[]): number[] => [...years].sort((a, b) => a - b);

const underWay = ([from, to]: Span, year: number): boolean => from <= year && (to < 0 || to > year);

/** Things that add up one by one, each in its year; now for the competitors still `here`. */
function counted(
  years: readonly number[][],
  here: (s: YearState) => (id: number) => boolean,
): Pick<Contest, "peaks" | "now"> {
  const peaks = years.map((list) => inOrder(list).map((year, i) => ({ year, value: i + 1 })));
  return {
    peaks,
    now: (s) => {
      const isHere = here(s);
      return peaks.map((list, i) =>
        list.length > 0 && isHere(i) ? (entryAt(list, s.year)?.value ?? 0) : 0,
      );
    },
  };
}

/** The longest span of each competitor: once it is over, and until then the years so far. */
const longest = (spans: readonly (readonly Span[])[]): Pick<Contest, "peaks" | "now"> => ({
  peaks: spans.map((list) =>
    peaksOf(
      list
        .filter(([, to]) => to >= 0)
        .map(([from, to]) => ({ year: to, value: to - from }))
        .sort((a, b) => a.year - b.year),
    ),
  ),
  now: (s) =>
    spans.map((list) =>
      list.reduce((n, x) => (underWay(x, s.year) ? Math.max(n, s.year - x[0]) : n), 0),
    ),
});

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
function inAll(spans: readonly (readonly Span[])[]): Pick<Contest, "peaks" | "now"> {
  const apart = spans.map(joined);
  const peaks = apart.map((list) => {
    let total = 0;
    // A reign over in the year it began adds no year, and so no record.
    return list
      .filter(([from, to]) => to > from)
      .map(([from, to]) => ({ year: to, value: (total += to - from) }));
  });
  return {
    peaks,
    now: (s) =>
      apart.map((list, i) => {
        const span = list.find((x) => underWay(x, s.year));
        if (span === undefined) return 0;
        return (entryAt(peaks[i]!, s.year)?.value ?? 0) + s.year - span[0];
      }),
  };
}

/** The most of each competitor's spans under way at the end of one year. */
const atOnce = (spans: readonly (readonly Span[])[]): Pick<Contest, "peaks" | "now"> => ({
  peaks: spans.map((list) =>
    peaksOf(
      inOrder(list.flatMap(([from]) => from)).map((year) => ({
        year,
        value: list.filter((x) => underWay(x, year)).length,
      })),
    ),
  ),
  now: (s) => spans.map((list) => list.filter((x) => underWay(x, s.year)).length),
});

/** What the provinces of each of `n` holders add up to. */
const sumOf =
  (
    n: number,
    holder: (s: YearState) => Int32Array,
    value: (s: YearState, p: number) => number,
  ): Figures =>
  (s) => {
    const out = new Float64Array(n);
    holder(s).forEach((id, p) => {
      if (id >= 0) out[id]! += value(s, p);
    });
    return out;
  };

const contests = new WeakMap<World, Contest[]>();

/** What each record of `world` compares, worked out once and kept. */
export function contestsOf(world: World): Contest[] {
  const known = contests.get(world);
  if (known !== undefined) return known;
  const c = chronicleOf(world);
  const h = c.history;
  const n = {
    realms: h.realms.length,
    people: h.characters.length,
    houses: h.dynasties.length,
  };
  const land = (s: YearState): Int32Array => s.provinceOwner;
  const people = (s: YearState, p: number): number => s.provincePopulation[p]!;

  // The figures of a year's state, which can change in any year.
  const figures = {
    towns: (s) => s.settlementPopulation.map((v, i) => v * s.settlementAlive[i]!),
    land: sumOf(n.realms, land, () => 1),
    subjects: sumOf(n.realms, land, people),
    wealth: (s) => s.realmWealth.map((v, i) => v * s.realmAlive[i]!),
    followers: sumOf(h.religions.length, (s) => s.provinceReligion, people),
    peoples: sumOf(world.society.peoples.length, (s) => s.provincePeople, people),
  } satisfies Record<string, Figures>;
  const peaks = peaksOver(h, Object.values(figures));
  const yearly = (name: keyof typeof figures): Pick<Contest, "peaks" | "now"> => ({
    peaks: peaks[Object.keys(figures).indexOf(name)]!,
    now: figures[name],
  });

  const spanOf = (r: Reign): Span => [r.start, r.end];
  const houses = shared(n.houses, h.reigns, (r) => r.dynasty, spanOf);
  const alive = (s: YearState) => (realm: number) => s.realmAlive[realm] === 1;
  const living = (s: YearState) => (id: number) => {
    const { born, died } = h.characters.get(id)!;
    return underWay([born, died], s.year);
  };
  const ruling = (s: YearState) => {
    const rulers = new Set(s.realmRuler);
    return (id: number) => rulers.has(id);
  };
  const standing = (l: { built: number }) => l.built >= 0;
  const conquests = [...conquestsOf(c)].flatMap(([reign, events]) =>
    events.map((e) => ({ ruler: h.reigns[reign]!.ruler, year: h.events.year(e) })),
  );
  const goods = marketGoods(h.routes);
  const owners = h.treasures.map((t) => ownersOf(h, t).map((o): Span => [o.from, o.until]));
  const all: Contest[] = [
    { key: "town-people", kind: "settlement", ...yearly("towns") },
    { key: "realm-land", kind: "realm", ...yearly("land") },
    { key: "realm-people", kind: "realm", ...yearly("subjects") },
    { key: "realm-wealth", kind: "realm", ...yearly("wealth") },
    {
      key: "realm-age",
      kind: "realm",
      ...longest(h.realms.map((r) => [[r.founded, r.ended]])),
    },
    {
      key: "realm-wars",
      kind: "realm",
      ...counted(
        c.wars.map((list) => list.map((w) => w.started)),
        alive,
      ),
    },
    {
      key: "realm-landmarks",
      kind: "realm",
      ...counted(
        shared(
          n.realms,
          h.landmarks.filter(standing),
          (l) => l.builder,
          (l) => l.built,
        ),
        alive,
      ),
    },
    {
      key: "reign",
      kind: "character",
      ...longest(shared(n.people, h.reigns, (r) => r.ruler, spanOf)),
    },
    {
      key: "conqueror",
      kind: "character",
      ...counted(
        shared(
          n.people,
          conquests,
          (x) => x.ruler,
          (x) => x.year,
        ),
        ruling,
      ),
    },
    {
      key: "children",
      kind: "character",
      ...counted(
        shared(
          n.people,
          h.characters,
          (x) => [x.father, x.mother],
          (x) => x.born,
        ),
        living,
      ),
    },
    { key: "age", kind: "character", ...longest(h.characters.map((x) => [[x.born, x.died]])) },
    { key: "house-rule", kind: "dynasty", ...inAll(houses) },
    { key: "house-thrones", kind: "dynasty", ...atOnce(houses) },
    { key: "faith", kind: "religion", ...yearly("followers") },
    { key: "people", kind: "people", ...yearly("peoples") },
    {
      key: "war",
      kind: "war",
      peaks: h.wars.map((w) => [{ year: w.started, value: warSides(w).flat().length }]),
      now: (s) => h.wars.map((w, i) => s.warActive[i]! * warSides(w).flat().length),
    },
    {
      key: "taken",
      kind: "province",
      ...counted(
        c.captures.map((list) => list.map((e) => h.events.year(e))),
        () => () => true,
      ),
      now: null,
    },
    {
      key: "plague",
      kind: "epidemic",
      peaks: h.epidemics.map((e) => (e.ended < 0 ? [] : [{ year: e.ended, value: e.deaths }])),
      now: null,
    },
    {
      key: "route",
      kind: "route",
      peaks: h.routes.map((r) =>
        peaksOf(
          Array.from(r.volume, (value, k) => ({ year: k * TRADE_INTERVAL, value })).filter((x) =>
            underWay([r.opened, r.closed], x.year),
          ),
        ),
      ),
      now: (s) =>
        h.routes.map((r, i) => {
          return s.routeActive[i]! * r.volume[Math.floor(s.year / TRADE_INTERVAL)]!;
        }),
    },
    {
      key: "road",
      kind: "road",
      peaks: h.roads.map((r) =>
        peaksOf(r.courses.map((x) => ({ year: x.year, value: courseKm(world, x) }))),
      ),
      now: (s) =>
        h.roads.map((r) => (roadOpen(r, s.year) ? courseKm(world, roadCourse(r, s.year)) : 0)),
    },
    {
      key: "market",
      kind: "settlement",
      peaks: h.settlements.map(({ id }) =>
        peaksOf((goods.get(id) ?? []).map((x) => ({ year: x.year, value: x.goods.length }))),
      ),
      now: (s) =>
        h.settlements.map(({ id }) => entryAt(goods.get(id) ?? [], s.year)?.goods.length ?? 0),
    },
    {
      key: "landmark",
      kind: "landmark",
      ...longest(h.landmarks.map((l) => (standing(l) ? [[l.built, l.ruined]] : []))),
    },
    {
      key: "book",
      kind: "book",
      peaks: h.books.map((b) =>
        peaksOf(b.copies.map(({ from }) => ({ year: from, value: copiesIn(b, from) }))),
      ),
      now: (s) => h.books.map((b) => copiesIn(b, s.year)),
    },
    {
      key: "treasure",
      kind: "treasure",
      ...counted(
        owners.map((list) => list.map(([from]) => from)),
        (s) => (id) => owners[id]!.some((span) => underWay(span, s.year)),
      ),
    },
    {
      key: "captivity",
      kind: "character",
      ...longest(
        shared(
          n.people,
          captivities(h),
          (x) => x.ruler,
          (x): Span => [x.from, x.to],
        ),
      ),
    },
    {
      key: "prize",
      kind: "good",
      ...counted(
        shared(
          GOODS.length,
          h.wars,
          (w) => w.good,
          (w) => w.started,
        ),
        () => () => true,
      ),
      now: null,
    },
  ];
  contests.set(world, all);
  return all;
}
