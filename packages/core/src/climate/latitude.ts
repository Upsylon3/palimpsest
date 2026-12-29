import type { FlatMesh } from "../geometry/mesh";
import type { ResolvedSettings } from "../world/settings";

/** Latitude of every cell in degrees north: the north edge (y = 0) is the top of the span. */
export function cellLatitudes(mesh: FlatMesh, s: ResolvedSettings): Float64Array {
  const out = new Float64Array(mesh.cellCount);
  const top = s.latitudeCenter + s.latitudeSpan / 2;
  for (let c = 0; c < mesh.cellCount; c++) {
    out[c] = top - (mesh.y[c]! / mesh.height) * s.latitudeSpan;
  }
  return out;
}
