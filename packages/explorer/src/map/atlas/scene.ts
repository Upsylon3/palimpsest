import type { World } from "@palimpsest/core";
import { extractCoastlines } from "./coast.js";
import { hasSelfCrossing, roughen } from "./detail.js";
import { buildLevelViews, type LevelView } from "./level-view.js";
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
export type GlyphKind = "mountain" | "hill" | "broadleaf" | "conifer" | "marsh" | "dunes" | "ice";
export interface Glyph {
  kind: GlyphKind;
  x: number;
  y: number;
  size: number;
  rank: number;
} // size 0..1; rank 0..1
export interface AtlasScene {
  coastlines: Polyline[];
  lakeShores: Polyline[];
  rivers: RiverLine[];
  glyphs: Glyph[];
  /** The simplified view of each tile level, built with the scene so the main thread need not. */
  levels: LevelView[];
} // glyphs stays [] until Task 17

/** Natural detail: levels of midpoint displacement and its size (share of segment length). */
const COAST_DETAIL_LEVELS = 3;
const COAST_DETAIL = 0.15;
const RIVER_DETAIL_LEVELS = 2;
const RIVER_DETAIL = 0.1;
const COAST_SMOOTHING = 1;
const RIVER_SMOOTHING = 2;
/** Smoothed segments at a river's end that are searched for the crossing of a shore. */
const MOUTH_WINDOW = 24;
const INDEX_CELL = 40; // km

/** A uniform grid over the segments of closed polylines, for crossing queries. */
class SegmentIndex {
  private readonly cells = new Map<number, number[]>();
  private readonly seg: number[] = []; // ax, ay, bx, by per segment

  constructor(lines: Polyline[]) {
    for (const l of lines) {
      const p = l.points;
      const n = p.length / 2;
      const count = l.closed ? n : n - 1;
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % n;
        this.add(p[2 * i]!, p[2 * i + 1]!, p[2 * j]!, p[2 * j + 1]!);
      }
    }
  }

  private add(ax: number, ay: number, bx: number, by: number): void {
    const id = this.seg.length / 4;
    this.seg.push(ax, ay, bx, by);
    const gx0 = Math.floor(Math.min(ax, bx) / INDEX_CELL);
    const gx1 = Math.floor(Math.max(ax, bx) / INDEX_CELL);
    const gy0 = Math.floor(Math.min(ay, by) / INDEX_CELL);
    const gy1 = Math.floor(Math.max(ay, by) / INDEX_CELL);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const key = gx + gy * 8192;
        const list = this.cells.get(key);
        if (list === undefined) this.cells.set(key, [id]);
        else list.push(id);
      }
    }
  }

  /** The smallest t in [0, 1] at which the segment P→Q crosses a stored segment, or -1. */
  firstCrossing(px: number, py: number, qx: number, qy: number): number {
    const gx0 = Math.floor(Math.min(px, qx) / INDEX_CELL);
    const gx1 = Math.floor(Math.max(px, qx) / INDEX_CELL);
    const gy0 = Math.floor(Math.min(py, qy) / INDEX_CELL);
    const gy1 = Math.floor(Math.max(py, qy) / INDEX_CELL);
    let best = -1;
    const rx = qx - px;
    const ry = qy - py;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const list = this.cells.get(gx + gy * 8192);
        if (list === undefined) continue;
        for (const id of list) {
          const ax = this.seg[4 * id]!;
          const ay = this.seg[4 * id + 1]!;
          const sx = this.seg[4 * id + 2]! - ax;
          const sy = this.seg[4 * id + 3]! - ay;
          const den = rx * sy - ry * sx;
          if (den === 0) continue;
          const t = ((ax - px) * sy - (ay - py) * sx) / den;
          const u = ((ax - px) * ry - (ay - py) * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (best < 0 || t < best)) best = t;
        }
      }
    }
    return best;
  }
}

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
 * Cuts an x,y,w line where it first crosses a shore near its end, so that a river ends on the
 * coast and neither stops short of it nor runs on into the water. The line is returned as it
 * was when no shore is found.
 */
function clipAtShore(line: Float64Array, shores: SegmentIndex): Float64Array {
  const n = line.length / 3;
  for (let i = Math.max(0, n - 1 - MOUTH_WINDOW); i < n - 1; i++) {
    const t = shores.firstCrossing(
      line[3 * i]!,
      line[3 * i + 1]!,
      line[3 * i + 3]!,
      line[3 * i + 4]!,
    );
    if (t < 0) continue;
    const out = new Float64Array(3 * (i + 2));
    out.set(line.subarray(0, 3 * (i + 1)));
    for (let k = 0; k < 3; k++) {
      out[3 * (i + 1) + k] = line[3 * i + k]! * (1 - t) + line[3 * i + 3 + k]! * t;
    }
    return out;
  }
  return line;
}

/**
 * Everything the atlas draws, in km, built once per world (in the worker). Coasts and shores are
 * the outlines of the not-sea cells (lakes count as land) and of the lake cells, smoothed; rivers
 * follow their cells, smoothed, with widths growing downstream, ending on the coast, on a lake's
 * shore, or on the river they join.
 */
export function buildAtlasScene(world: World): AtlasScene {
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
  // Detail is as large as it can be without the loop crossing itself (two sides of a narrow
  // neck can meet): when it would, the amplitude is halved, down to none.
  const smooth = (lines: ReturnType<typeof extractCoastlines>) =>
    lines.map((l) => {
      let points = l.points;
      for (const amplitude of [COAST_DETAIL, COAST_DETAIL / 2, COAST_DETAIL / 4, 0]) {
        points = chaikin(
          roughen(l.points, 2, l.closed, amplitude, COAST_DETAIL_LEVELS),
          COAST_SMOOTHING,
          l.closed,
        );
        if (!l.closed || !hasSelfCrossing(points)) break;
      }
      return { points, closed: l.closed };
    });
  const coastlines = smooth(extractCoastlines(mesh, notSea, g.elevation));
  const lakeShores = smooth(extractCoastlines(mesh, isLake));
  const coastIndex = new SegmentIndex(coastlines);
  const lakeIndex = new SegmentIndex(lakeShores);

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
    if (r.endsIn === "sea") line = clipAtShore(line, coastIndex);
    else if (r.endsIn === "lake") line = clipAtShore(line, lakeIndex);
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
  const levels = buildLevelViews({ coastlines, lakeShores, rivers }, mesh);
  return { coastlines, lakeShores, rivers, glyphs: [], levels };
}
