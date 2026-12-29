import { Biome } from "../biomes/biomes";
import type { Mesh } from "../geometry/mesh";
import { sideKm } from "../geometry/place";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import type { Land } from "../land/land";
import type { Prng } from "../rng/prng";
import { MinHeap } from "../util/min-heap";
import type { ResolvedSettings, WorldSize } from "../world/settings";
import type { Geography } from "../world/types";

/** One province: a contiguous patch of land on one landmass. */
export interface Province {
  /** Dense, 0..N-1, ascending with `seat`. */
  id: number;
  /** Ascending cell indices. */
  cells: Int32Array;
  /** The cell the province grew from (it is in `cells`). */
  seat: number;
  landmass: number;
  areaKm2: number;
  /** Sum of the cells' `Land.capacity`, people. */
  capacity: number;
  /** True when a cell borders a sea or ocean cell (lake shores do not count). */
  coastal: boolean;
}

/** The provinces of a world, with their land borders and sea links as CSR arrays. */
export interface ProvinceMap {
  /** Province of each cell; -1 on water (sea, ocean and lake cells). */
  provinceOf: Int32Array;
  provinces: Province[];
  /** Land borders: the neighbours of province `p` are `adjacency[adjacencyStart[p] .. adjacencyStart[p + 1])`, ascending. */
  adjacencyStart: Int32Array;
  adjacency: Int32Array;
  /** Length of the shared border with the neighbour at the same index, km. */
  borderKm: Float32Array;
  /** Sea links, same layout; `seaKm` is the shortest sea route between the two provinces, km. */
  seaLinkStart: Int32Array;
  seaLinks: Int32Array;
  seaKm: Float32Array;
}

/** The area a province aims for, km². */
export const PROVINCE_TARGET_KM2: Record<WorldSize, number> = {
  tiny: 20000,
  standard: 8000,
  deep: 6000,
  planet: 8000,
  "tiny-planet": 20000,
};

/**
 * On a planet a province is wider where the land feeds few, or the deserts and the far north would
 * have more of them than anything happens in: as wide as PROVINCE_TARGET_KM2 where it feeds
 * WELL_FED people per km², up to so many km² where it feeds hardly anybody.
 */
const WIDEST_KM2: Partial<Record<WorldSize, number>> = { planet: 60_000 };
const WELL_FED = 7.5;

/** The longest sea route that still counts as a link, km. */
export const MAX_SEA_LINK_KM: Record<WorldSize, number> = {
  tiny: 600,
  standard: 400,
  deep: 400,
  planet: 400,
  "tiny-planet": 150,
};

/** Seeds keep at least this many times sqrt(target) of travel cost between them. */
const SEED_SPACING = 0.8;
/** A province below this share of the target is merged into a neighbour. */
const MIN_SHARE = 0.25;
const RIVER_FACTOR = 0.7;
const ALPINE_EXTRA = 3;
const WETLAND_EXTRA = 1;

/** How hard it is to cross a cell, per km: (1 + elevation/1000 + 3 in Alpine + 1 in Wetland), then x0.7 on a river. */
function difficulty(g: Geography, c: number): number {
  let t = 1 + Math.max(0, g.elevation[c]!) / 1000;
  const biome = g.biome[c]!;
  if (biome === Biome.Alpine) t += ALPINE_EXTRA;
  else if (biome === Biome.Wetland) t += WETLAND_EXTRA;
  if (g.hydrology.discharge[c]! >= RIVER_MIN_DISCHARGE) t *= RIVER_FACTOR;
  return t;
}

/**
 * Travel cost of the step from cell `from` to the neighbouring cell `to`, `km` apart:
 * `km x (t(from) + t(to)) / 2`, with `t(c) = (1 + elevation / 1000 [elevation >= 0] + 3 [Alpine]
 * + 1 [Wetland]) x 0.7 [river cell, discharge >= 30]`. The additions come first, the river
 * factor multiplies the sum. Symmetric in `from` and `to`.
 */
export function travelCost(g: Geography, from: number, to: number, km: number): number {
  return (km * (difficulty(g, from) + difficulty(g, to))) / 2;
}

/**
 * Picks the seeds of one land component: its cells by `siteQuality` descending (ties by cell
 * index), each accepted when its travel cost to every accepted seed is at least `spacing`, up to
 * `wanted` seeds. Fewer come back if the spacing leaves no more candidates; at least one always
 * does. `near` and `heap` are scratch shared across components (`near` starts at Infinity), and
 * `grain` is how much a km counts on each cell (`grainOf`).
 */
export function placeSeeds(
  mesh: Mesh,
  g: Geography,
  land: Land,
  cells: readonly number[],
  wanted: number,
  spacing: number,
  near: Float64Array,
  heap: MinHeap,
  grain: Float32Array | null = null,
): number[] {
  const order = cells.slice().sort((a, b) => land.siteQuality[b]! - land.siteQuality[a]! || a - b);
  const seeds: number[] = [];
  for (const c of order) {
    if (seeds.length >= wanted) break;
    if (seeds.length > 0 && near[c]! < spacing) continue;
    seeds.push(c);
    // Lower `near` within `spacing` of the new seed.
    heap.clear();
    near[c] = 0;
    heap.push(0, c);
    while (heap.size > 0) {
      const k = heap.peekKey();
      const u = heap.peekValue();
      heap.pop();
      if (k > near[u]!) continue;
      for (let i = mesh.neighborStart[u]!; i < mesh.neighborStart[u + 1]!; i++) {
        const v = mesh.neighborList[i]!;
        if (g.isLand[v] !== 1) continue;
        const nd = k + travelCost(g, u, v, mesh.distance(u, v)) * (grain?.[v] ?? 1);
        if (nd < near[v]! && nd < spacing) {
          near[v] = nd;
          heap.push(nd, v);
        }
      }
    }
  }
  return seeds;
}

/**
 * How much a km counts on each cell when provinces are laid: 1 on good land and less on land that
 * feeds few, so that provinces grow wider there. Null where all of it counts alike.
 */
function grainOf(mesh: Mesh, g: Geography, land: Land, size: WorldSize): Float32Array | null {
  const target = PROVINCE_TARGET_KM2[size];
  const widest = WIDEST_KM2[size];
  if (widest === undefined) return null;
  const n = mesh.cellCount;
  const grain = new Float32Array(n).fill(1);
  for (let c = 0; c < n; c++) {
    if (g.isLand[c] !== 1) continue;
    let people = land.capacity[c]!;
    let km2 = mesh.area[c]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (g.isLand[nb] !== 1) continue;
      people += land.capacity[nb]!;
      km2 += mesh.area[nb]!;
    }
    const wanted = (target * WELL_FED * km2) / Math.max(1e-6, people);
    grain[c] = Math.sqrt(target / Math.max(target, Math.min(widest, wanted)));
  }
  return grain;
}

/** Builds the CSR arrays of a symmetric relation given as `key = a * count + b` (a < b) -> km. */
function toCsr(
  count: number,
  pairs: Map<number, number>,
  keep: (km: number) => boolean,
): { start: Int32Array; list: Int32Array; km: Float32Array } {
  const rows: Array<Array<[number, number]>> = Array.from({ length: count }, () => []);
  for (const [key, km] of pairs) {
    if (!keep(km)) continue;
    const a = Math.floor(key / count);
    const b = key - a * count;
    rows[a]!.push([b, km]);
    rows[b]!.push([a, km]);
  }
  const start = new Int32Array(count + 1);
  for (let p = 0; p < count; p++) {
    rows[p]!.sort((x, y) => x[0] - y[0]);
    start[p + 1] = start[p]! + rows[p]!.length;
  }
  const list = new Int32Array(start[count]!);
  const km = new Float32Array(start[count]!);
  for (let p = 0; p < count; p++) {
    let i = start[p]!;
    for (const [q, d] of rows[p]!) {
      list[i] = q;
      km[i] = d;
      i++;
    }
  }
  return { start, list, km };
}

/**
 * Divides the land into provinces and finds their land borders and sea links. Deterministic and
 * random-free: `rng` (the "provinces" stream) is not drawn from, so nothing else can shift.
 *
 * 1. Each land component (cells connected through land, never lake cells) gets `max(1, round(area / target))` seeds (`placeSeeds`).
 * 2. Every land cell joins the seed it is cheapest to reach (`travelCost`), by multi-source Dijkstra over land.
 * 3. While a province is below 0.25 x target in a component of at least that size, the smallest
 *    (ties: lower id) merges into the neighbour it shares the longest border with (ties: lower id).
 * 4. Ids become dense, ordered by seat cell.
 * 5. Sea links: multi-source Dijkstra over sea and ocean cells (never lakes) from every coastal
 *    land cell, labelled by province; where two labels meet across an edge (at least one end is
 *    water), the route is `d1 + d2 + edge km`; the shortest per pair is kept if within `MAX_SEA_LINK_KM`.
 *
 * Land borders are summed Voronoi edge lengths between the two provinces' cells.
 */
export function computeProvinces(
  mesh: Mesh,
  g: Geography,
  land: Land,
  s: ResolvedSettings,
  // The stream is reserved: nothing here is random.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _rng: Prng,
): ProvinceMap {
  const n = mesh.cellCount;
  const target = PROVINCE_TARGET_KM2[s.size];
  const spacing = SEED_SPACING * Math.sqrt(target);
  const grain = grainOf(mesh, g, land, s.size);
  /** The area of a cell as it counts towards the size of a province. */
  const km2Of = (c: number): number =>
    grain === null ? mesh.area[c]! : mesh.area[c]! * grain[c]! * grain[c]!;
  const heap = new MinHeap(mesh.neighborList.length + n + 16);

  // 1. Seeds.
  const near = new Float64Array(n).fill(Infinity);
  // A landmass can join land through lake cells, so seeds go per land-only component.
  const comp = new Int32Array(n).fill(-1);
  const seatOf: number[] = [];
  const seatArea: number[] = [];
  for (let start = 0; start < n; start++) {
    if (g.isLand[start] !== 1 || comp[start]! >= 0) continue;
    const cells = [start];
    comp[start] = start;
    let compArea = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      compArea += km2Of(c);
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const v = mesh.neighborList[k]!;
        if (g.isLand[v] === 1 && comp[v]! < 0) {
          comp[v] = start;
          cells.push(v);
        }
      }
    }
    const wanted = Math.max(1, Math.round(compArea / target));
    for (const seat of placeSeeds(mesh, g, land, cells, wanted, spacing, near, heap, grain)) {
      seatOf.push(seat);
      seatArea.push(compArea);
    }
  }

  // 2. Growth.
  const dist = new Float64Array(n).fill(Infinity);
  const label = new Int32Array(n).fill(-1);
  heap.clear();
  seatOf.forEach((c, p) => {
    dist[c] = 0;
    label[c] = p;
    heap.push(0, c);
  });
  while (heap.size > 0) {
    const k = heap.peekKey();
    const u = heap.peekValue();
    heap.pop();
    if (k > dist[u]!) continue;
    for (let i = mesh.neighborStart[u]!; i < mesh.neighborStart[u + 1]!; i++) {
      const v = mesh.neighborList[i]!;
      if (g.isLand[v] !== 1) continue;
      const nd = k + travelCost(g, u, v, mesh.distance(u, v)) * (grain?.[v] ?? 1);
      if (nd < dist[v]!) {
        dist[v] = nd;
        label[v] = label[u]!;
        heap.push(nd, v);
      }
    }
  }

  // 3. Merging small provinces.
  const count = seatOf.length;
  const area = new Float64Array(count);
  const borders: Array<Map<number, number>> = Array.from({ length: count }, () => new Map());
  for (let c = 0; c < n; c++) {
    const p = label[c]!;
    if (p < 0) continue;
    area[p] = area[p]! + km2Of(c);
    for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
      const b = mesh.neighborList[i]!;
      const q = label[b]!;
      if (b < c || q < 0 || q === p) continue;
      const km = sideKm(mesh, c, b);
      borders[p]!.set(q, (borders[p]!.get(q) ?? 0) + km);
      borders[q]!.set(p, (borders[q]!.get(p) ?? 0) + km);
    }
  }
  const landmassOfProvince = seatOf.map((c) => g.landmassOf[c]!);
  const alive = new Uint8Array(count).fill(1);
  const into = new Int32Array(count).fill(-1);
  for (;;) {
    let small = -1;
    for (let p = 0; p < count; p++) {
      if (alive[p] !== 1) continue;
      if (area[p]! >= MIN_SHARE * target || seatArea[p]! < MIN_SHARE * target) continue;
      if (borders[p]!.size === 0) continue;
      if (small < 0 || area[p]! < area[small]!) small = p;
    }
    if (small < 0) break;
    let best = -1;
    let bestKm = -1;
    for (const [q, km] of borders[small]!) {
      if (km > bestKm || (km === bestKm && q < best)) {
        best = q;
        bestKm = km;
      }
    }
    for (const [r, km] of borders[small]!) {
      if (r === best) continue;
      borders[r]!.delete(small);
      borders[r]!.set(best, (borders[r]!.get(best) ?? 0) + km);
      borders[best]!.set(r, (borders[best]!.get(r) ?? 0) + km);
    }
    borders[best]!.delete(small);
    borders[small]!.clear();
    area[best] = area[best]! + area[small]!;
    alive[small] = 0;
    into[small] = best;
  }

  // 4. Dense ids ordered by seat.
  const survivors: number[] = [];
  for (let p = 0; p < count; p++) if (alive[p] === 1) survivors.push(p);
  survivors.sort((a, b) => seatOf[a]! - seatOf[b]!);
  const finalId = new Int32Array(count).fill(-1);
  survivors.forEach((p, id) => {
    finalId[p] = id;
  });
  const resolve = (p: number): number => {
    let q = p;
    while (into[q]! >= 0) q = into[q]!;
    return finalId[q]!;
  };

  const provinceOf = new Int32Array(n).fill(-1);
  const members: number[][] = survivors.map(() => []);
  for (let c = 0; c < n; c++) {
    if (label[c]! < 0) continue;
    const id = resolve(label[c]!);
    provinceOf[c] = id;
    members[id]!.push(c);
  }

  const isSeaWater = (c: number): boolean =>
    g.isLand[c] !== 1 &&
    g.waterBodies[g.waterBodyOf[c]!]?.kind !== "lake" &&
    g.waterBodyOf[c]! >= 0;

  const provinces: Province[] = survivors.map((p, id) => {
    let areaKm2 = 0;
    let capacity = 0;
    let coastal = false;
    for (const c of members[id]!) {
      areaKm2 += mesh.area[c]!;
      capacity += land.capacity[c]!;
      if (coastal) continue;
      for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
        if (isSeaWater(mesh.neighborList[i]!)) {
          coastal = true;
          break;
        }
      }
    }
    return {
      id,
      cells: Int32Array.from(members[id]!),
      seat: seatOf[p]!,
      landmass: landmassOfProvince[p]!,
      areaKm2,
      capacity,
      coastal,
    };
  });

  // Land borders between the final provinces.
  const total = provinces.length;
  const landPairs = new Map<number, number>();
  for (const [p, row] of borders.entries()) {
    if (alive[p] !== 1) continue;
    for (const [q, km] of row) {
      const a = finalId[p]!;
      const b = finalId[q]!;
      if (a < b) landPairs.set(a * total + b, km);
    }
  }
  const adj = toCsr(total, landPairs, (km) => km > 0);

  // 5. Sea links.
  const maxSea = MAX_SEA_LINK_KM[s.size];
  const sdist = new Float64Array(n).fill(Infinity);
  const slabel = new Int32Array(n).fill(-1);
  heap.clear();
  for (let c = 0; c < n; c++) {
    if (provinceOf[c]! < 0) continue;
    let coastal = false;
    for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
      if (isSeaWater(mesh.neighborList[i]!)) coastal = true;
    }
    if (!coastal) continue;
    sdist[c] = 0;
    slabel[c] = provinceOf[c]!;
    heap.push(0, c);
  }
  while (heap.size > 0) {
    const k = heap.peekKey();
    const u = heap.peekValue();
    heap.pop();
    if (k > sdist[u]!) continue;
    for (let i = mesh.neighborStart[u]!; i < mesh.neighborStart[u + 1]!; i++) {
      const v = mesh.neighborList[i]!;
      if (!isSeaWater(v)) continue;
      const nd = k + mesh.distance(u, v);
      if (nd <= maxSea && nd < sdist[v]!) {
        sdist[v] = nd;
        slabel[v] = slabel[u]!;
        heap.push(nd, v);
      }
    }
  }
  const seaPairs = new Map<number, number>();
  for (let u = 0; u < n; u++) {
    if (slabel[u]! < 0) continue;
    for (let i = mesh.neighborStart[u]!; i < mesh.neighborStart[u + 1]!; i++) {
      const v = mesh.neighborList[i]!;
      if (v < u || slabel[v]! < 0 || slabel[v] === slabel[u]) continue;
      if (g.isLand[u] === 1 && g.isLand[v] === 1) continue;
      const km = sdist[u]! + sdist[v]! + mesh.distance(u, v);
      if (km > maxSea) continue;
      const a = Math.min(slabel[u]!, slabel[v]!);
      const b = Math.max(slabel[u]!, slabel[v]!);
      const key = a * total + b;
      const old = seaPairs.get(key);
      if (old === undefined || km < old) seaPairs.set(key, km);
    }
  }
  const sea = toCsr(total, seaPairs, () => true);

  return {
    provinceOf,
    provinces,
    adjacencyStart: adj.start,
    adjacency: adj.list,
    borderKm: adj.km,
    seaLinkStart: sea.start,
    seaLinks: sea.list,
    seaKm: sea.km,
  };
}
