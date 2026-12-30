import type { World } from "../world/types";
import { journeysOf } from "./asks";
import { haveMet } from "./circles";
import { WEALTH, realmsAtWar } from "./economy";
import { FOODS, GOOD, GOODS, type Good } from "./goods";
import { pirateOf } from "./havens";
import { latestEvent } from "./log";
import { allocate, greatMarkets, networkOf, type Flow, type Network } from "./markets";
import { LEVY_SHARE } from "./realms";
import { mapsWorth } from "./scale";
import type { HistorySystem, SimContext } from "./simulate";
import { TEMPLE_RULES, isTemple } from "./temples";
import {
  explore,
  graphOf,
  lawsOf,
  MODE,
  pathScratch,
  tradeGraph,
  type PathScratch,
  type TradeLaws,
} from "./trade-graph";
import { treatiesInForce } from "./treaties";
import { shipReach } from "./voyages";
import { warSides, type Cause, type EventType, type Route } from "./types";

/** Trade is worked out every this many years; `Route.volume` has one entry per interval. */
export const TRADE_INTERVAL = 10;

/** When a way counts as a trade route (docs/CALIBRATION.md). */
export const ROUTE_RULES = {
  /** It opens once it carries what so many of the people of one map's worth eat, by share... */
  share: 0.00018,
  /** ...and at least so many units a year. */
  least: 300,
} as const;

/** The units a year that make a route in a world where so many people live, given by province. */
export function routeMin(
  world: Pick<World, "settings">,
  provincePopulation: ArrayLike<number>,
): number {
  let people = 0;
  for (let p = 0; p < provincePopulation.length; p++) people += provincePopulation[p]!;
  const maps = mapsWorth(world, provincePopulation.length);
  return Math.max(ROUTE_RULES.least, (ROUTE_RULES.share * people) / maps);
}

/** An open route closes below this share of what it took to open one then or takes now. */
export const CLOSE_SHARE = 0.5;
/** Merchants wait out a war of fewer years than this before they give up a road across its front. */
export const WAR_YEARS = 3;
/** Only routes among the this many largest by volume have notable events, per map's worth. */
export const NOTABLE_ROUTES = 20;

/** What a route is said to carry, and when that changes. */
export const CARGO_RULES = {
  /** It goes by what the route carried of late: the newest interval counts for this share of it. */
  newest: 0.25,
  /** A good counts from this share of that on, and so many of them at the most. */
  share: 0.05,
  most: 8,
  /** A route turns to another good once that is so many times what the first was... */
  turn: 1.3,
  /** ...and its cargo is told anew at most every so many years. */
  years: 50,
} as const;

/** The key of the route between markets `a` and `b`: there is one at a time. */
export function routeKey(a: number, b: number): string {
  return `${Math.min(a, b)}:${Math.max(a, b)}`;
}

/** What is said to be carried of `load` (units per `GOODS` index), the most first. */
function cargoOf(load: Float64Array): Good[] {
  let all = 0;
  for (const v of load) all += v;
  return GOODS.map((_, k) => k)
    .filter((k) => load[k]! > 0 && load[k]! >= CARGO_RULES.share * all)
    .sort((a, b) => load[b]! - load[a]! || a - b)
    .slice(0, CARGO_RULES.most)
    .map((k): Good => GOODS[k]!);
}

/**
 * Notes what an open route carries of late (`load`) when that has changed: a new first good once it
 * is 1.3 times what the old one is and among what goes this way now (`goods` of the flow), or two
 * goods more or fewer; every 50 years at most. Returns whether the route turned to another good.
 */
function reload(route: Route, load: Float64Array, flow: Float64Array, year: number): boolean {
  const last = route.cargo.at(-1)!;
  if (year - last.year < CARGO_RULES.years) return false;
  const goods = cargoOf(load);
  const was = last.goods[0]!;
  const now = goods[0]!;
  const turned =
    now !== was && flow[GOOD[now]]! > 0 && load[GOOD[now]]! >= CARGO_RULES.turn * load[GOOD[was]]!;
  const changed =
    goods.filter((g) => !last.goods.includes(g)).length +
    last.goods.filter((g) => !goods.includes(g)).length;
  if (!turned && changed < 2) return false;
  // Short of turning, the old first good stays first, if it is carried at all.
  if (!turned && now !== was) {
    if (!goods.includes(was)) return false;
    goods.unshift(...goods.splice(goods.indexOf(was), 1));
  }
  route.cargo.push({ year, goods });
  return turned;
}

/** The laws of trade (`lawsOf`) where merchants cross the open sea: on a planet only to lands they know. */
function lawsOfSea(ctx: SimContext, year: number): TradeLaws {
  const laws = lawsOf(ctx);
  if (ctx.world.geography.mesh.kind === "flat") return laws;
  const reach = new Map<number, number>();
  return {
    ...laws,
    met: (a, b) => haveMet(ctx, a, b, "goods", year),
    openSeaKm(realm) {
      let km = reach.get(realm);
      if (km === undefined) reach.set(realm, (km = shipReach(ctx, realm)));
      return km;
    },
  };
}

/** Which routes are open, by key, and which were among the largest at the last interval. */
export interface RouteBook {
  open: Map<string, number>;
  /** Per open route, what it took to open one then. */
  min: Map<number, number>;
  /** Per open route, what it carried of late, per `GOODS` index. */
  load: Map<number, Float64Array>;
  top: Set<number>;
}

/**
 * Records interval `year / TRADE_INTERVAL`'s `flows` (by route key) on the routes: each open route
 * takes its flow's volume and closes below `CLOSE_SHARE` of `min`, now or when it opened, unless its
 * merchants wait (`waits`); each flow of at least `min` with no open route opens one, between the
 * markets and along the provinces that `ends` gives. Returns the ids opened and closed and those that turned to another good, and refreshes
 * `book.top`, the `notable` largest. `slots` is the length of a new route's `volume`.
 */
export function settleRoutes(
  routes: Route[],
  book: RouteBook,
  flows: ReadonlyMap<string, Flow>,
  ends: (f: Flow) => { from: number; to: number; provinces: number[] },
  year: number,
  min: number,
  slots: number,
  waits: (route: Route) => boolean = () => false,
  notable = NOTABLE_ROUTES,
): { opened: number[]; closed: number[]; turned: number[] } {
  const k = Math.floor(year / TRADE_INTERVAL);
  const closed: number[] = [];
  const turned: number[] = [];
  for (const [key, id] of book.open) {
    const f = flows.get(key);
    const v = f?.volume ?? 0;
    const route = routes[id]!;
    route.volume[k] = v;
    if (v < CLOSE_SHARE * Math.min(min, book.min.get(id) ?? min) && !waits(route)) {
      route.closed = year;
      book.open.delete(key);
      closed.push(id);
    } else if (f !== undefined) {
      const load = book.load.get(id)!;
      const w = CARGO_RULES.newest;
      for (let g = 0; g < load.length; g++) load[g] = (1 - w) * load[g]! + w * f.goods[g]!;
      if (reload(route, load, f.goods, year)) turned.push(id);
    }
  }
  const opened: number[] = [];
  for (const [key, f] of flows) {
    if (book.open.has(key) || f.volume < min) continue;
    const id = routes.length;
    const volume = new Float32Array(slots);
    volume[k] = f.volume;
    routes.push({
      id,
      ...ends(f),
      mode: f.way.mode,
      cargo: [{ year, goods: cargoOf(f.goods) }],
      opened: year,
      closed: -1,
      volume,
    });
    book.open.set(key, id);
    book.min.set(id, min);
    book.load.set(id, f.goods.slice());
    opened.push(id);
  }
  const ranked = [...book.open.values()].sort(
    (a, b) => routes[b]!.volume[k]! - routes[a]!.volume[k]! || a - b,
  );
  const wasTop = book.top;
  book.top = new Set(ranked.slice(0, notable));
  for (const id of closed) if (wasTop.has(id)) book.top.add(id);
  return { opened, closed, turned };
}

/**
 * The market in the middle of the way from settlement `a` to `b`, the one with the most people,
 * when the two are great markets still but no longer neighbours; -1 when they are, or no way is left.
 */
function between(ctx: SimContext, net: Network, a: number, b: number): number {
  const at = (s: number): number => net.markets.findIndex((m) => m.settlement === s);
  const [i, j] = [at(a), at(b)];
  if (i < 0 || j < 0) return -1;
  const g = graphOf(
    net.markets.length,
    net.ways.map((w) => ({ from: w.from, to: w.to, km: w.cost, mode: MODE.land })),
    new Float32Array(net.markets.length),
  );
  const s = pathScratch(g);
  explore(g, Float64Array.from(g.km), i, Infinity, s, (p) => p !== j);
  let best = -1;
  for (let leg = s.prev[j]!; leg >= 0; leg = s.prev[g.from[leg]!]!) {
    const m = net.markets[g.from[leg]!]!.settlement;
    if (m === a) break;
    if (best < 0 || ctx.state.settlementPopulation[m]! > ctx.state.settlementPopulation[best]!)
      best = m;
  }
  return best;
}

/** The owners now of a route's two ends, each once, skipping unowned ones. */
function endRealms(ctx: SimContext, r: Route): number[] {
  const h = ctx.society.history;
  const owner = ctx.state.provinceOwner;
  const out: number[] = [];
  for (const s of [r.from, r.to]) {
    const o = owner[h.settlements[s]!.province]!;
    if (o >= 0 && !out.includes(o)) out.push(o);
  }
  return out;
}

/** A condition about market `settlement`'s province: its realm and people now, and `value`. */
function marketCondition(
  ctx: SimContext,
  code: "surplus" | "need" | "trade-fell" | "market-moved" | "by-way-of",
  settlement: number,
  value: number,
): Cause {
  const p = ctx.society.history.settlements[settlement]!.province;
  return {
    kind: "condition",
    code,
    province: p,
    realm: ctx.state.provinceOwner[p]!,
    people: ctx.state.provincePeople[p]!,
    value,
  };
}

const MARKET_LOST: ReadonlySet<EventType> = new Set([
  "settlement-abandoned",
  "settlement-declined",
]);
const WAR_DECLARED: ReadonlySet<EventType> = new Set(["war-declared"]);

/** The latest event in which the market of settlement `s` was lost, -1 for none. */
const lossOf = (ctx: SimContext, s: number): number =>
  latestEvent(ctx.log, MARKET_LOST, (e) => e.settlements.includes(s))?.id ?? -1;

/** The `war-declared` event of war `war`, -1 for none. */
export const declarationOf = (ctx: SimContext, war: number): number =>
  latestEvent(ctx.log, WAR_DECLARED, (e) => e.wars[0] === war)?.id ?? -1;

/** Where the way of a route first crosses the border of two realms at war, -1 for nowhere. */
const frontAcross = (r: Route, { owner, atWar }: TradeLaws): number =>
  r.provinces.findIndex((p, i) => {
    if (i === 0) return false;
    const [a, b] = [owner[r.provinces[i - 1]!]!, owner[p]!];
    return a >= 0 && b >= 0 && a !== b && atWar(a, b);
  });

/**
 * The trade system, every year after the wars. Each year an open route closes when one of its
 * markets fell (abandoned, or no longer a town), its path has crossed the border of two realms
 * at war for 3 years (`war-closed-route`), or a raiders' haven robs its ships (`piracy`,
 * `havens.ts`). Every 10 years the great markets trade (`greatMarkets`, `networkOf`, `allocate`):
 * goods go from market to market along the ways between them, and the ways that carry enough are
 * the routes (`settleRoutes`, `routeMin`), each a `route-opened` or `route-closed` event, or a
 * `route-turned` when it comes to carry mostly something else (notable for the 20 largest). Then
 * every realm earns 0.02 per person and 0.1 per unit of route volume through its provinces, and
 * spends 0.05 per levy in a year of war; its wealth never falls below 0. Draws nothing at random.
 */
export function createTradeSystem(): HistorySystem {
  const book: RouteBook = { open: new Map(), min: new Map(), load: new Map(), top: new Set() };
  let scratch: PathScratch | undefined;
  /** The great markets of the last interval. */
  let great: number[] = [];

  const close = (ctx: SimContext, id: number, key: string, year: number, causes: Cause[]): void => {
    const h = ctx.society.history;
    const r = h.routes[id]!;
    r.closed = year;
    book.open.delete(key);
    ctx.state.routeActive[id] = 0;
    logRoute(ctx, r, year, "route-closed", causes, book.top.has(id));
  };

  /** Why a route closed whose merchants went elsewhere, or had too little left to carry. */
  const whyClosed = (ctx: SimContext, net: Network, r: Route, k: number): Cause => {
    const { settlements } = ctx.society.history;
    for (const end of [r.from, r.to]) {
      if (great.includes(end)) continue;
      const now = net.marketOf[settlements[end]!.province]!;
      const market = net.markets[now]?.settlement ?? -1;
      if (market >= 0) return marketCondition(ctx, "market-moved", end, market);
    }
    const by = between(ctx, net, r.from, r.to);
    if (by >= 0) return marketCondition(ctx, "by-way-of", r.from, by);
    const peak = Math.max(...r.volume.subarray(0, k));
    const share = peak > 0 ? Math.round((100 * r.volume[k]!) / peak) : 0;
    return marketCondition(ctx, "trade-fell", r.from, share);
  };

  return {
    name: "trade",
    every: 1,
    step(ctx, year) {
      const { state } = ctx;
      const h = ctx.society.history;
      const g = tradeGraph(ctx.world);
      const laws = lawsOfSea(ctx, year);

      // Routes cut this year: a market gone, or a war across the path.
      for (const [key, id] of [...book.open]) {
        const r = h.routes[id]!;
        const gone = [r.from, r.to].find(
          (s) => state.settlementAlive[s] !== 1 || state.settlementRole[s]! < 1,
        );
        if (gone !== undefined) {
          const event = lossOf(ctx, gone);
          close(ctx, id, key, year, [
            event >= 0 ? { kind: "event", event } : marketCondition(ctx, "trade-fell", gone, 0),
          ]);
          continue;
        }
        const pirate = pirateOf(ctx, id);
        if (pirate >= 0) {
          const seat = h.settlements[state.realmCapital[pirate]!]!;
          close(ctx, id, key, year, [
            {
              kind: "condition",
              code: "piracy",
              province: seat.province,
              realm: pirate,
              people: h.realms[pirate]!.people,
              value: seat.id,
            },
          ]);
          continue;
        }
        const front = frontAcross(r, laws);
        if (front < 0) continue;
        const p = r.provinces[front]!;
        const [a, b] = [laws.owner[r.provinces[front - 1]!]!, laws.owner[p]!];
        const war = h.wars.find((w) => {
          if (state.warActive[w.id] !== 1) return false;
          const [x, y] = warSides(w);
          return (x.includes(a) && y.includes(b)) || (x.includes(b) && y.includes(a));
        })!;
        if (year - war.started < WAR_YEARS) continue;
        const declared = declarationOf(ctx, war.id);
        const causes: Cause[] = declared < 0 ? [] : [{ kind: "event", event: declared }];
        causes.push({
          kind: "condition",
          code: "war-closed-route",
          province: p,
          realm: b,
          people: state.provincePeople[p]!,
          value: war.id,
        });
        close(ctx, id, key, year, causes);
      }

      if (year % TRADE_INTERVAL === 0) {
        scratch ??= pathScratch(g);
        const settings = ctx.world.settings;
        const min = routeMin(ctx.world, state.provincePopulation);
        great = greatMarkets(ctx, great, year);
        const net = networkOf(
          ctx,
          g,
          laws,
          great,
          scratch,
          (a, b) => h.routes[book.open.get(routeKey(a, b)) ?? -1]?.mode,
          year,
        );
        const market = (i: number): number => net.markets[i]!.settlement;
        const flows = new Map(
          allocate(net).map((f) => [routeKey(market(f.way.from), market(f.way.to)), f]),
        );
        const slots = Math.floor(settings.historyYears / TRADE_INTERVAL) + 1;
        const { opened, closed, turned } = settleRoutes(
          h.routes,
          book,
          flows,
          (f) => ({
            from: market(f.way.from),
            to: market(f.way.to),
            provinces: net.pathOf(f.way),
          }),
          year,
          min,
          slots,
          (r) => frontAcross(r, laws) >= 0,
          Math.round(NOTABLE_ROUTES * mapsWorth(ctx.world, state.provinceOwner.length)),
        );
        const k = Math.floor(year / TRADE_INTERVAL);
        for (const id of closed) {
          const r = h.routes[id]!;
          state.routeActive[id] = 0;
          logRoute(ctx, r, year, "route-closed", [whyClosed(ctx, net, r, k)], book.top.has(id));
        }
        for (const [ids, type] of [
          [turned, "route-turned"],
          [opened, "route-opened"],
        ] as const) {
          for (const id of ids) {
            const r = h.routes[id]!;
            const f = flows.get(routeKey(r.from, r.to))!;
            // Whose of its first good went this way the most, and to whom.
            const good = GOODS.indexOf(r.cargo.at(-1)!.goods[0]!);
            if (type === "route-opened") state.routeActive.push(1);
            logRoute(
              ctx,
              r,
              year,
              type,
              [
                marketCondition(ctx, "surplus", market(f.supplier[good]!), good),
                marketCondition(
                  ctx,
                  "need",
                  market(f.consumer[good]!),
                  FOODS.includes(good) ? GOOD.grain : good,
                ),
              ],
              book.top.has(id),
            );
          }
        }
      }

      stepWealth(ctx, year, laws);
    },
  };
}

/** Logs what became of a route at its `from` market. */
function logRoute(
  ctx: SimContext,
  r: Route,
  year: number,
  type: "route-opened" | "route-closed" | "route-turned",
  causes: Cause[],
  notable: boolean,
): void {
  const s = ctx.society.history.settlements[r.from]!;
  ctx.log.add({
    year,
    type,
    province: s.province,
    cell: s.cell,
    realms: endRealms(ctx, r),
    peoples: [],
    settlements: [r.from, r.to],
    wars: [],
    provinces: r.provinces.slice(),
    causes,
    effects: [{ kind: "route-active", route: r.id, active: type !== "route-closed" }],
    notable,
    subjects: [{ kind: "route", id: r.id }],
  });
}

/**
 * What pilgrims bring the realm of a holy city that their faith asks them to visit: this share of
 * what the lands of the faith elsewhere pay their own realms. A temple state gets twice that.
 */
const JOURNEY_GIFTS = 0.02;

/** Per run, each realm's income in the last year of wealth (`stepWealth`). */
const incomes = new WeakMap<object, Float64Array>();

/** Realm `r`'s income in the last year of wealth, 0 before any (or for a realm with none). */
export function incomeOf(state: object, r: number): number {
  return incomes.get(state)?.[r] ?? 0;
}

/**
 * One year of realm wealth: each living realm earns 0.02 per person and 0.1 per unit of the
 * volume of each open route through its provinces (its income), and spends 0.05 per levy when at
 * war (as a leader or an ally). A vassal pays 0.1 of its income to its overlord, and a tribute's
 * payer its share to the receiver.
 */
function stepWealth(ctx: SimContext, year: number, laws: TradeLaws): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const R = state.realmAlive.length;
  const pop = new Float64Array(R);
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const o = state.provinceOwner[p]!;
    if (o >= 0) pop[o]! += state.provincePopulation[p]!;
  }
  const through = new Float64Array(R);
  const k = Math.floor(year / TRADE_INTERVAL);
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k]!;
    const seen = new Set<number>();
    for (const p of r.provinces) {
      const o = laws.owner[p]!;
      if (o >= 0 && !seen.has(o)) {
        seen.add(o);
        through[o]! += v;
      }
    }
  }
  const atWar = realmsAtWar(ctx);
  const income = new Float64Array(R);
  const net = new Float64Array(R);
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1) continue;
    income[r] = WEALTH.perPerson * pop[r]! + WEALTH.perVolume * through[r]!;
    net[r] = income[r]!;
    if (atWar[r] === 1) net[r]! -= WEALTH.perLevyAtWar * LEVY_SHARE * pop[r]!;
  }
  // Pilgrims bring a temple state a share of what every other land of its faith pays.
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1 || !isTemple(ctx, r)) continue;
    let faithful = 0;
    state.provinceReligion.forEach((f, p) => {
      if (f === state.realmReligion[r] && state.provinceOwner[p] !== r)
        faithful += state.provincePopulation[p]!;
    });
    const gifts = TEMPLE_RULES.pilgrims * WEALTH.perPerson * faithful;
    income[r]! += gifts;
    net[r]! += gifts;
  }
  // And whoever holds a holy city that the faithful have to visit gets something from each of them.
  for (const { city, provinces } of journeysOf(ctx, year)) {
    const r = state.provinceOwner[h.settlements[city]!.province]!;
    if (r < 0 || state.realmAlive[r] !== 1 || isTemple(ctx, r)) continue;
    let faithful = 0;
    for (const p of provinces)
      if (state.provinceOwner[p] !== r) faithful += state.provincePopulation[p]!;
    const gifts = JOURNEY_GIFTS * WEALTH.perPerson * faithful;
    income[r]! += gifts;
    net[r]! += gifts;
  }
  incomes.set(state, income);
  const pay = (from: number, to: number, share: number): void => {
    if (state.realmAlive[from] !== 1 || state.realmAlive[to] !== 1) return;
    const amount = share * income[from]!;
    net[from]! -= amount;
    net[to]! += amount;
  };
  for (let r = 0; r < R; r++) {
    const o = state.realmOverlord[r] ?? -1;
    if (o >= 0) pay(r, o, WEALTH.vassalDues);
  }
  for (const t of treatiesInForce(ctx, "tribute")) pay(t.parties[0], t.parties[1], t.tribute);
  for (let r = 0; r < R; r++) {
    if (state.realmAlive[r] !== 1) continue;
    state.realmWealth[r] = Math.max(0, state.realmWealth[r]! + net[r]!);
  }
}
