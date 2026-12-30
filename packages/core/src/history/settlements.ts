import { Biome } from "../biomes/biomes";
import { Nearby } from "../geometry/nearby";
import { placeOf } from "../geometry/place";
import { cultureNow } from "../peoples/culture";
import { LIFE } from "../peoples/ways";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import { isForest } from "../land/land";
import type { Prng } from "../rng/prng";
import type { WorldSize } from "../world/settings";
import { HUNGER } from "./hunger";
import { capitalsOf } from "./owned";
import type { HistorySystem, SimContext } from "./simulate";
import { worksIn } from "./standing";
import type { Cause, SettlementRole, WallKind } from "./types";

/**
 * People a province of farmers needs per settlement it can hold: `wanted = 1 + floor(P / this)`.
 * Others live closer together or farther apart (`LIFE`).
 */
export const PEOPLE_PER_SETTLEMENT: Record<WorldSize, number> = {
  tiny: 20000,
  standard: 15000,
  deep: 6000,
  planet: 15000,
  "tiny-planet": 20000,
};
/** Population from which a settlement is a town, and a city. */
export const ROLE_THRESHOLDS = { town: 2000, city: 10000 };
/** What befalls a place is felt no farther than this, km: the most that `settlementsNear` finds. */
export const NEAR_KM = 150;
/** The settlements system runs every this many years. */
export const SETTLEMENT_INTERVAL = 5;
/**
 * A cell below this site quality is settled only by the first who come to a province. Good ground
 * has 0.3 and more and is taken first: poor ground is for provinces that have no other left.
 */
export const POOR_SITE_QUALITY = 0.08;
/** A cell stays a ruin, and cannot be settled again, for this many years. */
export const RUIN_YEARS = 100;
/** A province is thinned out when its population is below this share of what its settlements need. */
export const ABANDON_SHARE = 0.6;
/** A settlement falls back a role only below this share of the threshold, so it does not flicker. */
export const ROLE_HYSTERESIS = 0.75;
/** Years back to look for the famine or conquest that emptied a settlement. */
export const ABANDON_LOOKBACK = 20;
/** The share of a province's people who live in its settlements, where they farm (`LIFE`). */
export const URBAN_SHARE = { base: 0.12, capital: 0.08, harbour: 0.04, water: 0.03 };
/** ...times this among a people as mercantile as that: who trades, lives in towns. */
const townsOf = (mercantile: number): number => 0.55 + 0.9 * mercantile;
/** A coastal people at least this mercantile gets the harbour bonus. */
export const HARBOUR_MERCANTILE = 0.6;
/** Site fertility from which "field" and "green" name a settlement. */
export const FERTILE_NAME = 0.6;
/** A cell this far (m) above the mean of its land neighbours is a hill. */
const HILL_RISE = 50;
/** A river cell falling this far (m) to the cell it drains into has falls (about the steepest tenth). */
const FALLS_DROP = 300;
/**
 * How a settlement's people follow its luck, as a factor of what its site gives it: a new one has
 * its first farms only, one that was struck has lost as much, and each step of the system it goes
 * `lean` of the way back to 1, so half of it in some 40 years.
 */
export const VIGOUR = { founded: 0.3, lean: 0.08 };

/**
 * What draws people to a settlement from the rest of its province, as factors of its share: being
 * a realm's seat, the market of its province, and each of its quarters (`towns.ts`). The oldest
 * place has at least twice the share of the next, so a younger one passes it only with the market,
 * and then about one time in three.
 */
export const DRAW = {
  seat: 1.4,
  /** The market, for the oldest place of its province and for a younger one. */
  market: 1.3,
  charter: 2.6,
  court: 1.1,
  harbour: 1.3,
  crossing: 1.1,
  craft: 1.1,
  newcomers: 1.05,
  /** Water from the hills, while the aqueduct stands. */
  water: 1.15,
};
/** Chance of "new" as the modifier when every head the site allows is already used by the people. */
export const NEW_CHANCE = 0.1;
/** Chance of the site's own adjective (high on a hill, green on fertile land) as the first modifier. */
const SITE_ADJECTIVE_CHANCE = 0.2;

/**
 * Where the living settlements and the ruins are, one object per simulation run: `generateWorld`
 * creates it with the run's systems and hands it to every system that founds, abandons or reads
 * settlements, so nothing lives at module level. It is filled from the run's state the first
 * time a system uses it. `foundSettlement` and `abandonSettlement` are the only functions that
 * add or remove settlements and keep it in step: any later system that kills or moves a
 * settlement must go through them (or the index goes stale).
 */
export interface SettlementIndex {
  /** False until the first use fills the arrays from the run's state. */
  ready: boolean;
  /** Per cell, the id of the settlement founded there last, -1 for none. */
  occupant: Int32Array;
  /** Per cell, the year the last settlement there was abandoned, -1 for none. */
  ruined: Int32Array;
  /** Per province, its living settlements, ascending by id (oldest first). */
  living: number[][];
  /** Per province, the year before which no free site will be found there: 0 when there may be one. */
  fullTill: Float64Array;
  /** All settlements by where they lie, from the first use on. */
  nearby: Nearby | undefined;
  /** Per people, how many of its settlement names use each head concept. */
  heads: Map<number, Map<string, number>>;
  /** The peoples that have had a city: the next one is not their first. */
  cities: Set<number>;
  /**
   * Per settlement, its people as a factor of what its site gives it (`VIGOUR`): small when it is
   * founded, cut by what strikes it (`places.ts`), and always on its way back.
   */
  vigour: number[];
  /** Per settlement, the last event that destroyed part of it, -1 for none. */
  struck: number[];
  /** Per settlement, what draws people to it (`DRAW`): all its factors, and how far it has come. */
  due: number[];
  draw: number[];
  /** Per settlement, its walls: what they are, how many rings, its people at the last one. */
  walls: { kind: WallKind | null; ring: number; people: number }[];
}

/** An empty index for one run. */
export function createSettlementIndex(): SettlementIndex {
  return {
    ready: false,
    occupant: new Int32Array(0),
    ruined: new Int32Array(0),
    living: [],
    fullTill: new Float64Array(0),
    nearby: undefined,
    heads: new Map(),
    cities: new Set(),
    vigour: [],
    struck: [],
    due: [],
    draw: [],
    walls: [],
  };
}

/** Adds the entries of a new settlement on `cell`, of this `vigour`, which nothing has befallen yet. */
function enter(index: SettlementIndex, cell: number, vigour: number): void {
  index.nearby!.add(cell, index.vigour.length);
  index.vigour.push(vigour);
  index.struck.push(-1);
  index.due.push(1);
  index.draw.push(1);
  index.walls.push({ kind: null, ring: 0, people: 0 });
}

/** Fills `index` from the run's state on first use. */
function ensureIndex(ctx: SimContext, index: SettlementIndex): SettlementIndex {
  if (index.ready) return index;
  const cells = ctx.world.geography.mesh.cellCount;
  index.occupant = new Int32Array(cells).fill(-1);
  index.ruined = new Int32Array(cells).fill(-1);
  index.living = ctx.world.provinces.provinces.map(() => []);
  index.fullTill = new Float64Array(index.living.length);
  index.nearby = new Nearby(ctx.world.geography.mesh, NEAR_KM);
  for (const s of ctx.society.history.settlements) {
    enter(index, s.cell, 1);
    if (ctx.state.settlementAlive[s.id] === 1) {
      index.occupant[s.cell] = s.id;
      index.living[s.province]!.push(s.id);
    } else if (s.abandoned >= 0)
      index.ruined[s.cell] = Math.max(index.ruined[s.cell]!, s.abandoned);
    const concepts = ctx.society.names[s.nameId]!.concepts;
    noteHead(index, s.people, concepts[concepts.length - 1]);
    if (ctx.state.settlementRole[s.id] === 2) index.cities.add(s.people);
  }
  index.ready = true;
  return index;
}

/** The living settlements of `province`, ascending by id (oldest first). */
export const livingSettlements = (
  ctx: SimContext,
  index: SettlementIndex,
  province: number,
): readonly number[] => ensureIndex(ctx, index).living[province]!;

/** The settlements within `NEAR_KM` of `cell`, living or not, and some beyond, ascending by id. */
export const settlementsNear = (
  ctx: SimContext,
  index: SettlementIndex,
  cell: number,
): readonly number[] => ensureIndex(ctx, index).nearby!.around(cell);

/** True when a living settlement stands on `cell`. */
function isOccupied(ctx: SimContext, index: SettlementIndex, cell: number): boolean {
  const id = index.occupant[cell]!;
  return id >= 0 && ctx.state.settlementAlive[id] === 1;
}

function noteHead(index: SettlementIndex, people: number, head: string | undefined): void {
  if (head === undefined) return;
  let heads = index.heads.get(people);
  if (heads === undefined) index.heads.set(people, (heads = new Map()));
  heads.set(head, (heads.get(head) ?? 0) + 1);
}

/** True when a living settlement stands on `cell` or on a cell next to it. */
function nearLiving(ctx: SimContext, index: SettlementIndex, cell: number): boolean {
  const mesh = ctx.world.geography.mesh;
  if (isOccupied(ctx, index, cell)) return true;
  for (let i = mesh.neighborStart[cell]!; i < mesh.neighborStart[cell + 1]!; i++) {
    if (isOccupied(ctx, index, mesh.neighborList[i]!)) return true;
  }
  return false;
}

/**
 * The best free site of a province, -1 for none. An ordinary site has a quality of at least 0.08,
 * no living settlement on or next to it and no ruin under 100 years old. A seat (the province's
 * first settlement) takes such a site if there is one, else the best free cell of any quality,
 * else the best cell without a living settlement on it.
 */
function bestFreeSite(
  ctx: SimContext,
  index: SettlementIndex,
  province: number,
  year: number,
  seat: boolean,
): number {
  const quality = ctx.world.land.siteQuality;
  const cells = ctx.world.provinces.provinces[province]!.cells;
  const pick = (minQuality: number, free: (cell: number) => boolean): number => {
    let best = -1;
    for (const cell of cells) {
      const q = quality[cell]!;
      if (q < minQuality || (best >= 0 && q <= quality[best]!)) continue;
      if (free(cell)) best = cell;
    }
    return best;
  };
  const noRuin = (cell: number): boolean => {
    const ruined = index.ruined[cell]!;
    return ruined < 0 || year - ruined >= RUIN_YEARS;
  };
  const free = (cell: number): boolean => noRuin(cell) && !nearLiving(ctx, index, cell);
  let best = pick(POOR_SITE_QUALITY, free);
  if (best >= 0 || !seat) return best;
  best = pick(0, free);
  if (best >= 0) return best;
  return pick(0, (cell) => !isOccupied(ctx, index, cell));
}

/**
 * A province without a free site has none until one of its ruins is old enough, or a place in it or
 * next to it is given up (`giveUp` sees to that).
 */
function nextRoom(ctx: SimContext, index: SettlementIndex, province: number, year: number): number {
  let next = Infinity;
  for (const cell of ctx.world.provinces.provinces[province]!.cells) {
    const old = index.ruined[cell]! + RUIN_YEARS;
    if (index.ruined[cell]! >= 0 && old > year) next = Math.min(next, old);
  }
  return next;
}

/**
 * The colour and quality adjectives a settlement may take besides its site's own. "new" is not
 * among them: it is chosen on its own, and only where the people has already used the head.
 */
const SETTLEMENT_MODIFIERS = conceptsOf("adjective", ["colour", "quality"])
  .map((c) => c.id)
  .filter((id) => id !== "new");
/** What a settlement with nothing notable about its site is named for. */
const GENERIC_HEADS = ["stead", "hold", "home", "village"];

export interface SiteTraits {
  river: boolean;
  falls: boolean;
  coast: boolean;
  wet: boolean;
  lake: boolean;
  hill: boolean;
  forest: boolean;
  fertile: boolean;
}

export function siteTraits(ctx: SimContext, cell: number): SiteTraits {
  const g = ctx.world.geography;
  const mesh = g.mesh;
  let coast = false;
  let lake = false;
  let landNeighbours = 0;
  let landElevation = 0;
  for (let i = mesh.neighborStart[cell]!; i < mesh.neighborStart[cell + 1]!; i++) {
    const nb = mesh.neighborList[i]!;
    if (g.isLand[nb] === 1) {
      landNeighbours++;
      landElevation += g.elevation[nb]!;
    } else if (g.elevation[nb]! < 0) coast = true;
    if (g.hydrology.lakeOf[nb]! >= 0) lake = true;
  }
  const river = g.hydrology.discharge[cell]! >= RIVER_MIN_DISCHARGE;
  const downhill = g.hydrology.downhill[cell]!;
  return {
    river,
    // The drop into the sea is not a fall: below sea level the fall is measured to the water's edge.
    falls:
      river &&
      downhill >= 0 &&
      g.elevation[cell]! - Math.max(g.elevation[downhill]!, 0) >= FALLS_DROP,
    coast,
    wet: g.biome[cell] === Biome.Wetland,
    lake,
    hill: landNeighbours > 0 && g.elevation[cell]! - landElevation / landNeighbours >= HILL_RISE,
    forest: isForest(g.biome[cell]!),
    fertile: ctx.world.land.fertility[cell]! >= FERTILE_NAME,
  };
}

/**
 * Three alternative `[modifier, head]` tuples for a settlement at `cell`, for `coinName` to try
 * in order. The site allows the heads of every feature it has: a river ford, bridge, river,
 * stream or brook (and falls where it drops steeply); a coast harbour, bay, shore or tide;
 * wetland marsh or fen; a lake or its shore spring or pool; a hill hill; a forest wood or oak;
 * fertile land field; a site with none of these stead, hold, home or village, which also join
 * the pool of a site whose own heads are all used more than one of them. The head is the one the
 * people has used least, ties broken by the stream. The modifier is "new" only when that head is
 * already used (so every head the site allows is) and then with probability 0.1; otherwise
 * it is the site's own adjective (high on a hill, green on fertile land) a fifth of the time, or a
 * colour or quality adjective; the other two tuples use other adjectives.
 */
function settlementTuples(
  ctx: SimContext,
  index: SettlementIndex,
  cell: number,
  people: number,
  rng: Prng,
): string[][] {
  const t = siteTraits(ctx, cell);
  const siteHeads: string[] = [];
  if (t.river) siteHeads.push("ford", "bridge", "river", "stream", "brook");
  if (t.falls) siteHeads.push("falls");
  if (t.coast) siteHeads.push("harbour", "bay", "shore", "tide");
  if (t.wet) siteHeads.push("marsh", "fen");
  if (t.lake) siteHeads.push("spring", "pool");
  if (t.hill) siteHeads.push("hill");
  if (t.forest) siteHeads.push("wood", "oak");
  if (t.fertile) siteHeads.push("field");
  const siteAdjectives: string[] = [];
  if (t.hill) siteAdjectives.push("high");
  if (t.fertile) siteAdjectives.push("green");

  const used = index.heads.get(people);
  const count = (head: string): number => used?.get(head) ?? 0;
  const least = (heads: readonly string[]): number => Math.min(...heads.map(count));
  let pool = siteHeads;
  if (pool.length === 0) pool = GENERIC_HEADS;
  else if (least(pool) > least(GENERIC_HEADS)) pool = [...pool, ...GENERIC_HEADS];
  const lowest = least(pool);
  const head = rng.pick(pool.filter((h) => count(h) === lowest));

  let modifier: string | undefined;
  if (lowest > 0 && rng.chance(NEW_CHANCE)) modifier = "new";
  else if (siteAdjectives.length > 0 && rng.chance(SITE_ADJECTIVE_CHANCE))
    modifier = rng.pick(siteAdjectives);

  const mods: string[] = modifier === undefined ? [] : [modifier];
  while (mods.length < 3) {
    const m = rng.pick(SETTLEMENT_MODIFIERS);
    if (!mods.includes(m)) mods.push(m);
  }
  return mods.map((m) => [m, head]);
}

/**
 * Founds a settlement at the best free site of `province` for the people living there, in
 * `year`, with `cause`: one `settlement-founded` event (effect `settlement-alive`), a new id and
 * a name coined in the people's language from the site's features, all drawn from `rng` (the
 * calling system's stream); `named`, the concepts of a name, are tried first. Returns the new
 * settlement's id, or -1 when the province has no people or no free site. It does not set the
 * population: `refreshPopulations` does.
 */
export function foundSettlement(
  ctx: SimContext,
  index: SettlementIndex,
  rng: Prng,
  province: number,
  year: number,
  cause: Cause,
  named?: string[],
): number {
  const { state, society, book } = ctx;
  const people = state.provincePeople[province]!;
  if (people < 0) return -1;
  ensureIndex(ctx, index);
  if (year < index.fullTill[province]!) return -1;
  const cell = bestFreeSite(ctx, index, province, year, index.living[province]!.length === 0);
  if (cell < 0) {
    index.fullTill[province] = nextRoom(ctx, index, province, year);
    return -1;
  }

  const language = society.languages[society.peoples[people]!.languageId]!;
  const name = coinName(
    book,
    language,
    "settlement",
    [...(named === undefined ? [] : [named]), ...settlementTuples(ctx, index, cell, people, rng)],
    year,
    people,
    rng,
    placeOf(ctx.world.geography.mesh, cell),
  );
  const id = society.history.settlements.length;
  society.history.settlements.push({
    id,
    nameId: name.id,
    province,
    cell,
    founded: year,
    abandoned: -1,
    people,
    names: [{ year, nameId: name.id }],
  });
  state.settlementName.push(name.id);
  state.settlementPopulation.push(0);
  state.settlementAlive.push(1);
  state.settlementRole.push(0);
  index.occupant[cell] = id;
  index.living[province]!.push(id);
  enter(index, cell, VIGOUR.founded);
  noteHead(index, people, name.concepts[name.concepts.length - 1]);

  ctx.log.add({
    year,
    type: "settlement-founded",
    province,
    cell,
    realms: [],
    peoples: [people],
    settlements: [id],
    wars: [],
    provinces: [province],
    causes: [cause],
    effects: [{ kind: "settlement-alive", settlement: id, alive: true }],
    notable: false,
  });
  return id;
}

/** The event that struck `settlement` last, if that was at most `ABANDON_LOOKBACK` years ago, else -1. */
function recentBlow(
  ctx: SimContext,
  index: SettlementIndex,
  settlement: number,
  year: number,
): number {
  const id = index.struck[settlement]!;
  return id >= 0 && year - ctx.log.events.year(id) <= ABANDON_LOOKBACK ? id : -1;
}

/** The event that most plausibly emptied `province` in the last 20 years: its latest hunger or conquest, or -1. */
function recentCalamity(ctx: SimContext, province: number, year: number): number {
  const events = ctx.log.events;
  for (let id = events.length - 1; id >= 0; id--) {
    if (events.year(id) < year - ABANDON_LOOKBACK) break;
    const type = events.type(id);
    if (!HUNGER.has(type) && type !== "province-conquered") continue;
    if (events.get(id)!.provinces.includes(province)) return id;
  }
  return -1;
}

/**
 * Abandons the smallest settlement of `province` that is neither its seat (the oldest living
 * one) nor a realm capital: one `settlement-abandoned` event, caused by what struck it within 20
 * years, else by the province's latest hunger or conquest in that time, else by `decline`. Returns
 * the id, or -1 if none qualifies.
 */
export function abandonSettlement(
  ctx: SimContext,
  index: SettlementIndex,
  province: number,
  year: number,
): number {
  ensureIndex(ctx, index);
  const { state, society } = ctx;
  const living = index.living[province]!;
  const capitals = capitalsOf(state);
  let victim = -1;
  for (let i = 1; i < living.length; i++) {
    const id = living[i]!;
    if (capitals.has(id)) continue;
    if (victim < 0 || state.settlementPopulation[id]! <= state.settlementPopulation[victim]!)
      victim = id;
  }
  if (victim < 0) return -1;

  const settlement = society.history.settlements[victim]!;
  const blow = recentBlow(ctx, index, victim, year);
  const calamity = blow >= 0 ? blow : recentCalamity(ctx, province, year);
  const cause: Cause =
    calamity >= 0
      ? { kind: "event", event: calamity }
      : {
          kind: "condition",
          code: "decline",
          province,
          realm: -1,
          people: settlement.people,
          value: state.provincePopulation[province]!,
        };
  giveUp(ctx, index, victim, year, cause);
  return victim;
}

/**
 * Gives up `id`, which `event` destroyed, unless it is the seat of its province (the oldest living
 * place there) or the capital of a realm: those are built again.
 */
export function buryPlace(
  ctx: SimContext,
  index: SettlementIndex,
  id: number,
  year: number,
  event: number,
): void {
  ensureIndex(ctx, index);
  const { province } = ctx.society.history.settlements[id]!;
  if (index.living[province]![0] === id || capitalsOf(ctx.state).has(id)) return;
  giveUp(ctx, index, id, year, { kind: "event", event });
}

/** Leaves `victim` empty from `year` on: one `settlement-abandoned` event with this cause. */
function giveUp(
  ctx: SimContext,
  index: SettlementIndex,
  victim: number,
  year: number,
  cause: Cause,
): void {
  const { state, society } = ctx;
  const settlement = society.history.settlements[victim]!;
  const { province } = settlement;
  settlement.abandoned = year;
  state.settlementAlive[victim] = 0;
  state.settlementPopulation[victim] = 0;
  index.ruined[settlement.cell] = year;
  index.living[province] = index.living[province]!.filter((id) => id !== victim);
  // The country around it is free again, on whichever side of the border.
  const { mesh } = ctx.world.geography;
  const { provinceOf } = ctx.world.provinces;
  index.fullTill[province] = 0;
  for (
    let i = mesh.neighborStart[settlement.cell]!;
    i < mesh.neighborStart[settlement.cell + 1]!;
    i++
  ) {
    const beside = provinceOf[mesh.neighborList[i]!]!;
    if (beside >= 0) index.fullTill[beside] = 0;
  }
  ctx.log.add({
    year,
    type: "settlement-abandoned",
    province,
    cell: settlement.cell,
    realms: [],
    peoples: [settlement.people],
    settlements: [victim],
    wars: [],
    provinces: [province],
    causes: [cause],
    effects: [{ kind: "settlement-alive", settlement: victim, alive: false }],
    notable: false,
  });
}

/** The role a settlement of `population` has, moving up at a threshold and down only below 75 % of it. */
function roleFor(current: number, population: number): SettlementRole {
  const thresholds = [ROLE_THRESHOLDS.town, ROLE_THRESHOLDS.city];
  let role = current;
  while (role < 2 && population >= thresholds[role]!) role++;
  while (role > 0 && population < thresholds[role - 1]! * ROLE_HYSTERESIS) role--;
  return role as SettlementRole;
}

/**
 * Sets the population of every living settlement of `province`: the province's people times its
 * urban share (0.12, +0.08 when a realm capital stands in it, +0.04 when it is coastal and its
 * people are at least 0.6 mercantile, +0.03 when an aqueduct brings water to one of its towns; all of it 0.55 to 1.45 times, by how mercantile they are)
 * split by `siteQuality^2 / rank`, rank 1 being the oldest, times what draws people to each
 * (`DRAW`), times the settlement's own vigour (`VIGOUR`): who is missing in one lives in the
 * country around it.
 * A settlement that crosses a role threshold gets a `settlement-grew` or `settlement-declined`
 * event (effect `settlement-role`), caused by what struck it when that made it decline.
 */
export function refreshPopulations(
  ctx: SimContext,
  index: SettlementIndex,
  province: number,
  year: number,
): void {
  const { state, society } = ctx;
  const living = ensureIndex(ctx, index).living[province]!;
  if (living.length === 0) return;
  const settlements = society.history.settlements;
  const quality = ctx.world.land.siteQuality;
  const people = state.provincePeople[province]!;

  let share = URBAN_SHARE.base;
  const capitals = capitalsOf(state);
  if (living.some((id) => capitals.has(id))) share += URBAN_SHARE.capital;
  const isWatered = living.map((id) => worksIn(state, "aqueduct", id));
  if (isWatered.includes(true)) share += URBAN_SHARE.water;
  const culture = people >= 0 ? cultureNow(ctx, people) : undefined;
  if (
    culture !== undefined &&
    ctx.world.provinces.provinces[province]!.coastal &&
    culture.mercantile >= HARBOUR_MERCANTILE
  )
    share += URBAN_SHARE.harbour;
  if (culture !== undefined) share *= LIFE[culture.subsistence].towns * townsOf(culture.mercantile);

  const weights = living.map((id, i) => {
    const q = quality[settlements[id]!.cell]!;
    return ((q * q) / (i + 1)) * index.draw[id]! * (isWatered[i] === true ? DRAW.water : 1);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const urban = state.provincePopulation[province]! * share;
  living.forEach((id, i) => {
    const site = total > 0 ? (urban * weights[i]!) / total : urban / living.length;
    const population = site * index.vigour[id]!;
    state.settlementPopulation[id] = population;
    const before = state.settlementRole[id]!;
    const role = roleFor(before, population);
    if (role === before) return;
    state.settlementRole[id] = role;
    const grew = role > before;
    const s = settlements[id]!;
    // Of the cities only the first of a people and a realm's capital are worth telling.
    const firstCity = grew && role === 2 && !index.cities.has(s.people);
    if (grew && role === 2) index.cities.add(s.people);
    const capital = grew && role === 2 && capitalsOf(state).has(id);
    const blow = grew ? -1 : recentBlow(ctx, index, id, year);
    ctx.log.add({
      year,
      type: grew ? "settlement-grew" : "settlement-declined",
      province,
      cell: s.cell,
      realms: [],
      peoples: [s.people],
      settlements: [id],
      wars: [],
      provinces: [province],
      causes: [
        blow >= 0
          ? { kind: "event", event: blow }
          : {
              kind: "condition",
              code: grew ? "growth" : "decline",
              province,
              realm: -1,
              people: s.people,
              value: population,
            },
      ],
      effects: [{ kind: "settlement-role", settlement: id, role }],
      notable: firstCity || capital,
    });
  });
}

/** Every living settlement of `province` recovers a little, and comes nearer to what it draws. */
function recover(
  ctx: SimContext,
  index: SettlementIndex,
  province: number,
  seats: ReadonlySet<number>,
): void {
  for (const id of ensureIndex(ctx, index).living[province]!) {
    const due = index.due[id]! * (seats.has(id) ? DRAW.seat : 1);
    index.vigour[id] = index.vigour[id]! + (1 - index.vigour[id]!) * VIGOUR.lean;
    index.draw[id] = index.draw[id]! + (due - index.draw[id]!) * VIGOUR.lean;
  }
}

/**
 * The settlements system, every 5 years, for each province with people in id order: found a
 * settlement when it has fewer than `1 + floor(P / PEOPLE_PER_SETTLEMENT)` (the best free site,
 * cause `growth`; the first in a cradle comes at year 5), else abandon the smallest when P is
 * below `(count - 1) x PEOPLE_PER_SETTLEMENT x 0.6`; then let each one recover a little of what it
 * lost, and refresh the populations and roles.
 * Names are coined with the system's own stream, `ctx.rng("settlements")`.
 */
export function createSettlementsSystem(index: SettlementIndex): HistorySystem {
  return {
    name: "settlements",
    every: SETTLEMENT_INTERVAL,
    step(ctx, year) {
      const rng = ctx.rng("settlements");
      const { state, society } = ctx;
      const seats = capitalsOf(state);
      for (let province = 0; province < state.provincePeople.length; province++) {
        const people = state.provincePeople[province]!;
        if (people < 0) continue;
        const population = state.provincePopulation[province]!;
        const count = ensureIndex(ctx, index).living[province]!.length;
        const { perSettlement: apart } = LIFE[society.peoples[people]!.culture.subsistence];
        const perSettlement = PEOPLE_PER_SETTLEMENT[ctx.world.settings.size] * apart;
        const wanted = 1 + Math.floor(population / perSettlement);
        if (count < wanted) {
          foundSettlement(ctx, index, rng, province, year, {
            kind: "condition",
            code: "growth",
            province,
            realm: -1,
            people,
            value: population,
          });
        } else if (count > 1 && population < (count - 1) * perSettlement * ABANDON_SHARE) {
          abandonSettlement(ctx, index, province, year);
        }
        recover(ctx, index, province, seats);
        refreshPopulations(ctx, index, province, year);
      }
    },
  };
}
