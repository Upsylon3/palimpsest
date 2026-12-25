import { conceptById, conceptsOf } from "../language/concepts";
import type { Concept } from "../language/concepts";
import { coinName } from "../language/names";
import type { NameKind } from "../language/names";
import type { Prng } from "../rng/prng";
import type { ProvinceMap } from "../provinces/provinces";
import type { Landmass } from "../world/regions";
import { SIZE_TABLE } from "../world/settings";
import type { World } from "../world/types";
import type { SimContext } from "./simulate";

/** A landmass of at least this area (km²) is named: continents and islands, never islets. */
export const LANDMASS_NAME_MIN_KM2 = 1000;
/** A lake of at least this many cells is named. */
export const LAKE_NAME_MIN_CELLS = 2;
/** A river is named from this discharge at its end (m³/s)... */
export const RIVER_NAME_MIN_DISCHARGE = 100;
/** ...or from this many cells. */
export const RIVER_NAME_MIN_CELLS = 10;
/** A mountain range is a connected set of land cells at least this high, m... */
export const RANGE_MIN_METRES = 1800;
/** ...of at least this many cells on a standard world (cell spacing 15 km), the same area elsewhere. */
export const RANGE_MIN_CELLS = 40;

type Geo = Pick<World, "geography">;

/** The mountain ranges of a world: per cell its range (-1 for none); range r's cells are `cells[start[r]]` to `cells[start[r + 1] - 1]`, ascending. */
export interface Ranges {
  rangeOf: Int32Array;
  start: Int32Array;
  cells: Int32Array;
}

const rangeCache = new WeakMap<object, Ranges>();

/** The fewest cells of a range at a cell spacing of `spacing` km: 40 at 15 km, the same area at others. */
export function rangeMinCells(spacing: number): number {
  const scale = 15 / spacing;
  return Math.max(1, Math.round(RANGE_MIN_CELLS * scale * scale));
}

/**
 * The mountain ranges: every connected set (across mesh neighbours) of land cells of at least
 * 1 800 m with at least `rangeMinCells` cells, numbered by their lowest cell. Pure: geography and
 * the size only, worked out once per world.
 */
export function findRanges(world: Pick<World, "geography" | "settings">): Ranges {
  const g = world.geography;
  const cached = rangeCache.get(g);
  if (cached !== undefined) return cached;
  const m = g.mesh;
  const n = g.elevation.length;
  const high = (c: number): boolean => g.isLand[c] === 1 && g.elevation[c]! >= RANGE_MIN_METRES;
  const min = rangeMinCells(SIZE_TABLE[world.settings.size].spacing);
  const rangeOf = new Int32Array(n).fill(-1);
  const seen = new Uint8Array(n);
  const starts = [0];
  const cells: number[] = [];
  for (let c = 0; c < n; c++) {
    if (seen[c] === 1 || !high(c)) continue;
    const group = [c];
    seen[c] = 1;
    for (let head = 0; head < group.length; head++) {
      const at = group[head]!;
      for (let k = m.neighborStart[at]!; k < m.neighborStart[at + 1]!; k++) {
        const nb = m.neighborList[k]!;
        if (seen[nb] === 1 || !high(nb)) continue;
        seen[nb] = 1;
        group.push(nb);
      }
    }
    if (group.length < min) continue;
    const id = starts.length - 1;
    group.sort((a, b) => a - b);
    for (const x of group) {
      rangeOf[x] = id;
      cells.push(x);
    }
    starts.push(cells.length);
  }
  const out = { rangeOf, start: Int32Array.from(starts), cells: Int32Array.from(cells) };
  rangeCache.set(g, out);
  return out;
}

/** Whether a landmass is named: a continent or an island of at least 1 000 km². */
export function landmassQualifies(landmass: Landmass): boolean {
  return landmass.areaKm2 >= LANDMASS_NAME_MIN_KM2;
}

/** Ids of the oceans and seas (never lakes), ascending. */
export function seaIds(world: Geo): number[] {
  const out: number[] = [];
  for (const w of world.geography.waterBodies) if (w.kind !== "lake") out.push(w.id);
  return out;
}

/** Ids of the lakes that are named: at least two cells. */
export function namedLakeIds(world: Geo): number[] {
  return world.geography.hydrology.lakes
    .filter((l) => l.cells.length >= LAKE_NAME_MIN_CELLS)
    .map((l) => l.id);
}

/** Ids of the rivers that are named: 100 m³/s at the end or 10 cells long. */
export function namedRiverIds(world: Geo): number[] {
  return world.geography.hydrology.rivers
    .filter(
      (r) => r.dischargeAtEnd >= RIVER_NAME_MIN_DISCHARGE || r.cells.length >= RIVER_NAME_MIN_CELLS,
    )
    .map((r) => r.id);
}

/** The features touching one province, by kind. */
interface Touching {
  landmass: number;
  seas: number[];
  lakes: number[];
  rivers: number[];
  ranges: number[];
  volcanoes: number[];
}

interface Index {
  /** River ids (qualifying ones only) per cell. */
  riverAt: Map<number, number[]>;
  /** Ids of the lakes that are named. */
  namedLakes: Set<number>;
  /** The result per province, filled in on first use. */
  byProvince: (Touching | undefined)[];
}

/** Memoised per province map: a pure function of the world's geography, never of the run. */
const indexes = new WeakMap<ProvinceMap, Index>();

function indexOf(world: SimContext["world"]): Index {
  let index = indexes.get(world.provinces);
  if (index === undefined) {
    const riverAt = new Map<number, number[]>();
    const rivers = world.geography.hydrology.rivers;
    for (const id of namedRiverIds(world)) {
      for (const c of rivers[id]!.cells) {
        const list = riverAt.get(c);
        if (list === undefined) riverAt.set(c, [id]);
        else list.push(id);
      }
    }
    index = {
      riverAt,
      namedLakes: new Set(namedLakeIds(world)),
      byProvince: new Array<Touching | undefined>(world.provinces.provinces.length),
    };
    indexes.set(world.provinces, index);
  }
  return index;
}

/** The named-kind features that touch `province`: its landmass, the seas and lakes on its shore, the rivers through it. */
function touching(world: SimContext["world"], province: number): Touching {
  const index = indexOf(world);
  const known = index.byProvince[province];
  if (known !== undefined) return known;

  const g = world.geography;
  const mesh = g.mesh;
  const p = world.provinces.provinces[province]!;
  const seas = new Set<number>();
  const lakes = new Set<number>();
  const rivers = new Set<number>();
  const ranges = new Set<number>();
  const rangeOf = findRanges(world).rangeOf;
  const volcanoes = [...g.volcanoes.keys()].filter(
    (v) => world.provinces.provinceOf[g.volcanoes[v]!] === province,
  );
  for (const c of p.cells) {
    for (const r of index.riverAt.get(c) ?? []) rivers.add(r);
    if (rangeOf[c]! >= 0) ranges.add(rangeOf[c]!);
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      const lake = g.hydrology.lakeOf[nb]!;
      if (lake >= 0) {
        if (index.namedLakes.has(lake)) lakes.add(lake);
        continue;
      }
      const water = g.waterBodyOf[nb]!;
      if (water >= 0 && g.waterBodies[water]!.kind !== "lake") seas.add(water);
    }
  }
  const ascending = (s: Set<number>): number[] => [...s].sort((a, b) => a - b);
  const result: Touching = {
    landmass: p.landmass,
    seas: ascending(seas),
    lakes: ascending(lakes),
    rivers: ascending(rivers),
    ranges: ascending(ranges),
    volcanoes,
  };
  index.byProvince[province] = result;
  return result;
}

const COLOURS_AND_QUALITIES = conceptsOf("adjective", ["colour", "quality"]);
const SEA_MODIFIERS = conceptsOf("adjective", ["direction", "quality"]);
const LAND_MODIFIERS = conceptsOf("adjective", ["quality"]);

/** Three alternative `[modifier, head]` tuples over distinct modifiers, for `coinName` to try in order. */
function tuples(head: string, modifiers: readonly Concept[], rng: Prng): string[][] {
  const mods: string[] = [];
  while (mods.length < 3) {
    const m = rng.pick(modifiers).id;
    if (!mods.includes(m)) mods.push(m);
  }
  return mods.map((m) => [m, head]);
}

/**
 * When `people` first settle `province` (year 0 for a cradle), every feature it touches that is
 * still unnamed gets a name in that people's language, coined with `ctx.rng("features")`:
 *
 * - its landmass, if the landmass is at least 1 000 km² (a continent or an island): a quality
 *   with "land" (or "island" for an island);
 * - the oceans and seas along its shore: a direction or quality with "sea";
 * - the lakes of at least two cells on its shore: a colour or quality with "lake";
 * - the rivers through it with 100 m³/s at their end or at least ten cells: a colour or quality
 *   with "river";
 * - the mountain ranges in it (`findRanges`): a colour or quality with "mountain", "peak" or
 *   "ridge";
 * - the volcanoes in it (`nameVolcano`).
 *
 * Names go to `ctx.society.features`, in the order landmass, seas, lakes, rivers, ranges,
 * volcanoes, each by id.
 */
export function nameFeaturesOnSettling(
  ctx: SimContext,
  province: number,
  year: number,
  people: number,
): void {
  const { society, world, book } = ctx;
  const rng = ctx.rng("features");
  const language = society.languages[society.peoples[people]!.languageId]!;
  const near = touching(world, province);
  const names = society.features;

  // Place names may repeat far apart: each is placed at the province where it was coined.
  const seat = world.provinces.provinces[province]!.seat;
  const at = { x: world.geography.mesh.x[seat]!, y: world.geography.mesh.y[seat]! };
  const coin = (kind: NameKind, concepts: string[][]): number =>
    coinName(book, language, kind, concepts, year, people, rng, at).id;

  const landmass = world.geography.landmasses[near.landmass];
  if (landmass !== undefined && landmassQualifies(landmass) && names.landmass[near.landmass]! < 0) {
    const head = landmass.kind === "island" ? "island" : "land";
    names.landmass[near.landmass] = coin("landmass", tuples(head, LAND_MODIFIERS, rng));
  }
  for (const id of near.seas) {
    if (names.waterBody[id]! >= 0) continue;
    names.waterBody[id] = coin("sea", tuples("sea", SEA_MODIFIERS, rng));
  }
  for (const id of near.lakes) {
    if (names.lake[id]! >= 0) continue;
    names.lake[id] = coin("lake", tuples("lake", COLOURS_AND_QUALITIES, rng));
  }
  for (const id of near.rivers) {
    if (names.river[id]! >= 0) continue;
    names.river[id] = coin("river", tuples("river", COLOURS_AND_QUALITIES, rng));
  }
  for (const id of near.ranges) {
    if (names.range[id]! >= 0) continue;
    names.range[id] = coin("range", tuples(rng.pick(RANGE_HEADS), COLOURS_AND_QUALITIES, rng));
  }
  for (const id of near.volcanoes) nameVolcano(ctx, id, year, people);
}

const VOLCANO_MODIFIERS = [
  ...["fire", "storm", "god", "spirit"],
  ...["red", "black", "grey", "dark", "warm", "bitter", "sacred", "wild"],
].map(conceptById);

/**
 * Names `volcano` in the language of `people`, unless it has a name: "mountain" or "peak" with
 * fire, a storm, a god or a spirit, or a colour or quality that fits one.
 */
export function nameVolcano(ctx: SimContext, volcano: number, year: number, people: number): void {
  const { society, world, book } = ctx;
  const names = society.features.volcano;
  if (names[volcano]! >= 0) return;
  const rng = ctx.rng("features");
  const { mesh, volcanoes } = world.geography;
  const cell = volcanoes[volcano]!;
  const language = society.languages[society.peoples[people]!.languageId]!;
  const concepts = tuples(rng.pick(["mountain", "peak"]), VOLCANO_MODIFIERS, rng);
  const at = { x: mesh.x[cell]!, y: mesh.y[cell]! };
  names[volcano] = coinName(book, language, "volcano", concepts, year, people, rng, at).id;
}

const RANGE_HEADS = ["mountain", "peak", "ridge"] as const;

/** The founding people whose cradle seat is nearest `cell` (ties to the lower id), -1 for none. */
function nearestFounders(ctx: SimContext, cell: number): number {
  const { society, world } = ctx;
  const m = world.geography.mesh;
  let best = -1;
  let bestD = Infinity;
  for (const p of society.peoples) {
    if (p.parent >= 0) continue;
    const seat = world.provinces.provinces[p.originProvince]!.seat;
    const dx = m.x[seat]! - m.x[cell]!;
    const dy = m.y[seat]! - m.y[cell]!;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      best = p.id;
      bestD = d;
    }
  }
  return best;
}

/**
 * Names, in `year`, every range and volcano no people settled beside: in the language of the
 * founding people whose cradle seat is nearest its first cell (ties to the lower id), placed there.
 */
export function nameRemainingHeights(ctx: SimContext, year: number): void {
  const { society, world, book } = ctx;
  const ranges = findRanges(world);
  const names = society.features.range;
  const rng = ctx.rng("features");
  const m = world.geography.mesh;
  for (let r = 0; r < names.length; r++) {
    if (names[r]! >= 0) continue;
    const c = ranges.cells[ranges.start[r]!]!;
    const people = nearestFounders(ctx, c);
    if (people < 0) return;
    const language = society.languages[society.peoples[people]!.languageId]!;
    const concepts = tuples(rng.pick(RANGE_HEADS), COLOURS_AND_QUALITIES, rng);
    const at = { x: m.x[c]!, y: m.y[c]! };
    names[r] = coinName(book, language, "range", concepts, year, people, rng, at).id;
  }
  const { volcanoes } = world.geography;
  for (let v = 0; v < volcanoes.length; v++) {
    if (society.features.volcano[v]! >= 0) continue;
    const people = nearestFounders(ctx, volcanoes[v]!);
    if (people < 0) return;
    nameVolcano(ctx, v, year, people);
  }
}

export interface FeatureCount {
  named: number;
  /** How many features of the kind could be named: they meet the size rules above. */
  qualifying: number;
}

/** Named and qualifying features by kind, for `npm run gen -- --stats`. */
export function featureCounts(world: Pick<World, "geography" | "society">): {
  landmasses: FeatureCount;
  seas: FeatureCount;
  lakes: FeatureCount;
  rivers: FeatureCount;
} {
  const f = world.society.features;
  const tally = (ids: readonly number[], names: Int32Array): FeatureCount => ({
    named: ids.filter((id) => names[id]! >= 0).length,
    qualifying: ids.length,
  });
  const landmasses = world.geography.landmasses.filter(landmassQualifies).map((l) => l.id);
  return {
    landmasses: tally(landmasses, f.landmass),
    seas: tally(seaIds(world), f.waterBody),
    lakes: tally(namedLakeIds(world), f.lake),
    rivers: tally(namedRiverIds(world), f.river),
  };
}
