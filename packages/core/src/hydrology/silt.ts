import type { Mesh } from "../geometry/mesh";
import { computeDrainage } from "./drainage";
import { evapotranspiration } from "./hydrology";

/** Rivers fill hollows up to this deep where much rain runs off, m. */
const DEEPEST = 70;
/** So much runoff does all of that, mm/yr. */
const FULL_RUNOFF = 500;
/**
 * From the second mean temperature on they do so in full, and the colder a land the less, °C. Below
 * the first it lies under ice, which fills every hollow.
 */
const ICE = -14;
const THAWED = 8;

/**
 * The ground after rivers have filled its hollows with silt: only deep lakes are left in warm and
 * rainy lands, while the cold and the dry ones keep theirs. A planet needs it, because its lands are
 * so wide that rain fills every hollow of the lowlands. Returns a new array.
 */
export function fillHollows(
  mesh: Mesh,
  elevation: Float32Array,
  temperature: Float32Array,
  precipitation: Float32Array,
  isSea: Uint8Array,
): Float32Array {
  const { filled } = computeDrainage(mesh, elevation, isSea);
  const out = elevation.slice();
  for (let c = 0; c < mesh.cellCount; c++) {
    if (isSea[c] === 1 || filled[c]! <= elevation[c]!) continue;
    const t = temperature[c]!;
    if (t < ICE) {
      out[c] = filled[c]!;
      continue;
    }
    const runoff = precipitation[c]! - evapotranspiration(t);
    const wet = Math.max(0, Math.min(1, runoff / FULL_RUNOFF));
    const warm = Math.min(1, (t - ICE) / (THAWED - ICE));
    out[c] = Math.min(filled[c]!, elevation[c]! + DEEPEST * wet * warm);
  }
  return out;
}
