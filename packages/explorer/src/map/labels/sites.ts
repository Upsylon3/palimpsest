import type { FlatMeshData, FlatWorld, YearState } from "@palimpsest/core";

/** One ocean label for each this many km of width. */
export const OCEAN_SPAN_KM = 1500;
/** A sea's name keeps this share of the map's shorter side from the map's edge. */
const SEA_EDGE_MARGIN = 0.1;

/**
 * The places labels go that do not depend on the year, built once per world (in the worker, with
 * the overlay scene): plain typed arrays, so they travel in `done` like the rest. A sea or ocean
 * has one entry per label (an ocean one for each 1 500 km of width), sorted by body, the one
 * farthest from land first.
 */
export interface LabelSites {
  landmass: Sites;
  province: Sites;
  lake: Sites;
  seaBody: Int32Array;
  seaCell: Int32Array;
  /** km from the cell to the nearest shore. */
  seaRadius: Float64Array;
  /** km: the sea's width along the best of the rows round the cell. */
  seaChord: Float64Array;
  /** km: the middle of that run and the height of its row. */
  seaChordX: Float64Array;
  seaChordY: Float64Array;
}

interface SeaSite {
  cell: number;
  radius: number;
  chord: Chord;
}

/** How many rows above and below a site are tried for the widest run; a row is one cell width high. */
const ROWS = 3;
/** The other places a realm's or a landmass's name may take (`Sites.spotStart`), at most. */
export const SPOTS = 8;

/** An unbroken run of cells along a row: its width and its middle, km. */
export interface Chord {
  width: number;
  x: number;
  y: number;
}

/** The place within each group of cells that is farthest from the edge of the group. */
export interface Sites {
  /** The cell per group, -1 for a group with no cells. */
  cell: Int32Array;
  /** km from that cell to the group's nearest edge. */
  radius: Float64Array;
  /**
   * km: how wide the group is along the best of the few rows round that cell (the widest unbroken
   * run of the rows within `ROWS` cell widths above and below it that holds a cell next to it).
   */
  chord: Float64Array;
  /** km: the middle of that run and the height of its row, where a name as wide as the chord is centred. */
  chordX: Float64Array;
  chordY: Float64Array;
  /**
   * Other places in the group where its name could go, when the first is under a control: group
   * `g`'s are `spotStart[g]` to `spotStart[g + 1]` of the arrays below, farthest-first spread over
   * the inner half of the group. Empty for the groups that have none (provinces, lakes).
   */
  spotStart: Int32Array;
  /** km: the middle of the widest run of the rows round each spot (where a name that fits is centred), and the run's width. */
  spotX: Float64Array;
  spotY: Float64Array;
  spotChord: Float64Array;
}

/** Whether a cell lies on the map itself: a sheet goes on a little beyond its frame, where no name belongs. */
export const isInFrame = ({ x, y, width, height }: FlatMeshData, cell: number): boolean =>
  x[cell]! >= 0 && x[cell]! <= width && y[cell]! >= 0 && y[cell]! <= height;

interface Bfs {
  hops: Int32Array;
  /** Cells of each group with a neighbour outside it. */
  boundary: number[][];
}

/**
 * Breadth-first distance, in cells, from the edge of each group: `group[c]` is the group of cell
 * `c` (-1 for none), and a cell with a neighbour in another group (or none) is on its edge.
 */
function distanceFromEdge(mesh: FlatMeshData, group: Int32Array, groups: number): Bfs {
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
function radiusAt(mesh: FlatMeshData, cell: number, edge: readonly number[]): number {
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
function interiorSites(
  mesh: FlatMeshData,
  group: Int32Array,
  groups: number,
  bfs: Bfs,
  spots = 0,
): Sites {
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
  const chordX = new Float64Array(groups);
  const chordY = new Float64Array(groups);
  const rows: number[][] = Array.from({ length: groups }, () => []);
  for (let c = 0; c < mesh.cellCount; c++) {
    const g = group[c]!;
    if (g < 0 || cell[g]! < 0) continue;
    if (rowOf(mesh, cell[g]!, c) !== null) rows[g]!.push(c);
  }
  for (let g = 0; g < groups; g++) {
    if (cell[g]! < 0) continue;
    radius[g] = radiusAt(mesh, cell[g]!, bfs.boundary[g]!);
    const best = bestChord(mesh, rows[g]!, cell[g]!);
    chord[g] = best.width;
    chordX[g] = best.x;
    chordY[g] = best.y;
  }
  const spotsOf = spots > 0 ? spotSites(mesh, group, groups, bfs, cell, chord, best, spots) : null;
  return {
    cell,
    radius,
    chord,
    chordX,
    chordY,
    spotStart: spotsOf?.start ?? new Int32Array(groups + 1),
    spotX: spotsOf?.x ?? new Float64Array(0),
    spotY: spotsOf?.y ?? new Float64Array(0),
    spotChord: spotsOf?.chord ?? new Float64Array(0),
  };
}

/**
 * Up to `count` other places in each group, chosen farthest-first among the cells of its inner
 * half (at least half as many hops from the edge as the site) and at least 0.3 of the site's chord
 * from the places chosen so far (and 4 cells), each with the widest run of the rows round it.
 */
function spotSites(
  mesh: FlatMeshData,
  group: Int32Array,
  groups: number,
  bfs: Bfs,
  site: Int32Array,
  siteChord: Float64Array,
  deepest: Int32Array,
  count: number,
): { start: Int32Array; x: Float64Array; y: Float64Array; chord: Float64Array } {
  const cellsOf: number[][] = Array.from({ length: groups }, () => []);
  for (let c = 0; c < mesh.cellCount; c++) if (group[c]! >= 0) cellsOf[group[c]!]!.push(c);
  const start = new Int32Array(groups + 1);
  const xs: number[] = [];
  const ys: number[] = [];
  const widths: number[] = [];
  for (let g = 0; g < groups; g++) {
    start[g] = xs.length;
    const first = site[g]!;
    if (first < 0) continue;
    const inner = cellsOf[g]!.filter((c) => bfs.hops[c]! * 2 >= deepest[g]!);
    const w = Math.sqrt(mesh.area[first]!);
    const apart = Math.max(0.3 * siteChord[g]!, 4 * w);
    const nearest = new Float64Array(inner.length);
    for (let i = 0; i < inner.length; i++) {
      nearest[i] = Math.hypot(
        mesh.x[inner[i]!]! - mesh.x[first]!,
        mesh.y[inner[i]!]! - mesh.y[first]!,
      );
    }
    for (let k = 0; k < count; k++) {
      let pick = -1;
      for (let i = 0; i < inner.length; i++) {
        if (nearest[i]! >= apart && (pick < 0 || nearest[i]! > nearest[pick]!)) pick = i;
      }
      if (pick < 0) break;
      const cell = inner[pick]!;
      for (let i = 0; i < inner.length; i++) {
        const d = Math.hypot(
          mesh.x[inner[i]!]! - mesh.x[cell]!,
          mesh.y[inner[i]!]! - mesh.y[cell]!,
        );
        if (d < nearest[i]!) nearest[i] = d;
      }
      const run = bestChord(
        mesh,
        cellsOf[g]!.filter((c) => rowOf(mesh, cell, c) !== null),
        cell,
      );
      xs.push(run.x);
      ys.push(run.y);
      widths.push(run.width);
    }
  }
  start[groups] = xs.length;
  return {
    start,
    x: Float64Array.from(xs),
    y: Float64Array.from(ys),
    chord: Float64Array.from(widths),
  };
}

/** The row (-ROWS..ROWS, in cell widths from `cell`'s height) a cell `c` lies in, or null when it is farther off. */
function rowOf(mesh: FlatMeshData, cell: number, c: number): number | null {
  const w = Math.sqrt(mesh.area[cell]!);
  const k = Math.round((mesh.y[c]! - mesh.y[cell]!) / w);
  return Math.abs(k) <= ROWS ? k : null;
}

/**
 * The widest unbroken run of cells (a run goes on while the gap to the next cell is under 2.2
 * cell widths) in any of the rows round `cell` that holds a cell within 2.2 widths of it, taken
 * from `cells` (every cell of the group near the site's height). The site's own row wins a tie,
 * then the nearer rows, so a group that is as wide in every row keeps its name at the site.
 */
export function bestChord(mesh: FlatMeshData, cells: readonly number[], cell: number): Chord {
  const w = Math.sqrt(mesh.area[cell]!);
  const x0 = mesh.x[cell]!;
  const rows: number[][] = Array.from({ length: 2 * ROWS + 1 }, () => []);
  for (const c of cells) {
    const k = rowOf(mesh, cell, c);
    if (k !== null) rows[k + ROWS]!.push(mesh.x[c]!);
  }
  let best: Chord = { width: w, x: x0, y: mesh.y[cell]! };
  let bestRank = Infinity;
  for (let k = -ROWS; k <= ROWS; k++) {
    const xs = rows[k + ROWS]!.sort((a, b) => a - b);
    if (xs.length === 0) continue;
    let i = xs.findIndex((x) => x >= x0 - 1e-9);
    if (i < 0) i = xs.length - 1;
    if (i > 0 && Math.abs(xs[i - 1]! - x0) < Math.abs(xs[i]! - x0)) i--;
    if (Math.abs(xs[i]! - x0) >= 2.2 * w) continue;
    let lo = i;
    while (lo > 0 && xs[lo]! - xs[lo - 1]! < 2.2 * w) lo--;
    let hi = i;
    while (hi < xs.length - 1 && xs[hi + 1]! - xs[hi]! < 2.2 * w) hi++;
    const width = xs[hi]! - xs[lo]! + w;
    const rank = Math.abs(k);
    if (best.width < width - 1e-9 || (Math.abs(best.width - width) <= 1e-9 && rank < bestRank)) {
      best = { width, x: (xs[lo]! + xs[hi]!) / 2, y: mesh.y[cell]! + k * w };
      bestRank = rank;
    }
  }
  return best;
}

export function buildLabelSites(world: FlatWorld): LabelSites {
  const g = world.geography;
  const mesh = g.mesh;
  const n = mesh.cellCount;

  const landGroup = new Int32Array(n).fill(-1);
  const provinceGroup = new Int32Array(n).fill(-1);
  const lakeGroup = new Int32Array(n).fill(-1);
  const seaGroup = new Int32Array(n).fill(-1);
  const lakeOf = g.hydrology.lakeOf;
  for (let c = 0; c < n; c++) {
    if (!isInFrame(mesh, c)) continue;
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
    const sliceOf = (c: number): number =>
      Math.min(slices - 1, Math.floor(((mesh.x[c]! - x0) / (x1 - x0 || 1)) * slices));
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
        const k = sliceOf(c);
        if (!pass && best[k]! >= 0) continue;
        if (best[k]! < 0 || seaBfs.hops[c]! > seaBfs.hops[best[k]!]!) best[k] = c;
      }
    }
    return Array.from(best)
      .filter((c) => c >= 0)
      .map((cell) => ({
        cell,
        radius: radiusAt(mesh, cell, seaBfs.boundary[id]!),
        // Along its own slice: the row runs on through the others, whose names would stand there too.
        chord: bestChord(
          mesh,
          cells.filter((c) => sliceOf(c) === sliceOf(cell) && rowOf(mesh, cell, c) !== null),
          cell,
        ),
      }));
  });

  const seaBody: number[] = [];
  const seaCell: number[] = [];
  const seaRadius: number[] = [];
  const seaChord: number[] = [];
  const seaChordX: number[] = [];
  const seaChordY: number[] = [];
  seaSites.forEach((list, id) => {
    for (const site of list.sort((a, b) => b.radius - a.radius)) {
      seaBody.push(id);
      seaCell.push(site.cell);
      seaRadius.push(site.radius);
      seaChord.push(site.chord.width);
      seaChordX.push(site.chord.x);
      seaChordY.push(site.chord.y);
    }
  });
  return {
    landmass: interiorSites(mesh, landGroup, lands, landBfs, SPOTS),
    province: interiorSites(mesh, provinceGroup, provinces, provinceBfs),
    lake: interiorSites(mesh, lakeGroup, lakes, lakeBfs),
    seaBody: Int32Array.from(seaBody),
    seaCell: Int32Array.from(seaCell),
    seaRadius: Float64Array.from(seaRadius),
    seaChord: Float64Array.from(seaChord),
    seaChordX: Float64Array.from(seaChordX),
    seaChordY: Float64Array.from(seaChordY),
  };
}

/** The realms' places in one year. */
export interface RealmSites {
  sites: Sites;
  /** km², of the provinces the realm holds. */
  area: Float64Array;
}

const realmSites = new WeakMap<YearState, RealmSites>();

export function realmSitesOf(world: FlatWorld, state: YearState): RealmSites {
  const known = realmSites.get(state);
  if (known !== undefined) return known;
  const mesh = world.geography.mesh;
  const realms = world.society.history.realms.length;
  const provinceOf = world.provinces.provinceOf;
  const group = new Int32Array(mesh.cellCount).fill(-1);
  for (let c = 0; c < mesh.cellCount; c++) {
    const p = provinceOf[c]!;
    if (p < 0 || !isInFrame(mesh, c)) continue;
    const r = state.provinceOwner[p]!;
    if (r >= 0 && state.realmAlive[r] === 1) group[c] = r;
  }
  const area = new Float64Array(realms);
  world.provinces.provinces.forEach((p, i) => {
    const r = state.provinceOwner[i]!;
    if (r >= 0 && state.realmAlive[r] === 1) area[r]! += p.areaKm2;
  });
  const sites = interiorSites(mesh, group, realms, distanceFromEdge(mesh, group, realms), SPOTS);
  const result = { sites, area };
  realmSites.set(state, result);
  return result;
}
