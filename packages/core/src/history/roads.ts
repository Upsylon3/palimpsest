import type { World } from "../world/types";
import { GOOD, GOODS, GOOD_DEFS, type Good } from "./goods";
import { latestEvent } from "./log";
import type { HistorySystem, SimContext } from "./simulate";
import { TRADE_INTERVAL } from "./trade";
import type { Cause, EventType, History, Road, Route } from "./types";

/** When the way of a good has a name (docs/CALIBRATION.md). */
export const ROAD_RULES = {
  /** Its good is one that goes so far (`GoodDef.reach`), or salt. */
  reach: 5000,
  /** It leads over so many routes and km at least. */
  legs: 3,
  km: 1500,
  /** Merchants have gone it for so many years. */
  rises: 30,
  /** A route counts for so much of its km by the place of the good in its cargo... */
  weight: [1, 0.6, 0.25],
  /** ...and for the whole way that makes so much of them at least. */
  least: 0.5,
  /** At most so much of it is part of another great road. */
  shared: 0.5,
  /** A road is still the same where it keeps so many of the markets it had... */
  stays: 0.5,
  /** ...it reaches out for more when that makes it so many times longer... */
  longer: 1.4,
  /** ...it finds another way when a route on it has been closed for so many years... */
  waits: 20,
  /** ...and it is over when nobody has gone it for so many. */
  patience: 50,
} as const;

/** Whether a road of the good can have a name: what goes to far lands, and salt. */
export const hasRoads = (good: Good): boolean =>
  GOOD_DEFS[good].reach >= ROAD_RULES.reach || good === "salt";

/** The length of a route from seat to seat of its provinces, km. */
export function routeKm(world: Pick<World, "geography" | "provinces">, r: Route): number {
  const { x, y } = world.geography.mesh;
  const { provinces } = world.provinces;
  let km = 0;
  for (let i = 1; i < r.provinces.length; i++) {
    const [a, b] = [provinces[r.provinces[i - 1]!]!.seat, provinces[r.provinces[i]!]!.seat];
    const [dx, dy] = [x[a]! - x[b]!, y[a]! - y[b]!];
    km += Math.sqrt(dx * dx + dy * dy);
  }
  return km;
}

/** The markets that a road leads over in `year`, and since when; its first course before it rose. */
export const roadCourse = (road: Road, year: number): Road["courses"][number] =>
  road.courses.filter((c) => c.year <= year).at(-1) ?? road.courses[0]!;

/** Whether merchants go a road in `year`. */
export const roadOpen = (road: Road, year: number): boolean =>
  road.begun <= year && (road.ended < 0 || road.ended > year);

/** The routes from stop to stop of a road, each as it was in `year` or last before. */
export function legsIn(
  h: Pick<History, "routes">,
  stops: readonly number[],
  year: number,
): Route[] {
  return stops.slice(1).flatMap((to, i) => {
    const from = stops[i]!;
    const all = h.routes.filter(
      (r) =>
        ((r.from === from && r.to === to) || (r.from === to && r.to === from)) && r.opened <= year,
    );
    return all.slice(-1);
  });
}

/** How long a course of a road is, km. */
export const courseKm = (world: World, { year, stops }: Road["courses"][number]): number =>
  legsIn(world.society.history, stops, year).reduce((km, leg) => km + routeKm(world, leg), 0);

/** Whether more of a road's legs lead over the sea than not. */
export function mostlyBySea(
  h: Pick<History, "routes">,
  stops: readonly number[],
  year: number,
): boolean {
  const legs = legsIn(h, stops, year);
  return 2 * legs.filter((r) => r.mode === "sea").length > legs.length;
}

/** The part of a road between two markets: the route there, its km and what its good counts for. */
interface Leg {
  route: number;
  a: number;
  b: number;
  km: number;
  weight: number;
}

interface Way {
  stops: number[];
  routes: number[];
  /** Its km times what the good counts for on them. */
  worth: number;
}

/** The way that is worth the most among the shortest ways over `legs`, if any makes a great road. */
export function bestWay(legs: readonly Leg[]): Way | undefined {
  const R = ROAD_RULES;
  const next = new Map<number, Leg[]>();
  for (const l of legs) {
    for (const s of [l.a, l.b]) {
      const list = next.get(s);
      if (list === undefined) next.set(s, [l]);
      else list.push(l);
    }
  }
  const markets = [...next.keys()].sort((a, b) => a - b);
  let best: Way | undefined;
  for (const from of markets) {
    const km = new Map([[from, 0]]);
    const by = new Map<number, { leg: Leg; from: number; worth: number; legs: number }>();
    const done = new Set<number>();
    for (;;) {
      let at = -1;
      for (const [s, d] of km) if (!done.has(s) && (at < 0 || d < km.get(at)!)) at = s;
      if (at < 0) break;
      done.add(at);
      for (const leg of next.get(at)!) {
        const to = leg.a === at ? leg.b : leg.a;
        const d = km.get(at)! + leg.km;
        if (done.has(to) || d >= (km.get(to) ?? Infinity)) continue;
        km.set(to, d);
        const before = by.get(at);
        const worth = (before?.worth ?? 0) + leg.km * leg.weight;
        by.set(to, { leg, from: at, worth, legs: (before?.legs ?? 0) + 1 });
      }
    }
    for (const [to, way] of by) {
      const long = km.get(to)!;
      if (to < from || way.legs < R.legs || long < R.km || way.worth < R.least * long) continue;
      if (best !== undefined && way.worth <= best.worth) continue;
      const stops = [to];
      const routes: number[] = [];
      for (let s = to; s !== from;) {
        const b = by.get(s)!;
        routes.unshift(b.leg.route);
        stops.unshift(b.from);
        s = b.from;
      }
      best = { stops, routes, worth: way.worth };
    }
  }
  return best;
}

/** The open route between two markets, if any. */
const between = (open: readonly Leg[], a: number, b: number): Leg | undefined =>
  open.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));

/**
 * The roads system, every 10 years after trade. Where a good that goes to far lands, or salt, has
 * gone from market to market for 30 years over three routes and 1 500 km or more, as the main thing
 * they carry, people give the way a name (`road-rose`). It moves when a route on it has been closed
 * for 20 years and the good finds another way through half of its markets, or when it comes to
 * reach much farther (`road-moved`), and falls silent when nobody has gone it for 50 years
 * (`road-fell`). Each good has one great road at a time. Draws nothing at random.
 */
export function createRoadsSystem(): HistorySystem {
  const R = ROAD_RULES;
  /** Per living road, the year in which it was last seen. */
  const seen = new Map<number, number>();
  /** Per good without one, the way that may become its road, and since when it has been there. */
  const coming = new Map<Good, { stops: number[]; since: number }>();
  /** Whether a way still is what another was: it keeps half of the markets. */
  const like = (a: readonly number[], b: readonly number[]): boolean =>
    a.filter((s) => b.includes(s)).length >= R.stays * Math.min(a.length, b.length);
  return {
    name: "roads",
    every: 1,
    step(ctx, year) {
      if (year % TRADE_INTERVAL !== 0) return;
      const { state, world } = ctx;
      const { roads, routes } = ctx.society.history;
      const open = routes.filter((r) => state.routeActive[r.id] === 1);
      const long = new Map(open.map((r) => [r.id, routeKm(world, r)]));
      const legsOf = (good: Good): Leg[] =>
        open.flatMap((r) => {
          const place = r.cargo.at(-1)!.goods.indexOf(good);
          if (place < 0) return [];
          const weight = R.weight[Math.min(place, R.weight.length - 1)]!;
          return [{ route: r.id, a: r.from, b: r.to, km: long.get(r.id)!, weight }];
        });
      const living = roads.filter((r) => r.ended < 0);

      for (const road of living) {
        const legs = legsOf(road.good);
        const { stops } = road.courses.at(-1)!;
        const now = stops.slice(1).map((s, i) => between(legs, stops[i]!, s));
        const holds = now.every((l) => l !== undefined);
        const way = bestWay(legs);
        const same = way !== undefined && like(way.stops, stops);
        const unseen = year - (seen.get(road.id) ?? year);
        if (holds) {
          seen.set(road.id, year);
          const worth = now.reduce((sum, l) => sum + l!.km * l!.weight, 0);
          if (!same || way.worth < R.longer * worth) continue;
        }
        if (same && (holds || unseen >= R.waits)) {
          seen.set(road.id, year);
          const from = fromSource(ctx, road.good, way.stops);
          if ([from.join(), [...from].reverse().join()].includes(stops.join())) continue;
          road.courses.push({ year, stops: from });
          const type: EventType = holds ? "route-opened" : "route-closed";
          const pairs = holds ? from : stops;
          tell(ctx, year, "road-moved", road, [whyOf(ctx, road, pairs, type)]);
        } else if (unseen >= R.patience) {
          road.ended = year;
          tell(ctx, year, "road-fell", road, [whyOf(ctx, road, stops, "route-closed")]);
        }
      }

      const taken = new Set(
        roads
          .filter((r) => r.ended < 0)
          .flatMap(({ courses }) => {
            const { stops } = courses.at(-1)!;
            return stops.slice(1).map((s, i) => pairOf(stops[i]!, s));
          }),
      );
      for (const good of GOODS) {
        if (!hasRoads(good) || roads.some((r) => r.ended < 0 && r.good === good)) continue;
        const way = bestWay(legsOf(good));
        const before = coming.get(good);
        if (way === undefined) {
          coming.delete(good);
          continue;
        }
        const since = before !== undefined && like(way.stops, before.stops) ? before.since : year;
        coming.set(good, { stops: way.stops, since });
        if (year - since < R.rises) continue;
        const pairs = way.stops.slice(1).map((s, i) => pairOf(way.stops[i]!, s));
        if (pairs.filter((p) => taken.has(p)).length > R.shared * pairs.length) continue;
        for (const p of pairs) taken.add(p);
        const road: Road = {
          id: roads.length,
          good,
          begun: year,
          ended: -1,
          courses: [{ year, stops: fromSource(ctx, good, way.stops) }],
        };
        roads.push(road);
        coming.delete(good);
        seen.set(road.id, year);
        tell(ctx, year, "road-rose", road, [whyOf(ctx, road, way.stops, "route-opened")]);
      }
    },
  };
}

const pairOf = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

/** The stops of a road from the end that lies nearer to where its good comes from. */
function fromSource(ctx: SimContext, good: Good, stops: number[]): number[] {
  const { crafts, sources, settlements } = ctx.society.history;
  const { x, y } = ctx.world.geography.mesh;
  const { provinces } = ctx.world.provinces;
  const origins = [
    ...sources
      .filter((s) => s.good === good && s.spent < 0)
      .flatMap((s) => s.provinces.map((p) => provinces[p]!.seat)),
    ...crafts
      .filter((c) => c.good === good && c.until < 0)
      .map((c) => settlements[c.settlement]!.cell),
  ];
  const away = (s: number): number => {
    const { cell } = settlements[s]!;
    return Math.min(
      ...origins.map((o) => {
        const [dx, dy] = [x[o]! - x[cell]!, y[o]! - y[cell]!];
        return Math.sqrt(dx * dx + dy * dy);
      }),
    );
  };
  return away(stops.at(-1)!) < away(stops[0]!) ? [...stops].reverse() : stops;
}

/** Why a road rose, moved or fell silent: the last route on its way to open or to close. */
function whyOf(ctx: SimContext, road: Road, stops: readonly number[], type: EventType): Cause {
  const pairs = new Set(stops.slice(1).map((s, i) => pairOf(stops[i]!, s)));
  const { routes, settlements } = ctx.society.history;
  const event = latestEvent(
    ctx.log,
    (e) =>
      e.type === type &&
      e.subjects.some((s) => {
        const r = s.kind === "route" ? routes[s.id] : undefined;
        return r !== undefined && pairs.has(pairOf(r.from, r.to));
      }),
  );
  if (event !== undefined) return { kind: "event", event: event.id };
  // Every route is still open, but merchants no longer take the good along.
  const { province } = settlements[stops[0]!]!;
  return {
    kind: "condition",
    code: "good-gone",
    province,
    realm: ctx.state.provinceOwner[province]!,
    people: -1,
    value: GOOD[road.good],
  };
}

function tell(
  ctx: SimContext,
  year: number,
  type: "road-rose" | "road-moved" | "road-fell",
  road: Road,
  causes: Cause[],
): void {
  const { stops } = road.courses.at(-1)!;
  const { settlements } = ctx.society.history;
  const { province, cell } = settlements[stops[0]!]!;
  ctx.log.add({
    year,
    type,
    province,
    cell,
    realms: [],
    peoples: [],
    settlements: [stops[0]!, stops.at(-1)!],
    wars: [],
    provinces: [],
    causes,
    effects: [{ kind: "road", road: road.id }],
    notable: type !== "road-moved",
    subjects: [{ kind: "road", id: road.id }],
  });
}
