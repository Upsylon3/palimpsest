import type { World } from "@palimpsest/core";
import { extractCoastlines } from "./coast.js";
import { detailLoops, roughen } from "./detail.js";
import { ShoreIndex, endAtShore } from "./shore.js";
import { buildLevelViews, riverFirstLevels, type LevelView } from "./level-view.js";
import { placeGlyphs } from "./glyphs.js";
import { buildClimateGrid, type ClimateGrid } from "./climate.js";
import { buildHeightGrid, type HeightGrid } from "./relief.js";
import { chaikin, chaikinStride } from "./smooth.js";

export interface Polyline {
  points: Float64Array;
  closed: boolean;
} // x0,y0,x1,y1… in km
export interface RiverLine {
  points: Float64Array;
  widths: Float32Array;
  /** m³/s at the river's end, for the level of detail. */
  discharge: number;
  /** Index of the river line this one joins, or -1. */
  joins: number;
  /** Under about three cells long and ending in the sea. */
  shortCoastal: boolean;
  /** Ends in the sea. */
  endsInSea: boolean;
} // widths 0..1 per vertex (√discharge normalised)
export type GlyphKind =
  "mountain" | "hill" | "broadleaf" | "palm" | "conifer" | "grass" | "marsh" | "dunes" | "ice";
export interface Glyph {
  kind: GlyphKind;
  x: number;
  y: number;
  size: number;
  rank: number;
  /** The first tile level at which the glyph is drawn; it is drawn at every finer one. */
  level: number;
} // x, y in km; size 0..1; rank 0..1
export interface AtlasScene {
  coastlines: Polyline[];
  lakeShores: Polyline[];
  rivers: RiverLine[];
  /** Terrain symbols, each with the first tile level that draws it. */
  glyphs: Glyph[];
  /** The simplified view of each tile level, built with the scene so the main thread need not. */
  levels: LevelView[];
  /** The heights, for the shaded land of the painted look. */
  heights: HeightGrid;
  /** The colour of the ground by its climate, for the atlas look. */
  climate: ClimateGrid;
}

/** Natural detail: levels of midpoint displacement and its size (share of segment length). */
export const COAST_DETAIL_LEVELS = 3;
export const COAST_DETAIL = 0.15;
const RIVER_DETAIL_LEVELS = 2;
const RIVER_DETAIL = 0.1;
export const COAST_SMOOTHING = 1;
const RIVER_SMOOTHING = 2;

/** The point of the x,y,w line nearest to (x, y), with its interpolated width. */
function nearestOnLine(
  line: Float64Array,
  x: number,
  y: number,
): { x: number; y: number; w: number } {
  const n = line.length / 3;
  if (n === 1) return { x: line[0]!, y: line[1]!, w: line[2]! };
  let best = { x: line[0]!, y: line[1]!, w: line[2]!, d: Infinity };
  for (let i = 0; i < n - 1; i++) {
    const ax = line[3 * i]!;
    const ay = line[3 * i + 1]!;
    const dx = line[3 * i + 3]! - ax;
    const dy = line[3 * i + 4]! - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const qx = ax + t * dx;
    const qy = ay + t * dy;
    const d = (qx - x) ** 2 + (qy - y) ** 2;
    if (d < best.d) {
      best = { x: qx, y: qy, w: line[3 * i + 2]! * (1 - t) + line[3 * i + 5]! * t, d };
    }
  }
  return best;
}

/**
 * Everything the atlas draws, in km, built once per world (in the worker). Coasts and shores are
 * the outlines of the not-sea cells (lakes count as land) and of the lake cells, smoothed; rivers
 * follow their cells, smoothed, with widths growing downstream, ending on the coast, on a lake's
 * shore, or on the river they join. Terrain glyphs are placed last, clear of the finished shores
 * and rivers.
 */
export function buildAtlasScene(world: Pick<World, "geography" | "settings">): AtlasScene {
  const g = world.geography;
  const mesh = g.mesh;
  const hyd = g.hydrology;
  const n = mesh.cellCount;

  const notSea = new Uint8Array(n);
  const isLake = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    const lake = hyd.lakeOf[c]! >= 0;
    isLake[c] = lake ? 1 : 0;
    notSea[c] = g.isLand[c] === 1 || lake ? 1 : 0;
  }
  // Detail is as large as it can be without any loop crossing itself or another (two sides of a
  // narrow neck, or two shores across a strait, can meet): where it would, the amplitude of the
  // loops involved is halved, down to none. Coasts and lake shores are checked together.
  const rawCoasts = extractCoastlines(mesh, notSea, g.elevation);
  const rawLakes = extractCoastlines(mesh, isLake);
  const raws = [...rawCoasts, ...rawLakes];
  const closedIdx = raws.flatMap((l, i) => (l.closed ? [i] : []));
  const detailed = detailLoops(
    closedIdx.map((i) => raws[i]!.points),
    COAST_DETAIL,
    COAST_DETAIL_LEVELS,
    COAST_SMOOTHING,
  );
  const lines: Polyline[] = raws.map((l) => ({
    // An open outline cannot occur on a map whose edge cells are water; it is only smoothed.
    points: chaikin(
      roughen(l.points, 2, false, COAST_DETAIL, COAST_DETAIL_LEVELS),
      COAST_SMOOTHING,
      false,
    ),
    closed: l.closed,
  }));
  closedIdx.forEach((i, k) => {
    lines[i] = { points: detailed[k]!, closed: true };
  });
  const coastlines = lines.slice(0, rawCoasts.length);
  const lakeShores = lines.slice(rawCoasts.length);
  const coastIndex = new ShoreIndex(coastlines);
  const lakeIndex = new ShoreIndex(lakeShores);

  let maxDischarge = 1;
  for (const r of hyd.rivers) {
    for (const c of r.cells) maxDischarge = Math.max(maxDischarge, hyd.discharge[c]!);
  }

  // Rivers are built in id order; a tributary's id is above that of the river it joins, whose
  // finished line it snaps to.
  const finished: Float64Array[] = []; // x,y,w lines
  const rivers: RiverLine[] = [];
  for (const r of hyd.rivers) {
    const cells = Array.from(r.cells);
    const raw: number[] = [];
    let w = 0;
    const own = r.endsIn === "river" ? cells.length - 1 : cells.length;
    for (let i = 0; i < own; i++) {
      const c = cells[i]!;
      w = Math.max(w, Math.sqrt(hyd.discharge[c]! / maxDischarge));
      raw.push(mesh.x[c]!, mesh.y[c]!, w);
    }
    if (r.endsIn === "river") {
      const conf = cells[cells.length - 1]!;
      const parent = finished[r.joins];
      if (parent !== undefined && own > 0) {
        const p = nearestOnLine(parent, mesh.x[conf]!, mesh.y[conf]!);
        raw.push(p.x, p.y, w);
      } else if (own > 0) {
        raw.push(mesh.x[conf]!, mesh.y[conf]!, w);
      }
    } else if (r.endsIn === "sea" || r.endsIn === "lake") {
      const d = hyd.downhill[cells[cells.length - 1]!]!;
      if (d >= 0) raw.push(mesh.x[d]!, mesh.y[d]!, w);
    }
    let line = chaikinStride(
      roughen(Float64Array.from(raw), 3, false, RIVER_DETAIL, RIVER_DETAIL_LEVELS),
      3,
      RIVER_SMOOTHING,
      false,
    );
    if (r.endsIn === "sea") line = endAtShore(line, coastIndex);
    else if (r.endsIn === "lake") line = endAtShore(line, lakeIndex);
    finished.push(line);

    const count = line.length / 3;
    const points = new Float64Array(2 * count);
    const widths = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      points[2 * i] = line[3 * i]!;
      points[2 * i + 1] = line[3 * i + 1]!;
      widths[i] = Math.min(1, Math.max(0, line[3 * i + 2]!));
    }
    rivers.push({
      points,
      widths,
      discharge: r.dischargeAtEnd,
      joins: r.endsIn === "river" ? r.joins : -1,
      shortCoastal: r.endsIn === "sea" && r.cells.length < 3,
      endsInSea: r.endsIn === "sea",
    });
  }
  const riverLevels = riverFirstLevels(rivers, mesh);
  const levels = buildLevelViews({ coastlines, lakeShores, rivers }, mesh, riverLevels);
  const glyphs = placeGlyphs(world, {
    shores: [...coastlines, ...lakeShores],
    rivers: rivers.map((r, i) => ({ points: r.points, level: riverLevels[i]! })),
  });
  const heights = buildHeightGrid(g);
  const climate = buildClimateGrid(g);
  return { coastlines, lakeShores, rivers, glyphs, levels, heights, climate };
}
