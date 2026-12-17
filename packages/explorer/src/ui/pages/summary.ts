import type { World, YearState } from "@palimpsest/core";

/** What the world page says of the viewed year. */
export interface WorldSummary {
  /** The five realms with the most provinces, then the most people (ties: lower id). */
  byLand: number[];
  byPeople: number[];
  /** Every faith some province holds, with its followers (the people of those provinces), most first. */
  faiths: Array<{ id: number; followers: number }>;
  /** The wars under way and the epidemics raging. */
  wars: number[];
  epidemics: number[];
  counts: { realms: number; peoples: number; faiths: number };
}

/** A living realm's figures in the year, for the rankings. */
export interface RankRow {
  realm: number;
  /** Provinces it holds. */
  land: number;
  /** Their area, km². */
  area: number;
  /** Their people. */
  people: number;
  wealth: number;
  /** Years since it was founded. */
  age: number;
}

export type RankColumn = "land" | "area" | "people" | "wealth" | "age";

/** How many realms the summary names by land and by people. */
export const SUMMARY_TOP = 5;

/** Every realm alive in the year of `state`, with its figures, by id. */
export function rankRows(world: World, state: YearState): RankRow[] {
  const h = world.society.history;
  const provinces = world.provinces.provinces;
  const rows = new Map<number, RankRow>();
  for (const r of h.realms) {
    if (state.realmAlive[r.id] !== 1) continue;
    rows.set(r.id, {
      realm: r.id,
      land: 0,
      area: 0,
      people: 0,
      wealth: state.realmWealth[r.id]!,
      age: Math.max(0, state.year - r.founded),
    });
  }
  for (let p = 0; p < provinces.length; p++) {
    const row = rows.get(state.provinceOwner[p]!);
    if (row === undefined) continue;
    row.land++;
    row.area += provinces[p]!.areaKm2;
    row.people += state.provincePopulation[p]!;
  }
  return [...rows.values()];
}

/** `rows` sorted on `column`, the most first (or the least, `descending` false); ties by realm id. */
export function sortRows(
  rows: readonly RankRow[],
  column: RankColumn,
  descending: boolean,
): RankRow[] {
  const sign = descending ? 1 : -1;
  return [...rows].sort((a, b) => sign * (b[column] - a[column]) || a.realm - b.realm);
}

/** The world in the year of `state`. */
export function worldSummary(world: World, state: YearState): WorldSummary {
  const h = world.society.history;
  const rows = rankRows(world, state);
  const top = (column: RankColumn): number[] =>
    sortRows(rows, column, true)
      .slice(0, SUMMARY_TOP)
      .map((r) => r.realm);
  const followers = new Map<number, number>();
  state.provinceReligion.forEach((f, p) => {
    if (f >= 0) followers.set(f, (followers.get(f) ?? 0) + state.provincePopulation[p]!);
  });
  const faiths = [...followers]
    .map(([id, n]) => ({ id, followers: n }))
    .sort((a, b) => b.followers - a.followers || a.id - b.id);
  return {
    byLand: top("land"),
    byPeople: top("people"),
    faiths,
    wars: h.wars.filter((w) => state.warActive[w.id] === 1).map((w) => w.id),
    epidemics: h.epidemics.filter((e) => state.epidemicActive[e.id] === 1).map((e) => e.id),
    counts: {
      realms: rows.length,
      peoples: world.society.peoples.filter((p) => state.peopleAlive[p.id] === 1).length,
      faiths: faiths.length,
    },
  };
}
