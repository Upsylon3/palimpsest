import { conceptsOf } from "../language/concepts";
import type { Concept } from "../language/concepts";
import { generateLanguage } from "../language/lexicon";
import type { Language } from "../language/lexicon";
import {
  NAME_LENGTH,
  coinName,
  countLetterSyllables,
  isNameFree,
  languageForms,
  registerName,
} from "../language/names";
import { effectiveCapacity } from "../history/demography";
import { nameFeaturesOnSettling } from "../history/features";
import { foundFolkFaith } from "../history/religion";
import type { SimContext } from "../history/simulate";
import type { Prng } from "../rng/prng";
import { travelCost } from "../provinces/provinces";
import { MinHeap } from "../util/min-heap";
import { addCulture, cultureFor, provinceDensity } from "./culture";
import type { FoundingWorld } from "./culture";
import { WAY, WAYS, feedsOwn, sharesOfWays, waysOfLand } from "./ways";

/** People in a cradle province at year 0, at most: a cradle that feeds fewer starts with its capacity. */
export const FOUNDING_POPULATION = 20_000;
/** Cradles are at or above this percentile of the density of all the provinces that live as they do. */
export const CRADLE_PERCENTILE = 0.6;
/** ...and feed at least this many people. */
export const MIN_CRADLE_PEOPLE = 10_000;
/** A landmass of at least this area (km²), or half the largest landmass, may have a cradle. */
export const CRADLE_LANDMASS_KM2 = 500_000;
/** A province that feeds fewer people than this is never added to a widened cradle pool. */
export const MIN_WIDENED_CAPACITY = 1_000;

/** The landmasses that can have a cradle: an area of at least min(500 000 km², half the largest). */
export function cradleLandmassIds(world: Pick<FoundingWorld, "geography">): Set<number> {
  const masses = world.geography.landmasses;
  let largest = 0;
  for (const m of masses) if (m.areaKm2 > largest) largest = m.areaKm2;
  const minArea = Math.min(CRADLE_LANDMASS_KM2, largest / 2);
  return new Set(masses.filter((m) => m.areaKm2 >= minArea).map((m) => m.id));
}

export interface CradleSites {
  /** Cradle landmasses that have at least one candidate, by id. */
  landmasses: number[];
  /** The candidate provinces, ascending. */
  candidates: number[];
  /**
   * The provinces where a people could start that fall short of a candidate but feed at least
   * `MIN_WIDENED_CAPACITY`, densest first (ties: lower id): the pool widens with them when the
   * candidates run short.
   */
  reserve: number[];
}

/**
 * Where a people can start: on a cradle landmass (area at least min(500 000 km², half the
 * largest landmass)), and for one that lives from the sea on any coast that suits it. The
 * candidates among them feed at least 10 000 people, and are as dense as the best 40 % of the
 * provinces that suit the same way of life (`waysOfLand`): a steppe is not measured against
 * fields. A cradle landmass with no candidate is left out.
 */
export function cradleSites(world: FoundingWorld): CradleSites {
  const provinces = world.provinces.provinces;
  const ways = waysOfLand(world);
  const density = provinces.map((p) => provinceDensity(p.id, world));
  const thresholds = WAYS.map((_, way) => {
    const mine = density.filter((_, p) => ways[p] === way).sort((a, b) => a - b);
    return mine[Math.ceil(CRADLE_PERCENTILE * mine.length) - 1] ?? 0;
  });
  const cradleMass = cradleLandmassIds(world);

  const candidates: number[] = [];
  const reserve: number[] = [];
  const withCandidate = new Set<number>();
  for (const { id, landmass } of provinces) {
    const large = cradleMass.has(landmass);
    if (!large && ways[id] !== WAY.fishing) continue;
    const people = feedsOwn(id, world);
    if (density[id]! < thresholds[ways[id]!]! || people < MIN_CRADLE_PEOPLE) {
      if (people >= MIN_WIDENED_CAPACITY) reserve.push(id);
      continue;
    }
    candidates.push(id);
    if (large) withCandidate.add(landmass);
  }
  reserve.sort((a, b) => density[b]! - density[a]! || a - b);
  return { landmasses: [...withCandidate].sort((a, b) => a - b), candidates, reserve };
}

/** The number of founding peoples: `foundingPeoples`, or one per cradle landmass if that is more. */
export function cradleCount(world: FoundingWorld, foundingPeoples: number): number {
  return Math.max(foundingPeoples, cradleSites(world).landmasses.length);
}

/** The province graph in CSR form: edge `i` of province `p` (from `start[p]` to `start[p + 1]`) goes to `to[i]` at `cost[i]` km. */
export interface ProvinceGraph {
  start: Int32Array;
  to: number[];
  cost: number[];
}

/** Province graph in CSR form: land borders and sea links, each edge with its travel cost. */
export function provinceGraph(world: FoundingWorld): ProvinceGraph {
  const pm = world.provinces;
  const g = world.geography;
  const m = g.mesh;
  const n = pm.provinces.length;
  const start = new Int32Array(n + 1);
  const to: number[] = [];
  const cost: number[] = [];
  for (let p = 0; p < n; p++) {
    const a = pm.provinces[p]!.seat;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      const q = pm.adjacency[i]!;
      const b = pm.provinces[q]!.seat;
      const dx = m.x[a]! - m.x[b]!;
      const dy = m.y[a]! - m.y[b]!;
      const km = Math.sqrt(dx * dx + dy * dy);
      to.push(q);
      cost.push(travelCost(g, a, b, km));
    }
    for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) {
      to.push(pm.seaLinks[i]!);
      cost.push(pm.seaKm[i]!);
    }
    start[p + 1] = to.length;
  }
  return { start, to, cost };
}

/**
 * Chooses up to `count` cradle provinces (ids). Every cradle landmass that has a candidate
 * gets one first, at the candidate that feeds the most people (ties: lower id), best landmass
 * first. Each of the rest goes to the way of life with the most land for the cradles it has so
 * far (its share of the land over twice their number plus one), and there to the candidate
 * farthest from every cradle by travel cost between province seats, across land and sea links. So
 * a world whose land is one third steppe starts with about one third of its peoples herding.
 * When the candidates number fewer than `count`, the pool first widens with the next-densest
 * provinces (`CradleSites.reserve`), until the count is met or none is left. Exact
 * ties (and unreachable provinces, all at infinity) are drawn from `rng`. Fewer than `count`
 * come back only when the candidates run out.
 */
export function chooseCradles(world: FoundingWorld, count: number, rng: Prng): number[] {
  const sites = cradleSites(world);
  const provinces = world.provinces.provinces;
  const ways = waysOfLand(world);
  const chosen: number[] = [];

  const best: number[] = sites.landmasses.map((lm) => {
    let top = -1;
    for (const p of sites.candidates) {
      if (provinces[p]!.landmass !== lm) continue;
      if (top < 0 || feedsOwn(p, world) > feedsOwn(top, world)) top = p;
    }
    return top;
  });
  best.sort((a, b) => feedsOwn(b, world) - feedsOwn(a, world) || a - b);
  for (const p of best) if (chosen.length < count) chosen.push(p);

  // Short of candidates, the pool widens with the next-densest provinces.
  const left = new Set([
    ...sites.candidates,
    ...sites.reserve.slice(0, Math.max(0, count - sites.candidates.length)),
  ]);
  const have = WAYS.map(() => 0);
  const graph = provinceGraph(world);
  const dist = new Float64Array(provinces.length).fill(Infinity);
  const heap = new MinHeap(graph.to.length + provinces.length + 1);
  const start = (s: number): void => {
    left.delete(s);
    have[ways[s]!]!++;
    dist[s] = 0;
    heap.clear();
    heap.push(0, s);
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
  };
  for (const p of chosen) start(p);

  const shares = sharesOfWays(world);
  while (chosen.length < count && left.size > 0) {
    let next = -1;
    let most = -1;
    for (const p of left) {
      const way = ways[p]!;
      const room = shares[way]! / (2 * have[way]! + 1);
      if (room > most) {
        most = room;
        next = way;
      }
    }
    let far = -1;
    let ties: number[] = [];
    for (const p of left) {
      if (ways[p] !== next) continue;
      if (dist[p]! > far) {
        far = dist[p]!;
        ties = [p];
      } else if (dist[p] === far) ties.push(p);
    }
    const pick = ties.length === 1 ? ties[0]! : rng.pick(ties);
    chosen.push(pick);
    start(pick);
  }
  return chosen;
}

const PEOPLE_HEADS = conceptsOf("noun", ["people", "place"]);
const PEOPLE_MODIFIERS = [
  ...conceptsOf("adjective", ["colour", "quality", "direction"]),
  ...conceptsOf("noun", ["animal", "plant", "water", "landform"]),
];
const PROVINCE_HEADS = conceptsOf("noun", ["landform", "water"]);
const PROVINCE_MODIFIERS = [
  ...conceptsOf("adjective", ["colour", "quality", "direction"]),
  ...conceptsOf("noun", ["animal", "plant"]),
];

/** Three alternative `[modifier, head]` tuples sharing one head, for `coinName` to try in order. */
function tuplesFrom(heads: readonly Concept[], mods: readonly Concept[], rng: Prng): string[][] {
  const head = rng.pick(heads);
  const out: string[][] = [];
  const used = new Set<string>();
  while (out.length < 3) {
    const mod = rng.pick(mods);
    if (mod.id === head.id || used.has(mod.id)) continue;
    used.add(mod.id);
    out.push([mod.id, head.id]);
  }
  return out;
}

/**
 * The first adjective form of `peopleName` that is free to register as a language name and
 * short enough (`NAME_LENGTH`: at most 3 syllables and 12 letters); failing that, the first free
 * form of any length.
 */
function languageNameText(book: SimContext["book"], peopleName: string): string {
  const free = languageForms(peopleName).filter((text) => isNameFree(book, text, "language"));
  const short = free.find(
    (text) =>
      countLetterSyllables(text) <= NAME_LENGTH.usualMaxSyllables &&
      text.length <= NAME_LENGTH.maxLetters,
  );
  const text = short ?? free[0];
  if (text === undefined)
    throw new Error(`foundPeoples: no free language name for the ${peopleName}`);
  return text;
}

/** Three alternative tuples for the name of a new people: a modifier and a head, tagged people or place. */
export function peopleTuples(rng: Prng): string[][] {
  return tuplesFrom(PEOPLE_HEADS, PEOPLE_MODIFIERS, rng);
}

/**
 * Names `language` after the people called `peopleName`: the people name's adjective (the first
 * free variant), registered in the book as a language name, and set as `language.nameId`.
 */
export function nameLanguage(
  book: SimContext["book"],
  language: Language,
  peopleName: string,
  gloss: string,
  year: number,
  peopleId: number,
): void {
  const record = registerName(book, {
    text: languageNameText(book, peopleName),
    gloss: `language of ${gloss}`,
    languageId: language.id,
    concepts: [],
    kind: "language",
    coinedYear: year,
    coinedBy: peopleId,
  });
  language.nameId = record.id;
}

/**
 * Year 0. Chooses the cradles (`cradleCount` of them) with `rng`, the "peoples" stream, then
 * for each, in order: a founding language (from `ctx.streams("language")`), the people's
 * name, the language's name (its adjective, registered through the book) and the cradle
 * province's name in that language (these names from `ctx.streams("naming")`), then the
 * people's culture (from `rng`), the geographic features around the cradle (`nameFeaturesOnSettling`,
 * from the "features" stream) and its `people-founded` event. Each cradle province
 * gets min(20 000, its effective capacity) people, its people and its settled year 0; no settlement exists yet. Both name
 * streams are created once per run.
 */
export function foundPeoples(ctx: SimContext, rng: Prng): void {
  const { world, society, book, log, state } = ctx;
  const cradles = chooseCradles(world, cradleCount(world, world.settings.foundingPeoples), rng);
  const languageRng = ctx.streams("language");
  const namingRng = ctx.streams("naming");
  const mesh = world.provinces;

  cradles.forEach((province, id) => {
    const language = generateLanguage(id, 0, languageRng);
    society.languages.push(language);

    const peopleName = coinName(
      book,
      language,
      "people",
      tuplesFrom(PEOPLE_HEADS, PEOPLE_MODIFIERS, namingRng),
      0,
      id,
      namingRng,
    );
    nameLanguage(book, language, peopleName.text, peopleName.gloss, 0, id);
    const seat = mesh.provinces[province]!.seat;
    society.features.province[province] = coinName(
      book,
      language,
      "province",
      tuplesFrom(PROVINCE_HEADS, PROVINCE_MODIFIERS, namingRng),
      0,
      id,
      namingRng,
      { x: world.geography.mesh.x[seat]!, y: world.geography.mesh.y[seat]! },
    ).id;

    const culture = cultureFor(province, world, rng);
    society.peoples.push({
      id,
      nameId: peopleName.id,
      languageId: id,
      parent: -1,
      originProvince: province,
      founded: 0,
      ended: -1,
      culture,
    });
    nameFeaturesOnSettling(ctx, province, 0, id);

    state.provincePeople[province] = id;
    state.provincePopulation[province] = Math.min(
      FOUNDING_POPULATION,
      effectiveCapacity(province, id, ctx),
    );
    state.provinceSettled[province] = 0;
    state.peopleAlive.push(1);
    addCulture(state, society.peoples[id]!.culture);
    const faith = foundFolkFaith(ctx, id, province);
    log.add({
      year: 0,
      type: "people-founded",
      province,
      cell: mesh.provinces[province]!.seat,
      realms: [],
      peoples: [id],
      settlements: [],
      wars: [],
      provinces: [province],
      causes: [
        {
          kind: "condition",
          code: "fertile-land",
          province,
          realm: -1,
          people: id,
          value: provinceDensity(province, world),
        },
      ],
      effects: [
        { kind: "people", province, people: id },
        { kind: "people-alive", people: id, alive: true },
        { kind: "province-religion", province, religion: faith },
      ],
      notable: true,
    });
  });
}
