import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { createStreams } from "../../src/rng/streams";

/** A small mesh for fast tests: 1600 x 1000 km, spacing 40 km. */
export function tinyMesh(seed = "palimpsest"): Mesh {
  return createFlatMesh({ width: 1600, height: 1000, spacing: 40 }, createStreams(seed)("mesh"));
}

/** Samples `f` at every cell site. */
export function elevationFrom(mesh: Mesh, f: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) out[c] = f(mesh.x[c]!, mesh.y[c]!);
  return out;
}
