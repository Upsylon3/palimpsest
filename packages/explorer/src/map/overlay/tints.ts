import { applyEffects, stateAt, type Effect, type World, type YearState } from "@palimpsest/core";
import { ownerOf, sphereOf } from "../../state/year-state.js";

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

/** Whether `realm` is `lord` or below it, over any number of overlords, living or not. */
function isUnder(s: GroupState, realm: number, lord: number): boolean {
  for (let r = realm, step = 0; r >= 0 && step < 8; r = s.realmOverlord[r]!, step++) {
    if (r === lord) return true;
  }
  return false;
}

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

  for (const s of h.snapshots) {
    for (let p = 0; p < provinces.length; p++) groupings.forEach((_, k) => around(s, p, k));
  }
  const state = stateAt(h, 0);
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
        for (let p = 0; p < provinces.length; p++) {
          if (isUnder(state, ownerOf(state, p), x.realm))
            groupings.forEach(({ effect }, k) => effect === "owner" && around(state, p, k));
        }
      }
    }
  }
  for (; looked <= h.years; looked += LOOK) look(state, looked);
  return pairs;
}

/** The most times one group's tint is changed to get rid of what clashes. */
const CHANGES = 4000;

/**
 * Gives each of `groups` groups one of `colours` tints so that the pairs, which weigh what it
 * costs when both have the same, clash as little as they can: in every world looked at, not at
 * all. First the group whose neighbours wear the most different tints takes the one least used
 * that is free for it (DSatur). Then, while any clash, the change of one group's tint that helps
 * the most is made, or harms the least; what it wore is closed to it for a while, so that the
 * search does not go in circles. The same pairs always give the same tints.
 */
export function colourGroups(
  groups: number,
  pairs: ReadonlyMap<number, number>,
  colours: number,
): { tint: Uint8Array; clash: number } {
  const neighbours: [group: number, weight: number][][] = Array.from({ length: groups }, () => []);
  for (const [k, weight] of pairs) {
    const a = Math.floor(k / groups);
    const b = k % groups;
    neighbours[a]!.push([b, weight]);
    neighbours[b]!.push([a, weight]);
  }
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
      cost[n * colours + c]! += weight;
      if (was !== NONE) cost[n * colours + was]! -= weight;
    }
  };

  for (let step = 0; step < groups; step++) {
    let pick = -1;
    let most = -1;
    for (let g = 0; g < groups; g++) {
      if (tint[g] !== NONE) continue;
      let worn = 0;
      for (let c = 0; c < colours; c++) worn += Number(cost[g * colours + c]! > 0);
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

  let clash = 0;
  for (let g = 0; g < groups; g++) clash += cost[g * colours + tint[g]!]! / 2;
  let least = clash;
  let kept = tint.slice();
  const closed = new Int32Array(groups * colours);
  for (let step = 1; step <= CHANGES && least > 0; step++) {
    let group = -1;
    let to = -1;
    let gain = Infinity;
    let clashing = 0;
    for (let g = 0; g < groups; g++) {
      const now = cost[g * colours + tint[g]!]!;
      if (now === 0) continue;
      clashing++;
      for (let c = 0; c < colours; c++) {
        if (c === tint[g]) continue;
        const change = cost[g * colours + c]! - now;
        if (change >= gain || (closed[g * colours + c]! > step && clash + change >= least)) continue;
        [group, to, gain] = [g, c, change];
      }
    }
    if (group < 0) continue;
    closed[group * colours + tint[group]!] = step + 6 + (step % 7) + clashing;
    wear(group, to);
    clash += gain;
    if (clash < least) {
      least = clash;
      kept = tint.slice();
    }
  }
  return { tint: kept, clash: least };
}

/** A tint for every realm (its vassals wear it too), faith and people of `world`. */
export function giveTints(world: World, colours: number): { tint: Uint8Array; clash: number }[] {
  const groupings = [SPHERES, FAITHS, PEOPLES].map((of) => of(world));
  return pairsApart(world, groupings).map((pairs, k) =>
    colourGroups(groupings[k]!.groups, pairs, colours),
  );
}
