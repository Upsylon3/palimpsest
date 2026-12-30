import type { Mesh } from "../geometry/mesh";
import { onEdge } from "../geometry/place";
import { accumulate, computeDrainage } from "../hydrology/drainage";
import type { ResolvedSettings, WorldSize } from "../world/settings";

/** Erosion passes per world size. */
const ITERATIONS: Record<WorldSize, number> = {
  tiny: 10,
  standard: 20,
  deep: 20,
  planet: 20,
  "tiny-planet": 10,
};

/**
 * Stream-power erodibility, folded with the time step, in m^0.5 per pass: each pass cuts a
 * cell by the implicit fraction F / (1 + F) of its height above its downstream neighbour,
 * with F = K * sqrt(drainage area in km²) / (distance to that neighbour in m).
 */
const K = 12;

/**
 * Talus slope (rise over run) above which thermal relaxation moves material downhill. Ordinary
 * flanks at 15 km spacing stay well below it (the 99th percentile of land steps is about
 * 0.03), so only isolated spikes and cliffs are trimmed.
 */
const TALUS_SLOPE = 0.08;

/** Share of the excess height moved to the lowest neighbour per pass. */
const THERMAL_RATE = 0.25;

/** Land never drops below this (or below its own starting height if that is lower), m. */
const LAND_FLOOR = 1;

/**
 * Carves drainage valleys into land with a light stream-power pass (implicit scheme of Braun
 * and Willett 2013) followed by thermal relaxation of over-steep slopes. Sea cells (below 0)
 * are never changed and count as sea level (0), not their depth, for the land that drains or
 * slides into them; land never crosses sea level. Returns a new array; draws no randomness.
 */
export function erode(mesh: Mesh, elevation: Float32Array, s: ResolvedSettings): Float32Array {
  const n = mesh.cellCount;
  if (elevation.length !== n) {
    throw new RangeError(`elevation has length ${elevation.length}, expected ${n}`);
  }
  const floor = new Float32Array(n);
  const isOutlet = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    const e = elevation[c]!;
    floor[c] = e >= 0 ? Math.min(e, LAND_FLOOR) : e;
    isOutlet[c] = e < 0 || onEdge(mesh, c) ? 1 : 0;
  }

  let h = Float32Array.from(elevation);
  let next = new Float32Array(n);
  const { neighborStart, neighborList } = mesh;

  for (let pass = 0; pass < ITERATIONS[s.size]; pass++) {
    const drainage = computeDrainage(mesh, h, isOutlet);
    const area = accumulate(mesh, drainage, mesh.area);
    const { downhill, order } = drainage;

    // Downstream before upstream, so each cell sees its receiver's new height.
    for (let k = order.length - 1; k >= 0; k--) {
      const c = order[k]!;
      if (elevation[c]! < 0) continue;
      const down = downhill[c]!;
      const hc = h[c]!;
      // A sea receiver is a base level at sea level, not at its depth.
      const hd = elevation[down]! < 0 ? 0 : h[down]!;
      if (hc <= hd) continue;
      const f = (K * Math.sqrt(area[c]!)) / (mesh.distance(c, down) * 1000);
      h[c] = Math.max(floor[c]!, (hc + f * hd) / (1 + f));
    }

    // Thermal relaxation, reading `h` and writing `next`.
    next.set(h);
    for (let c = 0; c < n; c++) {
      if (elevation[c]! < 0) continue;
      const hc = h[c]!;
      let lowest = -1;
      let lowestH = hc;
      for (let j = neighborStart[c]!; j < neighborStart[c + 1]!; j++) {
        const m = neighborList[j]!;
        const hm = elevation[m]! < 0 ? 0 : h[m]!;
        if (hm < lowestH) {
          lowestH = hm;
          lowest = m;
        }
      }
      if (lowest < 0) continue;
      const dist = mesh.distance(c, lowest) * 1000;
      const excess = (hc - lowestH) / dist - TALUS_SLOPE;
      if (excess <= 0) continue;
      const moved = THERMAL_RATE * excess * dist;
      // The clamp reads `next`, which may already hold material an earlier cell slid onto `c`
      // this pass: the result depends on cell order, but only where the floor stops the drop.
      next[c] = Math.max(floor[c]!, next[c]! - moved);
      if (elevation[lowest]! >= 0) next[lowest] = next[lowest]! + moved;
    }
    // Deposited material never lifts a cell above its starting height.
    for (let c = 0; c < n; c++) if (next[c]! > elevation[c]!) next[c] = elevation[c]!;
    const t = h;
    h = next;
    next = t;
  }
  return h;
}
