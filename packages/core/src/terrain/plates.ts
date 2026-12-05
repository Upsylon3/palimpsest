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
 * Splits the mesh into `s.plateCount` contiguous plates by a randomised
 * multi-source flood fill, then marks plates continental (in random order) until
 * their area share reaches `s.continentalShare`, and gives each a drift vector.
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

  // Continental plates, in random order, until the area share is reached.
  const plateArea = new Float64Array(count);
  let totalArea = 0;
  for (let c = 0; c < n; c++) {
    plateArea[plateOf[c]!]! += mesh.area[c]!;
    totalArea += mesh.area[c]!;
  }
  const order: number[] = [];
  for (let p = 0; p < count; p++) order.push(p);
  rng.shuffle(order);
  const continental = new Uint8Array(count);
  let share = 0;
  for (const p of order) {
    if (share >= s.continentalShare) break;
    // Take the plate unless skipping it leaves the share closer to the target.
    const next = share + plateArea[p]! / totalArea;
    if (next - s.continentalShare > s.continentalShare - share && share > 0) continue;
    continental[p] = 1;
    share = next;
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
