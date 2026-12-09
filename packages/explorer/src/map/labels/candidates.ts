import {
  displayName,
  type EntityRef,
  type MeshData,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import { chooseSymbols } from "../overlay/symbols.js";
import { baseScale } from "../tiles.js";
import { LABEL_SLACK, modelMeasure } from "./measure.js";

export type LabelKind =
  | "realm"
  | "continent"
  | "water"
  | "capital"
  | "city"
  | "river"
  | "lake"
  | "town"
  | "province"
  | "village";

export interface LabelCandidate {
  kind: LabelKind;
  /** The words as drawn (capitals already applied). Empty: not a label, only a symbol to keep clear of. */
  text: string;
  /** km: the centre of the text, or for a settlement the place of its symbol. */
  x: number;
  y: number;
  /** Radians, within (-PI/2, PI/2], so the text is never upside down. */
  angle: number;
  /** CSS px. */
  size: number;
  /** Higher is more important; kinds are 10 apart and the 0..9.99 within a kind breaks ties. */
  priority: number;
  ref: EntityRef;
  /** CSS px from `x`, `y` that the symbol takes; the label stays outside it. 0 for text over a place. */
  anchorRadius: number;
  /** km: the room the name has where it sits. A name wider than this at the level is dropped. */
  extent?: number;
}

/** How a kind is lettered. `spacing` is extra space between letters, in em. */
export interface LabelStyle {
  italic: boolean;
  bold: boolean;
  spacing: number;
  colour: string;
}

const INK = "rgb(58,44,30)";
const INK_SOFT = "rgb(96,80,58)";
const WATER_INK = "rgb(52,62,78)";

export const LABEL_STYLE: Record<LabelKind, LabelStyle> = {
  realm: { italic: true, bold: false, spacing: 0.14, colour: INK },
  continent: { italic: true, bold: false, spacing: 0.3, colour: INK_SOFT },
  water: { italic: true, bold: false, spacing: 0.1, colour: WATER_INK },
  capital: { italic: false, bold: true, spacing: 0, colour: INK },
  city: { italic: false, bold: false, spacing: 0, colour: INK },
  river: { italic: true, bold: false, spacing: 0.04, colour: WATER_INK },
  lake: { italic: true, bold: false, spacing: 0.04, colour: WATER_INK },
  town: { italic: false, bold: false, spacing: 0, colour: INK },
  province: { italic: false, bold: false, spacing: 0.16, colour: INK_SOFT },
  village: { italic: false, bold: false, spacing: 0, colour: INK_SOFT },
};

/** Priority of the first of each kind (the tie-break adds up to 9.99). */
const TIER: Record<LabelKind, number> = {
  realm: 90,
  continent: 80,
  water: 80,
  capital: 70,
  city: 60,
  river: 50,
  lake: 40,
  town: 30,
  province: 20,
  village: 10,
};

/** Levels from which each kind is named (settlements: see `settlementShown`). */
export const RIVER_LABEL_LEVEL = 2;
export const PROVINCE_LABEL_LEVEL = 3;
export const LAKE_LABEL_LEVEL = 1;
export const CITY_LEVEL = 1;
export const TOWN_LABEL_LEVEL = 2;
export const VILLAGE_LABEL_LEVEL = 4;
/** A city this big is named at every level. */
export const BIG_CITY = 20_000;
/** One label of an ocean for each this many km of its width. */
export const OCEAN_SPAN_KM = 1500;

/** A realm's name takes up to this much of its room, and is set between these sizes (CSS px). */
const REALM_FILL = 0.8;
const REALM_MIN_SIZE = 10.5;
const REALM_MAX_SIZE = 28;

/** A sea's name keeps this share of the map's shorter side from the map's edge. */
const SEA_EDGE_MARGIN = 0.1;

/** 0..9.99: grows with `v`, reaching half of it at `half`. */
function tie(v: number, half: number): number {
  return (9.99 * v) / (v + half);
}

/** The half-size of the symbols the overlay draws (tile px) plus a little air, per kind and role. */
export function symbolRadius(role: "village" | "town" | "city"): number {
  const base = role === "city" ? 5.6 : role === "town" ? 3.8 : 2.3;
  return base + 3;
}

/** The labels' places that do not depend on the year, built once per world. */
interface Statics {
  landmass: Sites;
  province: Sites;
  lake: Sites;
  /** Per sea or ocean: where its labels go (an ocean has one for each 1500 km of width). */
  sea: SeaSite[][];
}

interface SeaSite {
  cell: number;
  /** km from the cell to the nearest shore. */
  radius: number;
  /** km: the sea's width along that row. */
  chord: number;
}

/** The place within each group of cells that is farthest from the edge of the group. */
interface Sites {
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

const statics = new WeakMap<World, Statics>();

function staticsOf(world: World): Statics {
  const known = statics.get(world);
  if (known !== undefined) return known;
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
  const sea = seaCells.map((cells, id): SeaSite[] => {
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

  const result: Statics = {
    landmass: interiorSites(mesh, landGroup, lands, landBfs),
    province: interiorSites(mesh, provinceGroup, provinces, provinceBfs),
    lake: interiorSites(mesh, lakeGroup, lakes, lakeBfs),
    sea,
  };
  statics.set(world, result);
  return result;
}

/** The realms' places in one year. */
interface RealmSites {
  sites: Sites;
  /** km², of the provinces the realm holds. */
  area: Float64Array;
}

const realmSites = new WeakMap<YearState, RealmSites>();

function realmSitesOf(world: World, state: YearState): RealmSites {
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

/**
 * The width a name of `size` px may have in a place `chord` km wide whose centre is `radius` km
 * from its edge: the chord, or none at all where the lines of text would not fit across.
 */
function roomFor(chord: number, radius: number, size: number, pxPerKm: number): number {
  return (size * 1.15) / pxPerKm > 2.2 * radius ? 0 : chord;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * The names to put on the map at tile `level` in the world as `state` has it, most of them with
 * a place of their own. Realms are named by their government in the year, at the cell farthest
 * from the realm's edge; continents, seas, lakes, rivers and provinces only once they have a name
 * (it is coined when a people first settles near them), and settlements only while they stand.
 * A settlement whose symbol is thinned away at the level has no label, except a realm's seat;
 * every symbol that is drawn is also listed, with empty text, so a label keeps clear of it.
 */
export function labelCandidates(
  world: World,
  overlay: OverlayScene,
  state: YearState,
  level: number,
): LabelCandidate[] {
  const society = world.society;
  const mesh = world.geography.mesh;
  const year = state.year;
  const out: LabelCandidate[] = [];
  const named = (id: number): boolean => {
    const record = id >= 0 ? society.names[id] : undefined;
    return record !== undefined && record.coinedYear <= year;
  };

  // Realms: sized by their area, but never wider than the room the realm has at the level.
  const { sites: realmAt, area: realmArea } = realmSitesOf(world, state);
  const pxPerKm = baseScale({ width: mesh.width, height: mesh.height }) * 2 ** level * LABEL_SLACK;
  for (let r = 0; r < realmAt.cell.length; r++) {
    const cell = realmAt.cell[r]!;
    if (cell < 0 || state.realmAlive[r] !== 1) continue;
    const ref: EntityRef = { kind: "realm", id: r };
    const text = displayName(world, ref, year).toUpperCase();
    const chord = realmAt.chord[r]!;
    const natural = 10.5 + Math.sqrt(realmArea[r]!) / 45;
    const fits = (REALM_FILL * chord * pxPerKm) / modelMeasure(text, 1, LABEL_STYLE.realm);
    const size = Math.round(clamp(Math.min(natural, fits), REALM_MIN_SIZE, REALM_MAX_SIZE) * 2) / 2;
    out.push({
      kind: "realm",
      text,
      x: mesh.x[cell]!,
      y: mesh.y[cell]!,
      angle: 0,
      size,
      priority: TIER.realm + tie(realmArea[r]!, 100_000),
      ref,
      anchorRadius: 0,
      extent: roomFor(chord, realmAt.radius[r]!, size, pxPerKm),
    });
  }

  const s = staticsOf(world);

  // Landmasses: continents and named islands.
  world.geography.landmasses.forEach((l, id) => {
    const cell = s.landmass.cell[id]!;
    const nameId = society.features.landmass[id]!;
    if (cell < 0 || !named(nameId)) return;
    if (l.kind === "islet" || (l.kind === "island" && level < 1)) return;
    out.push({
      kind: "continent",
      text: society.names[nameId]!.text.toUpperCase(),
      x: mesh.x[cell]!,
      y: mesh.y[cell]!,
      angle: 0,
      size: Math.round(clamp(10 + Math.sqrt(l.areaKm2) / 50, 12, 24) * 2) / 2,
      priority: TIER.continent + tie(l.areaKm2, 200_000),
      ref: { kind: "landmass", id },
      anchorRadius: 0,
      extent: s.landmass.chord[id]!,
    });
  });

  // Seas and oceans: at the water cell farthest from land; an ocean one label per 1500 km.
  world.geography.waterBodies.forEach((w, id) => {
    const nameId = society.features.waterBody[id]!;
    if (w.kind === "lake" || !named(nameId)) return;
    const sites = s.sea[id]!;
    sites.forEach((site, k) => {
      out.push({
        kind: "water",
        text: society.names[nameId]!.text,
        x: mesh.x[site.cell]!,
        y: mesh.y[site.cell]!,
        angle: 0,
        size: w.kind === "ocean" ? 19 : Math.round(clamp(12 + Math.sqrt(w.areaKm2) / 120, 12, 18)),
        priority: TIER.water + tie(w.areaKm2, 500_000) - 0.001 * k,
        ref: { kind: "water", id },
        anchorRadius: 0,
        extent: site.chord,
      });
    });
  });

  // Lakes.
  if (level >= LAKE_LABEL_LEVEL) {
    world.geography.hydrology.lakes.forEach((lake, id) => {
      const nameId = society.features.lake[id]!;
      const cell = s.lake.cell[id]!;
      if (cell < 0 || !named(nameId)) return;
      out.push({
        kind: "lake",
        text: society.names[nameId]!.text,
        x: mesh.x[cell]!,
        y: mesh.y[cell]!,
        angle: 0,
        size: 11,
        priority: TIER.lake + tie(lake.cells.length, 20),
        ref: { kind: "lake", id },
        anchorRadius: 0,
      });
    });
  }

  // Rivers: along the middle third, as far as the atlas draws them.
  if (level >= RIVER_LABEL_LEVEL) {
    world.geography.hydrology.rivers.forEach((river, id) => {
      const nameId = society.features.river[id]!;
      const n = river.cells.length;
      if (n < 4 || !named(nameId) || level < (overlay.riverLevel[id] ?? 0)) return;
      const a = river.cells[Math.floor(n / 3)]!;
      const b = river.cells[Math.ceil((2 * n) / 3) - 1]!;
      const dx = mesh.x[b]! - mesh.x[a]!;
      const dy = mesh.y[b]! - mesh.y[a]!;
      let angle = Math.atan2(dy, dx);
      if (angle > Math.PI / 2) angle -= Math.PI;
      else if (angle <= -Math.PI / 2) angle += Math.PI;
      const mid = river.cells[n >> 1]!;
      out.push({
        kind: "river",
        text: society.names[nameId]!.text,
        x: mesh.x[mid]!,
        y: mesh.y[mid]!,
        angle,
        size: 10.5,
        priority: TIER.river + tie(river.dischargeAtEnd, 400),
        ref: { kind: "river", id },
        anchorRadius: 0,
        extent: 1.7 * Math.hypot(dx, dy),
      });
    });
  }

  // Provinces, once settled (that is when they are named).
  if (level >= PROVINCE_LABEL_LEVEL) {
    world.provinces.provinces.forEach((p, id) => {
      const nameId = society.features.province[id]!;
      const cell = s.province.cell[id]!;
      if (cell < 0 || !named(nameId)) return;
      out.push({
        kind: "province",
        text: society.names[nameId]!.text.toUpperCase(),
        x: mesh.x[cell]!,
        y: mesh.y[cell]!,
        angle: 0,
        size: 9.5,
        priority: TIER.province + tie(p.areaKm2, 20_000),
        ref: { kind: "province", id },
        anchorRadius: 0,
        extent: roomFor(s.province.chord[id]!, s.province.radius[id]!, 9.5, pxPerKm),
      });
    });
  }

  // Settlements: the symbols the overlay draws at this level, exactly.
  const dims = { width: mesh.width, height: mesh.height };
  const symbols = chooseSymbols(
    society.history.settlements,
    overlay.settlementXY,
    state,
    level,
    baseScale(dims) * 2 ** level,
  );
  for (const sym of symbols) {
    const population = state.settlementPopulation[sym.id]!;
    const role = sym.kind === "ruin" ? "village" : sym.kind;
    const kind: LabelKind = sym.capital ? "capital" : sym.kind === "ruin" ? "village" : sym.kind;
    let shown = false;
    if (sym.kind !== "ruin") {
      if (sym.capital) shown = true;
      else if (sym.kind === "city") shown = population >= BIG_CITY || level >= CITY_LEVEL;
      else if (sym.kind === "town") shown = level >= TOWN_LABEL_LEVEL;
      else shown = level >= VILLAGE_LABEL_LEVEL;
    }
    const ref: EntityRef = { kind: "settlement", id: sym.id };
    out.push({
      kind,
      text: shown ? displayName(world, ref, year) : "",
      x: sym.x,
      y: sym.y,
      angle: 0,
      size: kind === "capital" ? 13.5 : kind === "city" ? 12.5 : kind === "town" ? 11.5 : 10.5,
      priority: TIER[kind] + tie(population, 5_000),
      ref,
      anchorRadius: symbolRadius(role),
    });
  }
  return out;
}
