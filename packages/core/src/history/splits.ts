import { CULTURE_BONUS, addCulture, cultureNow } from "../peoples/culture";
import {
  DERIVE_DISTANCE,
  NoSoundChangeError,
  deriveLanguage,
  lexiconDistance,
} from "../language/sound-change";
import { coinName } from "../language/names";
import { nameLanguage, peopleTuples, provinceGraph } from "../peoples/peoples";
import type { ProvinceGraph } from "../peoples/peoples";
import { WAY, WAYS, feeds, waysOfLand, type Way } from "../peoples/ways";
import type { Prng } from "../rng/prng";
import { MinHeap } from "../util/min-heap";
import type { WorldSize } from "../world/settings";
import { effectiveCapacity } from "./demography";
import type { HistorySystem, SimContext } from "./simulate";
import type { Cause, Culture, Effect } from "./types";
import { clamp01 } from "../math/clamp";

/** The farthest (km of travel cost from its origin) a group of a people's provinces can lie before it splits off; calibrated in docs/CALIBRATION.md. */
export const SPLIT_KM: Record<WorldSize, number> = {
  tiny: 300,
  standard: 750,
  deep: 900,
  planet: 750,
  "tiny-planet": 300,
};
/** The splits system runs every this many years. */
export const SPLIT_INTERVAL = 25;

/**
 * Travel cost in km from `origin` to every one of `count` provinces over `graph` (land borders
 * and sea links), Infinity where none leads: the distance the splits measure from a people's origin.
 */
export function travelCost(graph: ProvinceGraph, origin: number, count: number): Float64Array {
  const dist = new Float64Array(count).fill(Infinity);
  const heap = new MinHeap(graph.to.length + count + 1);
  dist[origin] = 0;
  heap.push(0, origin);
  while (heap.size > 0) {
    const k = heap.peekKey();
    const u = heap.peekValue();
    heap.pop();
    if (k > dist[u]!) continue;
    for (let i = graph.start[u]!; i < graph.start[u + 1]!; i++) {
      const v = graph.to[i]!;
      const nd = k + graph.cost[i]!;
      if (nd < dist[v]!) {
        dist[v] = nd;
        heap.push(nd, v);
      }
    }
  }
  return dist;
}
/** A group cut off from the people's origin this long (years) splits off. */
export const CUT_OFF_YEARS = 100;
/** A sea link longer than this (km) does not join two provinces of a people. */
export const LINK_KM = 400;
/** A far group splits off only with at least this many provinces. */
export const FAR_GROUP_PROVINCES = 5;
/** A far group splits off only from a people at least this old (years). */
export const FAR_AGE_YEARS = 300;
/** Settlers on land that feeds them better in another way of life take it up after this many years. */
export const OTHER_LIFE_YEARS = 150;
/** They become a people of their own when they hold as much land in one piece as so many mean provinces. */
export const OTHER_LIFE_PROVINCES: Record<WorldSize, number> = {
  tiny: 3,
  standard: 5,
  deep: 9,
  planet: 5,
  "tiny-planet": 3,
};
/** A daughter's seafaring, martial and mercantile each drift by up to this much either way. */
export const CULTURE_DRIFT = 0.15;
/** Daughter languages tried before a split is put off to the next run of the system. */
const DERIVE_TRIES = 3;

export interface SplitsOptions {
  /** Overrides `SPLIT_KM` for the world's size: a hook for tests. */
  splitKm?: number;
}

interface Group {
  provinces: number[];
  code: "separated-by-sea" | "distance-from-kin" | "other-way-of-life";
  /** Years cut off or lived there, or the km from the origin of the group's oldest province. */
  value: (oldest: number) => number;
}

/**
 * How the people of `provinces` live once they are on their own: as the most of them can, if that
 * feeds everybody in every province, else as their parent people does.
 */
function livesBy(ctx: SimContext, provinces: readonly number[], parent: Way): Way {
  const ways = waysOfLand(ctx.world);
  let best = parent;
  let most = 0;
  for (const way of [parent, ...WAYS]) {
    let people = 0;
    let fits = true;
    for (const p of provinces) {
      const fed = ctx.world.provinces.provinces[p]!.capacity * feeds(WAY[way], ways[p]!);
      people += fed;
      if (fed < ctx.state.provincePopulation[p]!) fits = false;
    }
    if (people > most && (fits || way === parent)) {
      most = people;
      best = way;
    }
  }
  return best;
}

/**
 * People splits, every 25 years. A people (alive) splits when a connected group of its provinces
 * (land borders, and sea links of at most 400 km) either (a) has been cut off from the group that
 * holds its origin for 100 years, or (b) numbers at least 5 provinces, all farther than
 * `SPLIT_KM` in travel cost from the origin (a people of at least 300 years), or (c) has lived
 * for 150 years on land that feeds more people in another way of life, all of it the same
 * (`OTHER_LIFE_PROVINCES`; never the whole people). The group becomes
 * a daughter people: it lives as its land feeds the most of it (`livesBy`), its language is derived from the parent's (`deriveLanguage`, a mean root
 * distance in [0.1, 0.5], else the split waits), its culture is the parent's with seafaring,
 * martial and mercantile drifted by up to 0.15, and its name is coined in that language from
 * the parent name's concepts, so the two names are related. The daughter's origin is the group's
 * oldest province. One notable `people-split` event records it (causes `separated-by-sea` or
 * `distance-from-kin` or `other-way-of-life`, then the event that settled the oldest province; effects `people` for
 * each province and `people-alive` for the daughter, and false for a parent left with nothing,
 * which ends that year). The parent's language stays as it was: it lives on as the "Old" form of
 * its daughters, whose `Language.parent` names it. Every draw comes from `ctx.rng("splits")`.
 *
 * The system keeps working state (since when each province has been cut off, the travel cost
 * from each origin, the event that settled each province), so build one per run.
 */
export function createSplitsSystem(options: SplitsOptions = {}): HistorySystem {
  let graph: ProvinceGraph | undefined;
  const distances = new Map<number, Float64Array>();
  /** Per province, the year it was first found cut off from the origin of its people, -1 for not cut off. */
  let since = new Int32Array(0);
  /** Per province, the people `since` was recorded for. */
  let sinceOf = new Int32Array(0);
  /** Per province, the people that holds it and since when. */
  let heldBy = new Int32Array(0);
  let heldSince = new Int32Array(0);
  /** Per province, the event that founded it (`people-founded` or `province-settled`), -1 for none. */
  let foundedBy = new Int32Array(0);
  let scanned = 0;

  /** Travel cost from `origin` to every province, over land borders and every sea link. */
  const distanceFrom = (ctx: SimContext, origin: number): Float64Array => {
    const known = distances.get(origin);
    if (known !== undefined) return known;
    graph ??= provinceGraph(ctx.world);
    const dist = travelCost(graph, origin, ctx.world.provinces.provinces.length);
    distances.set(origin, dist);
    return dist;
  };

  /** The connected groups of `provinces` (ascending ids), each ascending, ordered by lowest id. */
  const components = (ctx: SimContext, provinces: readonly number[]): number[][] => {
    const pm = ctx.world.provinces;
    const inSet = new Set(provinces);
    const seen = new Set<number>();
    const out: number[][] = [];
    for (const first of provinces) {
      if (seen.has(first)) continue;
      const group = [first];
      seen.add(first);
      for (let head = 0; head < group.length; head++) {
        const p = group[head]!;
        const visit = (q: number): void => {
          if (!inSet.has(q) || seen.has(q)) return;
          seen.add(q);
          group.push(q);
        };
        for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
          visit(pm.adjacency[i]!);
        }
        for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) {
          if (pm.seaKm[i]! <= LINK_KM) visit(pm.seaLinks[i]!);
        }
      }
      out.push(group.sort((a, b) => a - b));
    }
    return out;
  };

  /** The oldest of `provinces` by first settlement, ties to the lower id. */
  const oldestOf = (ctx: SimContext, provinces: readonly number[]): number => {
    let best = provinces[0]!;
    for (const p of provinces) {
      if (ctx.state.provinceSettled[p]! < ctx.state.provinceSettled[best]!) best = p;
    }
    return best;
  };

  /** Fills `foundedBy` from the log's `people-founded` and `province-settled` events not yet seen. */
  const indexFoundings = (ctx: SimContext): void => {
    const n = ctx.world.provinces.provinces.length;
    if (foundedBy.length !== n) foundedBy = new Int32Array(n).fill(-1);
    const events = ctx.log.events;
    for (; scanned < events.length; scanned++) {
      const e = events.get(scanned)!;
      if ((e.type === "people-founded" || e.type === "province-settled") && e.province >= 0) {
        if (foundedBy[e.province]! < 0) foundedBy[e.province] = e.id;
      }
    }
  };

  /** Makes `group` a daughter of `parentId`. False when no daughter language in range could be derived. */
  const split = (
    ctx: SimContext,
    rng: Prng,
    parentId: number,
    group: Group,
    year: number,
    left: number,
  ): boolean => {
    const { society, state, book } = ctx;
    const parent = society.peoples[parentId]!;
    const parentLanguage = society.languages[parent.languageId]!;
    const peopleId = society.peoples.length;
    const languageId = society.languages.length;

    let language;
    for (let tries = 0; tries < DERIVE_TRIES && language === undefined; tries++) {
      let candidate;
      try {
        candidate = deriveLanguage(parentLanguage, languageId, year, rng);
      } catch (error) {
        // No sound change applies to this language: the split waits, as for a daughter out of range.
        if (error instanceof NoSoundChangeError) return false;
        throw error;
      }
      const d = lexiconDistance(parentLanguage, candidate);
      if (d >= DERIVE_DISTANCE[0] && d <= DERIVE_DISTANCE[1]) language = candidate;
    }
    if (language === undefined) return false;

    // The name: the parent name's concepts first (all of them, then the last, then the first),
    // so the two names are related; a parent whose name kept none gets a fresh one.
    const concepts = society.names[parent.nameId]?.concepts ?? [];
    const tuples =
      concepts.length === 0
        ? peopleTuples(rng)
        : [concepts, [concepts[concepts.length - 1]!], [concepts[0]!]];
    const name = coinName(book, language, "people", tuples, year, peopleId, rng);
    nameLanguage(book, language, name.text, name.gloss, year, peopleId);

    // From the parent's culture as it has drifted by now.
    const from = cultureNow(ctx, parentId);
    const subsistence = livesBy(ctx, group.provinces, from.subsistence);
    const hard = subsistence === "herding" || subsistence === "hills";
    const harder = hard && subsistence !== from.subsistence ? CULTURE_BONUS : 0;
    const culture: Culture = {
      subsistence,
      seafaring: clamp01(from.seafaring + rng.range(-CULTURE_DRIFT, CULTURE_DRIFT)),
      martial: clamp01(from.martial + harder + rng.range(-CULTURE_DRIFT, CULTURE_DRIFT)),
      mercantile: clamp01(from.mercantile + rng.range(-CULTURE_DRIFT, CULTURE_DRIFT)),
    };

    const provinces = group.provinces;
    const oldest = oldestOf(ctx, provinces);
    const ends = left === provinces.length;
    society.languages.push(language);
    society.peoples.push({
      id: peopleId,
      nameId: name.id,
      languageId,
      parent: parentId,
      originProvince: oldest,
      founded: year,
      ended: -1,
      culture,
    });
    state.peopleAlive.push(1);
    addCulture(state, culture);
    for (const p of provinces) {
      state.provincePeople[p] = peopleId;
      since[p] = -1;
      sinceOf[p] = peopleId;
    }
    if (ends) {
      parent.ended = year;
      state.peopleAlive[parentId] = 0;
    }

    indexFoundings(ctx);
    const causes: Cause[] = [
      {
        kind: "condition",
        code: group.code,
        province: oldest,
        realm: -1,
        people: parentId,
        value: group.value(oldest),
      },
    ];
    const founding = foundedBy[oldest]!;
    if (founding >= 0) causes.push({ kind: "event", event: founding });

    const effects: Effect[] = provinces.map((province) => ({
      kind: "people",
      province,
      people: peopleId,
    }));
    effects.push({ kind: "people-alive", people: peopleId, alive: true });
    if (ends) effects.push({ kind: "people-alive", people: parentId, alive: false });

    ctx.log.add({
      year,
      type: "people-split",
      province: oldest,
      cell: ctx.world.provinces.provinces[oldest]!.seat,
      realms: [],
      peoples: [parentId, peopleId],
      settlements: [],
      wars: [],
      provinces: provinces.slice(),
      causes,
      effects,
      notable: true,
    });
    return true;
  };

  return {
    name: "splits",
    every: SPLIT_INTERVAL,
    step(ctx, year) {
      const rng = ctx.rng("splits");
      const { state, society } = ctx;
      const n = state.provincePeople.length;
      if (since.length !== n) {
        since = new Int32Array(n).fill(-1);
        sinceOf = new Int32Array(n).fill(-1);
        heldBy = new Int32Array(n).fill(-1);
        heldSince = new Int32Array(n);
      }
      const ways = waysOfLand(ctx.world);
      let landKm2 = 0;
      for (const p of ctx.world.provinces.provinces) landKm2 += p.areaKm2;
      const enough = (landKm2 / n) * OTHER_LIFE_PROVINCES[ctx.world.settings.size];
      const splitKm = options.splitKm ?? SPLIT_KM[ctx.world.settings.size];

      const held = new Map<number, number[]>();
      for (let p = 0; p < n; p++) {
        const owner = state.provincePeople[p]!;
        if (owner !== heldBy[p]) {
          heldSince[p] = heldBy[p]! < 0 ? state.provinceSettled[p]! : year;
          heldBy[p] = owner;
        }
        if (owner < 0) continue;
        const list = held.get(owner);
        if (list === undefined) held.set(owner, [p]);
        else list.push(p);
      }

      // Peoples founded by this very step are not looked at until the next one.
      const count = society.peoples.length;
      for (let id = 0; id < count; id++) {
        if (state.peopleAlive[id] !== 1) continue;
        const provinces = held.get(id);
        if (provinces === undefined) continue;
        const people = society.peoples[id]!;

        // Who is still joined to the group that holds the origin (or, if it was lost, the oldest province).
        const parts = components(ctx, provinces);
        const home =
          parts.find((part) => part.includes(people.originProvince)) ??
          parts.find((part) => part.includes(oldestOf(ctx, provinces)))!;
        for (const part of parts) {
          for (const p of part) {
            if (part === home) {
              since[p] = -1;
              sinceOf[p] = id;
            } else if (sinceOf[p] !== id || since[p]! < 0) {
              since[p] = year;
              sinceOf[p] = id;
            }
          }
        }

        const groups: Group[] = [];
        const claimed = new Set<number>();
        for (const part of parts) {
          if (part === home) continue;
          const cutOff = year - Math.min(...part.map((p) => since[p]!));
          if (cutOff < CUT_OFF_YEARS) continue;
          groups.push({ provinces: part, code: "separated-by-sea", value: () => cutOff });
          for (const p of part) claimed.add(p);
        }
        if (year - people.founded >= FAR_AGE_YEARS && provinces.length >= FAR_GROUP_PROVINCES) {
          const dist = distanceFrom(ctx, people.originProvince);
          const far = provinces.filter(
            (p) => !claimed.has(p) && dist[p]! > splitKm && dist[p]! < Infinity,
          );
          for (const part of components(ctx, far)) {
            if (part.length < FAR_GROUP_PROVINCES) continue;
            groups.push({
              provinces: part,
              code: "distance-from-kin",
              value: (oldest) => Math.round(dist[oldest]!),
            });
            for (const p of part) claimed.add(p);
          }
        }
        const way = WAY[people.culture.subsistence];
        const elsewhere = provinces.filter((p) => {
          if (claimed.has(p) || ways[p] === way) return false;
          if (year - heldSince[p]! < OTHER_LIFE_YEARS) return false;
          const { capacity } = ctx.world.provinces.provinces[p]!;
          return feeds(ways[p]!, ways[p]!) * capacity > effectiveCapacity(p, id, ctx);
        });
        for (const land of WAYS.keys()) {
          for (const part of components(
            ctx,
            elsewhere.filter((p) => ways[p] === land),
          )) {
            let km2 = 0;
            for (const p of part) km2 += ctx.world.provinces.provinces[p]!.areaKm2;
            if (part.length < 2 || km2 < enough) continue;
            groups.push({
              provinces: part,
              code: "other-way-of-life",
              value: (oldest) => year - heldSince[oldest]!,
            });
          }
        }

        let left = provinces.length;
        for (const group of groups) {
          if (group.code === "other-way-of-life" && group.provinces.length === left) continue;
          if (split(ctx, rng, id, group, year, left)) left -= group.provinces.length;
        }
      }
    },
  };
}
