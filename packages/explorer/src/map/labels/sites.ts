import type { FlatMeshData, FlatWorld, YearState } from "@palimpsest/core";
import { ownerOf } from "../../state/year-state.js";
import type { Csr } from "../../worker/index-build.js";

/** One ocean label for each this many km of width. */
export const OCEAN_SPAN_KM = 1500;
/** A sea's name keeps this share of the map's shorter side from the map's edge. */
const SEA_EDGE_MARGIN = 0.1;

/**
 * The places labels go, built once per world (in the worker, with the overlay scene). All but those
 * of the realms do not depend on the year: plain typed arrays, so they travel in `done` like the
 * rest. A sea or ocean has one entry per label (an ocean one for each 1 500 km of width), sorted by
 * body, the one farthest from land first.
 */
export interface LabelSites {
  /** Those of the realms in the year that the map opens with, for the other years to start from. */
  realms: RealmLands;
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

/** Where the name of one group of cells goes, as `Sites` has it for all of them. */
interface Site {
  cell: number;
  radius: number;
  chord: Chord;
  spots: readonly Chord[];
}

/** Where the names of the realms go as long as each province has the holder it has here. */
export interface RealmLands {
  /** The realm that holds each province, -1 for none. */
  holder: Int32Array;
  /** By realm; one without land on the map has no place. */
  sites: readonly (Site | null | undefined)[];
}

/** Whether a cell lies on the map itself: a sheet goes on a little beyond its frame, where no name belongs. */
export const isInFrame = ({ x, y, width, height }: FlatMeshData, cell: number): boolean =>
  x[cell]! >= 0 && x[cell]! <= width && y[cell]! >= 0 && y[cell]! <= height;

/** The cells of each group, ascending; `group[c]` is the group of cell `c`, -1 for none. */
function groupsOf(group: Int32Array, groups: number): Csr {
  const start = new Int32Array(groups + 1);
  for (let c = 0; c < group.length; c++) if (group[c]! >= 0) start[group[c]! + 1]!++;
  for (let g = 0; g < groups; g++) start[g + 1]! += start[g]!;
  const next = start.slice(0, groups);
  const items = new Int32Array(start[groups]!);
  for (let c = 0; c < group.length; c++) if (group[c]! >= 0) items[next[group[c]!]!++] = c;
  return { start, items };
}

const cellsOf = ({ start, items }: Csr, g: number): Int32Array =>
  items.subarray(start[g], start[g + 1]);

const OUTSIDE = -1;
const UNSEEN = -2;

/** Looks for the places of names in groups of cells, one group after the other. */
class SiteFinder {
  /** How far from the edge of the group at hand each of its cells lies, in cells; -1 for all others. */
  readonly hops: Int32Array;
  private readonly queue: Int32Array;
  private atHand: Int32Array = new Int32Array(0);

  constructor(private readonly mesh: FlatMeshData) {
    this.hops = new Int32Array(mesh.cellCount).fill(OUTSIDE);
    this.queue = new Int32Array(mesh.cellCount);
  }

  /** Takes a group in hand, and gives the cells of its edge: those with a neighbour outside it. */
  take(cells: Int32Array): number[] {
    const { mesh, hops, queue } = this;
    for (const c of this.atHand) hops[c] = OUTSIDE;
    this.atHand = cells;
    for (const c of cells) hops[c] = UNSEEN;
    const edge: number[] = [];
    for (const c of cells) {
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        if (hops[mesh.neighborList[k]!] !== OUTSIDE) continue;
        queue[edge.push(c) - 1] = c;
        break;
      }
    }
    // One that is all there is has no edge: its cells all lie as deep.
    for (const c of edge.length > 0 ? edge : cells) hops[c] = 0;
    for (let [head, tail] = [0, edge.length]; head < tail; head++) {
      const c = queue[head]!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (hops[nb] !== UNSEEN) continue;
        hops[nb] = hops[c]! + 1;
        queue[tail++] = nb;
      }
    }
    return edge;
  }

  /**
   * The cell farthest from the edge of a group: the most hops from it, and among those the one
   * nearest their centre, so a broad realm gets its middle and not the first of many equals. With
   * up to `spots` other places.
   */
  siteIn(cells: Int32Array, spots: number): Site | null {
    if (cells.length === 0) return null;
    const { mesh, hops } = this;
    const edge = this.take(cells);
    let deepest = 0;
    for (const c of cells) if (hops[c]! > deepest) deepest = hops[c]!;
    const inmost = cells.filter((c) => hops[c] === deepest);
    let [sx, sy] = [0, 0];
    for (const c of inmost) {
      sx += mesh.x[c]!;
      sy += mesh.y[c]!;
    }
    let cell = -1;
    let near = Infinity;
    for (const c of inmost) {
      const dx = mesh.x[c]! - sx / inmost.length;
      const dy = mesh.y[c]! - sy / inmost.length;
      const d = dx * dx + dy * dy;
      if (d >= near) continue;
      near = d;
      cell = c;
    }
    const chord = bestChord(mesh, cells, cell);
    return {
      ...{ cell, radius: radiusAt(mesh, cell, edge), chord },
      spots: spots > 0 ? this.spotsIn(cells, cell, chord.width, deepest, spots) : [],
    };
  }

  /**
   * Up to `count` other places in the group at hand, chosen farthest-first among the cells of its
   * inner half (at least half as many hops from the edge as the site) and at least 0.3 of the site's
   * chord from the places chosen so far (and 4 cells), each with the widest run of the rows round it.
   */
  private spotsIn(
    cells: Int32Array,
    site: number,
    siteChord: number,
    deepest: number,
    count: number,
  ): Chord[] {
    const { mesh, hops } = this;
    const inner = cells.filter((c) => hops[c]! * 2 >= deepest);
    const apart = Math.max(0.3 * siteChord, 4 * Math.sqrt(mesh.area[site]!));
    /** km² from each to the nearest of the places so far. */
    const nearest = new Float64Array(inner.length).fill(Infinity);
    const spots: Chord[] = [];
    for (let last = site; ;) {
      let pick = -1;
      let most = apart * apart;
      for (let i = 0; i < inner.length; i++) {
        const dx = mesh.x[inner[i]!]! - mesh.x[last]!;
        const dy = mesh.y[inner[i]!]! - mesh.y[last]!;
        const d = Math.min(nearest[i]!, dx * dx + dy * dy);
        nearest[i] = d;
        if (pick < 0 ? d >= most : d > most) {
          pick = i;
          most = d;
        }
      }
      if (pick < 0) return spots;
      last = inner[pick]!;
      spots.push(bestChord(mesh, cells, last));
      if (spots.length === count) return spots;
    }
  }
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

/** The places of `groups` groups as plain arrays. */
function packed(sites: LabelSites["realms"]["sites"], groups: number): Sites {
  const out: Sites = {
    cell: new Int32Array(groups).fill(-1),
    radius: new Float64Array(groups),
    chord: new Float64Array(groups),
    chordX: new Float64Array(groups),
    chordY: new Float64Array(groups),
    spotStart: new Int32Array(groups + 1),
    ...{ spotX: new Float64Array(0), spotY: new Float64Array(0), spotChord: new Float64Array(0) },
  };
  const spots: Chord[] = [];
  for (let g = 0; g < groups; g++) {
    const site = sites[g];
    if (site) {
      out.cell[g] = site.cell;
      out.radius[g] = site.radius;
      out.chord[g] = site.chord.width;
      out.chordX[g] = site.chord.x;
      out.chordY[g] = site.chord.y;
      spots.push(...site.spots);
    }
    out.spotStart[g + 1] = spots.length;
  }
  out.spotX = Float64Array.from(spots, ({ x }) => x);
  out.spotY = Float64Array.from(spots, ({ y }) => y);
  out.spotChord = Float64Array.from(spots, ({ width }) => width);
  return out;
}

/**
 * The widest unbroken run of cells (a run goes on while the gap to the next cell is under 2.2
 * cell widths) in any of the rows round `cell` that holds a cell within 2.2 widths of it, taken
 * from the `cells` of its group. The site's own row wins a tie,
 * then the nearer rows, so a group that is as wide in every row keeps its name at the site.
 */
export function bestChord(mesh: FlatMeshData, cells: Iterable<number>, cell: number): Chord {
  const w = Math.sqrt(mesh.area[cell]!);
  const [x0, y0] = [mesh.x[cell]!, mesh.y[cell]!];
  const rows: number[][] = Array.from({ length: 2 * ROWS + 1 }, () => []);
  // Only every so many cells of a broad group are as near its height as that.
  const reach = (ROWS + 1) * w;
  for (const c of cells) {
    const dy = mesh.y[c]! - y0;
    if (dy > reach || dy < -reach) continue;
    rows[Math.round(dy / w) + ROWS]?.push(mesh.x[c]!);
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

/** `holder` has the realm that holds each province when the map opens, if that is known. */
export function buildLabelSites(world: FlatWorld, holder?: Int32Array): LabelSites {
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
  const finder = new SiteFinder(mesh);
  const sitesOf = (group: Int32Array, groups: number, spots = 0): Sites => {
    const by = groupsOf(group, groups);
    const sites = Array.from({ length: groups }, (_, i) => finder.siteIn(cellsOf(by, i), spots));
    return packed(sites, groups);
  };

  // The water cell farthest from land, in each slice of the body's width. A sea's edge is its shore:
  // a neighbour that is not in the same sea (land, lake or another sea).
  const seas = groupsOf(seaGroup, g.waterBodies.length);
  const edge = SEA_EDGE_MARGIN * Math.min(mesh.width, mesh.height);
  const seaSites = g.waterBodies.map((_, id): SeaSite[] => {
    const cells = cellsOf(seas, id);
    if (cells.length === 0) return [];
    const shore = finder.take(cells);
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
        if (best[k]! < 0 || finder.hops[c]! > finder.hops[best[k]!]!) best[k] = c;
      }
    }
    return Array.from(best)
      .filter((c) => c >= 0)
      .map((cell) => ({
        cell,
        radius: radiusAt(mesh, cell, shore),
        // Along its own slice: the row runs on through the others, whose names would stand there too.
        chord: bestChord(
          mesh,
          cells.filter((c) => sliceOf(c) === sliceOf(cell)),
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
  const nowhere = { holder: new Int32Array(world.provinces.provinces.length).fill(-1), sites: [] };
  return {
    realms: holder === undefined ? nowhere : new RealmFinder(world, nowhere).withHolder(holder),
    landmass: sitesOf(landGroup, g.landmasses.length, SPOTS),
    province: sitesOf(provinceGroup, world.provinces.provinces.length),
    lake: sitesOf(lakeGroup, g.hydrology.lakes.length),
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

/** Finds the realms' places year after year: anew only for those whose land is not the same. */
class RealmFinder {
  private readonly finder: SiteFinder;
  private readonly provinces: Csr;
  private readonly years = new WeakMap<YearState, RealmSites>();

  constructor(
    private readonly world: FlatWorld,
    private last: RealmLands,
  ) {
    const { mesh } = world.geography;
    this.finder = new SiteFinder(mesh);
    const onMap = world.provinces.provinceOf.map((p, c) => (isInFrame(mesh, c) ? p : -1));
    this.provinces = groupsOf(onMap, world.provinces.provinces.length);
  }

  withHolder(holder: Int32Array): RealmLands {
    const { last, finder, provinces } = this;
    /** The provinces of each realm that has some more or some less. */
    const lands = new Map<number, number[]>();
    holder.forEach((realm, p) => {
      const before = last.holder[p]!;
      if (realm === before) return;
      for (const r of [realm, before]) if (r >= 0) lands.set(r, []);
    });
    holder.forEach((realm, p) => lands.get(realm)?.push(p));
    const sites = [...last.sites];
    for (const [realm, held] of lands) {
      const parts = held.map((p) => cellsOf(provinces, p));
      const cells = new Int32Array(parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of parts) {
        cells.set(part, at);
        at += part.length;
      }
      sites[realm] = finder.siteIn(cells.sort(), SPOTS);
    }
    return (this.last = { holder, sites });
  }

  in(state: YearState): RealmSites {
    let found = this.years.get(state);
    if (found !== undefined) return found;
    const { realms } = this.world.society.history;
    const holder = holdersIn(state);
    const area = new Float64Array(realms.length);
    this.world.provinces.provinces.forEach(({ areaKm2 }, p) => {
      if (holder[p]! >= 0) area[holder[p]!]! += areaKm2;
    });
    found = { sites: packed(this.withHolder(holder).sites, realms.length), area };
    this.years.set(state, found);
    return found;
  }
}

/** The realm that holds each province in a year, -1 for none. */
export const holdersIn = (state: YearState): Int32Array =>
  state.provinceOwner.map((_, p) => ownerOf(state, p));

const finders = new WeakMap<LabelSites, RealmFinder>();

/** The realms' places in a year; `known` is of the same map. */
export function realmSitesOf(world: FlatWorld, known: LabelSites, state: YearState): RealmSites {
  let finder = finders.get(known);
  if (finder === undefined) finders.set(known, (finder = new RealmFinder(world, known.realms)));
  return finder.in(state);
}
