import { kmApart } from "../geometry/place";
import type { Prng } from "../rng/prng";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { LIFE } from "../peoples/ways";
import { actorOf } from "./characters";
import { haveMet } from "./circles";
import { GOOD, GOODS } from "./goods";
import { habitsOf } from "./habits";
import { knows } from "./innovations";
import { eventsThisYear } from "./log";
import { placesStruck, seaBeside } from "./places";
import { DRAW, livingSettlements, settlementsNear, type SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext } from "./simulate";
import {
  WALL_KINDS,
  type Cause,
  type Effect,
  type EventType,
  type HistoryEvent,
  type QuarterKind,
  type WallKind,
} from "./types";

/** What towns are given, build and take in. `after` is the years from what happened to its quarter. */
export const TOWN_RULES = {
  /** The people a place needs for its first quarter, for its second and so on. */
  quarters: [300, 1_500, 4_000, 9_000, 20_000, 45_000, 90_000],
  /** The most quarters of one kind in a place. */
  most: { court: 1, harbour: 1, crossing: 1, craft: 2, newcomers: 3 },
  /** A realm moved its seat there. */
  court: { chance: 0.6, after: [3, 20] },
  /** A route opened: a harbour for the sea, the far bank for the land, a street for what it carries. */
  harbour: { chance: 0.6, after: [5, 30] },
  crossing: { chance: 0.6, after: [5, 40] },
  craft: { chance: 0.35, after: [5, 30] },
  /** A town took up a craft. */
  workshops: { chance: 0.7, after: [5, 25] },
  /** People of a place that lost so much of its houses go to another within `reach` km. */
  refugees: { chance: 0.4, after: [1, 5], lost: 0.3, people: 150, reach: 120 },
  /** The last people of an abandoned place go to the nearest one. */
  leavers: { chance: 0.7, after: [0, 1] },
  /** Settlers of the people that took the land. */
  settlers: { chance: 0.3, after: [5, 25] },
  /**
   * The yearly chance that a ruler grants the market of a province on an open route to one of its
   * towns: to the oldest, and to each younger one, which is to grow by it. A province has one market.
   */
  market: { oldest: 0.012, younger: 0.018 },
  walls: {
    /** For so many years people remember a battle, a siege or a raid in their province or the next. */
    fear: 40,
    /** The people a place needs to wall itself in at all, in stone, and with bastions. */
    people: 900,
    stone: 3_000,
    bastion: 8_000,
    /** The yearly chance of walls, or better ones, in fear; in peace, for a city. */
    raise: 0.015,
    peace: 0.004,
    city: 10_000,
    /** A ring is too narrow once a place has so many times the people it had when it was built. */
    wider: 2.4,
  },
} as const;

/** The kinds of events that may lead a town to something, some years later. */
const WATCHED: ReadonlySet<EventType> = new Set([
  "realm-founded",
  "capital-moved",
  "province-conquered",
  "settlement-abandoned",
  "settlement-sacked",
  "fire",
  "flood",
  "earthquake",
  "eruption",
  "route-opened",
  "craft-begun",
  "battle",
  "siege",
  "landmark-built",
  "raid",
]);

/** A quarter on its way, unless the place falls or stays too small. */
interface Prospect {
  settlement: number;
  kind: QuarterKind;
  /** See the effect `quarter`. */
  of: number;
  /** Who settles there when it is not the town's own people, else -1. */
  people: number;
  cause: number;
}

/**
 * The towns system, every year after the landmarks: what towns are given, build and take in. A
 * ruler grants a town on a trade route the market of its province. A place near a war walls itself
 * in, better and wider as it grows. A new quarter comes of something that happened there a few
 * years before: a realm took its seat there, a route opened, it took up a craft, people near by lost
 * their homes, the land was conquered. Every event cites the one it came of. Markets and quarters draw people from
 * the rest of the province (`DRAW`), so that a younger town can outgrow the oldest.
 */
export function createTownsSystem(index: SettlementIndex): HistorySystem {
  const R = TOWN_RULES;
  /** The quarters on their way, by the year they are due. */
  const coming = new Map<number, Prospect[]>();
  /** Per settlement, its quarters. */
  const quarters: { kind: QuarterKind; of: number }[][] = [];
  /** Per province, the town that holds its market, -1 for none. */
  let market: Int32Array | undefined;
  /** Per province, the last battle, siege or raid in it or in the next, -1 for none. */
  let fright: Int32Array | undefined;
  /** Per route, the event of its opening. */
  const opening: number[] = [];

  const plan = (
    rng: Prng,
    year: number,
    rule: { readonly chance: number; readonly after: readonly [number, number] },
    prospect: Prospect,
  ): void => {
    if (!rng.chance(rule.chance)) return;
    const due = year + rng.int(rule.after[0], rule.after[1]);
    const list = coming.get(due);
    if (list === undefined) coming.set(due, [prospect]);
    else list.push(prospect);
  };

  /** The largest living place of `province` for which `there` holds, -1 for none. */
  const largest = (
    ctx: SimContext,
    province: number,
    there: (s: number) => boolean = () => true,
  ): number => {
    const people = ctx.state.settlementPopulation;
    let best = -1;
    for (const s of livingSettlements(ctx, index, province)) {
      if (there(s) && (best < 0 || people[s]! > people[best]!)) best = s;
    }
    return best;
  };

  /** A living place they know within `reach` km of `from`, the likelier the nearer and larger it is; -1 for none. */
  const refuge = (
    ctx: SimContext,
    rng: Prng,
    year: number,
    from: number,
    reach: number,
    struck: readonly number[],
  ): number => {
    const { mesh } = ctx.world.geography;
    const { settlements } = ctx.society.history;
    const { settlementAlive, settlementPopulation } = ctx.state;
    const { cell: at, province: home } = settlements[from]!;
    const ids: number[] = [];
    const weights: number[] = [];
    for (const id of settlementsNear(ctx, index, at)) {
      if (id === from || settlementAlive[id] !== 1 || struck.includes(id)) continue;
      const people = settlementPopulation[id]!;
      if (people < R.quarters[0]) continue;
      if (!haveMet(ctx, home, settlements[id]!.province, "settlers", year)) continue;
      const km = kmApart(mesh, settlements[id]!.cell, at);
      if (km >= reach) continue;
      ids.push(id);
      weights.push((1 - km / reach) * Math.sqrt(people));
    }
    return ids.length === 0 ? -1 : ids[rng.weightedIndex(weights)]!;
  };

  /** What a route that opened may bring to its two ends. */
  const trade = (ctx: SimContext, rng: Prng, year: number, e: HistoryEvent): void => {
    const { settlements, routes } = ctx.society.history;
    const { discharge } = ctx.world.geography.hydrology;
    const route = routes[e.subjects[0]!.id]!;
    opening[route.id] = e.id;
    for (const [end, other] of [
      [route.from, route.to],
      [route.to, route.from],
    ] as const) {
      const { province } = settlements[end]!;
      const by = { people: -1, cause: e.id };
      if (route.mode === "sea") {
        // A market inland trades through the port of its province.
        const onSea = (s: number): boolean => seaBeside(ctx, settlements[s]!.cell) >= 0;
        const port = onSea(end) ? end : largest(ctx, province, onSea);
        if (port >= 0)
          plan(rng, year, R.harbour, { settlement: port, kind: "harbour", of: other, ...by });
      } else if (discharge[settlements[end]!.cell]! >= RIVER_MIN_DISCHARGE)
        plan(rng, year, R.crossing, { settlement: end, kind: "crossing", of: other, ...by });
      const surplus = e.causes[0]!;
      if (surplus.kind === "condition" && surplus.province === province) {
        const good = GOODS.indexOf(route.cargo[0]!.goods[0]!);
        plan(rng, year, R.craft, { settlement: end, kind: "craft", of: good, ...by });
      }
    }
  };

  /** Notes what an event of this year may lead to. */
  const watch = (ctx: SimContext, rng: Prng, year: number, e: HistoryEvent): void => {
    const { state } = ctx;
    const { realms, landmarks } = ctx.society.history;
    for (const f of e.effects) {
      if (f.kind === "capital" && f.settlement >= 0) {
        const { settlement, realm } = f;
        plan(rng, year, R.court, { settlement, kind: "court", of: realm, people: -1, cause: e.id });
      } else if (
        f.kind === "damage" &&
        f.share >= R.refugees.lost &&
        f.before >= R.refugees.people
      ) {
        const settlement = refuge(ctx, rng, year, f.settlement, R.refugees.reach, placesStruck(e));
        if (settlement < 0) continue;
        const of = f.settlement;
        plan(rng, year, R.refugees, { settlement, kind: "newcomers", of, people: -1, cause: e.id });
      }
    }
    if (e.type === "route-opened") trade(ctx, rng, year, e);
    else if (e.type === "craft-begun") {
      const f = e.effects[0]!;
      const of = f.kind === "craft" ? GOOD[ctx.society.history.crafts[f.craft]!.good] : -1;
      const settlement = e.settlements[0]!;
      plan(rng, year, R.workshops, { settlement, kind: "craft", of, people: -1, cause: e.id });
    } else if (e.type === "province-conquered") {
      const { people } = realms[e.realms[0]!]!;
      const settlement = largest(ctx, e.province);
      if (people !== state.provincePeople[e.province] && settlement >= 0)
        plan(rng, year, R.settlers, { settlement, kind: "newcomers", of: -1, people, cause: e.id });
    } else if (e.type === "settlement-abandoned") {
      const of = e.settlements[0]!;
      const settlement = refuge(ctx, rng, year, of, R.refugees.reach, []);
      if (settlement >= 0)
        plan(rng, year, R.leavers, { settlement, kind: "newcomers", of, people: -1, cause: e.id });
    } else if (e.type === "battle" || e.type === "siege" || e.type === "raid") {
      const pm = ctx.world.provinces;
      fright![e.province] = e.id;
      for (let i = pm.adjacencyStart[e.province]!; i < pm.adjacencyStart[e.province + 1]!; i++)
        fright![pm.adjacency[i]!] = e.id;
    } else if (e.type === "landmark-built") {
      // The great walls of a city are the widest and best it has.
      const l = landmarks[e.subjects[0]!.id]!;
      const w = l.kind === "walls" ? index.walls[l.settlement] : undefined;
      if (w === undefined) return;
      w.kind = w.kind === "bastion" ? "bastion" : "stone";
      w.ring++;
      w.people = state.settlementPopulation[l.settlement]!;
    }
  };

  /** Logs what a town was given or built. */
  const tell = (
    ctx: SimContext,
    year: number,
    type: EventType,
    settlement: number,
    cause: Cause,
    effect: Effect,
    more: Partial<Pick<HistoryEvent, "realms" | "peoples" | "settlements" | "actor">> = {},
  ): number => {
    const { province, cell } = ctx.society.history.settlements[settlement]!;
    const { actor } = more;
    return ctx.log.add({
      year,
      type,
      province,
      cell,
      realms: more.realms ?? [],
      peoples: more.peoples ?? [],
      settlements: more.settlements ?? [settlement],
      wars: [],
      provinces: [province],
      causes: [cause],
      effects: [effect],
      notable: false,
      ...(actor === undefined ? {} : { actor, subjects: [{ kind: "character", id: actor }] }),
    });
  };

  /** Founds a quarter that is due, when the place still stands and has room and reason for it. */
  const settle = (ctx: SimContext, year: number, p: Prospect): void => {
    const { state } = ctx;
    const { settlement, kind, of, people } = p;
    if (state.settlementAlive[settlement] !== 1) return;
    const mine = (quarters[settlement] ??= []);
    const like = mine.filter((q) => q.kind === kind);
    const room = R.quarters.filter((n) => n <= state.settlementPopulation[settlement]!).length;
    if (mine.length >= room || like.length >= R.most[kind]) return;
    if (kind === "craft" && like.some((q) => q.of === of)) return;
    // The seat may have moved on by now, or the realm fallen with it.
    if (kind === "court" && (state.realmAlive[of] !== 1 || state.realmCapital[of] !== settlement))
      return;
    // The place at the other end of the road, or the one they left, unless it fell long ago.
    const other = kind !== "court" && kind !== "craft" && of >= 0 ? of : -1;
    if (other >= 0) {
      const { abandoned } = ctx.society.history.settlements[other]!;
      if (abandoned >= 0 && abandoned < year) return;
    }
    mine.push({ kind, of });
    index.due[settlement] = index.due[settlement]! * DRAW[kind];
    tell(
      ctx,
      year,
      "quarter-founded",
      settlement,
      { kind: "event", event: p.cause },
      { kind: "quarter", settlement, quarter: kind, of },
      {
        realms: kind === "court" ? [of] : [],
        peoples: people >= 0 ? [people] : [],
        settlements: other >= 0 ? [settlement, other] : [settlement],
      },
    );
  };

  /** Lets places build walls, better ones or a wider ring. */
  const wallIn = (ctx: SimContext, rng: Prng, year: number): void => {
    const { state } = ctx;
    const { settlements } = ctx.society.history;
    const W = R.walls;
    const keen = habitsOf(ctx).walls;
    for (let s = 0; s < settlements.length; s++) {
      const people = state.settlementPopulation[s]!;
      // Where walls are the custom, smaller towns have them, and better ones.
      const size = people * keen;
      if (state.settlementAlive[s] !== 1 || size < W.people) continue;
      const { province } = settlements[s]!;
      const last = fright![province]!;
      const afraid = last >= 0 && year - ctx.log.events.year(last) <= W.fear;
      if (!afraid && size < W.city) continue;
      const w = index.walls[s]!;
      const owner = state.provinceOwner[province]!;
      const wall: WallKind =
        size >= W.bastion && knows(state, owner, "bastion")
          ? "bastion"
          : size >= W.stone || knows(state, owner, "stone-castle")
            ? "stone"
            : "palisade";
      const better = w.kind === null || WALL_KINDS.indexOf(wall) > WALL_KINDS.indexOf(w.kind);
      const wider = w.kind !== null && people >= W.wider * w.people;
      if (!better && !wider) continue;
      const { walls } = LIFE[ctx.society.peoples[settlements[s]!.people]!.culture.subsistence];
      if (!rng.chance((afraid ? W.raise : W.peace) * walls)) continue;
      // Better walls stand on the line of the old ones; a wider ring and bastions go round the town.
      const replaces = w.kind !== null && !wider && wall !== "bastion";
      if (!replaces) w.ring++;
      w.kind = better ? wall : w.kind;
      w.people = people;
      const cause: Cause = afraid
        ? { kind: "event", event: last }
        : {
            kind: "condition",
            code: wider ? "crowded-streets" : "growth",
            province,
            realm: -1,
            people: -1,
            value: Math.round(people),
          };
      const effect: Effect = {
        kind: "walls",
        settlement: s,
        wall: w.kind!,
        ring: w.ring,
        replaces,
      };
      tell(ctx, year, "walls-raised", s, cause, effect);
    }
  };

  /** Lets rulers grant the market of each province on an open route that has none. */
  const grant = (ctx: SimContext, rng: Prng, year: number): void => {
    const { state } = ctx;
    /** Per province, the first open route through it, -1 for none. */
    const route = new Int32Array(state.provinceOwner.length).fill(-1);
    for (const r of ctx.society.history.routes) {
      if (state.routeActive[r.id] !== 1) continue;
      for (const p of r.provinces) if (route[p]! < 0) route[p] = r.id;
    }
    for (let p = 0; p < route.length; p++) {
      if (route[p]! < 0) continue;
      if (market![p]! >= 0 && state.settlementAlive[market![p]!] === 1) continue;
      const owner = state.provinceOwner[p]!;
      const actor = owner >= 0 ? actorOf(state, owner) : -1;
      if (actor < 0) continue;
      const living = livingSettlements(ctx, index, p);
      const s = living.find(
        (id, i) =>
          state.settlementRole[id]! > 0 && rng.chance(i === 0 ? R.market.oldest : R.market.younger),
      );
      if (s === undefined) continue;
      market![p] = s;
      index.due[s] = index.due[s]! * (s === living[0] ? DRAW.market : DRAW.charter);
      const cause: Cause = { kind: "event", event: opening[route[p]!]! };
      const effect: Effect = { kind: "market", settlement: s };
      tell(ctx, year, "market-granted", s, cause, effect, { actor, realms: [owner] });
    }
  };

  return {
    name: "towns",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("towns");
      const P = ctx.state.provinceOwner.length;
      market ??= new Int32Array(P).fill(-1);
      fright ??= new Int32Array(P).fill(-1);
      for (const id of eventsThisYear(ctx.log, year, WATCHED))
        watch(ctx, rng, year, ctx.log.events.get(id)!);
      for (const p of coming.get(year) ?? []) settle(ctx, year, p);
      coming.delete(year);
      wallIn(ctx, rng, year);
      grant(ctx, rng, year);
    },
  };
}
