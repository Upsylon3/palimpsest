import { applyEffects, stateAt, type Effect, type World, type YearState } from "@palimpsest/core";
import { ownerOf, sphereOf } from "../../state/year-state.js";
import { NEAR_TINTS } from "./palette.js";

/** The most entries a legend lists at first; no two of them share a tint. */
export const LEGEND_MAX = 8;

/** The fields a grouping reads, which a snapshot and a year's state both have. */
export type GroupState = Pick<
  YearState,
  "provinceOwner" | "realmAlive" | "realmOverlord" | "provinceReligion" | "provincePeople"
>;

/** A way of splitting the provinces into groups that each wear a tint. */
export interface Grouping {
  /** The group of province `p` in `s`, or -1 for none. */
  groupOf(s: GroupState, p: number): number;
  /** How many groups there are. */
  groups: number;
  /** The effect that changes one province's group. */
  effect: Effect["kind"];
  /** What the legend ranks the groups by: the land they hold, or the people on it. */
  by: "land" | "people";
}

/** Realms with their vassals, which wear their overlord's tint. */
const SPHERES = (world: World): Grouping => ({
  groupOf: (s, p) => {
    const owner = ownerOf(s, p);
    return owner < 0 ? -1 : sphereOf(s, owner);
  },
  groups: world.society.history.realms.length,
  effect: "owner",
  by: "land",
});

const FAITHS = (world: World): Grouping => ({
  groupOf: (s, p) => s.provinceReligion[p]!,
  groups: world.society.history.religions.length,
  effect: "province-religion",
  by: "people",
});

const PEOPLES = (world: World): Grouping => ({
  groupOf: (s, p) => s.provincePeople[p]!,
  groups: world.society.peoples.length,
  effect: "people",
  by: "people",
});

/** Years between two looks at which groups a legend would list. */
const LOOK = 2;
/** How much worse it is that two groups that touch share a tint than that a legend lists both at one look. */
const TOUCH = 1000;

/**
 * Per grouping, the pairs of groups that need different tints, as `a * groups + b` with a < b, and
 * how much they need them: those that ever touch, and those that a legend ever lists together.
 * Groups that touch come from every snapshot and from the log: after each event that changes a
 * province's group, or a realm's overlord, the provinces concerned are checked against their
 * neighbours, so a border that lasted a single event still counts. One pass serves every grouping.
 */
function pairsApart(world: World, groupings: readonly Grouping[]): Map<number, number>[] {
  const h = world.society.history;
  const { provinces, adjacency, adjacencyStart } = world.provinces;
  const pairs = groupings.map(() => new Map<number, number>());
  const keyOf = (k: number, a: number, b: number): number => {
    const { groups } = groupings[k]!;
    return a < b ? a * groups + b : b * groups + a;
  };
  const around = (s: GroupState, p: number, k: number): void => {
    const { groupOf } = groupings[k]!;
    const own = groupOf(s, p);
    if (own < 0) return;
    for (let i = adjacencyStart[p]!; i < adjacencyStart[p + 1]!; i++) {
      const other = groupOf(s, adjacency[i]!);
      if (other >= 0 && other !== own) pairs[k]!.set(keyOf(k, own, other), TOUCH);
    }
  };
  // What the legends list in `year`, with the people of the snapshots on either side of it.
  let at = 0;
  const sizes = groupings.map(({ groups }) => new Float64Array(groups));
  const look = (s: GroupState, year: number): void => {
    while (at + 2 < h.snapshots.length && h.snapshots[at + 1]!.year <= year) at++;
    const a = h.snapshots[at]!;
    const b = h.snapshots[at + 1] ?? a;
    const t = b.year > a.year ? (year - a.year) / (b.year - a.year) : 0;
    groupings.forEach(({ groupOf, by }, k) => {
      const size = sizes[k]!.fill(0);
      for (let p = 0; p < provinces.length; p++) {
        const group = groupOf(s, p);
        if (group < 0) continue;
        const [from, to] = [a.provincePopulation[p]!, b.provincePopulation[p]!];
        size[group]! += by === "land" ? provinces[p]!.areaKm2 : from + (to - from) * t;
      }
      const listed: number[] = [];
      while (listed.length < LEGEND_MAX) {
        let next = -1;
        for (let g = 0; g < size.length; g++) {
          if (size[g]! > 0 && (next < 0 || size[g]! > size[next]!)) next = g;
        }
        if (next < 0) break;
        size[next] = 0;
        for (const other of listed) {
          const key = keyOf(k, next, other);
          pairs[k]!.set(key, (pairs[k]!.get(key) ?? 0) + 1);
        }
        listed.push(next);
      }
    });
  };

  // All of a snapshot at once, each border from one side.
  for (const s of h.snapshots) {
    groupings.forEach(({ groupOf }, k) => {
      const group = Int32Array.from(provinces, (_, p) => groupOf(s, p));
      for (let p = 0; p < provinces.length; p++) {
        for (let i = adjacencyStart[p]!; i < adjacencyStart[p + 1]!; i++) {
          const [own, other] = [group[p]!, group[adjacency[i]!]!];
          if (own >= 0 && own < other) pairs[k]!.set(keyOf(k, own, other), TOUCH);
        }
      }
    });
  }
  const state = stateAt(h, 0);
  /** Calls `visit` for each province of a realm and of those below it, over any number of overlords. */
  const land = (realm: number, visit: (p: number) => void, step = 0): void => {
    const { provinceOwner: owner, realmOverlord: overlord } = state;
    for (let p = owner.indexOf(realm); p >= 0; p = owner.indexOf(realm, p + 1)) visit(p);
    if (step === 7) return;
    for (let r = overlord.indexOf(realm); r >= 0; r = overlord.indexOf(realm, r + 1))
      land(r, visit, step + 1);
  };
  let looked = 0;
  for (const e of h.events) {
    if (e.year <= 0) continue;
    for (; looked < e.year; looked += LOOK) look(state, looked);
    applyEffects(state, e.effects);
    for (const x of e.effects) {
      if ("province" in x) {
        groupings.forEach(({ effect }, k) => x.kind === effect && around(state, x.province, k));
      } else if (x.kind === "overlord" || (x.kind === "realm-alive" && !x.alive)) {
        // Every province of the realm, and of those that were below it, is in another sphere now.
        groupings.forEach(
          ({ effect }, k) => effect === "owner" && land(x.realm, (p) => around(state, p, k)),
        );
      }
    }
  }
  for (; looked <= h.years; looked += LOOK) look(state, looked);
  return pairs;
}

/**
 * How much of what a shared tint costs two groups that wear near ones (`NEAR_TINTS`) cost. It is a
 * power of two, so that the sums below stay exact.
 */
const NEAR = 2 ** -17;

/** The most times one group's tint is changed in search of a better sharing out. */
const CHANGES = 400;

/**
 * Gives each of `groups` groups one of `colours` tints so that the pairs, which weigh what it
 * costs when both have the same, cost as little as they can: two that touch never share a tint,
 * and two that a legend lists together only where more than `colours` groups must all differ,
 * for a few years (one world in nine looked at, among its realms). First the group
 * whose neighbours wear the most different tints takes the one that costs least, and of those the
 * one least used (DSatur). Then the change of one group's tint that helps the most is made again
 * and again, or the one that harms the least; what the group wore is closed to it for a while, so
 * that the search does not go in circles, and the best sharing out it came by is kept. The same
 * pairs always give the same tints.
 */
export function colourGroups(
  groups: number,
  pairs: ReadonlyMap<number, number>,
  colours: number,
): Uint8Array {
  const neighbours: [group: number, weight: number][][] = Array.from({ length: groups }, () => []);
  for (const [k, weight] of pairs) {
    const a = Math.floor(k / groups);
    const b = k % groups;
    neighbours[a]!.push([b, weight]);
    neighbours[b]!.push([a, weight]);
  }
  // Per tint, those that a neighbour of a group in it had better not wear.
  const alike: [tint: number, share: number][][] = Array.from({ length: colours }, (_, c) => [
    [c, 1],
    ...NEAR_TINTS.filter(([p, q]) => (p === c && q < colours) || (q === c && p < colours)).map(
      ([p, q]): [number, number] => [p === c ? q : p, NEAR],
    ),
  ]);
  const NONE = 255;
  const tint = new Uint8Array(groups).fill(NONE);
  const used = new Int32Array(colours);
  // Per group and tint, what it costs the group to wear it.
  const cost = new Float64Array(groups * colours);
  const wear = (g: number, c: number): void => {
    const was = tint[g]!;
    tint[g] = c;
    used[c]!++;
    if (was !== NONE) used[was]!--;
    for (const [n, weight] of neighbours[g]!) {
      for (const [d, share] of alike[c]!) cost[n * colours + d]! += weight * share;
      if (was === NONE) continue;
      for (const [d, share] of alike[was]!) cost[n * colours + d]! -= weight * share;
    }
  };

  for (let step = 0; step < groups; step++) {
    let pick = -1;
    let most = -1;
    for (let g = 0; g < groups; g++) {
      if (tint[g] !== NONE) continue;
      let worn = 0;
      for (let c = 0; c < colours; c++) worn += Number(cost[g * colours + c]! >= 1);
      if (worn > most || (worn === most && neighbours[g]!.length > neighbours[pick]!.length)) {
        pick = g;
        most = worn;
      }
    }
    let best = 0;
    for (let c = 1; c < colours; c++) {
      const less = cost[pick * colours + c]! - cost[pick * colours + best]!;
      if (less < 0 || (less === 0 && used[c]! < used[best]!)) best = c;
    }
    wear(pick, best);
  }

  let total = 0;
  for (let g = 0; g < groups; g++) total += cost[g * colours + tint[g]!]! / 2;
  let least = total;
  let kept = tint.slice();
  const closed = new Int32Array(groups * colours);
  for (let step = 1; step <= CHANGES && least > 0; step++) {
    let group = -1;
    let to = -1;
    let gain = Infinity;
    let costly = 0;
    for (let g = 0; g < groups; g++) {
      const now = cost[g * colours + tint[g]!]!;
      if (now === 0) continue;
      if (now >= 1) costly++;
      for (let c = 0; c < colours; c++) {
        if (c === tint[g]) continue;
        const change = cost[g * colours + c]! - now;
        if (change >= gain || (closed[g * colours + c]! > step && total + change >= least))
          continue;
        [group, to, gain] = [g, c, change];
      }
    }
    if (group < 0) continue;
    closed[group * colours + tint[group]!] = step + 6 + (step % 7) + costly;
    wear(group, to);
    total += gain;
    if (total < least) {
      least = total;
      kept = tint.slice();
    }
  }
  return kept;
}

/** A tint for every realm (its vassals wear it too), faith and people of a world. */
export interface Tints {
  realms: Uint8Array;
  faiths: Uint8Array;
  peoples: Uint8Array;
}

/** The tints of `world`, places in a palette of `colours`. */
export function giveTints(world: World, colours: number): Tints {
  const groupings = [SPHERES, FAITHS, PEOPLES].map((of) => of(world));
  const [realms, faiths, peoples] = pairsApart(world, groupings).map((pairs, k) =>
    colourGroups(groupings[k]!.groups, pairs, colours),
  );
  return { realms: realms!, faiths: faiths!, peoples: peoples! };
}
