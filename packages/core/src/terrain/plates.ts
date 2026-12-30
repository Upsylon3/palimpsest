import { createMapNoise, type MapNoise } from "../geometry/map-noise";
import type { Mesh, MeshData, RoundMeshData } from "../geometry/mesh";
import { cellAway, surfaceKm2, type Place } from "../geometry/place";
import { TAU, dcos, dlog, dsin } from "../math/dmath";
import type { Prng } from "../rng/prng";
import type { ResolvedSettings } from "../world/settings";
import { knownWorld } from "./known-world";

export interface Plate {
  id: number;
  continental: boolean;
  /** Drift velocity on a flat map, relative units (speed in [0.3, 1]); 0 on a planet. */
  driftX: number;
  driftY: number;
  /**
   * On a planet: the axis through its middle that the plate turns about, as long as the plate is
   * fast a quarter of the way round from it (0.4 to 1.3, in the same units).
   */
  axis?: Place;
}

/** Which way a plate moves at one of its cells, and how fast, relative units. */
export function driftAt(
  mesh: MeshData,
  plate: Plate,
  cell: number,
): { east: number; south: number } {
  if (mesh.kind === "flat" || plate.axis === undefined) {
    return { east: plate.driftX, south: plate.driftY };
  }
  const { axis } = plate;
  const x = mesh.spaceX[cell]! / mesh.radius;
  const y = mesh.spaceY[cell]! / mesh.radius;
  const z = mesh.spaceZ[cell]! / mesh.radius;
  const vx = axis.y * z - axis.z * y;
  const vy = axis.z * x - axis.x * z;
  const vz = axis.x * y - axis.y * x;
  // East and south of the cell, as in `wayTo` (geometry/place.ts).
  const out = Math.sqrt(x * x + y * y) || 1;
  return {
    east: (x * vy - y * vx) / out,
    south: (z * (x * vx + y * vy) - out * out * vz) / out,
  };
}

/**
 * Each cell's plate. It does not say which continental plates touch to form one continent: the
 * elevation stage finds those again (`labelContinents` in coastline.ts).
 */
export interface PlateMap {
  plateOf: Uint16Array;
  plates: Plate[];
}

/**
 * Share of the continental crust in the known world that stands above sea level; the rest floods
 * as shelf sea. Land is built from continental crust, so the known world holds `landFraction /
 * CRUST_LAND_SHARE` of its own area as continental crust.
 */
export const CRUST_LAND_SHARE = 0.8;

/**
 * Continents of a map and of a planet: the weights of their number (1, 2, 3 ...), the least share
 * of the crust that each gets, and how often one may touch an earlier one.
 */
const CONTINENTS = {
  flat: { weights: [0.1, 0.35, 0.35, 0.2], floor: 0.1, touching: 0 },
  round: { weights: [0, 0, 0.05, 0.2, 0.3, 0.3, 0.15], floor: 0.05, touching: 0.4 },
};
/** Random layouts tried for each number of continents; the best one is kept. */
const ATTEMPTS = 64;
/**
 * A layout is feasible when its crust in the known world is within this share of the target;
 * elevation moves the crust border to make up the rest.
 */
const TOLERANCE = 0.25;
/** Score weights: crust outside the known world (cut by the frame), and sizes off their shares. */
const OUTSIDE_WEIGHT = 3;
const SHARE_WEIGHT = 0.5;
/**
 * Plates are bent by a domain warp of amplitude PLATE_WARP and scale PLATE_WARP_SCALE, both in
 * typical plate sizes (the side of a square of a plate's mean area), with PLATE_WARP_OCTAVES
 * octaves, so their boundaries (and the coasts, ranges and arcs that follow them) curve instead of
 * running straight between flood-fill corners, alike at every world size.
 */
const PLATE_WARP = 0.7;
const PLATE_WARP_SCALE = 1.0;
const PLATE_WARP_OCTAVES = 3;
/** Where the other parts of the warp are read. */
const PLATE_WARP_ASIDE = { shift: [43.1, 17.7] } as const;
const PLATE_WARP_AGAIN = { shift: [11.9, 71.3] } as const;

/** Where a warp of up to `by` km a way, in waves of `km`, moves a cell of a planet to. */
export function warpedPlace(
  mesh: RoundMeshData,
  cell: number,
  noise: MapNoise,
  by: number,
  km: number,
): Place {
  return {
    x: mesh.spaceX[cell]! + by * noise.at(cell, km, PLATE_WARP_OCTAVES),
    y: mesh.spaceY[cell]! + by * noise.at(cell, km, PLATE_WARP_OCTAVES, PLATE_WARP_ASIDE),
    z: mesh.spaceZ[cell]! + by * noise.at(cell, km, PLATE_WARP_OCTAVES, PLATE_WARP_AGAIN),
  };
}

/**
 * Bends the plate map by a smooth domain warp: each cell takes the plate of the cell at its warped
 * position (a plate's seed cell always starts in its own plate, but need not stay in it).
 */
function warpPlates(
  mesh: Mesh,
  plateOf: Uint16Array,
  seeds: number[],
  count: number,
  rng: Prng,
): void {
  const n = mesh.cellCount;
  const noise = createMapNoise(mesh, rng);
  const size = Math.sqrt(surfaceKm2(mesh) / count);
  const amplitude = PLATE_WARP * size;
  const scale = PLATE_WARP_SCALE * size;
  const warped = new Uint16Array(n);
  for (let c = 0; c < n; c++) {
    if (mesh.kind === "round") {
      warped[c] = plateOf[mesh.cellAt(warpedPlace(mesh, c, noise, amplitude, scale), c)]!;
      continue;
    }
    const east = amplitude * noise.at(c, scale, PLATE_WARP_OCTAVES);
    const south = amplitude * noise.at(c, scale, PLATE_WARP_OCTAVES, PLATE_WARP_ASIDE);
    warped[c] = plateOf[cellAway(mesh, c, east, south)]!;
  }
  for (let p = 0; p < count; p++) warped[seeds[p]!] = p;
  plateOf.set(warped);
  joinPieces(mesh, plateOf, count);
}

/**
 * Leaves each plate only its largest connected piece (the first found on ties). The cells of the
 * others go to the plates next to them, by a flood from the kept cells.
 */
export function joinPieces(mesh: Mesh, plateOf: Uint16Array, count: number): void {
  const { cellCount: n, neighborStart, neighborList } = mesh;
  const piece = new Int32Array(n).fill(-1);
  const keep = new Int32Array(count).fill(-1);
  const keepSize = new Int32Array(count);
  const cells = new Uint32Array(n);
  let pieces = 0;
  for (let start = 0; start < n; start++) {
    if (piece[start] !== -1) continue;
    const p = plateOf[start]!;
    let size = 0;
    cells[size++] = start;
    piece[start] = pieces;
    for (let i = 0; i < size; i++) {
      const c = cells[i]!;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (piece[nb] === -1 && plateOf[nb] === p) {
          piece[nb] = pieces;
          cells[size++] = nb;
        }
      }
    }
    if (size > keepSize[p]!) {
      keepSize[p] = size;
      keep[p] = pieces;
    }
    pieces++;
  }
  let kept = 0;
  for (let c = 0; c < n; c++) {
    if (piece[c] === keep[plateOf[c]!]) cells[kept++] = c;
    else plateOf[c] = 0xffff;
  }
  for (let i = 0; i < kept; i++) {
    const c = cells[i]!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (plateOf[nb] === 0xffff) {
        plateOf[nb] = plateOf[c]!;
        cells[kept++] = nb;
      }
    }
  }
}

interface Layout {
  continental: Uint8Array;
  crust: number;
  score: number;
}

/**
 * Splits the mesh into `s.plateCount` contiguous plates by a randomised
 * multi-source flood fill, bends them with a smooth domain warp (see
 * PLATE_WARP), gathers continental plates into a few separate continents, and
 * gives each plate a drift vector, or on a planet an axis to turn about.
 *
 * The number of continents k is drawn (CONTINENTS) and each gets a share of the
 * crust from a flat Dirichlet draw (one dominant continent with smaller ones is
 * common, near-equal ones happen), with a floor. A continent is one plate or
 * several adjacent plates. On a map no two continents share a plate boundary,
 * so oceanic crust always lies between them; on a planet each after the first
 * may touch an earlier one. Their crust inside the known world adds up to about
 * the crust the land needs (`landFraction / CRUST_LAND_SHARE` of the known
 * world's area), with plates lying inside the known world preferred, so continents are not cut by
 * the open-ocean frame. When no layout of k separate continents comes within
 * TOLERANCE of that, k - 1 are tried. `s.continentalShare` is not used.
 */
export function assignPlates(mesh: Mesh, s: ResolvedSettings, rng: Prng): PlateMap {
  const n = mesh.cellCount;
  const count = Math.min(s.plateCount, n);
  const plateOf = new Uint16Array(n).fill(0xffff);
  const continentRng = rng.fork("continents");

  // Distinct seed cells.
  const chosen = new Uint8Array(n);
  const seeds: number[] = [];
  while (seeds.length < count) {
    const c = rng.int(0, n - 1);
    if (chosen[c]) continue;
    chosen[c] = 1;
    seeds.push(c);
  }

  // Frontier entries are (cell, plate) pairs; a random one is taken each step.
  const frontierCell: number[] = [];
  const frontierPlate: number[] = [];
  // Seeds are claimed up front so that no plate can lose its own seed cell.
  for (let p = 0; p < count; p++) plateOf[seeds[p]!] = p;
  for (let p = 0; p < count; p++) {
    const cell = seeds[p]!;
    for (let k = mesh.neighborStart[cell]!; k < mesh.neighborStart[cell + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (plateOf[nb] === 0xffff) {
        frontierCell.push(nb);
        frontierPlate.push(p);
      }
    }
  }
  while (frontierCell.length > 0) {
    const i = rng.int(0, frontierCell.length - 1);
    const cell = frontierCell[i]!;
    const plate = frontierPlate[i]!;
    const last = frontierCell.length - 1;
    frontierCell[i] = frontierCell[last]!;
    frontierPlate[i] = frontierPlate[last]!;
    frontierCell.pop();
    frontierPlate.pop();
    if (plateOf[cell] !== 0xffff) continue;
    plateOf[cell] = plate;
    for (let k = mesh.neighborStart[cell]!; k < mesh.neighborStart[cell + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (plateOf[nb] === 0xffff) {
        frontierCell.push(nb);
        frontierPlate.push(plate);
      }
    }
  }

  warpPlates(mesh, plateOf, seeds, count, rng.fork("warp"));

  // Plate areas (inside the known world and in all) and adjacency.
  const world = knownWorld(mesh, s);
  const known = new Float64Array(count);
  const total = new Float64Array(count);
  const adjacent = new Uint8Array(count * count);
  for (let c = 0; c < n; c++) {
    const p = plateOf[c]!;
    total[p]! += mesh.area[c]!;
    if (world.inKnown[c] === 1) known[p]! += mesh.area[c]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const q = plateOf[mesh.neighborList[k]!]!;
      if (q !== p) adjacent[p * count + q] = 1;
    }
  }
  // Kept from the earlier selection so that the drift draws below do not shift; it also sets the
  // order in which plates are offered to the continents.
  const order: number[] = [];
  for (let p = 0; p < count; p++) order.push(p);
  rng.shuffle(order);

  const target = (s.landFraction * world.area) / CRUST_LAND_SHARE;
  const { weights, floor, touching } = CONTINENTS[mesh.kind];
  const drawnK = drawContinentCount(continentRng, mesh.kind);
  const draws: number[] = [];
  for (let i = 0; i < weights.length; i++) draws.push(-dlog(1 - continentRng.next()));
  // The drawn count first, then fewer continents until a layout holds the target crust within
  // TOLERANCE. If none does, the layout with the lowest score over every count tried is kept.
  let layout: Layout | null = null;
  for (let k = drawnK; k >= 1; k--) {
    const shares = continentShares(draws.slice(0, k), floor);
    const friends = friendsOf(k, touching, continentRng);
    const best = bestLayout(shares, friends, target, known, total, adjacent, order, continentRng);
    if (best !== null && (layout === null || best.score < layout.score)) layout = best;
    if (best !== null && Math.abs(best.crust - target) <= TOLERANCE * target) {
      layout = best;
      break;
    }
  }

  const plates: Plate[] = [];
  for (let p = 0; p < count; p++) {
    const continental = layout !== null && layout.continental[p] === 1;
    const angle = rng.range(0, TAU);
    if (mesh.kind === "round") {
      const up = rng.range(-1, 1);
      const out = Math.sqrt(1 - up * up);
      const speed = rng.range(0.4, 1.3);
      const axis = { x: dcos(angle) * out * speed, y: dsin(angle) * out * speed, z: up * speed };
      plates.push({ id: p, continental, driftX: 0, driftY: 0, axis });
      continue;
    }
    const speed = rng.range(0.3, 1);
    plates.push({
      id: p,
      continental,
      driftX: dcos(angle) * speed,
      driftY: dsin(angle) * speed,
    });
  }
  return { plateOf, plates };
}

/**
 * The number of continents of a world: the first draw of the "continents" fork of the plates
 * stream. Internal, exported for tests only.
 */
export function drawContinentCount(continentRng: Prng, kind: Mesh["kind"] = "flat"): number {
  return 1 + continentRng.weightedIndex(CONTINENTS[kind].weights);
}

/** With which others each of `k` continents may touch, a bit for each: some with one before them. */
function friendsOf(k: number, touching: number, rng: Prng): Uint8Array {
  const friends = new Uint8Array(k);
  if (touching === 0) return friends;
  for (let g = 1; g < k; g++) {
    if (!rng.chance(touching)) continue;
    const h = rng.int(0, g - 1);
    friends[g]! |= 1 << h;
    friends[h]! |= 1 << g;
  }
  return friends;
}

/** Shares of the crust per continent, largest first: `draws` normalised, none much below `floor`. */
function continentShares(draws: number[], floor: number): number[] {
  let sum = 0;
  for (const d of draws) sum += d;
  const raw = draws.map((d) => Math.max(floor, d / sum));
  let floored = 0;
  for (const r of raw) floored += r;
  return raw.map((r) => r / floored).sort((a, b) => b - a);
}

/**
 * The best of ATTEMPTS random layouts of a continent for each of `shares`: each starts from a plate
 * that touches no other continent but its `friends`, preferring large plates inside the known world,
 * then grows by adjacent plates of the same kind while that brings it closer to its share of the
 * target. Scored by the distance to the target, the crust cut off by the frame and the distance to
 * the shares. Null if no attempt fits them all.
 */
function bestLayout(
  shares: number[],
  friends: Uint8Array,
  target: number,
  known: Float64Array,
  total: Float64Array,
  adjacent: Uint8Array,
  order: number[],
  rng: Prng,
): Layout | null {
  const k = shares.length;
  const count = known.length;
  const group = new Int8Array(count);
  const near = new Uint8Array(count);
  const weights = new Float64Array(count);
  const sizes = new Float64Array(k);
  const active = new Uint8Array(k);
  let best: Layout | null = null;
  const add = (p: number, g: number): void => {
    group[p] = g;
    sizes[g]! += known[p]!;
    for (let q = 0; q < count; q++) if (adjacent[p * count + q] === 1) near[q]! |= 1 << g;
  };
  // Preference for a plate: its known-world area, times the square of the share of it that lies
  // inside the known world.
  const appeal = (p: number): number => {
    const inside = known[p]! / total[p]!;
    return known[p]! * inside * inside;
  };
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    group.fill(-1);
    near.fill(0);
    sizes.fill(0);
    let fits = true;
    for (let g = 0; g < k && fits; g++) {
      weights.fill(0);
      let any = false;
      for (let i = 0; i < count; i++) {
        const p = order[i]!;
        if (group[p] === -1 && (near[p]! & ~friends[g]!) === 0 && known[p]! > 0) {
          weights[i] = appeal(p);
          any = any || weights[i]! > 0;
        }
      }
      if (any) add(order[rng.weightedIndex(weights)]!, g);
      else fits = false;
    }
    if (!fits) continue;
    active.fill(1);
    for (;;) {
      // The continent furthest below its share grows next.
      let g = -1;
      let deficit = 0;
      for (let h = 0; h < k; h++) {
        const want = shares[h]! * target;
        const d = (want - sizes[h]!) / want;
        if (active[h] === 1 && d > deficit) {
          deficit = d;
          g = h;
        }
      }
      if (g < 0) break;
      const want = shares[g]! * target;
      weights.fill(0);
      let any = false;
      for (let i = 0; i < count; i++) {
        const p = order[i]!;
        const others = near[p]! & ~friends[g]!;
        if (group[p] !== -1 || known[p] === 0 || others !== 1 << g) continue;
        if (Math.abs(sizes[g]! + known[p]! - want) < Math.abs(sizes[g]! - want)) {
          weights[i] = appeal(p);
          any = any || weights[i]! > 0;
        }
      }
      if (any) add(order[rng.weightedIndex(weights)]!, g);
      else active[g] = 0;
    }
    let crust = 0;
    let all = 0;
    for (let p = 0; p < count; p++) {
      if (group[p]! < 0) continue;
      crust += known[p]!;
      all += total[p]!;
    }
    let off = 0;
    for (let g = 0; g < k; g++) off += Math.abs(sizes[g]! / crust - shares[g]!);
    const score =
      Math.abs(crust - target) / target +
      (OUTSIDE_WEIGHT * (all - crust)) / all +
      SHARE_WEIGHT * off;
    if (best === null || score < best.score) {
      const continental = new Uint8Array(count);
      for (let p = 0; p < count; p++) continental[p] = group[p]! >= 0 ? 1 : 0;
      best = { continental, crust, score };
    }
  }
  return best;
}
