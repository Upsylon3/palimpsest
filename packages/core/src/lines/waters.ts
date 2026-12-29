import type { FlatGeography } from "../world/types";
import { extractCoastlines } from "./coast";
import { detailLoops, roughen } from "./detail";
import { ShoreIndex, endAtShore } from "./shore";
import { chaikin, chaikinStride } from "./smooth";

/** Points x0,y0,x1,y1… in km. */
export interface Polyline {
  points: Float64Array;
  closed: boolean;
}

/** A river as the map draws it, from its source or the lake it leaves to its end. */
export interface RiverLine {
  points: Float64Array;
  /** 0..1 per vertex: the square root of what it carries, against the largest of the world. */
  widths: Float32Array;
  /** m³/s at the river's end, for the level of detail. */
  discharge: number;
  /** Index of the river line this one joins, or -1. */
  joins: number;
  /** Under about three cells long and ending in the sea. */
  shortCoastal: boolean;
  /** Ends in the sea. */
  endsInSea: boolean;
  /** Begins on the shore of the lake that feeds it. */
  leavesLake: boolean;
}

/** The shores and rivers of a world, in km: what the map draws, and what the plans of its places lie on. */
export interface Waters {
  /** The outlines of all that is not sea (lakes count as land), with the land on their left. */
  coastlines: Polyline[];
  /** The outlines of the lakes, with the lake on their left. */
  lakeShores: Polyline[];
  /** One for each river of the hydrology, in its order. */
  rivers: RiverLine[];
  /** The most that any river carries, m³/s: a width of 1. */
  fullest: number;
}

/** Natural detail: levels of midpoint displacement and its size (share of segment length). */
const COAST_DETAIL_LEVELS = 3;
const COAST_DETAIL = 0.15;
const RIVER_DETAIL_LEVELS = 2;
const RIVER_DETAIL = 0.1;
const COAST_SMOOTHING = 1;
const RIVER_SMOOTHING = 2;

/** A stretch of coast (x, y pairs) with the detail the map gives it. */
export const coastDetail = (points: Float64Array, closed: boolean): Float64Array =>
  chaikin(roughen(points, 2, closed, COAST_DETAIL, COAST_DETAIL_LEVELS), COAST_SMOOTHING, closed);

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
    const d = (qx - x) * (qx - x) + (qy - y) * (qy - y);
    if (d < best.d) {
      best = { x: qx, y: qy, w: line[3 * i + 2]! * (1 - t) + line[3 * i + 5]! * t, d };
    }
  }
  return best;
}

/** An x,y,w line walked the other way. */
function reversed(line: Float64Array): Float64Array {
  const out = new Float64Array(line.length);
  for (let i = 0; i < line.length; i += 3) out.set(line.subarray(i, i + 3), line.length - 3 - i);
  return out;
}

/**
 * The shores and rivers of a world as lines, in km. Coasts and lake shores are the outlines of the
 * not-sea cells and of the lake cells, smoothed. Rivers follow their cells, smoothed, with widths
 * growing downstream; one begins on the shore of the lake it leaves, and ends on the coast, on a
 * lake's shore, or on the river it joins. The same world gives the same lines in every browser.
 */
export function watersOf(g: FlatGeography): Waters {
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
    points: coastDetail(l.points, false),
    closed: l.closed,
  }));
  closedIdx.forEach((i, k) => {
    lines[i] = { points: detailed[k]!, closed: true };
  });
  const coastlines = lines.slice(0, rawCoasts.length);
  const lakeShores = lines.slice(rawCoasts.length);
  const coastIndex = new ShoreIndex(coastlines);
  const lakeIndex = new ShoreIndex(lakeShores);

  /** Per cell that a lake spills into, the cell of the lake that it comes from. */
  const spills = new Map<number, number>();
  for (const { cells, outlet } of hyd.lakes)
    for (const c of cells) if (outlet >= 0 && hyd.downhill[c] === outlet) spills.set(outlet, c);

  let fullest = 1;
  for (const r of hyd.rivers) {
    for (const c of r.cells) fullest = Math.max(fullest, hyd.discharge[c]!);
  }

  // Rivers are built in id order; a tributary's id is above that of the river it joins, whose
  // finished line it snaps to.
  const finished: Float64Array[] = []; // x,y,w lines
  const rivers: RiverLine[] = [];
  for (const r of hyd.rivers) {
    const cells = Array.from(r.cells);
    const raw: number[] = [];
    const own = r.endsIn === "river" ? cells.length - 1 : cells.length;
    const strength = (c: number): number => Math.sqrt(hyd.discharge[c]! / fullest);
    const lake = own > 0 ? spills.get(cells[0]!) : undefined;
    let w = 0;
    if (lake !== undefined) raw.push(mesh.x[lake]!, mesh.y[lake]!, (w = strength(cells[0]!)));
    for (let i = 0; i < own; i++) {
      const c = cells[i]!;
      w = Math.max(w, strength(c));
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
    if (lake !== undefined) line = reversed(endAtShore(reversed(line), lakeIndex));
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
      leavesLake: lake !== undefined,
    });
  }
  return { coastlines, lakeShores, rivers, fullest };
}
