import { Biome } from "../biomes/biomes";
import type { Mesh } from "../geometry/mesh";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import type { Geography } from "../world/types";
import type { Land } from "./land";

/**
 * How good a place each land cell is for a settlement, 0..1: fertility plus water, a sheltered
 * coast, a river mouth, a confluence and a defensible hill, minus wetland and alpine ground.
 * A hill is judged against the land around it only: a coastal cell does not rise above the
 * seabed. Water cells and volcanoes score 0.
 */
export function computeSiteQuality(
  mesh: Mesh,
  g: Geography,
  land: Omit<Land, "siteQuality">,
): Float32Array {
  const n = mesh.cellCount;
  const out = new Float32Array(n);
  const q = g.hydrology.discharge;
  const downhill = g.hydrology.downhill;

  for (let c = 0; c < n; c++) {
    if (g.isLand[c] !== 1 || g.volcanoes.includes(c)) continue;
    const from = mesh.neighborStart[c]!;
    const to = mesh.neighborStart[c + 1]!;

    let nearSea = false;
    let nearLake = false;
    let landNeighbours = 0;
    let upstreamRivers = 0;
    let landElevation = 0;
    for (let i = from; i < to; i++) {
      const nb = mesh.neighborList[i]!;
      if (g.isLand[nb] === 1) {
        landNeighbours++;
        landElevation += g.elevation[nb]!;
      } else if (g.elevation[nb]! < 0) nearSea = true;
      else nearLake = true;
      if (downhill[nb] === c && g.isLand[nb] === 1 && q[nb]! >= RIVER_MIN_DISCHARGE)
        upstreamRivers++;
    }

    const river = q[c]! >= RIVER_MIN_DISCHARGE;
    let score = 0.35 * land.fertility[c]!;
    if (river) score += 0.2;
    else if (nearLake) score += 0.1;
    if (nearSea && landNeighbours >= 3) score += 0.15;
    const d = downhill[c]!;
    if (river && d >= 0 && g.isLand[d] !== 1) score += 0.15;
    if (upstreamRivers >= 2) score += 0.1;
    if (landNeighbours > 0) {
      const rise = g.elevation[c]! - landElevation / landNeighbours;
      if (rise >= 50 && rise <= 300) score += 0.05;
    }
    if (g.biome[c] === Biome.Wetland) score -= 0.2;
    else if (g.biome[c] === Biome.Alpine) score -= 0.3;

    out[c] = Math.min(1, Math.max(0, score));
  }
  return out;
}
