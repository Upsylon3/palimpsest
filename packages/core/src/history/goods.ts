import { Biome } from "../biomes/biomes";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { Resource, touchesSea } from "../land/land";
import { WorkedOut } from "../list/worked-out";
import type { World } from "../world/types";
import type { Route } from "./types";

/** The goods of the economy, in a fixed order that only grows at its end (a good's index is its place here). */
export const GOODS = [
  "grain",
  "livestock",
  "fish",
  "salt",
  "ore",
  "timber",
  "stone",
  "furs",
  "honey",
  "wine",
  "oil",
  "horses",
  "dyes",
  "spices",
  "incense",
  "ivory",
  "amber",
  "pearls",
  "gems",
  "tea",
  "silver",
  "arms",
  "cloth",
  "glass",
  "silk",
  "sugar",
  "paper",
  "porcelain",
] as const;
export type Good = (typeof GOODS)[number];

/** The index of each good in `GOODS`. */
export const GOOD = Object.fromEntries(GOODS.map((g, i) => [g, i])) as Record<Good, number>;

/** The goods that feed people. They meet one need between them, kept on the grain index. */
export const FOODS: readonly number[] = [GOOD.grain, GOOD.livestock, GOOD.fish];

/**
 * Who wants a good, in units a year (one unit is worth a person's food for a year): each person
 * (`person`), each of them in a realm at war on top (`war`), each town dweller (`town`), more the
 * colder the land for `cold`, and the court of a realm at its capital for each person it rules
 * (`court`).
 */
export interface Wants {
  person?: number;
  war?: number;
  town?: number;
  cold?: number;
  court?: number;
}

export interface GoodDef {
  /** The farthest merchants carry it, as the cost of the way (`legCost`: 1 for a km over open land). */
  reach: number;
  /**
   * What is dear for its weight goes to every market in reach, each for what it wants; what is not
   * goes to the nearest market short of it.
   */
  dear: boolean;
  wants: Wants;
  /**
   * For what only a few parts of the world give (`sources.ts`): the era years between which it is
   * first gathered for others, how many years of it the land has, when it runs out, and in how many
   * parts of the world it lies at the most, and how soon after each other people find these, when
   * that is not as usual (`SOURCE_RULES`).
   */
  rare?: {
    from: number;
    to: number;
    lasts?: number;
    parts?: number;
    later?: readonly [number, number];
  };
}

export const GOOD_DEFS: Readonly<Record<Good, GoodDef>> = {
  // Food is wanted for what a land lacks to feed its people (`NEED.food`).
  grain: { reach: 450, dear: false, wants: {} },
  livestock: { reach: 450, dear: false, wants: {} },
  fish: { reach: 450, dear: false, wants: {} },
  salt: { reach: 900, dear: false, wants: { person: 0.006 } },
  ore: { reach: 900, dear: false, wants: { person: 0.004, war: 0.004 } },
  timber: { reach: 1000, dear: false, wants: { person: 0.003, town: 0.03 } },
  stone: { reach: 600, dear: false, wants: { town: 0.03 } },
  furs: { reach: 5000, dear: true, wants: { cold: 0.08, court: 0.0004 } },
  honey: { reach: 1500, dear: true, wants: { town: 0.01 } },
  wine: { reach: 2000, dear: true, wants: { town: 0.03, court: 0.0004 } },
  oil: { reach: 2000, dear: true, wants: { town: 0.02 } },
  horses: { reach: 2000, dear: true, wants: { war: 0.002, court: 0.0004 } },
  dyes: { reach: 5000, dear: true, wants: { town: 0.01 }, rare: { from: 200, to: 700 } },
  spices: {
    reach: 9000,
    dear: true,
    wants: { town: 0.012, court: 0.0008 },
    rare: { from: 150, to: 600 },
  },
  incense: {
    reach: 9000,
    dear: true,
    wants: { town: 0.004, court: 0.0004 },
    rare: { from: 50, to: 400 },
  },
  ivory: {
    reach: 9000,
    dear: true,
    wants: { court: 0.0008 },
    rare: { from: 50, to: 500, lasts: 700 },
  },
  amber: {
    reach: 9000,
    dear: true,
    wants: { court: 0.0008 },
    rare: { from: 0, to: 300, lasts: 900 },
  },
  pearls: {
    reach: 9000,
    dear: true,
    wants: { court: 0.0008 },
    rare: { from: 100, to: 700, lasts: 900 },
  },
  gems: {
    reach: 9000,
    dear: true,
    wants: { court: 0.0008 },
    rare: { from: 200, to: 1000, lasts: 600 },
  },
  tea: { reach: 7000, dear: true, wants: { town: 0.015 }, rare: { from: 700, to: 1100 } },
  // Mines: more of them than of other rare things, and soon dug out.
  silver: {
    reach: 5000,
    dear: true,
    wants: { town: 0.012, court: 0.0006 },
    rare: { from: 100, to: 600, lasts: 180, parts: 7, later: [30, 250] },
  },
  // What towns make (`crafts.ts`).
  arms: { reach: 2500, dear: true, wants: { war: 0.003, court: 0.0004 } },
  cloth: { reach: 3000, dear: true, wants: { person: 0.0008, town: 0.015, court: 0.0004 } },
  glass: { reach: 2000, dear: true, wants: { town: 0.006, court: 0.0004 } },
  silk: { reach: 9000, dear: true, wants: { town: 0.008, court: 0.001 } },
  sugar: { reach: 7000, dear: true, wants: { town: 0.015, court: 0.0004 } },
  paper: { reach: 3500, dear: true, wants: { town: 0.008 } },
  porcelain: { reach: 9000, dear: true, wants: { town: 0.006, court: 0.001 } },
};

/** What of a province's cells must suit a good that grows or lives there; one cell does for the others. */
const ENOUGH = 0.25;

/** Whether a cell suits a good, for the goods that the weather and the lie of the land decide. */
type Suits = (w: Pick<World, "geography" | "land">, c: number, sea: boolean) => boolean;

const SUITS: Partial<Record<Good, { on: "share" | "any"; suits: Suits }>> = {
  honey: {
    on: "share",
    suits: ({ geography: g }, c) => g.biome[c] === Biome.TemperateForest && g.temperature[c]! < 13,
  },
  wine: {
    on: "share",
    suits: ({ geography: g }, c) =>
      within(g.temperature[c]!, 9, 18) &&
      within(g.precipitation[c]!, 300, 900) &&
      g.elevation[c]! < 900 &&
      g.biome[c] !== Biome.Wetland,
  },
  oil: {
    on: "share",
    suits: ({ geography: g }, c) =>
      within(g.temperature[c]!, 13, 21) &&
      within(g.precipitation[c]!, 250, 750) &&
      g.elevation[c]! < 700,
  },
  horses: {
    on: "share",
    suits: ({ geography: g }, c) =>
      g.biome[c] === Biome.TemperateGrassland ||
      (g.biome[c] === Biome.Shrubland && g.elevation[c]! < 800),
  },
  dyes: {
    on: "share",
    suits: ({ geography: g, land }, c) =>
      g.temperature[c]! >= 14 && g.precipitation[c]! >= 600 && land.fertility[c]! >= 0.4,
  },
  spices: {
    on: "any",
    suits: ({ geography: g }, c, sea) =>
      sea &&
      g.biome[c] === Biome.TropicalForest &&
      g.temperature[c]! >= 23 &&
      g.precipitation[c]! >= 1500,
  },
  incense: {
    on: "share",
    suits: ({ geography: g }, c) => g.temperature[c]! >= 19 && within(g.precipitation[c]!, 80, 350),
  },
  // Elephants in the hot lands, walrus on the shores of the cold ones.
  ivory: {
    on: "share",
    suits: ({ geography: g }, c, sea) =>
      (g.temperature[c]! >= 20 &&
        (g.biome[c] === Biome.Savanna || g.biome[c] === Biome.TropicalForest)) ||
      (sea && g.temperature[c]! < 0),
  },
  amber: { on: "any", suits: ({ geography: g }, c, sea) => sea && within(g.temperature[c]!, 1, 9) },
  pearls: { on: "any", suits: ({ geography: g }, c, sea) => sea && g.temperature[c]! >= 22 },
  gems: {
    on: "any",
    suits: ({ geography: g, land }, c) =>
      (land.resources[c]! & Resource.Ore) !== 0 && g.elevation[c]! >= 700,
  },
  tea: {
    on: "share",
    suits: ({ geography: g }, c) =>
      within(g.temperature[c]!, 13, 22) && g.precipitation[c]! >= 1200 && g.elevation[c]! >= 250,
  },
  silver: {
    on: "any",
    suits: ({ geography: g, land }, c) =>
      (land.resources[c]! & Resource.Ore) !== 0 && g.elevation[c]! >= 400,
  },
  arms: { on: "any", suits: ({ land }, c) => (land.resources[c]! & Resource.Ore) !== 0 },
  // Wool from the grass, flax or cotton from the fields.
  cloth: {
    on: "share",
    suits: ({ geography: g, land }, c) =>
      g.biome[c] === Biome.TemperateGrassland ||
      g.biome[c] === Biome.Shrubland ||
      land.fertility[c]! >= 0.45,
  },
  // Clean sand, from the shore or the desert.
  glass: { on: "any", suits: ({ geography: g }, c, sea) => sea || g.biome[c] === Biome.Desert },
  // Where mulberry trees grow.
  silk: {
    on: "share",
    suits: ({ geography: g, land }, c) =>
      within(g.temperature[c]!, 12, 24) &&
      within(g.precipitation[c]!, 600, 1900) &&
      land.fertility[c]! >= 0.3,
  },
  sugar: {
    on: "share",
    suits: ({ geography: g, land }, c) =>
      g.temperature[c]! >= 19 &&
      land.fertility[c]! >= 0.3 &&
      (g.precipitation[c]! >= 900 || (land.resources[c]! & Resource.Floodplain) !== 0),
  },
  paper: {
    on: "any",
    suits: ({ geography: g }, c) => g.hydrology.discharge[c]! >= RIVER_MIN_DISCHARGE,
  },
  // White clay, in the hills.
  porcelain: {
    on: "any",
    suits: ({ geography: g, land }, c) =>
      (land.resources[c]! & Resource.Stone) !== 0 &&
      within(g.elevation[c]!, 150, 1200) &&
      g.precipitation[c]! >= 600,
  },
};

function within(x: number, from: number, to: number): boolean {
  return x >= from && x < to;
}

type Suited = Partial<Record<Good, Float32Array>>;
type Grounds = Pick<World, "geography" | "land" | "provinces">;

/** Worked out once for the provinces of a world. */
export const suited = new WorkedOut(suitedIn, (world) => world.provinces);

/**
 * Per good that the weather and the lie of the land decide, and per province, how well its land
 * suits it: the share of its cells from a quarter on, or 1 for one cell of what is found rather
 * than grown.
 */
export const suitedLands = (world: Grounds): Suited => suited.of(world);

function* suitedIn(world: Grounds): Generator<void, Suited> {
  const g = world.geography;
  const { provinces } = world.provinces;
  const out: Suited = {};
  const rules = (Object.entries(SUITS) as [Good, { on: "share" | "any"; suits: Suits }][]).map(
    ([good, rule]) => ({ ...rule, of: (out[good] = new Float32Array(provinces.length)) }),
  );
  const count = new Float64Array(rules.length);
  for (const [id, p] of provinces.entries()) {
    if (id % 64 === 63) yield;
    count.fill(0);
    for (const c of p.cells) {
      const sea = touchesSea(g, c);
      rules.forEach((r, i) => {
        if (r.suits(world, c, sea)) count[i]!++;
      });
    }
    rules.forEach((r, i) => {
      const share = count[i]! / Math.max(1, p.cells.length);
      r.of[id] = r.on === "any" ? (share > 0 ? 1 : 0) : share >= ENOUGH ? share : 0;
    });
  }
  return out;
}

/** Whether a good comes only from sources that somebody has to find. */
export const isRare = (good: Good): boolean => GOOD_DEFS[good].rare !== undefined;

/** Whether a land still gives its rare good in `year`. */
export const sourceOpen = (s: { found: number; spent: number }, year: number): boolean =>
  s.found <= year && (s.spent < 0 || s.spent > year);

/** Whether a town lives from a craft in `year`. */
export const craftOpen = (c: { since: number; until: number }, year: number): boolean =>
  c.since <= year && (c.until < 0 || c.until > year);

/** What a route carried in `year`, the most first. */
export function cargoAt(route: Pick<Route, "cargo">, year: number): readonly Good[] {
  let goods = route.cargo[0]?.goods ?? [];
  for (const c of route.cargo) if (c.year <= year) goods = c.goods;
  return goods;
}

/** What merchants bring to a market or take away from it, from each year on in which that changed. */
export interface MarketGoods {
  year: number;
  goods: Good[];
}

/** Every market with the goods of all the routes that meet in it, by settlement. */
export function marketGoods(
  routes: readonly Pick<Route, "from" | "to" | "cargo" | "closed">[],
): Map<number, MarketGoods[]> {
  const loads = new Map<number, { year: number; until: number; goods: readonly Good[] }[]>();
  for (const { from, to, cargo, closed } of routes)
    cargo.forEach(({ year, goods }, i) => {
      const until = cargo[i + 1]?.year ?? (closed < 0 ? Infinity : closed);
      for (const town of [from, to]) {
        const list = loads.get(town);
        if (list === undefined) loads.set(town, [{ year, until, goods }]);
        else list.push({ year, until, goods });
      }
    });
  const out = new Map<number, MarketGoods[]>();
  for (const [town, list] of [...loads].sort(([a], [b]) => a - b)) {
    const turns = new Set(list.flatMap((l) => [l.year, l.until]).filter((y) => y < Infinity));
    out.set(
      town,
      [...turns]
        .sort((a, b) => a - b)
        .map((year) => {
          const here = new Set(
            list.filter((l) => l.year <= year && l.until > year).flatMap((l) => l.goods),
          );
          return { year, goods: GOODS.filter((g) => here.has(g)) };
        }),
    );
  }
  return out;
}
