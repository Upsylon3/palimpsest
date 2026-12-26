import type { Prng } from "../rng/prng";
import { plagueDeaths } from "./characters";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { TRADE_INTERVAL, routeMin } from "./trade";
import type { Cause, Epidemic } from "./types";

type Kind = Epidemic["kind"];

/** The epidemic knobs (docs/CALIBRATION.md). */
export const PLAGUE = {
  /** Yearly chance of a great epidemic, times the crowding and trade factors below. */
  greatChance: 0.003,
  /** The crowding factor is the largest city's people over this, capped at 1. */
  greatCity: 20_000,
  /** The trade factor is the open routes' volume over what makes this many routes (`routeMin`), capped at 1. */
  greatTrade: 160,
  /** No great epidemic breaks out within this many years of the last one's outbreak. */
  greatGap: 100,
  /** Yearly chance of a lesser epidemic. */
  lesserChance: 0.02,
  /** Yearly chance that a sick province infects each land neighbour. */
  adjacent: { great: 0.25, lesser: 0.15 },
  /** Yearly chance that it infects each province of a route through it, times the route's volume over the busiest's. */
  route: 0.15,
  /** Years a province stays sick, then years it is immune. */
  sickYears: { great: 2, lesser: 1 },
  immuneYears: { great: 40, lesser: 15 },
  /** The share of a sick province's people who die each year, drawn in the range... */
  mortality: { great: [0.15, 0.3], lesser: [0.02, 0.06] },
  /** ...times this where a city stands. */
  city: 1.3,
  /** Added to the death chance of a ruling family's member whose household is in a sick province. */
  characters: { great: 0.15, lesser: 0.02 },
} as const;

/** The emergence knobs a test may change (`createPlagueSystem`). */
export interface PlagueKnobs {
  greatChance: number;
  greatGap: number;
  lesserChance: number;
}

/** What spread works on: land borders (CSR) and the open routes, each with its weight in [0, 1]. */
export interface SpreadGraph {
  adjacencyStart: ArrayLike<number>;
  adjacency: ArrayLike<number>;
  routes: readonly { id: number; provinces: readonly number[]; weight: number }[];
}

/** A province newly infected, and the route it came along (-1 over land). */
export interface Infection {
  province: number;
  route: number;
}

/**
 * One year of spread from `sources` (sick last year, ascending): each sick province infects each
 * land neighbour with chance `adjacent[kind]`, then each other province of each route through it
 * with chance `route x weight`. A province is drawn for only while `open` and not yet infected this
 * year, so it is infected once, by the first draw that succeeds. Pure apart from `rng`.
 */
export function spread(
  g: SpreadGraph,
  sources: readonly number[],
  kind: Kind,
  open: (p: number) => boolean,
  rng: Prng,
): Infection[] {
  const through = new Map<number, number[]>();
  g.routes.forEach((r, i) => {
    for (const p of new Set(r.provinces)) {
      const list = through.get(p);
      if (list === undefined) through.set(p, [i]);
      else list.push(i);
    }
  });
  const out: Infection[] = [];
  const hit = new Set<number>();
  const tryInfect = (q: number, chance: number, route: number): void => {
    if (hit.has(q) || !open(q) || !rng.chance(chance)) return;
    hit.add(q);
    out.push({ province: q, route });
  };
  for (const p of sources) {
    for (let i = g.adjacencyStart[p]!; i < g.adjacencyStart[p + 1]!; i++) {
      tryInfect(g.adjacency[i]!, PLAGUE.adjacent[kind], -1);
    }
    for (const i of through.get(p) ?? []) {
      const r = g.routes[i]!;
      for (const q of r.provinces) if (q !== p) tryInfect(q, PLAGUE.route * r.weight, r.id);
    }
  }
  return out;
}

/** The working state of the plague system, per run. */
interface Work {
  /** Per province: the epidemic it is sick with (-1), its last sick year and last immune year. */
  epidemicOf: Int32Array;
  sickUntil: Int32Array;
  immuneUntil: Int32Array;
  /** Per province: the last year it was sick (-1 never), and the event that brought that sickness. */
  lastYear: Int32Array;
  lastEvent: Int32Array;
  /** Per epidemic: the provinces sick now, its `epidemic-began` event and each realm's `epidemic-reached`. */
  sick: Map<number, number[]>;
  began: number[];
  reached: Map<number, number>[];
}

const works = new WeakMap<SimState, Work>();

function workOf(ctx: SimContext): Work {
  let w = works.get(ctx.state);
  if (w === undefined) {
    const n = ctx.world.provinces.provinces.length;
    w = {
      epidemicOf: new Int32Array(n).fill(-1),
      sickUntil: new Int32Array(n).fill(-1),
      immuneUntil: new Int32Array(n).fill(-1),
      lastYear: new Int32Array(n).fill(-1),
      lastEvent: new Int32Array(n).fill(-1),
      sick: new Map(),
      began: [],
      reached: [],
    };
    works.set(ctx.state, w);
  }
  return w;
}

/**
 * Per province, the last year it was sick (-1 never) and the event that brought the sickness
 * there, for the systems that run after the plague; undefined when no plague system runs.
 */
export function plagueCrises(ctx: SimContext): { year: Int32Array; event: Int32Array } | undefined {
  const w = works.get(ctx.state);
  return w === undefined ? undefined : { year: w.lastYear, event: w.lastEvent };
}

/** The trade the plague sees in `year`: the open routes and their volume in the last interval worked out. */
function routesNow(
  ctx: SimContext,
  year: number,
): { graph: SpreadGraph; volumeOf: Float64Array; shareOf: Map<number, number> } {
  const h = ctx.society.history;
  const pm = ctx.world.provinces;
  // The plague runs before trade, which works out an interval in its first year.
  const k = Math.floor(year / TRADE_INTERVAL) - (year % TRADE_INTERVAL === 0 ? 1 : 0);
  const open: { id: number; provinces: readonly number[]; volume: number }[] = [];
  let max = 0;
  const volumeOf = new Float64Array(h.settlements.length);
  for (const r of h.routes) {
    if (ctx.state.routeActive[r.id] !== 1) continue;
    const v = k >= 0 ? (r.volume[k] ?? 0) : 0;
    if (!(v > 0)) continue;
    open.push({ id: r.id, provinces: r.provinces, volume: v });
    volumeOf[r.from] = volumeOf[r.from]! + v;
    volumeOf[r.to] = volumeOf[r.to]! + v;
    if (v > max) max = v;
  }
  const total = open.reduce((sum, r) => sum + r.volume, 0);
  return {
    graph: {
      adjacencyStart: pm.adjacencyStart,
      adjacency: pm.adjacency,
      routes: open.map((r) => ({ id: r.id, provinces: r.provinces, weight: r.volume / max })),
    },
    volumeOf,
    shareOf: new Map(open.map((r) => [r.id, (100 * r.volume) / total])),
  };
}

/** Whether a province can fall sick in `year`: it has people and is neither sick nor immune. */
function openIn(ctx: SimContext, w: Work, year: number): (p: number) => boolean {
  const { state } = ctx;
  return (p) =>
    state.provincePeople[p]! >= 0 &&
    state.provincePopulation[p]! > 0 &&
    w.epidemicOf[p]! < 0 &&
    w.immuneUntil[p]! < year;
}

function condition(
  ctx: SimContext,
  code: "trade-route" | "crowding",
  p: number,
  value: number,
): Cause {
  return {
    kind: "condition",
    code,
    province: p,
    realm: ctx.state.provinceOwner[p]!,
    people: ctx.state.provincePeople[p]!,
    value: Math.round(value),
  };
}

/**
 * Infects `p` with epidemic `e` from `year`. The first province of each realm gets an
 * `epidemic-reached` event, caused by the outbreak and, when it came by a route, by that route.
 */
function infect(
  ctx: SimContext,
  w: Work,
  e: Epidemic,
  p: number,
  year: number,
  via?: Infection & { share: number },
): void {
  const { state } = ctx;
  w.epidemicOf[p] = e.id;
  w.sickUntil[p] = year + PLAGUE.sickYears[e.kind] - 1;
  w.sick.get(e.id)!.push(p);
  e.provinces.push(p);
  e.infected.push(year);
  const owner = state.provinceOwner[p]!;
  let event = w.began[e.id]!;
  if (owner >= 0) {
    const reached = w.reached[e.id]!;
    const known = reached.get(owner);
    if (known !== undefined) event = known;
    else {
      const causes: Cause[] = [{ kind: "event", event: w.began[e.id]! }];
      if (via !== undefined && via.route >= 0)
        causes.push(condition(ctx, "trade-route", p, via.share));
      event = ctx.log.add({
        year,
        type: "epidemic-reached",
        province: p,
        cell: ctx.world.provinces.provinces[p]!.seat,
        realms: [owner],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: [],
        causes,
        effects: [],
        notable: e.kind === "great",
        subjects: [{ kind: "epidemic", id: e.id }],
        actor: -1,
      });
      reached.set(owner, event);
      e.realms.push(owner);
    }
  }
  w.lastEvent[p] = event;
}

/**
 * A new epidemic, if one breaks out this year: a great one with chance `greatChance x crowding x
 * trade` (none while another great one rages or within `greatGap` years of its outbreak), else a lesser one with chance `lesserChance`. It begins at a market at the end of an open
 * route, weighted by the volume of its routes (a lesser one, before any route, at a town or city
 * weighted by its people), whose province can fall sick.
 */
function outbreak(
  ctx: SimContext,
  w: Work,
  rng: Prng,
  year: number,
  volumeOf: Float64Array,
  knobs: PlagueKnobs,
): void {
  const { state } = ctx;
  const h = ctx.society.history;
  let largest = 0;
  let trade = 0;
  for (let s = 0; s < h.settlements.length; s++) {
    if (state.settlementAlive[s] !== 1) continue;
    largest = Math.max(largest, state.settlementPopulation[s] ?? 0);
    trade += volumeOf[s]!;
  }
  trade /= 2;
  const crowding = Math.min(1, largest / PLAGUE.greatCity);
  const reach = Math.min(1, trade / (PLAGUE.greatTrade * routeMin(ctx.state.provincePopulation)));
  // One great epidemic at a time, and none within `greatGap` years of the last one's outbreak.
  let raging = false;
  for (const e of h.epidemics) {
    if (e.kind === "great" && (e.ended < 0 || year - e.began < knobs.greatGap)) raging = true;
  }
  let kind: Kind | undefined;
  if (rng.chance(raging ? 0 : knobs.greatChance * crowding * reach)) kind = "great";
  else if (rng.chance(knobs.lesserChance)) kind = "lesser";
  if (kind === undefined) return;

  const open = openIn(ctx, w, year);
  const byTrade = trade > 0;
  const candidates: number[] = [];
  const weights: number[] = [];
  for (let s = 0; s < h.settlements.length; s++) {
    if (state.settlementAlive[s] !== 1 || !open(h.settlements[s]!.province)) continue;
    const weight = byTrade
      ? volumeOf[s]!
      : state.settlementRole[s]! >= 1
        ? (state.settlementPopulation[s] ?? 0)
        : 0;
    if (!(weight > 0)) continue;
    candidates.push(s);
    weights.push(weight);
  }
  if (candidates.length === 0) return;
  const origin = candidates[rng.weightedIndex(weights)]!;
  const s = h.settlements[origin]!;

  const e: Epidemic = {
    id: h.epidemics.length,
    kind,
    origin,
    began: year,
    ended: -1,
    deaths: 0,
    population: Math.round(state.provincePopulation.reduce((n, v) => n + v, 0)),
    realms: [],
    provinces: [],
    infected: [],
  };
  h.epidemics.push(e);
  state.epidemicActive.push(1);
  w.sick.set(e.id, []);
  w.reached.push(new Map());
  const causes: Cause[] = [
    condition(ctx, "crowding", s.province, state.settlementPopulation[origin] ?? 0),
  ];
  if (volumeOf[origin]! > 0)
    causes.push(
      condition(ctx, "trade-route", s.province, (100 * volumeOf[origin]!) / Math.max(1, trade)),
    );
  w.began.push(
    ctx.log.add({
      year,
      type: "epidemic-began",
      province: s.province,
      cell: s.cell,
      realms: [],
      peoples: [],
      settlements: [origin],
      wars: [],
      provinces: [],
      causes,
      effects: [{ kind: "epidemic-active", epidemic: e.id, active: true }],
      notable: kind === "great",
      subjects: [{ kind: "epidemic", id: e.id }],
      actor: -1,
    }),
  );
  infect(ctx, w, e, s.province, year);
}

/**
 * The plague system, every year after demography, drawing from `history.plague`. In order:
 * the epidemics spread from the provinces sick last year (`spread`); provinces whose sickness
 * ended last year recover and are immune; an epidemic with no sick province left ends
 * (`epidemic-ended`); a new one may break out (`outbreak`); then every sick province loses a
 * share of its people (its settlements follow, as the settlements system shares the province's
 * people out), and the ruling families living there may die (`plagueDeaths`).
 */
export function createPlagueSystem(opts: Partial<PlagueKnobs> = {}): HistorySystem {
  const knobs: PlagueKnobs = {
    greatChance: opts.greatChance ?? PLAGUE.greatChance,
    greatGap: opts.greatGap ?? PLAGUE.greatGap,
    lesserChance: opts.lesserChance ?? PLAGUE.lesserChance,
  };
  return {
    name: "plague",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("plague");
      const w = workOf(ctx);
      const { state } = ctx;
      const h = ctx.society.history;
      const { graph, volumeOf, shareOf } = routesNow(ctx, year);

      for (const [id, sick] of w.sick) {
        const e = h.epidemics[id]!;
        const sources = [...sick].sort((a, b) => a - b);
        const still: number[] = [];
        for (const p of sick) {
          if (w.sickUntil[p]! >= year) {
            still.push(p);
            continue;
          }
          w.epidemicOf[p] = -1;
          w.immuneUntil[p] = w.sickUntil[p]! + PLAGUE.immuneYears[e.kind];
        }
        w.sick.set(id, still);
        for (const inf of spread(graph, sources, e.kind, openIn(ctx, w, year), rng)) {
          infect(ctx, w, e, inf.province, year, { ...inf, share: shareOf.get(inf.route) ?? 0 });
        }
        if (w.sick.get(id)!.length > 0) continue;
        e.ended = year;
        state.epidemicActive[id] = 0;
        w.sick.delete(id);
        ctx.log.add({
          year,
          type: "epidemic-ended",
          province: -1,
          cell: -1,
          realms: [],
          peoples: [],
          settlements: [e.origin],
          wars: [],
          provinces: [],
          causes: [{ kind: "event", event: w.began[id]! }],
          effects: [{ kind: "epidemic-active", epidemic: id, active: false }],
          notable: e.kind === "great",
          subjects: [{ kind: "epidemic", id }],
          actor: -1,
        });
      }

      outbreak(ctx, w, rng, year, volumeOf, knobs);
      if (w.sick.size === 0) return;

      const cities = new Uint8Array(state.provincePeople.length);
      for (const s of h.settlements) {
        if (state.settlementAlive[s.id] === 1 && state.settlementRole[s.id] === 2)
          cities[s.province] = 1;
      }
      const risk = new Float64Array(state.provincePeople.length);
      for (const [id, sick] of w.sick) {
        const e = h.epidemics[id]!;
        const [lo, hi] = PLAGUE.mortality[e.kind];
        for (const p of sick) {
          const share = Math.min(1, rng.range(lo, hi) * (cities[p] === 1 ? PLAGUE.city : 1));
          const pop = state.provincePopulation[p]!;
          state.provincePopulation[p] = pop - pop * share;
          e.deaths += Math.round(pop * share);
          w.lastYear[p] = year;
          risk[p] = PLAGUE.characters[e.kind];
        }
      }
      const why = (p: number): Cause => ({ kind: "event", event: w.began[w.epidemicOf[p]!]! });
      plagueDeaths(ctx, year, risk, rng, why);
    },
  };
}
