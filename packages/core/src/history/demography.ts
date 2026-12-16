import { Biome } from "../biomes/biomes";
import { cultureNow } from "../peoples/culture";
import { capacityFactor } from "./innovations";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import { homelandBiome, subsistenceSuits } from "../peoples/culture";
import type { Prng } from "../rng/prng";
import { travelCost } from "../provinces/provinces";
import type { ProvinceMap } from "../provinces/provinces";
import { nameFeaturesOnSettling } from "./features";
import { foundSettlement, refreshPopulations, type SettlementIndex } from "./settlements";
import type { Cause, Culture } from "./types";
import type { HistorySystem, SimContext } from "./simulate";

/** Yearly logistic growth rate by way of life. */
export const GROWTH_RATE = { farming: 0.016, herding: 0.012, fishing: 0.014 };
/** The share of its capacity a province gives a people whose way of life does not suit it. */
export const UNSUITED_FACTOR = 0.6;

/** Yearly chance, per landmass with people, of a bad harvest. */
export const FAMINE_CHANCE = 0.02;
/** Provinces within this many km of the centre of a bad harvest can be hit. */
export const FAMINE_RADIUS_KM = 300;
/** Only provinces above this share of their capacity are hit. */
export const FAMINE_FULLNESS = 0.6;
/** A hit province loses a uniform share in this range. */
export const FAMINE_LOSS: readonly [number, number] = [0.1, 0.25];
/** A famine this deadly is notable. */
export const NOTABLE_FAMINE_DEATHS = 20_000;

/** Yearly chance that a province at least 0.4 full sends colonists. */
export const EXPANSION_CHANCE = 0.1;
/** A province sends colonists from this share of its capacity. */
export const EXPANSION_FULLNESS = 0.4;
/** The share of the source's people who go. */
export const COLONIST_SHARE = 0.15;
/** At least this many go; a target must have room for them (see `MIN_SETTLEABLE_CAPACITY`). */
export const MIN_COLONISTS = 500;
/** A province with less effective capacity is never settled: 500 colonists must be at most half of it. */
export const MIN_SETTLEABLE_CAPACITY = 2 * MIN_COLONISTS;
/** Colonists never fill more than this share of the target's capacity. */
export const COLONY_FILL = 0.5;
/** A sea link needs at least this seafaring. */
export const MIN_SEAFARING = 0.4;
/** The reach of the sea in km at seafaring 0, and its growth: `150 x (1 + 2 x seafaring)`. */
export const SEA_REACH_KM = 150;

const SUBSISTENCE_INDEX: Record<Culture["subsistence"], number> = {
  farming: 0,
  herding: 1,
  fishing: 2,
};
/**
 * Whether a way of life suits a province, per world (`suits[province * 3 + subsistence]`: -1
 * not yet known, 0, 1). It memoises a pure function of the world's land, never of the run.
 */
const suitability = new WeakMap<ProvinceMap, Int8Array>();

/**
 * People the province feeds when `people` live in it: its capacity, or 0.6 of it where the
 * people's way of life does not suit the land (`subsistenceSuits`).
 */
export function effectiveCapacity(
  province: number,
  people: number,
  ctx: Pick<SimContext, "world" | "society"> & {
    state?: { provinceOwner: ArrayLike<number>; realmInnovations: ArrayLike<number> };
  },
): number {
  const pm = ctx.world.provinces;
  let suits = suitability.get(pm);
  if (suits === undefined) {
    suits = new Int8Array(pm.provinces.length * 3).fill(-1);
    suitability.set(pm, suits);
  }
  const subsistence = ctx.society.peoples[people]!.culture.subsistence;
  const key = province * 3 + SUBSISTENCE_INDEX[subsistence];
  if (suits[key]! < 0) suits[key] = subsistenceSuits(subsistence, province, ctx.world) ? 1 : 0;
  const base = pm.provinces[province]!.capacity * (suits[key] === 1 ? 1 : UNSUITED_FACTOR);
  // The owner's innovations: ploughs, mills and rotation (`capacityFactor`).
  const owner = ctx.state?.provinceOwner[province] ?? -1;
  const bits = owner >= 0 ? (ctx.state!.realmInnovations[owner] ?? 0) : 0;
  return bits === 0 ? base : base * capacityFactor(ctx.world, province, subsistence, bits);
}

/**
 * Demography, every year. Each province with people grows by `r P (1 - P / K)` with K its
 * effective capacity (a province with K = 0 is left alone). Then each landmass with people has
 * a 2 % chance of a bad harvest centred on a random settled province: every province of the
 * landmass within 300 km that is above 60 % of its capacity loses 10 to 25 %, in one `famine`
 * event (cause `bad-harvest`, notable from 20 000 deaths). Draws come from `ctx.rng("demography")`.
 */
export function createDemographySystem(): HistorySystem {
  return {
    name: "demography",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("demography");
      const { state, society, world } = ctx;
      const settled: number[][] = world.geography.landmasses.map(() => []);

      for (let p = 0; p < state.provincePeople.length; p++) {
        const people = state.provincePeople[p]!;
        if (people < 0) continue;
        const k = effectiveCapacity(p, people, ctx);
        if (k > 0) {
          const pop = state.provincePopulation[p]!;
          const r = GROWTH_RATE[society.peoples[people]!.culture.subsistence];
          state.provincePopulation[p] = Math.max(0, pop + r * pop * (1 - pop / k));
        }
        if (state.provincePopulation[p]! > 0) {
          settled[world.provinces.provinces[p]!.landmass]!.push(p);
        }
      }

      for (const list of settled) {
        if (list.length === 0 || !rng.chance(FAMINE_CHANCE)) continue;
        famine(ctx, rng, list, year);
      }
    },
  };
}

/** A bad harvest around a random province of `settled` (ascending ids, all on one landmass). */
function famine(ctx: SimContext, rng: Prng, settled: readonly number[], year: number): void {
  const { state, world } = ctx;
  const mesh = world.geography.mesh;
  const provinces = world.provinces.provinces;
  const centre = rng.pick(settled);
  const seat = provinces[centre]!.seat;

  const hit: number[] = [];
  const peoples = new Set<number>();
  let deaths = 0;
  for (const p of settled) {
    const dx = mesh.x[provinces[p]!.seat]! - mesh.x[seat]!;
    const dy = mesh.y[provinces[p]!.seat]! - mesh.y[seat]!;
    if (Math.sqrt(dx * dx + dy * dy) > FAMINE_RADIUS_KM) continue;
    const people = state.provincePeople[p]!;
    const k = effectiveCapacity(p, people, ctx);
    const pop = state.provincePopulation[p]!;
    if (!(k > 0 && pop > FAMINE_FULLNESS * k)) continue;
    const lost = pop * rng.range(FAMINE_LOSS[0], FAMINE_LOSS[1]);
    state.provincePopulation[p] = pop - lost;
    deaths += lost;
    hit.push(p);
    peoples.add(people);
  }
  if (hit.length === 0) return;
  ctx.log.add({
    year,
    type: "famine",
    province: centre,
    cell: seat,
    realms: [],
    peoples: [...peoples].sort((a, b) => a - b),
    settlements: [],
    wars: [],
    provinces: hit,
    causes: [
      {
        kind: "condition",
        code: "bad-harvest",
        province: centre,
        realm: -1,
        people: state.provincePeople[centre]!,
        value: Math.round(deaths),
      },
    ],
    effects: [],
    notable: deaths >= NOTABLE_FAMINE_DEATHS,
  });
}

const PROVINCE_MODIFIERS = [
  ...conceptsOf("adjective", ["colour", "quality", "direction"]),
  ...conceptsOf("noun", ["animal", "plant"]),
].map((c) => c.id);
const GENERIC_LAND = ["land", "valley", "dale", "field"];

/**
 * Three `[modifier, head]` alternatives for the name of a newly settled province. The head is
 * one landscape concept of the province: coast, bay or shore for a coastal one; river or valley
 * with a river; wood in a forest; marsh or fen in wetland; mountain or ridge in the heights;
 * plain, meadow or moor on grass and scrub; else land, valley, dale or field. One feature is
 * drawn from those the province has, then one of its concepts.
 */
function provinceTuples(ctx: SimContext, province: number, rng: Prng): string[][] {
  const g = ctx.world.geography;
  const p = ctx.world.provinces.provinces[province]!;
  let river = false;
  let elevation = 0;
  for (const c of p.cells) {
    if (g.hydrology.discharge[c]! >= RIVER_MIN_DISCHARGE) river = true;
    elevation += g.elevation[c]!;
  }
  elevation /= Math.max(1, p.cells.length);
  const biome = homelandBiome(province, ctx.world);

  const groups: string[][] = [];
  if (p.coastal) groups.push(["coast", "bay", "shore"]);
  if (river) groups.push(["river", "valley"]);
  if (biome === Biome.TemperateForest || biome === Biome.TropicalForest || biome === Biome.Taiga)
    groups.push(["wood"]);
  if (biome === Biome.Wetland) groups.push(["marsh", "fen"]);
  if (biome === Biome.Alpine || elevation > 800) groups.push(["mountain", "ridge"]);
  if (biome === Biome.TemperateGrassland || biome === Biome.Shrubland || biome === Biome.Savanna)
    groups.push(["plain", "meadow", "moor"]);
  const head = rng.pick(groups.length === 0 ? GENERIC_LAND : rng.pick(groups));

  const mods: string[] = [];
  while (mods.length < 3) {
    const m = rng.pick(PROVINCE_MODIFIERS);
    if (m !== head && !mods.includes(m)) mods.push(m);
  }
  return mods.map((m) => [m, head]);
}

interface Target {
  province: number;
  score: number;
  sea: boolean;
  seaKm: number;
}

/**
 * Expansion, every year. A province with people, at least 1 000 of them and at least 0.4 of its
 * effective capacity, has a 10 % chance to send colonists to the best uninhabited neighbour:
 * over land, or over a sea link of at most `150 x (1 + 2 x seafaring)` km when the people's
 * seafaring is at least 0.4 (a sea crossing then also needs a draw below the seafaring). The best
 * target has the highest `capacity / travel cost` among those with room (effective capacity of
 * at least 1 000). The colonists are `max(500, 15 %)` of the source but at most half the target's
 * capacity; they leave the source and make the target's people. The `province-settled` event
 * (causes `population-pressure`, plus `sea-crossing` by sea; effect `people`) is followed by the
 * `settlement-founded` of the seat, caused by it. The province, and any landmass, sea, lake or river on it that is still unnamed, is named in the settlers' language (`nameFeaturesOnSettling`).
 * Draws come from `ctx.rng("expansion")`.
 */
export function createExpansionSystem(index: SettlementIndex): HistorySystem {
  return {
    name: "expansion",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("expansion");
      const { state } = ctx;
      for (let source = 0; source < state.provincePeople.length; source++) {
        const people = state.provincePeople[source]!;
        if (people < 0) continue;
        const pop = state.provincePopulation[source]!;
        const k = effectiveCapacity(source, people, ctx);
        if (!(k > 0 && pop >= EXPANSION_FULLNESS * k && pop >= 2 * MIN_COLONISTS)) continue;
        if (!rng.chance(EXPANSION_CHANCE)) continue;

        const target = bestTarget(ctx, source, people);
        if (target === undefined) continue;
        const seafaring = cultureNow(ctx, people).seafaring;
        if (target.sea && !rng.chance(seafaring)) continue;
        settle(ctx, index, rng, source, target, year);
      }
    },
  };
}

function bestTarget(ctx: SimContext, source: number, people: number): Target | undefined {
  const { state, world } = ctx;
  const pm = world.provinces;
  const g = world.geography;
  const mesh = g.mesh;
  const from = pm.provinces[source]!.seat;
  const seafaring = cultureNow(ctx, people).seafaring;
  let best: Target | undefined;
  const consider = (t: number, cost: number, sea: boolean, seaKm: number): void => {
    if (state.provinceSettled[t]! >= 0) return;
    const capacity = effectiveCapacity(t, people, ctx);
    if (capacity < MIN_SETTLEABLE_CAPACITY) return;
    const score = capacity / cost;
    if (best === undefined || score > best.score) best = { province: t, score, sea, seaKm };
  };

  for (let i = pm.adjacencyStart[source]!; i < pm.adjacencyStart[source + 1]!; i++) {
    const t = pm.adjacency[i]!;
    const to = pm.provinces[t]!.seat;
    const dx = mesh.x[from]! - mesh.x[to]!;
    const dy = mesh.y[from]! - mesh.y[to]!;
    consider(t, travelCost(g, from, to, Math.sqrt(dx * dx + dy * dy)), false, 0);
  }
  if (seafaring >= MIN_SEAFARING) {
    const reach = SEA_REACH_KM * (1 + 2 * seafaring);
    for (let i = pm.seaLinkStart[source]!; i < pm.seaLinkStart[source + 1]!; i++) {
      const km = pm.seaKm[i]!;
      if (km <= reach) consider(pm.seaLinks[i]!, km, true, km);
    }
  }
  return best;
}

function settle(
  ctx: SimContext,
  index: SettlementIndex,
  rng: Prng,
  source: number,
  target: Target,
  year: number,
): void {
  const { state, society, world } = ctx;
  const people = state.provincePeople[source]!;
  const t = target.province;
  const pop = state.provincePopulation[source]!;
  const colonists = Math.min(
    Math.max(MIN_COLONISTS, COLONIST_SHARE * pop),
    COLONY_FILL * effectiveCapacity(t, people, ctx),
  );

  const causes: Cause[] = [
    {
      kind: "condition",
      code: "population-pressure",
      province: source,
      realm: -1,
      people,
      value: pop / effectiveCapacity(source, people, ctx),
    },
  ];
  if (target.sea) {
    causes.push({
      kind: "condition",
      code: "sea-crossing",
      province: source,
      realm: -1,
      people,
      value: target.seaKm,
    });
  }

  state.provincePopulation[source] = pop - colonists;
  state.provincePopulation[t] = colonists;
  state.provincePeople[t] = people;
  state.provinceSettled[t] = year;
  // Settlers keep the faith of the province they came from.
  const faith = state.provinceReligion[source]!;
  state.provinceReligion[t] = faith;
  const language = society.languages[society.peoples[people]!.languageId]!;
  const seat = world.provinces.provinces[t]!.seat;
  const mesh = world.geography.mesh;
  society.features.province[t] = coinName(
    ctx.book,
    language,
    "province",
    provinceTuples(ctx, t, rng),
    year,
    people,
    rng,
    { x: mesh.x[seat]!, y: mesh.y[seat]! },
  ).id;
  nameFeaturesOnSettling(ctx, t, year, people);

  const event = ctx.log.add({
    year,
    type: "province-settled",
    province: t,
    cell: world.provinces.provinces[t]!.seat,
    realms: [],
    peoples: [people],
    settlements: [],
    wars: [],
    provinces: [t, source],
    causes,
    effects: [
      { kind: "people", province: t, people },
      { kind: "province-religion", province: t, religion: faith },
    ],
    notable: false,
  });
  foundSettlement(ctx, index, rng, t, year, { kind: "event", event });
  refreshPopulations(ctx, index, t, year);
}
