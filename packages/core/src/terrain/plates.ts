import type { Mesh } from "../geometry/mesh";
import { TAU, dcos, dlog, dsin } from "../math/dmath";
import { fbm } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";
import type { ResolvedSettings } from "../world/settings";
import { knownWorld } from "./known-world";

export interface Plate {
  id: number;
  continental: boolean;
  /** Drift velocity, relative units (speed in [0.3, 1]). */
  driftX: number;
  driftY: number;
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

/** Weights of the number of continents: 1, 2, 3 or 4. */
const CONTINENT_WEIGHTS = [0.1, 0.35, 0.35, 0.2];
/** Every continent gets at least this share of the crust it is drawn. */
const SHARE_FLOOR = 0.1;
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

/**
 * Bends the plate map by a smooth domain warp: each cell takes the plate of the cell at its warped
 * position (a plate's seed cell always starts in its own plate). Each plate keeps only its largest
 * connected piece, which need not contain the seed cell; cells of its other pieces are given to the
 * neighbouring plates by a flood from the kept cells, so plates stay contiguous.
 */
function warpPlates(
  mesh: Mesh,
  plateOf: Uint16Array,
  seeds: number[],
  count: number,
  rng: Prng,
): void {
  const n = mesh.cellCount;
  const noise = createNoise2D(rng);
  const size = Math.sqrt((mesh.width * mesh.height) / count);
  const amplitude = PLATE_WARP * size;
  const scale = PLATE_WARP_SCALE * size;
  const warped = new Uint16Array(n);
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    const wx = x + amplitude * fbm(noise, x / scale, y / scale, PLATE_WARP_OCTAVES);
    const wy = y + amplitude * fbm(noise, x / scale + 43.1, y / scale + 17.7, PLATE_WARP_OCTAVES);
    const src = mesh.cellAt(
      Math.min(mesh.width, Math.max(0, wx)),
      Math.min(mesh.height, Math.max(0, wy)),
    );
    warped[c] = plateOf[src >= 0 ? src : c]!;
  }
  for (let p = 0; p < count; p++) warped[seeds[p]!] = p;
  // Connected pieces of each plate; only the largest (the first found on ties) is kept.
  const piece = new Int32Array(n).fill(-1);
  const keep = new Int32Array(count).fill(-1);
  const keepSize = new Int32Array(count);
  const cells: number[] = [];
  let pieces = 0;
  for (let start = 0; start < n; start++) {
    if (piece[start] !== -1) continue;
    const p = warped[start]!;
    cells.length = 0;
    cells.push(start);
    piece[start] = pieces;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (piece[nb] === -1 && warped[nb] === p) {
          piece[nb] = pieces;
          cells.push(nb);
        }
      }
    }
    if (cells.length > keepSize[p]!) {
      keepSize[p] = cells.length;
      keep[p] = pieces;
    }
    pieces++;
  }
  const queue: number[] = [];
  for (let c = 0; c < n; c++) {
    if (piece[c] === keep[warped[c]!]) {
      plateOf[c] = warped[c]!;
      queue.push(c);
    } else {
      plateOf[c] = 0xffff;
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (plateOf[nb] === 0xffff) {
        plateOf[nb] = plateOf[c]!;
        queue.push(nb);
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
 * gives each plate a drift vector.
 *
 * The number of continents k is drawn (1 to 4, weights CONTINENT_WEIGHTS) and
 * each gets a share of the crust from a flat Dirichlet draw (one dominant
 * continent with smaller ones is common, near-equal ones happen), floored at
 * SHARE_FLOOR. A continent is one plate or several adjacent plates, and no two
 * continents share a plate boundary, so oceanic crust always lies between
 * them. Their crust inside the known world adds up to about the crust the land
 * needs (`landFraction / CRUST_LAND_SHARE` of the known world's area), with
 * plates lying inside the known world preferred, so continents are not cut by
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
  const drawnK = drawContinentCount(continentRng);
  const draws: number[] = [];
  for (let i = 0; i < CONTINENT_WEIGHTS.length; i++) draws.push(-dlog(1 - continentRng.next()));
  // The drawn count first, then fewer continents until a layout holds the target crust within
  // TOLERANCE. If none does, the layout with the lowest score over every count tried is kept.
  let layout: Layout | null = null;
  for (let k = drawnK; k >= 1; k--) {
    const shares = continentShares(draws.slice(0, k));
    const best = bestLayout(k, shares, target, known, total, adjacent, order, continentRng);
    if (best !== null && (layout === null || best.score < layout.score)) layout = best;
    if (best !== null && Math.abs(best.crust - target) <= TOLERANCE * target) {
      layout = best;
      break;
    }
  }

  const plates: Plate[] = [];
  for (let p = 0; p < count; p++) {
    const angle = rng.range(0, TAU);
    const speed = rng.range(0.3, 1);
    plates.push({
      id: p,
      continental: layout !== null && layout.continental[p] === 1,
      driftX: dcos(angle) * speed,
      driftY: dsin(angle) * speed,
    });
  }
  return { plateOf, plates };
}

/**
 * The number of continents of a world, 1 to 4 (weights CONTINENT_WEIGHTS): the first draw of the
 * "continents" fork of the plates stream. Internal, exported for tests only.
 */
export function drawContinentCount(continentRng: Prng): number {
  return 1 + continentRng.weightedIndex(CONTINENT_WEIGHTS);
}

/** Shares of the crust per continent, largest first: `draws` normalised, floored at SHARE_FLOOR. */
function continentShares(draws: number[]): number[] {
  let sum = 0;
  for (const d of draws) sum += d;
  const raw = draws.map((d) => Math.max(SHARE_FLOOR, d / sum));
  let floored = 0;
  for (const r of raw) floored += r;
  return raw.map((r) => r / floored).sort((a, b) => b - a);
}

/**
 * The best of ATTEMPTS random layouts of k separate continents: each starts from a plate that
 * touches no other continent, preferring large plates inside the known world, then grows by
 * adjacent plates that touch no other continent while that brings it closer to its share of the
 * target. Scored by the distance to the target, the crust cut off by the frame and the distance to
 * the shares. Null if no attempt fits k continents.
 */
function bestLayout(
  k: number,
  shares: number[],
  target: number,
  known: Float64Array,
  total: Float64Array,
  adjacent: Uint8Array,
  order: number[],
  rng: Prng,
): Layout | null {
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
        if (group[p] === -1 && near[p] === 0 && known[p]! > 0) {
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
        if (group[p] !== -1 || known[p] === 0 || near[p] !== 1 << g) continue;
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
