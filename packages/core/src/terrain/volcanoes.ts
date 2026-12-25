/**
 * Volcanoes: they stand where a plate under the sea goes under another, on the highest ground
 * near that edge. Found once the land is done, from the plates and the heights alone.
 */
import type { Mesh } from "../geometry/mesh";
import { ISLAND_ARC, OCEAN_CONTINENT_LAND, classifyBoundaries } from "./boundary-stress";
import type { PlateMap } from "./plates";

export const VOLCANO_RULES = {
  /** The plates close in at this speed or faster (a plate alone drifts at up to 1)... */
  speed: 1,
  /** ...and a volcano stands so far from their edge at the most, km, on ground so high, m. */
  reach: 180,
  height: 500,
  /** Two of them are at least so far apart, km. */
  apart: 400,
};

/**
 * The cells of the volcanoes, ascending: the highest land cells within `reach` km of an edge where
 * a sea plate goes under a continent or another sea plate, each `apart` km or more from the higher
 * ones.
 */
export function findVolcanoes(
  mesh: Mesh,
  plates: PlateMap,
  elevation: Float32Array,
  isLand: Uint8Array,
): Int32Array {
  const n = mesh.cellCount;
  const isContinental = Uint8Array.from(plates.plateOf, (p) =>
    plates.plates[p]!.continental ? 1 : 0,
  );
  const { type, smooth } = classifyBoundaries(mesh, plates, isContinental);

  // How far each cell lies from such an edge, over its own plate's cells or any other's.
  const km = new Float64Array(n).fill(Infinity);
  let front: number[] = [];
  for (let c = 0; c < n; c++) {
    if (type[c] !== OCEAN_CONTINENT_LAND && type[c] !== ISLAND_ARC) continue;
    if (smooth[c]! < VOLCANO_RULES.speed) continue;
    km[c] = 0;
    front.push(c);
  }
  while (front.length > 0) {
    const next = new Set<number>();
    for (const c of front) {
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        const dx = mesh.x[nb]! - mesh.x[c]!;
        const dy = mesh.y[nb]! - mesh.y[c]!;
        const far = km[c]! + Math.sqrt(dx * dx + dy * dy);
        if (far > VOLCANO_RULES.reach || far >= km[nb]!) continue;
        km[nb] = far;
        next.add(nb);
      }
    }
    front = [...next];
  }

  const near: number[] = [];
  for (let c = 0; c < n; c++) {
    if (isLand[c] === 1 && km[c]! < Infinity && elevation[c]! >= VOLCANO_RULES.height) near.push(c);
  }
  near.sort((a, b) => elevation[b]! - elevation[a]! || a - b);
  const out: number[] = [];
  const apart2 = VOLCANO_RULES.apart * VOLCANO_RULES.apart;
  for (const c of near) {
    const clear = out.every((v) => {
      const dx = mesh.x[v]! - mesh.x[c]!;
      const dy = mesh.y[v]! - mesh.y[c]!;
      return dx * dx + dy * dy >= apart2;
    });
    if (clear) out.push(c);
  }
  return Int32Array.from(out.sort((a, b) => a - b));
}
