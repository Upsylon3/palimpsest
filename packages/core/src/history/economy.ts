import { meanCellKm2 } from "../geometry/place";
import { asksAt } from "./asks";
import { Biome } from "../biomes/biomes";
import type { Way } from "../peoples/ways";
import { Resource } from "../land/land";
import type { World } from "../world/types";
import {
  craftOpen,
  FOODS,
  GOOD,
  type Good,
  GOOD_DEFS,
  GOODS,
  sourceOpen,
  suitedLands,
} from "./goods";
import type { YearState } from "./state";
import { warSides, type Ask, type Religion, type Society } from "./types";

export { FOODS, GOOD, GOODS, type Good } from "./goods";

/**
 * What a province makes in a year, per person, in units each worth a person's food for a year. A
 * province has a resource when any of its cells carries it; the floodplain counts for the share of
 * its cells on one, and what grows or lives on the land for the share that suits it (`suitedLands`).
 */
export const SUPPLY = {
  /** Grain for farmers, times the province's mean fertility; on the floodplain share, `floodplainGrain`. */
  grain: 1.3,
  floodplainGrain: 1.6,
  /** Fish for anyone on the share with the Fish resource, on top of what their way of life brings. */
  fishResource: 0.3,
  salt: 0.05,
  ore: 0.03,
  /** Of as many people as the woods have work for, so many to a km² of them. */
  timber: 0.05,
  woodland: 4,
  stone: 0.03,
  /** In the cold woods, by whether the people live from them. */
  furs: { forest: 0.3, others: 0.05 },
  honey: 0.02,
  wine: 0.04,
  oil: 0.04,
  /** On the grasslands, by whether the people live from their herds. */
  horses: { herding: 0.06, others: 0.01 },
  /** What few lands give, by those who live where it is found (`sources.ts`). */
  dyes: 0.05,
  spices: 0.08,
  incense: 0.05,
  ivory: 0.04,
  amber: 0.05,
  pearls: 0.05,
  gems: 0.05,
  tea: 0.08,
  silver: 0.06,
} as const;

/** What each dweller of a town that lives from a craft makes for others in a year (`crafts.ts`). */
export const MADE: Readonly<Partial<Record<Good, number>>> = {
  arms: 0.3,
  cloth: 0.35,
  glass: 0.4,
  silk: 0.5,
  sugar: 0.5,
  paper: 0.3,
  porcelain: 0.4,
};

/** The need for food, per person, met by grain, livestock and fish as the land gives them. */
export const NEED_FOOD = 1;
/** So much of the food left over or lacking is bought and sold: the rest is kept, or gone without. */
export const FOOD_SOLD = 0.4;
/** Towns want furs the more, the colder the mean year; none from so many °C on. */
export const WARM = 12;

/** The goods whose supply is a rate per person times the share of the land that suits them. */
const GROWN = ["honey", "wine", "oil"] as const satisfies readonly Good[];
/** The goods of `sources.ts`. */
const RARE = GOODS.filter((g) => GOOD_DEFS[g].rare !== undefined) as (Good & keyof typeof SUPPLY)[];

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
  /** Per province, the km² of its cells with timber. */
  woods: Float32Array;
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
    woods: new Float32Array(n),
    furs: new Float32Array(n),
    chill: new Float32Array(n),
  };
  const { biome, temperature, mesh } = world.geography;
  const cellKm2 = meanCellKm2(mesh);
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
    out.chill[p] = Math.min(1, Math.max(0, 1 - degrees / cells.length / WARM));
    out.woods[p] = counts[4]! * cellKm2;
    for (let i = 1; i < bits.length; i++) out[bits[i]![0]][p] = counts[i]! > 0 ? 1 : 0;
  }
  landCache.set(world.provinces, out);
  return out;
}

/** What a rule of a faith does to a good: how many times as much its followers want and make of it. */
interface Rule {
  good: number;
  wants: number;
  makes: number;
}

/** The rules that bear on goods: no wine is drunk or made, and incense burns at every prayer. */
const ASK_GOODS: Partial<Record<Ask, Rule>> = {
  "no-wine": { good: GOOD.wine, wants: 0, makes: 0 },
  incense: { good: GOOD.incense, wants: 4, makes: 1 },
};

const NO_RULES: readonly Rule[] = [];

/** Per faith that asks for something that bears on goods in `year`, what it does to them. */
export function rulesIn(
  religions: readonly Religion[],
  year: number,
): Map<number, readonly Rule[]> {
  const out = new Map<number, readonly Rule[]>();
  for (const r of religions) {
    if (r.asks.length === 0 || (r.ended >= 0 && r.ended < year)) continue;
    const rules = asksAt(r, year).flatMap((ask) => ASK_GOODS[ask] ?? NO_RULES);
    if (rules.length > 0) out.set(r.id, rules);
  }
  return out;
}

/** How many times as much of a good the followers of a faith want or make: 1 unless it says otherwise. */
function times(rules: readonly Rule[] | undefined, g: number, what: "wants" | "makes"): number {
  if (rules !== undefined) for (const r of rules) if (r.good === g) return r[what];
  return 1;
}

/** What a court of a faith wants of a good, per person of its realm. */
export const courtWants = (year: Pick<EconomyYear, "rules">, faith: number, g: number): number =>
  (GOOD_DEFS[GOODS[g]!].wants.court ?? 0) * times(year.rules.get(faith), g, "wants");

/** What a year is reckoned from, whether its history still runs or is done. */
export interface Reckoning {
  world: Pick<World, "settings" | "geography" | "land" | "provinces">;
  society: Society;
  state: Record<
    | "provincePopulation"
    | "provincePeople"
    | "provinceOwner"
    | "provinceReligion"
    | "realmReligion"
    | "settlementAlive"
    | "settlementRole"
    | "settlementPopulation"
    | "realmAlive"
    | "realmCapital"
    | "realmInnovations"
    | "landmarkState"
    | "peopleCulture"
    | "warActive",
    ArrayLike<number>
  >;
}

/** What a year's supply and need depend on besides a province's own people. */
export interface EconomyYear {
  /** Per province, the people living in its standing towns and cities. */
  urban: Float64Array;
  /** Per province, the people of the realms whose courts sit in it. */
  court: Float64Array;
  /** Per realm, 1 while it is at war. */
  atWar: Uint8Array;
  /** Per province, the rare goods that it gives, a bit for each of `GOODS`. */
  rare: Int32Array;
  /** What the towns of a province make, per good and units, for the provinces with such a town. */
  made: ReadonlyMap<number, readonly (readonly [good: number, units: number])[]>;
  /** How many of `GOODS` the world knows of (`History.goods`). */
  goods: number;
  /** Per faith that has rules about goods, those rules. */
  rules: ReadonlyMap<number, readonly Rule[]>;
}

/** The year's towns, courts and wars, and the lands that give what is rare, from the state now. */
export function economyYear(ctx: Reckoning, year: number): EconomyYear {
  const { state } = ctx;
  const h = ctx.society.history;
  const P = state.provincePopulation.length;
  const urban = new Float64Array(P);
  for (let s = 0; s < h.settlements.length; s++) {
    if (state.settlementAlive[s] === 1 && state.settlementRole[s]! >= 1) {
      urban[h.settlements[s]!.province]! += state.settlementPopulation[s]!;
    }
  }
  const ruled = new Float64Array(state.realmAlive.length);
  for (let p = 0; p < P; p++) {
    const owner = state.provinceOwner[p]!;
    if (owner >= 0) ruled[owner]! += state.provincePopulation[p]!;
  }
  const court = new Float64Array(P);
  for (let r = 0; r < ruled.length; r++) {
    const capital = h.settlements[state.realmCapital[r]!];
    if (state.realmAlive[r] === 1 && capital !== undefined) court[capital.province]! += ruled[r]!;
  }
  return { urban, court, atWar: realmsAtWar(ctx), ...sourcesOfSupply(ctx, year) };
}

/** What `provinceSupply` reads of a year: for every province, or for `only` one, which is quicker. */
function sourcesOfSupply(
  ctx: Reckoning,
  year: number,
  only?: number,
): Pick<EconomyYear, "rare" | "made" | "goods" | "rules"> {
  const h = ctx.society.history;
  const rare = new Int32Array(ctx.state.provincePopulation.length);
  for (const s of h.sources) {
    if (only !== undefined && !s.provinces.includes(only)) continue;
    if (sourceOpen(s, year)) for (const p of s.provinces) rare[p]! |= 1 << GOOD[s.good];
  }
  const made = new Map<number, [number, number][]>();
  for (const c of h.crafts) {
    const { province } = h.settlements[c.settlement]!;
    if ((only !== undefined && province !== only) || !craftOpen(c, year)) continue;
    const units = MADE[c.good]! * ctx.state.settlementPopulation[c.settlement]!;
    if (!made.has(province)) made.set(province, []);
    made.get(province)!.push([GOOD[c.good], units]);
  }
  return { rare, made, goods: h.goods, rules: rulesIn(h.religions, year) };
}

/** What one province makes this year (`provinceSupply`), without reckoning all the others. */
export function supplyOf(ctx: Reckoning, p: number, out: Float64Array, year: number): void {
  provinceSupply(ctx, p, out, sourcesOfSupply(ctx, year, p));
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
 * share), 0.3 fish more with the Fish resource, and every other good at its rate in `SUPPLY` where
 * the land gives it; each per person living there, and timber for four to a km² of woods at most.
 * People whose faith forbids wine make none.
 */
export function provinceSupply(
  ctx: Reckoning,
  p: number,
  out: Float64Array,
  year: Pick<EconomyYear, "rare" | "made" | "goods" | "rules">,
): void {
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
  out[GOOD.timber] = SUPPLY.timber * Math.min(pop, SUPPLY.woodland * land.woods[p]!);
  out[GOOD.stone] = pop * SUPPLY.stone * land.stone[p]!;
  out[GOOD.furs] = pop * SUPPLY.furs[way === "forest" ? "forest" : "others"] * land.furs[p]!;
  if (year.goods <= GOOD.honey) return;
  const suited = suitedLands(ctx.world);
  const rules = year.rules.get(ctx.state.provinceReligion[p]!);
  for (const g of GROWN)
    out[GOOD[g]] = pop * SUPPLY[g] * suited[g]![p]! * times(rules, GOOD[g], "makes");
  out[GOOD.horses] =
    pop * SUPPLY.horses[way === "herding" ? "herding" : "others"] * suited.horses![p]!;
  const rare = year.rare[p]!;
  if (rare !== 0) {
    for (const g of RARE) {
      if ((rare & (1 << GOOD[g])) !== 0) out[GOOD[g]] = pop * (SUPPLY[g] as number);
    }
  }
  for (const [g, units] of year.made.get(p) ?? []) out[g] = out[g]! + units;
}

/**
 * What province `p` needs or wants this year, per `GOODS` index, into `out`. The need for food (1.0
 * per person) is on the grain index, since grain, livestock and fish all meet it; the rest is what
 * its people, its towns and the courts in it want (`GOOD_DEFS`), as their faiths allow (`ASK_GOODS`).
 */
export function provinceNeed(
  ctx: Reckoning,
  p: number,
  out: Float64Array,
  year: EconomyYear,
): void {
  out.fill(0);
  const pop = ctx.state.provincePopulation[p]!;
  if (ctx.state.provincePeople[p]! < 0 || !(pop > 0)) return;
  const owner = ctx.state.provinceOwner[p]!;
  const urban = Math.min(pop, year.urban[p]!);
  const court = year.court[p]!;
  const war = owner >= 0 && year.atWar[owner] === 1 ? pop : 0;
  const chill = urban * provinceLand(ctx.world).chill[p]!;
  out[GOOD.grain] = pop * NEED_FOOD;
  const rules = year.rules.get(ctx.state.provinceReligion[p]!);
  const faith = owner >= 0 ? ctx.state.realmReligion[owner]! : -1;
  for (let g = GOOD.salt; g < year.goods; g++) {
    const w = GOOD_DEFS[GOODS[g]!].wants;
    const people =
      pop * (w.person ?? 0) + war * (w.war ?? 0) + urban * (w.town ?? 0) + chill * (w.cold ?? 0);
    out[g] = people * times(rules, g, "wants") + court * courtWants(year, faith, g);
  }
}

/**
 * What there is to buy and sell of each good, into `out`: what is left of `supply` once `need` is
 * met is positive, a shortfall negative. People eat of each food as much as they have of it, and
 * trade 0.4 of what is left over or lacking; a shortfall of food is on the grain index (and then no
 * food has a surplus).
 */
export function balance(supply: Float64Array, need: Float64Array, out: Float64Array): void {
  let food = 0;
  for (const g of FOODS) food += supply[g]!;
  const left = FOOD_SOLD * (food - need[GOOD.grain]!);
  for (const g of FOODS) out[g] = left > 0 ? supply[g]! * (left / food) : 0;
  if (left < 0) out[GOOD.grain] = left;
  for (let g = GOOD.salt; g < GOODS.length; g++) out[g] = supply[g]! - need[g]!;
}

/**
 * What a province makes enough of in the year of a state, the most first, and which of the things
 * that everybody needs its people lack.
 */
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
  const year = economyYear(ctx, state.year);
  provinceSupply(ctx, province, supply, year);
  provinceNeed(ctx, province, need, year);
  balance(supply, need, left);
  // Against what the people of one province want of it, as a little salt goes a long way.
  const worth = (g: number): number =>
    supply[g]! / (FOODS.includes(g) ? 1 : g === GOOD.furs ? 0.3 : 0.03);
  const order = GOODS.map((_, g) => g).sort((a, b) => worth(b) - worth(a));
  const named = (isIn: (g: number) => boolean): Good[] => order.filter(isIn).map((g) => GOODS[g]!);
  const short = (g: number): boolean => left[g]! < 0 && !GOOD_DEFS[GOODS[g]!].dear;
  return { makes: named((g) => supply[g]! > 0 && !short(g)), lacks: named(short) };
}

/** The provinces that make a good in the year of a state, the most first. */
export function makersOf(world: World, good: Good, state: YearState): number[] {
  const ctx = { world, society: world.society, state };
  const year = economyYear(ctx, state.year);
  const supply = new Float64Array(GOODS.length);
  const made = world.provinces.provinces.map((_, p) => {
    provinceSupply(ctx, p, supply, year);
    return supply[GOOD[good]]!;
  });
  const makers = made.flatMap((units, p) => (units > 0 ? [p] : []));
  return makers.sort((a, b) => made[b]! - made[a]! || a - b);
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
