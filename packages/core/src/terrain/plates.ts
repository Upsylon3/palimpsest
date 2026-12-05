import type { Mesh } from "../geometry/mesh";
import { TAU, dcos, dsin } from "../math/dmath";
import type { Prng } from "../rng/prng";
import type { ResolvedSettings } from "../world/settings";

export interface Plate {
  id: number;
  continental: boolean;
  /** Drift velocity, relative units (speed in [0.3, 1]). */
  driftX: number;
  driftY: number;
}

export interface PlateMap {
  plateOf: Uint16Array;
  plates: Plate[];
}

/**
 * Share of the continental crust in the known world that stands above sea level; the rest floods
 * as shelf sea. Land is built from continental crust, so the known world holds `landFraction /
 * CRUST_LAND_SHARE` of the map's area as continental crust.
 */
export const CRUST_LAND_SHARE = 0.8;

/**
 * The known world, for choosing continental plates: cells farther than KNOWN_EDGE times
 * min(width, height) from the map edge, corners rounded with radius KNOWN_CORNER times it. This is
 * about the mean width of the open-ocean frame that elevation draws; elevation then moves the
 * crust border to fit the exact frame.
 */
const KNOWN_EDGE = 0.115;
const KNOWN_CORNER = 0.4;
/** Plate areas are compared in units of the map area divided by this. */
const AREA_UNITS = 4000;

/**
 * Splits the mesh into `s.plateCount` contiguous plates by a randomised
 * multi-source flood fill, then marks plates continental so that their area
 * inside the known world comes as close as any choice of plates can to the
 * crust the land needs (`landFraction / CRUST_LAND_SHARE` of the map), and
 * gives each a drift vector. Among the closest choices, plates earlier in a
 * random order are preferred. `s.continentalShare` is not used.
 */
export function assignPlates(mesh: Mesh, s: ResolvedSettings, rng: Prng): PlateMap {
  const n = mesh.cellCount;
  const count = Math.min(s.plateCount, n);
  const plateOf = new Uint16Array(n).fill(0xffff);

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

  // Continental plates: the subset whose known-world area is closest to the target, by an exact
  // subset sum over whole area units.
  const side = Math.min(mesh.width, mesh.height);
  const corner = KNOWN_CORNER * side;
  const known = new Float64Array(count);
  let totalArea = 0;
  for (let c = 0; c < n; c++) {
    const x = mesh.x[c]!;
    const y = mesh.y[c]!;
    totalArea += mesh.area[c]!;
    const fx = Math.max(0, corner - x, x - (mesh.width - corner));
    const fy = Math.max(0, corner - y, y - (mesh.height - corner));
    if (corner - Math.sqrt(fx * fx + fy * fy) > KNOWN_EDGE * side) {
      known[plateOf[c]!]! += mesh.area[c]!;
    }
  }
  const order: number[] = [];
  for (let p = 0; p < count; p++) order.push(p);
  rng.shuffle(order);
  const unit = totalArea / AREA_UNITS;
  const units = order.map((p) => Math.round(known[p]! / unit));
  let sum = 0;
  for (const u of units) sum += u;
  // reach[j * (sum + 1) + v] = 1 if plates order[j..] can add up to exactly v units.
  const width = sum + 1;
  const reach = new Uint8Array((count + 1) * width);
  reach[count * width] = 1;
  for (let j = count - 1; j >= 0; j--) {
    const u = units[j]!;
    for (let v = 0; v <= sum; v++) {
      reach[j * width + v] =
        reach[(j + 1) * width + v]! | (v >= u ? reach[(j + 1) * width + v - u]! : 0);
    }
  }
  const target = (s.landFraction * AREA_UNITS) / CRUST_LAND_SHARE;
  let best = 0;
  for (let v = 1; v <= sum; v++) {
    // Ties go to the larger total: too much crust floods as shelf, too little lifts sea floor.
    if (reach[v] === 1 && Math.abs(v - target) <= Math.abs(best - target)) best = v;
  }
  const continental = new Uint8Array(count);
  let left = best;
  for (let j = 0; j < count; j++) {
    const u = units[j]!;
    if (u <= left && reach[(j + 1) * width + left - u] === 1) {
      continental[order[j]!] = 1;
      left -= u;
    }
  }

  const plates: Plate[] = [];
  for (let p = 0; p < count; p++) {
    const angle = rng.range(0, TAU);
    const speed = rng.range(0.3, 1);
    plates.push({
      id: p,
      continental: continental[p] === 1,
      driftX: dcos(angle) * speed,
      driftY: dsin(angle) * speed,
    });
  }
  return { plateOf, plates };
}
