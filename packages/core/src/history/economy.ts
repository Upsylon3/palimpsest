import { Biome } from "../biomes/biomes";
import type { Way } from "../peoples/ways";
import { Resource } from "../land/land";
import type { World } from "../world/types";
import type { SimContext } from "./simulate";
import type { YearState } from "./state";
import { warSides } from "./types";

/** The goods of the economy, in a fixed order (the index of a good is its place here). */
export const GOODS = [
  "grain",
  "livestock",
  "fish",
  "salt",
  "ore",
  "timber",
  "stone",
  "furs",
] as const;
export type Good = (typeof GOODS)[number];
/** The index of each good in `GOODS`. */
export const GOOD = {
  grain: 0,
  livestock: 1,
  fish: 2,
  salt: 3,
  ore: 4,
  timber: 5,
  stone: 6,
  furs: 7,
} as const;
/** The goods that feed people, in the order they meet the need for food. */
export const FOODS: readonly number[] = [GOOD.grain, GOOD.livestock, GOOD.fish];

/**
 * What a province makes in a year, per person. A province has a resource when any of its cells
 * carries it; the floodplain counts for the share of its cells on one.
 */
export const SUPPLY = {
  /** Grain for farmers, times the province's mean fertility; on the floodplain share, `floodplainGrain`. */
  grain: 1.3,
  floodplainGrain: 1.6,
  /** Fish for anyone on the share with the Fish resource, on top of what their way of life brings. */
  fishResource: 0.3,
  salt: 0.05,
  ore: 0.03,
  timber: 0.08,
  stone: 0.02,
  /** In the cold woods, by whether the people live from them; counted by worth, not by weight. */
  furs: { forest: 1.5, others: 0.2 },
} as const;

/** What a province needs in a year, per person (town and city dwellers need more). */
export const NEED = {
  /** Met by grain, then livestock, then fish. */
  food: 1.0,
  salt: 0.02,
  ore: 0.01,
  /** For a realm at war. */
  oreAtWar: 0.02,
  timber: 0.03,
  /** Per person living in a town or city. */
  timberUrban: 0.06,
  stoneUrban: 0.01,
  /** Per person in a town where the mean year is freezing; none from `warm` °C on. */
  fursUrban: 0.3,
  warm: 12,
} as const;

/** A province's land, for the economy: mean fertility, the floodplain share and its resources. */
export interface ProvinceLand {
  fertility: Float32Array;
  /** Per province, 0..1, the share of its cells on the floodplain. */
  floodplain: Float32Array;
  /** Per province, 1 when a cell has the resource, else 0. */
  fish: Float32Array;
  salt: Float32Array;
  ore: Float32Array;
  timber: Float32Array;
  stone: Float32Array;
  /** Per province, 0..1, the share of its cells where animals grow a winter coat. */
  furs: Float32Array;
  /** Per province, 0..1, how much its towns want furs. */
  chill: Float32Array;
}

const landCache = new WeakMap<object, ProvinceLand>();

/** The economic land of every province, worked out once per world. */
export function provinceLand(world: Pick<World, "geography" | "land" | "provinces">): ProvinceLand {
  const cached = landCache.get(world.provinces);
  if (cached !== undefined) return cached;
  const provinces = world.provinces.provinces;
  const n = provinces.length;
  const out: ProvinceLand = {
    fertility: new Float32Array(n),
    floodplain: new Float32Array(n),
    fish: new Float32Array(n),
    salt: new Float32Array(n),
    ore: new Float32Array(n),
    timber: new Float32Array(n),
    stone: new Float32Array(n),
    furs: new Float32Array(n),
    chill: new Float32Array(n),
  };
  const { biome, temperature } = world.geography;
  const { fertility, resources } = world.land;
  const bits: [keyof ProvinceLand, number][] = [
    ["floodplain", Resource.Floodplain],
    ["fish", Resource.Fish],
    ["salt", Resource.Salt],
    ["ore", Resource.Ore],
    ["timber", Resource.Timber],
    ["stone", Resource.Stone],
  ];
  for (let p = 0; p < n; p++) {
    const cells = provinces[p]!.cells;
    if (cells.length === 0) continue;
    let fert = 0;
    let wild = 0;
    let degrees = 0;
    const counts = new Array<number>(bits.length).fill(0);
    for (const c of cells) {
      fert += fertility[c]!;
      if (biome[c] === Biome.Taiga || biome[c] === Biome.Tundra) wild++;
      degrees += temperature[c]!;
      const r = resources[c]!;
      for (let i = 0; i < bits.length; i++) if ((r & bits[i]![1]) !== 0) counts[i]!++;
    }
    out.fertility[p] = fert / cells.length;
    out.floodplain[p] = counts[0]! / cells.length;
    out.furs[p] = wild / cells.length;
    const chill = 1 - degrees / cells.length / NEED.warm;
    out.chill[p] = Math.min(1, Math.max(0, chill));
    for (let i = 1; i < bits.length; i++) out[bits[i]![0]][p] = counts[i]! > 0 ? 1 : 0;
  }
  landCache.set(world.provinces, out);
  return out;
}

/** What one year's need depends on besides a province's own people. */
/** What a year is reckoned from, whether its history still runs or is done. */
interface Reckoning extends Pick<SimContext, "world" | "society"> {
  state: Record<
    | "provincePopulation"
    | "provincePeople"
    | "provinceOwner"
    | "settlementAlive"
    | "settlementRole"
    | "settlementPopulation"
    | "realmAlive"
    | "warActive",
    ArrayLike<number>
  >;
}

export interface EconomyYear {
  /** Per province, the people living in its standing towns and cities. */
  urban: Float64Array;
  /** Per realm, 1 while it is at war. */
  atWar: Uint8Array;
  /** Whether anybody lives where there are furs: no town misses what it has never seen. */
  furs: boolean;
}

/** The year's urban population per province, the realms at war and the furs, from the state now. */
export function economyYear(ctx: Reckoning): EconomyYear {
  const { state } = ctx;
  const h = ctx.society.history;
  const urban = new Float64Array(state.provincePopulation.length);
  for (let s = 0; s < h.settlements.length; s++) {
    if (state.settlementAlive[s] === 1 && state.settlementRole[s]! >= 1) {
      urban[h.settlements[s]!.province]! += state.settlementPopulation[s]!;
    }
  }
  const { furs } = provinceLand(ctx.world);
  return {
    urban,
    atWar: realmsAtWar(ctx),
    furs: furs.some((share, p) => share > 0 && state.provincePopulation[p]! > 0),
  };
}

/** The food each way of life brings in, per person: grain against the farmers', livestock and fish. */
export const FOOD_OF: Readonly<
  Record<Way, { readonly grain: number; readonly livestock: number; readonly fish: number }>
> = {
  farming: { grain: 1, livestock: 0, fish: 0 },
  herding: { grain: 0, livestock: 1.2, fish: 0 },
  fishing: { grain: 0.3, livestock: 0, fish: 0.9 },
  hills: { grain: 0.4, livestock: 0.7, fish: 0 },
  forest: { grain: 0, livestock: 0.5, fish: 0.6 },
};

/**
 * What province `p` makes this year, per `GOODS` index, into `out`: the food its people's way of
 * life brings in (`FOOD_OF`; a farmer's grain is 1.3 x mean fertility, 1.6 x on the floodplain
 * share), 0.3 fish more with the Fish resource, salt, ore, timber and stone at 0.05, 0.03, 0.08
 * and 0.02 with their resource, and furs on the share of cold woods and tundra, 1.5 for a people
 * that lives from them and 0.2 for others; each per person living there.
 */
export function provinceSupply(ctx: Reckoning, p: number, out: Float64Array): void {
  out.fill(0);
  const pop = ctx.state.provincePopulation[p]!;
  const people = ctx.state.provincePeople[p]!;
  if (people < 0 || !(pop > 0)) return;
  const land = provinceLand(ctx.world);
  const way = ctx.society.peoples[people]!.culture.subsistence;
  const food = FOOD_OF[way];
  const flood = land.floodplain[p]!;
  const rate = SUPPLY.grain + (SUPPLY.floodplainGrain - SUPPLY.grain) * flood;
  out[GOOD.grain] = pop * food.grain * land.fertility[p]! * rate;
  out[GOOD.livestock] = pop * food.livestock;
  out[GOOD.fish] = pop * (food.fish + SUPPLY.fishResource * land.fish[p]!);
  out[GOOD.salt] = pop * SUPPLY.salt * land.salt[p]!;
  out[GOOD.ore] = pop * SUPPLY.ore * land.ore[p]!;
  out[GOOD.timber] = pop * SUPPLY.timber * land.timber[p]!;
  out[GOOD.stone] = pop * SUPPLY.stone * land.stone[p]!;
  out[GOOD.furs] = pop * SUPPLY.furs[way === "forest" ? "forest" : "others"] * land.furs[p]!;
}

/**
 * What province `p` needs this year, per `GOODS` index, into `out`. The need for food (1.0 per
 * person) is on the grain index, since grain, livestock and fish all meet it; salt 0.02, ore
 * 0.01 (0.02 when its owner is at war), timber 0.03 plus 0.03 more per town or city dweller,
 * stone 0.01 per town or city dweller, and furs up to 0.3 for each of them, the colder the more,
 * once anybody has them.
 */
export function provinceNeed(
  ctx: Reckoning,
  p: number,
  out: Float64Array,
  year: EconomyYear = economyYear(ctx),
): void {
  out.fill(0);
  const pop = ctx.state.provincePopulation[p]!;
  if (ctx.state.provincePeople[p]! < 0 || !(pop > 0)) return;
  const owner = ctx.state.provinceOwner[p]!;
  const urban = Math.min(pop, year.urban[p]!);
  out[GOOD.grain] = pop * NEED.food;
  out[GOOD.salt] = pop * NEED.salt;
  out[GOOD.ore] = pop * (owner >= 0 && year.atWar[owner] === 1 ? NEED.oreAtWar : NEED.ore);
  out[GOOD.timber] = pop * NEED.timber + urban * (NEED.timberUrban - NEED.timber);
  out[GOOD.stone] = urban * NEED.stoneUrban;
  if (year.furs) out[GOOD.furs] = urban * NEED.fursUrban * provinceLand(ctx.world).chill[p]!;
}

/**
 * What is left of `supply` once `need` is met, per good, into `out`: a surplus is positive and
 * a shortfall negative. Food is met from grain, then livestock, then fish; a food shortfall is
 * on the grain index (and then no food good has a surplus).
 */
export function balance(supply: Float64Array, need: Float64Array, out: Float64Array): void {
  let food = need[GOOD.grain]!;
  for (const g of FOODS) {
    const used = Math.min(supply[g]!, food);
    food -= used;
    out[g] = supply[g]! - used;
  }
  out[GOOD.grain]! -= food;
  for (let g = GOOD.salt; g < GOODS.length; g++) out[g] = supply[g]! - need[g]!;
}

/** What a province makes in the year of a state, the most first, and what its people lack. */
export function goodsOf(
  world: World,
  province: number,
  state: YearState,
): { makes: Good[]; lacks: Good[] } {
  const ctx = { world, society: world.society, state };
  const [supply, need, left] = [0, 1, 2].map(() => new Float64Array(GOODS.length)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  provinceSupply(ctx, province, supply);
  provinceNeed(ctx, province, need);
  balance(supply, need, left);
  // Against what the people of one province need of it, as a little salt goes a long way.
  const worth = (g: number): number =>
    supply[g]! /
    (FOODS.includes(g) || g === GOOD.furs ? NEED.food : g === GOOD.salt ? NEED.salt : NEED.timber);
  const order = GOODS.map((_, g) => g).sort((a, b) => worth(b) - worth(a));
  const named = (isIn: (g: number) => boolean): Good[] => order.filter(isIn).map((g) => GOODS[g]!);
  return {
    makes: named((g) => supply[g]! > 0),
    lacks: named((g) => left[g]! < 0),
  };
}

/** Realm wealth: what it earns and spends in a year, and what it adds to strength. */
export const WEALTH = {
  /** Earned per person living in the realm. */
  perPerson: 0.02,
  /** Earned per unit of route volume passing through the realm's provinces. */
  perVolume: 0.1,
  /** Spent per levy (`LEVY_SHARE` of the people) in a year of war. */
  perLevyAtWar: 0.05,
  /** The share of a vassal's income paid to its overlord each year. */
  vassalDues: 0.1,
  /** Strength grows by up to this share... */
  strength: 0.3,
  /** ...reached at wealth of this many per person. */
  fullPerPerson: 0.5,
} as const;

/** Per realm, 1 while it fights in a war, as a leader or as an ally. */
export function realmsAtWar(ctx: Pick<Reckoning, "state" | "society">): Uint8Array {
  const { state } = ctx;
  const atWar = new Uint8Array(state.realmAlive.length);
  for (const w of ctx.society.history.wars) {
    if (state.warActive[w.id] !== 1) continue;
    for (const side of warSides(w)) for (const r of side) atWar[r] = 1;
  }
  return atWar;
}

/** What wealth adds to a realm's strength: `1 + 0.3 x min(1, wealth / (0.5 x population))`. */
export function wealthFactor(wealth: number, population: number): number {
  if (!(population > 0) || !(wealth > 0)) return 1;
  return 1 + WEALTH.strength * Math.min(1, wealth / (WEALTH.fullPerPerson * population));
}
