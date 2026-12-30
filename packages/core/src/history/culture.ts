import { placeOf } from "../geometry/place";
import { coinName, foldName, withdrawName } from "../language/names";
import type { Prng } from "../rng/prng";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { provinceGraph, type ProvinceGraph } from "../peoples/peoples";
import { effectiveCapacity } from "./demography";
import { SPLIT_KM, travelCost } from "./splits";
import { TRADE_INTERVAL, routeMin } from "./trade";
import {
  CULTURE_TRAITS,
  type Cause,
  type ConditionCode,
  type CultureTrait,
  type Effect,
} from "./types";
import { clamp01 } from "../math/clamp";

/** The culture knobs (docs/CALIBRATION.md). */
export const CULTURE = {
  /** Traits drift every this many years. */
  every: 10,
  /** Each drift moves a trait by a normal draw of this spread... */
  sigma: 0.02,
  /** ...plus this share of the way to its target... */
  pull: 0.05,
  /** ...which is so far its nature (what it was as it began), and for the rest what it lives through. */
  nature: 0.6,
  /** The edges between little, some and much of a trait, crossed only by half the hysteresis. */
  bands: [0.33, 0.67],
  hysteresis: 0.05,
  /** The mercantile target is the trade through the people's provinces over what makes this many routes (`routeMin`). */
  tradeRoutes: 14,
  /** The martial target is the wars its realms fought in the last `martialYears` over this many. */
  martialWars: 5,
  martialYears: 50,
  /** Yearly chance that a province of another people assimilates to its rulers' (x2 sharing their faith)... */
  assimilation: 0.004,
  /** ...once the realm has held it, and its people has lived there, this long. */
  heldYears: 50,
  /** Yearly chance that a settlement takes a name in the language of the people living there now... */
  renaming: 0.005,
  /** ...once they have lived in its province this long. */
  renameYears: 100,
} as const;

/** One drift of a trait: a normal draw (spread `sigma`) plus a pull of `pull` toward `target`, in [0, 1]. */
export function driftStep(value: number, target: number, rng: Prng): number {
  return clamp01(value + rng.normal(0, CULTURE.sigma) + CULTURE.pull * (target - value));
}

/** The band of a trait's first value: 0 little, 1 some, 2 much. */
export function bandAt(value: number): number {
  return value >= CULTURE.bands[1] ? 2 : value >= CULTURE.bands[0] ? 1 : 0;
}

/** The band a trait moves to from `band`: past an edge by at least half the hysteresis. */
export function bandAfter(value: number, band: number): number {
  const half = CULTURE.hysteresis / 2;
  let b = band;
  while (b < 2 && value >= CULTURE.bands[b]! + half) b++;
  while (b > 0 && value < CULTURE.bands[b - 1]! - half) b--;
  return b;
}

/** The working state of the culture system, per run. */
interface Work {
  /** Per people and trait, the band it is in. */
  band: number[];
  /** Per province, the people and the owner seen last, and the year each came. */
  peopleOf: Int32Array;
  peopleSince: Int32Array;
  ownerOf: Int32Array;
  ownerSince: Int32Array;
  /** The province graph and, per origin province, the travel cost from it (`travelCost`). */
  graph: ProvinceGraph | undefined;
  reach: Map<number, Float64Array>;
}

const works = new WeakMap<SimState, Work>();

function workOf(ctx: SimContext): Work {
  let w = works.get(ctx.state);
  if (w === undefined) {
    const { state } = ctx;
    w = {
      band: [],
      peopleOf: Int32Array.from(state.provincePeople),
      peopleSince: new Int32Array(state.provincePeople.length),
      ownerOf: Int32Array.from(state.provinceOwner),
      ownerSince: new Int32Array(state.provinceOwner.length),
      graph: undefined,
      reach: new Map(),
    };
    works.set(ctx.state, w);
  }
  return w;
}

/** Notes, after every other system of the year, which provinces changed people or owner. */
function track(ctx: SimContext, w: Work, year: number): void {
  const { state } = ctx;
  for (let p = 0; p < state.provincePeople.length; p++) {
    if (state.provincePeople[p] !== w.peopleOf[p]) {
      w.peopleOf[p] = state.provincePeople[p]!;
      w.peopleSince[p] = year;
    }
    if (state.provinceOwner[p] !== w.ownerOf[p]) {
      w.ownerOf[p] = state.provinceOwner[p]!;
      w.ownerSince[p] = year;
    }
  }
  for (let i = w.band.length; i < state.peopleCulture.length; i++) {
    w.band.push(bandAt(state.peopleCulture[i]!));
  }
}

function condition(
  code: ConditionCode,
  province: number,
  realm: number,
  people: number,
  value: number,
): Cause {
  return { kind: "condition", code, province, realm, people, value: Math.round(value) };
}

/**
 * Every 10 years, each living people's traits drift (`driftStep`) toward a mean of its nature, the
 * culture it began with (weight 0.6), and what it lives through: for seafaring the coastal share of
 * its provinces, for mercantile the trade through them over `tradeRoutes x routeMin`, for martial
 * the wars its realms fought in the last 50 years over 5. So no two peoples end up alike.
 * A trait that moves into another band toward its target gets a `culture-shifted` event, notable
 * for a founding people; one the noise alone carries away from its target changes band silently.
 */
function drift(ctx: SimContext, w: Work, rng: Prng, year: number): void {
  const { state, society } = ctx;
  const h = society.history;
  const pm = ctx.world.provinces.provinces;
  const N = society.peoples.length;
  const count = new Int32Array(N);
  const coastal = new Int32Array(N);
  const largest = new Int32Array(N).fill(-1);
  for (let p = 0; p < state.provincePeople.length; p++) {
    const people = state.provincePeople[p]!;
    if (people < 0) continue;
    count[people] = count[people]! + 1;
    if (pm[p]!.coastal) coastal[people] = coastal[people]! + 1;
    const best = largest[people]!;
    if (best < 0 || state.provincePopulation[p]! > state.provincePopulation[best]!)
      largest[people] = p;
  }
  // Trade: each open route's volume counts once for every people along it.
  const k = Math.floor(year / TRADE_INTERVAL);
  const trade = new Float64Array(N);
  let total = 0;
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k] ?? 0;
    if (!(v > 0)) continue;
    total += v;
    const along = new Set<number>();
    for (const p of r.provinces)
      if (state.provincePeople[p]! >= 0) along.add(state.provincePeople[p]!);
    for (const people of along) trade[people] = trade[people]! + v;
  }
  const wars = new Int32Array(N);
  for (const war of h.wars) {
    if (war.ended >= 0 && war.ended < year - CULTURE.martialYears) continue;
    const sides = new Set([h.realms[war.attacker]!.people, h.realms[war.defender]!.people]);
    for (const people of sides) wars[people] = wars[people]! + 1;
  }
  const min = routeMin(ctx.world, ctx.state.provincePopulation);

  for (let people = 0; people < N; people++) {
    if (state.peopleAlive[people] !== 1 || count[people] === 0) continue;
    const lives: Record<CultureTrait, number> = {
      seafaring: coastal[people]! / count[people]!,
      martial: Math.min(1, wars[people]! / CULTURE.martialWars),
      mercantile: Math.min(1, trade[people]! / (CULTURE.tradeRoutes * min)),
    };
    const { culture: nature } = society.peoples[people]!;
    CULTURE_TRAITS.forEach((trait, t) => {
      const i = people * CULTURE_TRAITS.length + t;
      const target = lives[trait] + CULTURE.nature * (nature[trait] - lives[trait]);
      const value = driftStep(state.peopleCulture[i]!, target, rng);
      state.peopleCulture[i] = value;
      const band = bandAfter(value, w.band[i]!);
      if (band === w.band[i]) return;
      const toward = band > w.band[i]! ? lives[trait] > value : lives[trait] < value;
      w.band[i] = band;
      if (!toward) return;
      const p = largest[people]!;
      const cause =
        trait === "seafaring"
          ? condition("coast", p, -1, people, 100 * lives.seafaring)
          : trait === "martial"
            ? condition("wars-fought", p, -1, people, wars[people]!)
            : condition(
                "trade-route",
                p,
                -1,
                people,
                total > 0 ? (100 * trade[people]!) / total : 0,
              );
      ctx.log.add({
        year,
        type: "culture-shifted",
        province: p,
        cell: pm[p]!.seat,
        realms: [],
        peoples: [people],
        settlements: [],
        wars: [],
        provinces: [],
        causes: [cause],
        effects: [{ kind: "culture", people, trait, value }],
        notable: society.peoples[people]!.parent < 0,
        subjects: [],
        actor: -1,
      });
    });
  }
}

/** True when province `p` shares a land border with a province of `people`. */
function bordersPeople(ctx: SimContext, p: number, people: number): boolean {
  const pm = ctx.world.provinces;
  for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
    if (ctx.state.provincePeople[pm.adjacency[i]!] === people) return true;
  }
  return false;
}

/** The travel cost from the origin of `people` to every province (`travelCost`), kept per origin. */
function reachOf(ctx: SimContext, w: Work, people: number): Float64Array {
  const origin = ctx.society.peoples[people]!.originProvince;
  let dist = w.reach.get(origin);
  if (dist === undefined) {
    w.graph ??= provinceGraph(ctx.world);
    dist = travelCost(w.graph, origin, ctx.world.provinces.provinces.length);
    w.reach.set(origin, dist);
  }
  return dist;
}

/**
 * Each year, a province whose people is not its realm's assimilates to the realm's people with
 * chance `assimilation x (1 + [same faith])`. It needs the realm to have held it, and its people
 * to have lived there, 50 years; the realm's people to hold most of the realm's provinces (and
 * live on); and the province to share a land border with a province of that people and lie within
 * `SPLIT_KM` of its origin, so a people never takes in a province that would split away from it
 * again (`splits.ts`, cut off or far); and the land must feed that people at least as well as its
 * own (`effectiveCapacity`). A people left with no
 * province ends, in that event, which is then notable.
 */
function assimilate(ctx: SimContext, w: Work, rng: Prng, year: number): void {
  const { state, society } = ctx;
  const h = society.history;
  const pm = ctx.world.provinces.provinces;
  const R = state.realmAlive.length;
  const held = new Int32Array(R);
  const own = new Int32Array(R);
  const left = new Int32Array(society.peoples.length);
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const people = state.provincePeople[p]!;
    if (people >= 0) left[people] = left[people]! + 1;
    const owner = state.provinceOwner[p]!;
    if (owner < 0) continue;
    held[owner] = held[owner]! + 1;
    if (people === h.realms[owner]!.people) own[owner] = own[owner]! + 1;
  }
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const from = state.provincePeople[p]!;
    const owner = state.provinceOwner[p]!;
    if (from < 0 || owner < 0 || state.realmAlive[owner] !== 1) continue;
    const to = h.realms[owner]!.people;
    if (from === to || state.peopleAlive[to] !== 1) continue;
    const years = year - Math.max(w.ownerSince[p]!, w.peopleSince[p]!);
    if (years < CULTURE.heldYears || 2 * own[owner]! <= held[owner]!) continue;
    // The draw first: the checks after it are dearer and seldom needed.
    const faith = state.provinceReligion[p] === state.realmReligion[owner] ? 2 : 1;
    if (!rng.chance(CULTURE.assimilation * faith)) continue;
    if (!bordersPeople(ctx, p, to)) continue;
    // The land must feed the new people at least as well, so a province is never overfed by it.
    if (effectiveCapacity(p, to, ctx) < effectiveCapacity(p, from, ctx)) continue;
    if (!(reachOf(ctx, w, to)[p]! <= SPLIT_KM[ctx.world.settings.size])) continue;

    state.provincePeople[p] = to;
    w.peopleOf[p] = to;
    w.peopleSince[p] = year;
    own[owner] = own[owner]! + 1;
    left[from] = left[from]! - 1;
    left[to] = left[to]! + 1;
    const effects: Effect[] = [{ kind: "people", province: p, people: to }];
    const ends = left[from] === 0;
    if (ends) {
      effects.push({ kind: "people-alive", people: from, alive: false });
      state.peopleAlive[from] = 0;
      society.peoples[from]!.ended = year;
    }
    ctx.log.add({
      year,
      type: "province-assimilated",
      province: p,
      cell: pm[p]!.seat,
      realms: [owner],
      peoples: [from, to],
      settlements: [],
      wars: [],
      provinces: [],
      causes: [condition("long-rule", p, owner, from, years)],
      effects,
      notable: ends,
      subjects: [],
      actor: -1,
    });
  }
}

/**
 * Each year, a living settlement whose name is not in the language of the people living in its
 * province, after they have lived there 100 years, takes a new name with chance `renaming`: a
 * calque, coined in their language from the concepts of its name, so the gloss is kept. A calque
 * that could not keep every concept, or whose text another name has, is withdrawn, and the
 * settlement tries again another year.
 */
function rename(ctx: SimContext, w: Work, rng: Prng, year: number): void {
  const { state, society, book } = ctx;
  const h = society.history;
  const mesh = ctx.world.geography.mesh;
  for (const s of h.settlements) {
    if (state.settlementAlive[s.id] !== 1) continue;
    const people = state.provincePeople[s.province]!;
    if (people < 0 || year - w.peopleSince[s.province]! < CULTURE.renameYears) continue;
    const language = society.peoples[people]!.languageId;
    const current = book.records[state.settlementName[s.id]!]!;
    if (current.languageId === language || !rng.chance(CULTURE.renaming)) continue;
    const concepts = current.concepts;
    const record = coinName(
      book,
      society.languages[language]!,
      "settlement",
      [concepts],
      year,
      people,
      rng,
      placeOf(mesh, s.cell),
    );
    // A calque keeps every concept, and shares its text with no other name (place names may
    // repeat far apart, but a renaming would only add to that).
    const shared = (book.used[foldName(record.text)]?.length ?? 0) > 1;
    if (shared || record.concepts.join(" ") !== concepts.join(" ")) {
      withdrawName(book, record);
      continue;
    }
    s.names.push({ year, nameId: record.id });
    state.settlementName[s.id] = record.id;
    const owner = state.provinceOwner[s.province]!;
    ctx.log.add({
      year,
      type: "settlement-renamed",
      province: s.province,
      cell: s.cell,
      realms: [],
      peoples: [people],
      settlements: [s.id],
      wars: [],
      provinces: [],
      causes: [condition("long-rule", s.province, -1, people, year - w.peopleSince[s.province]!)],
      effects: [{ kind: "settlement-name", settlement: s.id, name: record.id }],
      notable: owner >= 0 && state.realmCapital[owner] === s.id,
      subjects: [],
      actor: -1,
    });
  }
}

/**
 * The culture system, every year after all the others (it sees the year's changes of people and
 * owner), drawing from `history.culture`: drift every 10 years, then assimilation and renaming.
 */
export function createCultureSystem(): HistorySystem {
  return {
    name: "culture",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("culture");
      const w = workOf(ctx);
      track(ctx, w, year);
      if (year % CULTURE.every === 0) drift(ctx, w, rng, year);
      assimilate(ctx, w, rng, year);
      rename(ctx, w, rng, year);
    },
  };
}
