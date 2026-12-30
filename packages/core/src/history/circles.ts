/**
 * Who can know of whom. On a planet the lands that are joined by ground or by a strait are one
 * circle, and between two circles nothing passes until a ship has found the way (`voyages.ts`): not
 * at once, but one thing after the other (`AFTER_MEETING`). A flat map is one circle.
 */
import { kmApart } from "../geometry/place";
import type { World } from "../world/types";
import type { SimContext } from "./simulate";

/** What passes between two lands, and how many years after they first met it begins. */
export const AFTER_MEETING = {
  goods: 0,
  sickness: 0,
  knowledge: 20,
  settlers: 40,
  faith: 60,
  war: 60,
  marriage: 100,
} as const;

export type Passing = keyof typeof AFTER_MEETING;

/**
 * On a planet, how far people hear of a house to marry into, of masters or of a great city, km. A flat
 * map is hardly wider, so there it is heard of from end to end.
 */
const HEARD_KM = 4000;

const firstOf = new WeakMap<object, Int32Array>();

/**
 * Per province its circle in year 0, numbered by its lowest province: the lands that neighbours and
 * sea links (`MAX_SEA_LINK_KM`) join. All 0 on a flat map.
 */
export function firstCircles({
  geography,
  provinces,
}: Pick<World, "geography" | "provinces">): Int32Array {
  const known = firstOf.get(provinces);
  if (known !== undefined) return known;
  const count = provinces.adjacencyStart.length - 1;
  const circleOf = new Int32Array(count);
  firstOf.set(provinces, circleOf);
  if (geography.mesh.kind === "flat") return circleOf;
  circleOf.fill(-1);
  const ways = [
    [provinces.adjacencyStart, provinces.adjacency],
    [provinces.seaLinkStart, provinces.seaLinks],
  ] as const;
  let circles = 0;
  for (let first = 0; first < count; first++) {
    if (circleOf[first]! >= 0) continue;
    circleOf[first] = circles;
    const reached = [first];
    for (const p of reached) {
      for (const [start, to] of ways) {
        for (let i = start[p]!; i < start[p + 1]!; i++) {
          if (circleOf[to[i]!]! >= 0) continue;
          circleOf[to[i]!] = circles;
          reached.push(to[i]!);
        }
      }
    }
    circles++;
  }
  return circleOf;
}

/**
 * Whether `what` can pass between two provinces in `year` (-1 for one that nobody knows: then it can).
 * Always, on a flat map.
 */
export function haveMet(
  { state }: Pick<SimContext, "state">,
  a: number,
  b: number,
  what: Passing,
  year: number,
): boolean {
  const [x, y] = [state.circleOf[a], state.circleOf[b]];
  if (x === undefined || y === undefined || x === y) return true;
  const since = state.metSince[x]![y]!;
  return since >= 0 && year - since >= AFTER_MEETING[what];
}

/** Whether those of province `a` have heard of somebody in `b`: they have met, and it is not too far. */
export function haveHeard(
  ctx: Pick<SimContext, "state" | "world">,
  a: number,
  b: number,
  what: Passing,
  year: number,
): boolean {
  const { mesh } = ctx.world.geography;
  if (mesh.kind === "flat" || a < 0 || b < 0) return true;
  const { provinces } = ctx.world.provinces;
  return (
    haveMet(ctx, a, b, what, year) &&
    kmApart(mesh, provinces[a]!.seat, provinces[b]!.seat) <= HEARD_KM
  );
}

/** Whether `what` can pass between two realms, by their capitals. */
export function realmsMet(
  ctx: Pick<SimContext, "state" | "society">,
  a: number,
  b: number,
  what: Passing,
  year: number,
): boolean {
  const { settlements } = ctx.society.history;
  const seat = (r: number): number => settlements[ctx.state.realmCapital[r]!]?.province ?? -1;
  return haveMet(ctx, seat(a), seat(b), what, year);
}

/** The circles where somebody lives now, ascending. */
export function peopledCircles({ state }: Pick<SimContext, "state">): number[] {
  const lived = new Uint8Array(state.metSince.length);
  state.provincePeople.forEach((people, p) => {
    if (people >= 0) lived[state.circleOf[p]!] = 1;
  });
  return [...lived.keys()].filter((circle) => lived[circle] === 1);
}

/** Per circle, the lowest of those that know each other: the lands a sickness or a good can go through. */
export function knownLands({ state }: Pick<SimContext, "state">): Int32Array {
  return Int32Array.from(state.metSince, (since, circle) => {
    const first = since.findIndex((year) => year >= 0);
    return first < 0 ? circle : Math.min(first, circle);
  });
}

/** Settlers from `from` take the land of `to`, where nobody lived: it belongs to their circle now. */
export function joinCircle({ state }: Pick<SimContext, "state">, to: number, from: number): void {
  const [was, now] = [state.circleOf[to]!, state.circleOf[from]!];
  state.circleOf.forEach((circle, p) => {
    if (circle === was) state.circleOf[p] = now;
  });
}

/** From `year` on, all who know the land of `a` and all who know that of `b` know each other. */
export function meet(
  { state }: Pick<SimContext, "state">,
  a: number,
  b: number,
  year: number,
): void {
  const { circleOf, metSince } = state;
  const known = (circle: number): number[] =>
    metSince.flatMap((_, x) => (x === circle || metSince[circle]![x]! >= 0 ? [x] : []));
  const theirs = known(circleOf[b]!);
  for (const x of known(circleOf[a]!)) {
    for (const y of theirs) {
      if (x === y || metSince[x]![y]! >= 0) continue;
      metSince[x]![y] = year;
      metSince[y]![x] = year;
    }
  }
}
