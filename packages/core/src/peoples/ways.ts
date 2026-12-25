import { Biome } from "../biomes/biomes";
import type { Culture } from "../history/types";
import type { World } from "../world/types";

/** How a people lives: what its land lets it do. */
export type Way = Culture["subsistence"];

/** The ways of life, in the order of every table of this file. */
export const WAYS = [
  "farming",
  "herding",
  "fishing",
  "hills",
  "forest",
] as const satisfies readonly Way[];
export const WAY: Readonly<Record<Way, number>> = {
  farming: 0,
  herding: 1,
  fishing: 2,
  hills: 3,
  forest: 4,
};

/** From this height on, m, ground counts as high whatever grows there. */
const HIGH_FROM = 1300;
/** The share of a province that makes it a land of herders, of hill peoples or of the cold. */
const SHARES = { open: 0.5, high: 0.45, cold: 0.6 };
/** Islands up to this size, km², or this share of the largest land, live from the sea. */
const ISLAND = { km2: 250_000, ofLargest: 0.15 };

const OPEN: readonly number[] = [
  Biome.TemperateGrassland,
  Biome.Shrubland,
  Biome.Savanna,
  Biome.Desert,
];
const COLD: readonly number[] = [Biome.Taiga, Biome.Tundra, Biome.Ice];

/** Open land with this much rain a year, mm, and so much more per °C, can bear fields. */
const FIELD_RAIN = { base: 250, perDegree: 20 };

type Lands = Pick<World, "geography" | "provinces">;

/** What the land of each province is good for. */
export interface LandUse {
  /** The way of life that suits it, as an index of `WAYS`. */
  way: Uint8Array;
  /** 1 for open land with rain enough for fields, under a sod that only the heavy plough breaks. */
  sod: Uint8Array;
}

const known = new WeakMap<World["provinces"], LandUse>();

/**
 * What suits each province: hills where most of it is high,
 * herding on open land, forest in the cold, fishing on the coasts of small islands, else farming.
 */
export function landUse({ geography: g, provinces: pm }: Lands): LandUse {
  const before = known.get(pm);
  if (before !== undefined) return before;
  let largest = 0;
  for (const m of g.landmasses) largest = Math.max(largest, m.areaKm2);
  const island = Math.min(ISLAND.km2, ISLAND.ofLargest * largest);
  const n = pm.provinces.length;
  const use: LandUse = { way: new Uint8Array(n), sod: new Uint8Array(n) };
  for (const { id, cells, coastal, landmass } of pm.provinces) {
    let all = 0;
    let open = 0;
    let high = 0;
    let cold = 0;
    let spare = 0; // rain above what fields need, times the area
    for (const c of cells) {
      const area = g.mesh.area[c]!;
      const biome = g.biome[c]!;
      all += area;
      spare +=
        area * (g.precipitation[c]! - FIELD_RAIN.base - FIELD_RAIN.perDegree * g.temperature[c]!);
      if (biome === Biome.Alpine || g.elevation[c]! >= HIGH_FROM) high += area;
      if (OPEN.includes(biome)) open += area;
      else if (COLD.includes(biome)) cold += area;
    }
    if (high > SHARES.high * all) use.way[id] = WAY.hills;
    else if (open > SHARES.open * all) {
      use.way[id] = WAY.herding;
      use.sod[id] = spare > 0 ? 1 : 0;
    } else if (cold > SHARES.cold * all) use.way[id] = WAY.forest;
    else if (coastal && g.landmasses[landmass]!.areaKm2 < island) use.way[id] = WAY.fishing;
    else use.way[id] = WAY.farming;
  }
  known.set(pm, use);
  return use;
}

/** The way of life that suits each province, as an index of `WAYS`. */
export const waysOfLand = (world: Lands): Uint8Array => landUse(world).way;

/** The share of the land, 0 to 1, that suits each way of life. */
export function sharesOfWays(world: Lands): number[] {
  const ways = waysOfLand(world);
  const shares = WAYS.map(() => 0);
  let all = 0;
  for (const p of world.provinces.provinces) {
    shares[ways[p.id]!]! += p.areaKm2;
    all += p.areaKm2;
  }
  return shares.map((km2) => km2 / Math.max(1, all));
}

/**
 * How much of what a province could feed (`Province.capacity`, counted in fields) a people gets
 * out of it: its own way across, the way of the land down. Herds feed few.
 */
const FEEDS: readonly (readonly number[])[] = [
  // farming, herding, fishing, hills, forest: the people
  [1, 0.4, 0.6, 0.6, 0.5], // farmland
  [0.3, 0.35, 0.3, 0.3, 0.3], // open land
  [0.8, 0.2, 1.2, 0.6, 0.6], // small islands
  [0.6, 0.4, 0.4, 1, 0.6], // hills
  [0.5, 0.4, 0.5, 0.6, 1.5], // the cold
];
/** What farmers get out of open land with rain enough (`LandUse.sod`) under the heavy plough. */
export const BROKEN_SOD = 0.8;

/** What part of a land of way `land` feeds a people of way `way`. */
export const feeds = (way: number, land: number): number => FEEDS[land]![way]!;

/** The people a province feeds when they live as it suits them. */
export function feedsOwn(province: number, world: Lands): number {
  const way = waysOfLand(world)[province]!;
  return world.provinces.provinces[province]!.capacity * feeds(way, way);
}

/** What a way of life makes of settlers, settlements and realms. */
export interface LifeOf {
  /** Settlers leave a province from this share of what it feeds: herds need new grass early. */
  settlersFrom: number;
  /** People for each settlement and the share of them in towns, against the farmers'. */
  perSettlement: number;
  towns: number;
  /** The people a province needs to found a realm, and whether it needs a town. */
  realmFrom: number;
  realmNeedsTown: boolean;
  /** How many go to war of as many people, against the farmers': whoever herds, rides. */
  levy: number;
  /** What is added to their odds in a battle for land of their own... */
  home: number;
  /** ...and how often others start a war on their realms, against the farmers'. */
  attacked: number;
  /** How fast they grow restless under a realm of strangers, against the farmers. */
  restless: number;
  /** The most provinces that one war can take from their realm... */
  yields: number;
  /** ...which rather swears to the winner, with this chance, and pays (0: only when it is small). */
  swears: number;
  /** How readily their places wall themselves in, and how often they burn, against the farmers'. */
  walls: number;
  burns: number;
}

export const LIFE: Readonly<Record<Way, LifeOf>> = {
  farming: {
    settlersFrom: 0.4,
    perSettlement: 1,
    towns: 1,
    realmFrom: 40_000,
    realmNeedsTown: true,
    levy: 1,
    home: 0,
    attacked: 1,
    restless: 1,
    yields: Infinity,
    swears: 0,
    walls: 1,
    burns: 1,
  },
  herding: {
    settlersFrom: 0.2,
    perSettlement: 2.5,
    towns: 0.25,
    realmFrom: 15_000,
    realmNeedsTown: false,
    levy: 2,
    home: 0,
    attacked: 1,
    restless: 1,
    yields: Infinity,
    swears: 0,
    walls: 0.25,
    burns: 0.4,
  },
  fishing: {
    settlersFrom: 0.4,
    perSettlement: 0.8,
    towns: 1.3,
    realmFrom: 20_000,
    realmNeedsTown: true,
    levy: 1,
    home: 0,
    attacked: 1,
    restless: 1,
    yields: Infinity,
    swears: 0,
    walls: 0.6,
    burns: 1,
  },
  hills: {
    settlersFrom: 0.4,
    perSettlement: 0.9,
    towns: 0.5,
    realmFrom: 15_000,
    realmNeedsTown: false,
    levy: 1,
    home: 0.2,
    attacked: 0.5,
    restless: 2,
    yields: Infinity,
    swears: 0,
    walls: 1.8,
    burns: 0.4,
  },
  forest: {
    settlersFrom: 0.3,
    perSettlement: 1.3,
    towns: 0.4,
    realmFrom: 8_000,
    realmNeedsTown: false,
    levy: 1,
    home: 0.12,
    attacked: 0.5,
    restless: 1.5,
    yields: 1,
    swears: 0.85,
    walls: 0.5,
    burns: 1.6,
  },
};
