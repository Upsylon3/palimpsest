import { beforeAll, describe, expect, it } from "vitest";
import { cargoAt } from "../../src/history/goods";
import { captivities } from "../../src/history/held";
import { ownersOf } from "../../src/history/owners";
import { courseKm } from "../../src/history/roads";
import { stateAt, type YearState } from "../../src/history/state";
import { TRADE_INTERVAL } from "../../src/history/trade";
import { LANDMARK_STATE, warSides } from "../../src/history/types";
import { contestsOf } from "../../src/records/contests";
import { landRecords, recordsAt, type RecordKey } from "../../src/records/records";
import type { FlatWorld } from "../../src/world/types";
import { worldsWith } from "../world-with";

let world: FlatWorld;

beforeAll(() => {
  // At least two of everything to rank.
  world = worldsWith({ size: "tiny", historyYears: 1500 }, ["records-1", "f"], (worlds) =>
    contestsOf(worlds.at(-1)!).every(
      ({ peaks: { start } }) => start.filter((at, i) => i > 0 && at > start[i - 1]!).length > 1,
    ),
  ).at(-1)!;
});

/** What a record counts for each entity by the end of a year, and which of them are there then. */
interface Count {
  of: Map<number, number>;
  /** Null for a record that nobody holds at one time. */
  here: ((id: number) => boolean) | null;
  /** The figures of this year, where they are not the best so far of those who are here. */
  now?: Map<number, number>;
}

/** What only a walk through the years knows: the thrones, year after year. */
interface Memory {
  conquests: Map<number, number>;
  ruled: Map<number, number>;
}

const add = (to: Map<number, number>, id: number, by = 1): void => {
  if (id >= 0) to.set(id, (to.get(id) ?? 0) + by);
};

/** Every record counted the plain way, from the state of one year and the lists of the history. */
function countIn(s: YearState, memory: Memory): Record<RecordKey, Count> {
  const h = world.society.history;
  const { year } = s;
  const count = (here: Count["here"], fill: (of: Map<number, number>) => void): Count => {
    const of = new Map<number, number>();
    fill(of);
    return { of, here };
  };
  const length = (from: number, to: number): number => (to >= 0 && to < year ? to : year) - from;
  const alive = (id: number): boolean => s.realmAlive[id] === 1;
  const living = (id: number): boolean => {
    const { died } = h.characters.get(id)!;
    return died < 0 || died > year;
  };
  const thrones = h.reigns.filter(
    (r) => alive(r.realm) && s.realmRuler[r.realm] === r.ruler && r.start <= year && r.end !== year,
  );
  // A ruler can have sat on one throne twice: the reign under way is the one that began last.
  const onThrone = new Map(thrones.map((r) => [r.realm, r]));
  const rulers = new Set([...onThrone.values()].map((r) => r.ruler));
  const houses = new Set([...onThrone.values()].map((r) => r.dynasty));
  const sum = (holder: Int32Array, value: (p: number) => number) =>
    count(
      () => true,
      (of) => holder.forEach((id, p) => add(of, id, value(p))),
    );
  const people = (p: number): number => s.provincePopulation[p]!;
  return {
    "town-people": count(
      () => true,
      (of) =>
        h.settlements.forEach((x) => {
          if (s.settlementAlive[x.id] === 1) add(of, x.id, s.settlementPopulation[x.id]);
        }),
    ),
    "realm-land": sum(s.provinceOwner, () => 1),
    "realm-people": sum(s.provinceOwner, people),
    "realm-wealth": count(alive, (of) =>
      h.realms.forEach((r) => alive(r.id) && add(of, r.id, s.realmWealth[r.id])),
    ),
    "realm-age": count(alive, (of) =>
      h.realms.forEach((r) => r.founded <= year && add(of, r.id, length(r.founded, r.ended))),
    ),
    "realm-wars": count(alive, (of) =>
      h.wars.forEach((w) => {
        if (w.started <= year) for (const r of warSides(w).flat()) add(of, r);
      }),
    ),
    "realm-landmarks": count(alive, (of) =>
      h.landmarks.forEach((l) => l.built >= 0 && l.built <= year && add(of, l.builder)),
    ),
    // Who moves to another throne begins a new reign there: the old one is over.
    reign: {
      ...count(
        (id) => rulers.has(id),
        (of) =>
          h.reigns.forEach((r) => {
            if (r.start > year) return;
            of.set(r.ruler, Math.max(of.get(r.ruler) ?? 0, length(r.start, r.end)));
          }),
      ),
      now: new Map(
        [...onThrone.values()]
          .sort((a, b) => b.start - a.start)
          .map((r) => [r.ruler, year - r.start] as const),
      ),
    },
    conqueror: count(
      (id) => rulers.has(id),
      (of) => memory.conquests.forEach((n, id) => add(of, id, n)),
    ),
    children: count(living, (of) => {
      for (const c of h.characters)
        if (c.born <= year) for (const parent of [c.father, c.mother]) add(of, parent);
    }),
    age: count(living, (of) => {
      for (const c of h.characters) if (c.born <= year) add(of, c.id, length(c.born, c.died));
    }),
    "house-rule": count(
      (id) => houses.has(id),
      (of) => memory.ruled.forEach((n, id) => add(of, id, n)),
    ),
    "house-thrones": count(
      () => true,
      (of) => onThrone.forEach((r) => add(of, r.dynasty)),
    ),
    faith: sum(s.provinceReligion, people),
    people: sum(s.provincePeople, people),
    war: count(
      (id) => s.warActive[id] === 1,
      (of) => h.wars.forEach((w) => w.started <= year && add(of, w.id, warSides(w).flat().length)),
    ),
    taken: count(null, (of) => {
      for (const e of h.events.of("province-conquered")) if (e.year <= year) add(of, e.province);
    }),
    plague: count(null, (of) =>
      h.epidemics.forEach((e) => e.ended >= 0 && e.ended <= year && add(of, e.id, e.deaths)),
    ),
    route: count(
      () => true,
      (of) =>
        h.routes.forEach((r) => {
          if (s.routeActive[r.id] === 1) add(of, r.id, r.volume[Math.floor(year / TRADE_INTERVAL)]);
        }),
    ),
    road: count(
      () => true,
      (of) =>
        h.roads.forEach((r) => {
          if (r.begun > year || (r.ended >= 0 && r.ended <= year)) return;
          add(of, r.id, courseKm(world, r.courses.filter((x) => x.year <= year).at(-1)!));
        }),
    ),
    market: count(
      () => true,
      (of) =>
        h.settlements.forEach(({ id }) => {
          const here = h.routes.filter(
            (r) => s.routeActive[r.id] === 1 && (r.from === id || r.to === id),
          );
          add(of, id, new Set(here.flatMap((r) => cargoAt(r, year))).size);
        }),
    ),
    landmark: count(
      (id) =>
        s.landmarkState[id] === LANDMARK_STATE.standing ||
        s.landmarkState[id] === LANDMARK_STATE.damaged,
      (of) =>
        h.landmarks.forEach((l) => {
          if (l.built >= 0 && l.built <= year) add(of, l.id, length(l.built, l.ruined));
        }),
    ),
    book: count(
      () => true,
      (of) =>
        h.books.forEach((b) =>
          b.copies.forEach((c) => {
            if (c.from <= year && (c.until < 0 || c.until > year)) add(of, b.id);
          }),
        ),
    ),
    treasure: count(
      (id) => {
        const at = h.treasures[id]!.stays.filter((x) => x.from <= year).at(-1);
        return at !== undefined && (at.until < 0 || at.until > year);
      },
      (of) =>
        h.treasures.forEach((t) =>
          ownersOf(h, t).forEach((o) => {
            if (o.from <= year) add(of, t.id);
          }),
        ),
    ),
    captivity: {
      ...count(
        (id) =>
          captivities(h).some((x) => x.ruler === id && x.from <= year && (x.to < 0 || x.to > year)),
        (of) =>
          captivities(h).forEach((x) => {
            if (x.from <= year)
              of.set(x.ruler, Math.max(of.get(x.ruler) ?? 0, length(x.from, x.to)));
          }),
      ),
      now: new Map(
        captivities(h)
          .filter((x) => x.from <= year && (x.to < 0 || x.to > year))
          .map((x) => [x.ruler, year - x.from] as const),
      ),
    },
    prize: count(null, (of) =>
      h.wars.forEach((w) => {
        if (w.started <= year) add(of, w.good);
      }),
    ),
  };
}

type Row = [id: number, value: number, year: number];

/** The first ten: the most first, on a tie whoever got there first, then the lower id. */
const ranked = (rows: Row[]): Row[] =>
  rows
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || a[2] - b[2] || a[0] - b[0])
    .slice(0, 10);

describe("recordsAt", () => {
  it("finds in every year what counting all the years up to it finds", () => {
    const h = world.society.history;
    const best = new Map<string, Map<number, Row>>();
    const memory: Memory = { conquests: new Map(), ruled: new Map() };
    const held = new Set<string>();
    for (let year = 0; year <= h.years; year++) {
      const state = stateAt(h, year);
      for (const e of h.events) {
        if (e.year === year && e.type === "province-conquered") {
          add(memory.conquests, state.realmRuler[e.realms[0]!]!);
        }
      }
      const counts = countIn(state, memory);
      const records = recordsAt(world, state);
      expect(records.map((r) => r.key).sort()).toEqual(Object.keys(counts).sort());
      for (const { key, now, ever } of records) {
        const { of, here, now: today = of } = counts[key];
        let mine = best.get(key);
        if (mine === undefined) best.set(key, (mine = new Map()));
        for (const [id, value] of of) {
          if (value > (mine.get(id)?.[1] ?? 0)) mine.set(id, [id, value, year]);
        }
        const rows = (entries: typeof ever): Row[] =>
          entries.map((e) => [e.ref.id, e.value, e.year]);
        expect(rows(ever), `${key}, all time, year ${year}`).toEqual(ranked([...mine.values()]));
        expect(now && rows(now), `${key}, year ${year}`).toEqual(
          here && ranked([...today].filter(([id]) => here(id)).map(([id, n]) => [id, n, year])),
        );
        if (ever.length > 1) held.add(key);
      }
      // A house's years count once they are over.
      for (const d of counts["house-thrones"].of.keys()) add(memory.ruled, d);
    }
    // Every record was put to the test: this world has at least two to rank in each.
    expect([...held].sort()).toEqual([...best.keys()].sort());
  });
});

describe("landRecords", () => {
  it("ranks the named lands, rivers, lakes and mountains by their measure", () => {
    const { geography: g, society } = world;
    const byKey = new Map(landRecords(world).map((r) => [r.key, r.holders]));
    const rivers = byKey.get("river")!;
    const { x, y } = g.mesh;
    const length = (id: number): number => {
      const cells = [...g.hydrology.rivers[id]!.cells];
      return cells.slice(1).reduce((km, c, i) => {
        return km + Math.hypot(x[c]! - x[cells[i]!]!, y[c]! - y[cells[i]!]!);
      }, 0);
    };
    const longest = Math.max(
      ...g.hydrology.rivers
        .filter((r) => society.features.river[r.id]! >= 0)
        .map((r) => length(r.id)),
    );
    expect(rivers[0]!.value).toBeCloseTo(longest, 6);
    expect(length(rivers[0]!.ref.id)).toBeCloseTo(longest, 6);
    for (const list of byKey.values()) {
      expect(list.map((e) => e.value)).toEqual(list.map((e) => e.value).sort((a, b) => b - a));
    }
  });
});
