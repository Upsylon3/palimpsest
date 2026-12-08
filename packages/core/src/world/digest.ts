import { Hasher } from "../hash";
import type { Geography, World } from "./types";

/** Feeds sections 3 to 7 of the world digest (the geography) to `h`. */
function feedGeography(h: Hasher, g: Geography): void {
  const m = g.mesh;
  h.update(m.kind).update(m.width).update(m.height).update(m.cellCount);
  h.update(m.x).update(m.y).update(m.area);
  h.update(m.neighborStart).update(m.neighborList);
  h.update(m.polygonStart).update(m.polygonX).update(m.polygonY);
  h.update(m.isMapEdge);

  h.update(g.isLand).update(g.elevation).update(g.plateOf);
  h.update(g.latitude).update(g.temperature).update(g.precipitation);
  h.update(g.biome).update(g.landmassOf).update(g.waterBodyOf);

  h.update(g.plates.length);
  for (const p of g.plates) {
    h.update(p.id)
      .update(p.continental ? 1 : 0)
      .update(p.driftX)
      .update(p.driftY);
  }

  const hy = g.hydrology;
  h.update(hy.downhill).update(hy.discharge).update(hy.lakeOf).update(hy.dryBasins);
  h.update(hy.lakes.length);
  for (const l of hy.lakes) {
    h.update(l.id)
      .update(l.cells)
      .update(l.surface)
      .update(l.endorheic ? 1 : 0);
    h.update(l.outlet).update(l.inflow).update(l.outflow);
  }
  h.update(hy.rivers.length);
  for (const r of hy.rivers) {
    h.update(r.id).update(r.cells).update(r.endsIn).update(r.joins).update(r.dischargeAtEnd);
  }

  h.update(g.landmasses.length);
  for (const l of g.landmasses) {
    h.update(l.id).update(l.cellCount).update(l.areaKm2).update(l.kind);
  }
  h.update(g.waterBodies.length);
  for (const w of g.waterBodies) h.update(w.id).update(w.kind).update(w.areaKm2);
}

/**
 * The digest of the geography alone: sections 3 to 7 of `worldDigest` (mesh, per-cell arrays,
 * plates, hydrology, landmasses and water bodies), without the version or the settings. Later
 * milestones add layers on top of the geography and must never change it, so this value stays
 * the same for a given seed across versions.
 */
export function geographyDigest(world: World): string {
  const h = new Hasher();
  feedGeography(h, world.geography);
  return h.digest();
}

/**
 * A 128-bit digest (32 hex characters) of a whole world. Two worlds have the same digest only if
 * they are identical, so it is the check for determinism and for unintended changes.
 *
 * Fed to one `Hasher`, in this order (a change to the order or the content changes every
 * digest, so it needs a GENERATOR_VERSION bump):
 * 1. the generator version;
 * 2. every `ResolvedSettings` field, in sorted key order (key, then value);
 * 3. the mesh data: width, height, cellCount, then x, y, area, neighborStart, neighborList,
 *    polygonStart, polygonX, polygonY, isMapEdge;
 * 4. the per-cell arrays: isLand, elevation, plateOf, latitude, temperature, precipitation,
 *    biome, landmassOf, waterBodyOf;
 * 5. the plates (count, then id, continental, driftX, driftY each);
 * 6. the hydrology: downhill, discharge, lakeOf, dryBasins, then the lakes (count, then id,
 *    cells, surface, endorheic, outlet, inflow, outflow each) and the rivers (count, then id,
 *    cells, endsIn, joins, dischargeAtEnd each);
 * 7. the landmasses (id, cellCount, areaKm2, kind) and the water bodies (id, kind, areaKm2);
 * 8. the land: fertility, capacity, resources, siteQuality;
 * 9. the provinces: provinceOf, the count, then id, cells, seat, landmass, areaKm2, capacity and
 *    coastal of each, then adjacencyStart, adjacency, borderKm, seaLinkStart, seaLinks, seaKm.
 *
 * `geographyDigest` covers sections 3 to 7 only.
 */
export function worldDigest(world: World): string {
  const h = new Hasher();
  const g = world.geography;
  h.update(world.generatorVersion);

  const settings = world.settings as unknown as Record<string, string | number>;
  for (const key of Object.keys(settings).sort()) {
    h.update(key);
    h.update(settings[key]!);
  }

  feedGeography(h, g);

  const land = world.land;
  h.update(land.fertility).update(land.capacity);
  h.update(land.resources).update(land.siteQuality);

  const pm = world.provinces;
  h.update(pm.provinceOf).update(pm.provinces.length);
  for (const p of pm.provinces) {
    h.update(p.id).update(p.cells).update(p.seat).update(p.landmass);
    h.update(p.areaKm2)
      .update(p.capacity)
      .update(p.coastal ? 1 : 0);
  }
  h.update(pm.adjacencyStart).update(pm.adjacency).update(pm.borderKm);
  h.update(pm.seaLinkStart).update(pm.seaLinks).update(pm.seaKm);

  return h.digest();
}
