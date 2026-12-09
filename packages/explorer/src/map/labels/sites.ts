import type { MeshData, World, YearState } from "@palimpsest/core";

/** One ocean label for each this many km of width. */
export const OCEAN_SPAN_KM = 1500;
/** A sea's name keeps this share of the map's shorter side from the map's edge. */
const SEA_EDGE_MARGIN = 0.1;

/**
 * The places labels go that do not depend on the year, built once per world (in the worker, with
 * the overlay scene): plain typed arrays, so they travel in `done` like the rest. A sea or ocean
 * has one entry per label (an ocean one for each 1 500 km of width), sorted by body.
 */
export interface LabelSites {
  landmass: Sites;
  province: Sites;
  lake: Sites;
  seaBody: Int32Array;
  seaCell: Int32Array;
  /** km from the cell to the nearest shore. */
  seaRadius: Float64Array;
  /** km: the sea's width along the row of the cell. */
  seaChord: Float64Array;
}

interface SeaSite {
  cell: number;
  radius: number;
  chord: number;
}

/** The place within each group of cells that is farthest from the edge of the group. */
export interface Sites {
  /** The cell per group, -1 for a group with no cells. */
  cell: Int32Array;
  /** km from that cell to the group's nearest edge. */
  radius: Float64Array;
  /** km: how wide the group is along the row of that cell. */
  chord: Float64Array;
}

interface Bfs {
  hops: Int32Array;
  /** Cells of each group with a neighbour outside it. */
  boundary: number[][];
}

/**
 * Breadth-first distance, in cells, from the edge of each group: `group[c]` is the group of cell
 * `c` (-1 for none), and a cell with a neighbour in another group (or none) is on its edge.
 */
function distanceFromEdge(mesh: MeshData, group: Int32Array, groups: number): Bfs {
  const n = mesh.cellCount;
  const hops = new Int32Array(n).fill(-1);
  const boundary: number[][] = Array.from({ length: groups }, () => []);
  const queue = new Int32Array(n);
  let tail = 0;
  for (let c = 0; c < n; c++) {
    const g = group[c]!;
    if (g < 0) continue;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      if (group[mesh.neighborList[k]!] !== g) {
        hops[c] = 0;
        queue[tail++] = c;
        boundary[g]!.push(c);
        break;
      }
    }
  }
  for (let head = 0; head < tail; head++) {
    const c = queue[head]!;
    const g = group[c]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (group[nb] === g && hops[nb]! < 0) {
        hops[nb] = hops[c]! + 1;
        queue[tail++] = nb;
      }
    }
  }
  return { hops, boundary };
}

/** km from `cell` to the nearest of the group's edge cells, plus half a cell to reach the edge itself. */
function radiusAt(mesh: MeshData, cell: number, edge: readonly number[]): number {
  let best = Infinity;
  const x = mesh.x[cell]!;
  const y = mesh.y[cell]!;
  for (const e of edge) {
    const dx = mesh.x[e]! - x;
    const dy = mesh.y[e]! - y;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.sqrt(best === Infinity ? 0 : best) + Math.sqrt(mesh.area[cell]!) / 2;
}

/**
 * The cell farthest from the edge of each group: the most hops from it, and among those the one
 * nearest their centre, so a broad realm gets its middle and not the first of many equals.
 */
function interiorSites(mesh: MeshData, group: Int32Array, groups: number, bfs: Bfs): Sites {
  const best = new Int32Array(groups).fill(-1);
  for (let c = 0; c < mesh.cellCount; c++) {
    const g = group[c]!;
    if (g >= 0 && bfs.hops[c]! > best[g]!) best[g] = bfs.hops[c]!;
  }
  const sx = new Float64Array(groups);
  const sy = new Float64Array(groups);
  const count = new Int32Array(groups);
  for (let c = 0; c < mesh.cellCount; c++) {
    const g = group[c]!;
    if (g >= 0 && bfs.hops[c] === best[g]) {
      sx[g]! += mesh.x[c]!;
      sy[g]! += mesh.y[c]!;
      count[g]!++;
    }
  }
  const cell = new Int32Array(groups).fill(-1);
  const near = new Float64Array(groups).fill(Infinity);
  for (let c = 0; c < mesh.cellCount; c++) {
    const g = group[c]!;
    if (g < 0 || bfs.hops[c] !== best[g]) continue;
    const dx = mesh.x[c]! - sx[g]! / count[g]!;
    const dy = mesh.y[c]! - sy[g]! / count[g]!;
    const d = dx * dx + dy * dy;
    if (d < near[g]!) {
      near[g] = d;
      cell[g] = c;
    }
  }
  const radius = new Float64Array(groups);
  const chord = new Float64Array(groups);
  const rows: number[][] = Array.from({ length: groups }, () => []);
  for (let c = 0; c < mesh.cellCount; c++) {
    const g = group[c]!;
    if (g < 0 || cell[g]! < 0) continue;
    if (Math.abs(mesh.y[c]! - mesh.y[cell[g]!]!) <= Math.sqrt(mesh.area[cell[g]!]!))
      rows[g]!.push(c);
  }
  for (let g = 0; g < groups; g++) {
    if (cell[g]! < 0) continue;
    radius[g] = radiusAt(mesh, cell[g]!, bfs.boundary[g]!);
    chord[g] = chordOf(mesh, rows[g]!, cell[g]!);
  }
  return { cell, radius, chord };
}

/**
 * km from the left to the right end of the unbroken run of `row` cells (all near one y) that
 * holds `cell`: a run goes on while the gap to the next cell is under 2.2 cell widths.
 */
function chordOf(mesh: MeshData, row: readonly number[], cell: number): number {
  const w = Math.sqrt(mesh.area[cell]!);
  const xs = row.map((c) => mesh.x[c]!).sort((a, b) => a - b);
  const x0 = mesh.x[cell]!;
  let i = xs.findIndex((x) => x >= x0 - 1e-9);
  if (i < 0) i = xs.length - 1;
  let lo = i;
  while (lo > 0 && xs[lo]! - xs[lo - 1]! < 2.2 * w) lo--;
  let hi = i;
  while (hi < xs.length - 1 && xs[hi + 1]! - xs[hi]! < 2.2 * w) hi++;
  return xs[hi]! - xs[lo]! + w;
}

export function buildLabelSites(world: World): LabelSites {
  const g = world.geography;
  const mesh = g.mesh;
  const n = mesh.cellCount;

  const landGroup = new Int32Array(n).fill(-1);
  const provinceGroup = new Int32Array(n).fill(-1);
  const lakeGroup = new Int32Array(n).fill(-1);
  const seaGroup = new Int32Array(n).fill(-1);
  const lakeOf = g.hydrology.lakeOf;
  for (let c = 0; c < n; c++) {
    if (g.isLand[c] === 1) {
      landGroup[c] = g.landmassOf[c]!;
      provinceGroup[c] = world.provinces.provinceOf[c]!;
    } else if (lakeOf[c]! >= 0) {
      lakeGroup[c] = lakeOf[c]!;
    } else if (g.waterBodyOf[c]! >= 0 && g.waterBodies[g.waterBodyOf[c]!]!.kind !== "lake") {
      seaGroup[c] = g.waterBodyOf[c]!;
    }
  }
  const lands = g.landmasses.length;
  const landBfs = distanceFromEdge(mesh, landGroup, lands);
  const provinces = world.provinces.provinces.length;
  const provinceBfs = distanceFromEdge(mesh, provinceGroup, provinces);
  const lakes = g.hydrology.lakes.length;
  const lakeBfs = distanceFromEdge(mesh, lakeGroup, lakes);
  // A sea's edge is its shore: a neighbour that is not in the same sea (land, lake or another sea).
  const seas = g.waterBodies.length;
  const seaBfs = distanceFromEdge(mesh, seaGroup, seas);

  // The water cell farthest from land, in each slice of the body's width.
  const seaCells: number[][] = Array.from({ length: seas }, () => []);
  for (let c = 0; c < n; c++) if (seaGroup[c]! >= 0) seaCells[seaGroup[c]!]!.push(c);
  const edge = SEA_EDGE_MARGIN * Math.min(mesh.width, mesh.height);
  const seaSites = seaCells.map((cells, id): SeaSite[] => {
    if (cells.length === 0) return [];
    let x0 = Infinity;
    let x1 = -Infinity;
    for (const c of cells) {
      x0 = Math.min(x0, mesh.x[c]!);
      x1 = Math.max(x1, mesh.x[c]!);
    }
    const slices = Math.max(1, Math.floor((x1 - x0) / OCEAN_SPAN_KM));
    const best = new Int32Array(slices).fill(-1);
    // Names stay off the map's edge, where the window would cut them: a slice with no cell inside
    // the margin takes its farthest one anyway.
    const inside = (c: number): boolean =>
      mesh.x[c]! >= edge &&
      mesh.x[c]! <= mesh.width - edge &&
      mesh.y[c]! >= edge &&
      mesh.y[c]! <= mesh.height - edge;
    for (const pass of [true, false]) {
      for (const c of cells) {
        if (pass && !inside(c)) continue;
        const k = Math.min(slices - 1, Math.floor(((mesh.x[c]! - x0) / (x1 - x0 || 1)) * slices));
        if (!pass && best[k]! >= 0) continue;
        if (best[k]! < 0 || seaBfs.hops[c]! > seaBfs.hops[best[k]!]!) best[k] = c;
      }
    }
    return Array.from(best)
      .filter((c) => c >= 0)
      .map((cell) => ({
        cell,
        radius: radiusAt(mesh, cell, seaBfs.boundary[id]!),
        chord: chordOf(
          mesh,
          cells.filter((c) => Math.abs(mesh.y[c]! - mesh.y[cell]!) <= Math.sqrt(mesh.area[cell]!)),
          cell,
        ),
      }));
  });

  const seaBody: number[] = [];
  const seaCell: number[] = [];
  const seaRadius: number[] = [];
  const seaChord: number[] = [];
  seaSites.forEach((list, id) => {
    for (const site of list) {
      seaBody.push(id);
      seaCell.push(site.cell);
      seaRadius.push(site.radius);
      seaChord.push(site.chord);
    }
  });
  return {
    landmass: interiorSites(mesh, landGroup, lands, landBfs),
    province: interiorSites(mesh, provinceGroup, provinces, provinceBfs),
    lake: interiorSites(mesh, lakeGroup, lakes, lakeBfs),
    seaBody: Int32Array.from(seaBody),
    seaCell: Int32Array.from(seaCell),
    seaRadius: Float64Array.from(seaRadius),
    seaChord: Float64Array.from(seaChord),
  };
}

/** The realms' places in one year. */
export interface RealmSites {
  sites: Sites;
  /** km², of the provinces the realm holds. */
  area: Float64Array;
}

const realmSites = new WeakMap<YearState, RealmSites>();

export function realmSitesOf(world: World, state: YearState): RealmSites {
  const known = realmSites.get(state);
  if (known !== undefined) return known;
  const mesh = world.geography.mesh;
  const realms = world.society.history.realms.length;
  const provinceOf = world.provinces.provinceOf;
  const group = new Int32Array(mesh.cellCount).fill(-1);
  for (let c = 0; c < mesh.cellCount; c++) {
    const p = provinceOf[c]!;
    if (p < 0) continue;
    const r = state.provinceOwner[p]!;
    if (r >= 0 && state.realmAlive[r] === 1) group[c] = r;
  }
  const area = new Float64Array(realms);
  world.provinces.provinces.forEach((p, i) => {
    const r = state.provinceOwner[i]!;
    if (r >= 0 && state.realmAlive[r] === 1) area[r]! += p.areaKm2;
  });
  const sites = interiorSites(mesh, group, realms, distanceFromEdge(mesh, group, realms));
  const result = { sites, area };
  realmSites.set(state, result);
  return result;
}
