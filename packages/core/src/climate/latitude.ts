import type { Mesh } from "../geometry/mesh";
import { TAU, dasin } from "../math/dmath";
import type { ResolvedSettings } from "../world/settings";

/**
 * Latitude of every cell in degrees north. On a flat map the north edge (y = 0) is the top of the
 * span; a planet has it from where the cell lies.
 */
export function cellLatitudes(mesh: Mesh, s: ResolvedSettings): Float64Array {
  const out = new Float64Array(mesh.cellCount);
  if (mesh.kind === "round") {
    for (let c = 0; c < mesh.cellCount; c++) {
      const north = Math.max(-1, Math.min(1, mesh.spaceZ[c]! / mesh.radius));
      out[c] = (dasin(north) * 360) / TAU;
    }
    return out;
  }
  const top = s.latitudeCenter + s.latitudeSpan / 2;
  for (let c = 0; c < mesh.cellCount; c++) {
    out[c] = top - (mesh.y[c]! / mesh.height) * s.latitudeSpan;
  }
  return out;
}
