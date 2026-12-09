import type { MeshData, World } from "@palimpsest/core";
import type { Csr } from "../../worker/index-build.js";
import { roughen } from "../atlas/detail.js";
import { COAST_DETAIL, COAST_DETAIL_LEVELS, COAST_SMOOTHING } from "../atlas/scene.js";
import { chaikin } from "../atlas/smooth.js";

/**
 * One stretch of boundary between two provinces (`b` is -1 where `a` meets water), as a smoothed
 * line of x,y points in km. `a` is on the left of the direction of travel (in the mesh's own
 * orientation, where a counter-clockwise polygon has its cell on the left), `b` on the right, so
 * the side of a border a realm owns follows from the chain alone. An open chain starts and ends
 * at a junction (the same point for every chain that meets there); a closed one has its first
 * point repeated at the end.
 */
export interface BorderChain {
  a: number;
  b: number;
  points: Float32Array;
}

export interface BorderSet {
  /** Every province-province and province-water boundary. */
  chains: BorderChain[];
  /** Chain ids per province (row `p` holds the chains with `a` or `b` equal to `p`). */
  chainsOfProvince: Csr;
  /** minX, minY, maxX, maxY per chain, km. */
  bounds: Float32Array;
}

/** Voronoi vertices closer than this (km) are the same vertex. */
const EPS = 1e-6;
const QUANT = 1e6;
/** Where a coast point sits on the segment between the two sites, kept off both sites (as the atlas's). */
const T_MIN = 0.15;
const T_MAX = 0.85;

interface Edges {
  from: number[];
  to: number[];
  a: number[];
  b: number[];
  px: number[];
  py: number[];
  /** Voronoi vertex positions by id. */
  vx: number[];
  vy: number[];
}

/**
 * The boundary edges, each directed along the polygon of the cell of province `a` (so `a` is on
 * the left): for two provinces the one with the lower id is `a`; against water the province is.
 * The edge's point is the middle of the edge between provinces, and against water the point
 * on the segment between the two sites where the atlas puts its own coast point, so a coast
 * chain follows the drawn coastline.
 */
function boundaryEdges(world: World): Edges {
  const mesh: MeshData = world.geography.mesh;
  const g = world.geography;
  const provinceOf = world.provinces.provinceOf;
  const ids = new Map<string, number>();
  const e: Edges = { from: [], to: [], a: [], b: [], px: [], py: [], vx: [], vy: [] };
  const idOf = (x: number, y: number): number => {
    const key = `${Math.round(x * QUANT)},${Math.round(y * QUANT)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = e.vx.length;
      ids.set(key, id);
      e.vx.push(x);
      e.vy.push(y);
    }
    return id;
  };
  for (let c = 0; c < mesh.cellCount; c++) {
    const pc = provinceOf[c]!;
    if (pc < 0) continue;
    const a0 = mesh.polygonStart[c]!;
    const a1 = mesh.polygonStart[c + 1]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      const pn = provinceOf[nb]!;
      if (pn === pc || (pn >= 0 && pn < pc)) continue;
      // `provinceOf` is -1 only on water, so a -1 neighbour is sea or a lake; a land cell without
      // a province (none is expected) would make no chain rather than a false coast.
      if (pn < 0 && g.isLand[nb] === 1) continue;
      const b0 = mesh.polygonStart[nb]!;
      const b1 = mesh.polygonStart[nb + 1]!;
      const hasVertex = (x: number, y: number): boolean => {
        for (let j = b0; j < b1; j++) {
          if (Math.abs(mesh.polygonX[j]! - x) < EPS && Math.abs(mesh.polygonY[j]! - y) < EPS)
            return true;
        }
        return false;
      };
      for (let i = a0; i < a1; i++) {
        const i2 = i + 1 < a1 ? i + 1 : a0;
        const ax = mesh.polygonX[i]!;
        const ay = mesh.polygonY[i]!;
        const bx = mesh.polygonX[i2]!;
        const by = mesh.polygonY[i2]!;
        if (!(hasVertex(ax, ay) && hasVertex(bx, by))) continue;
        e.from.push(idOf(ax, ay));
        e.to.push(idOf(bx, by));
        e.a.push(pc);
        e.b.push(pn);
        if (pn >= 0) {
          // Between provinces: the middle of the Voronoi edge, so a chain runs on in order.
          e.px.push((ax + bx) / 2);
          e.py.push((ay + by) / 2);
        } else {
          let t = 0.5;
          // Against open sea the point is on the 0 m contour, as the atlas's coast.
          if (g.isLand[nb] !== 1 && g.hydrology.lakeOf[nb]! < 0) {
            const ea = g.elevation[c]!;
            const eb = g.elevation[nb]!;
            if (ea >= 0 && eb < 0) t = Math.min(T_MAX, Math.max(T_MIN, ea / (ea - eb)));
          }
          e.px.push(mesh.x[c]! + t * (mesh.x[nb]! - mesh.x[c]!));
          e.py.push(mesh.y[c]! + t * (mesh.y[nb]! - mesh.y[c]!));
        }
        break;
      }
    }
  }
  return e;
}

/** Smooths a raw chain (x,y km): coasts as the atlas does, so they hug it; the rest by Chaikin twice. */
function smooth(raw: number[], coast: boolean, closed: boolean): Float32Array {
  let pts: Float64Array = Float64Array.from(closed ? raw.slice(0, raw.length - 2) : raw);
  if (coast) {
    pts = chaikin(
      roughen(pts, 2, closed, COAST_DETAIL, COAST_DETAIL_LEVELS),
      COAST_SMOOTHING,
      closed,
    );
  } else {
    pts = chaikin(pts, 2, closed);
  }
  const out = new Float32Array(pts.length + (closed ? 2 : 0));
  out.set(pts);
  if (closed) {
    out[pts.length] = pts[0]!;
    out[pts.length + 1] = pts[1]!;
  }
  return out;
}

/**
 * Every boundary between provinces and between a province and water, as smoothed chains. The
 * boundary edges (Voronoi edges between cells of different provinces) are chained at the
 * vertices where the boundary branches (three or more edges, or a change of province pair). Each
 * chain runs through one point per edge (the middle of the edge, or on the coast the atlas's
 * own coast point) instead of through the Voronoi vertices, whose sawtooth would show; both ends
 * sit at the junction, which is the Voronoi vertex, or for a junction on the coast the mean of
 * the coast points there.
 * Inland chains are then cut with Chaikin twice; coast chains get the atlas's own detail and one
 * Chaikin pass, so a tint band along a coast follows the inked coastline.
 */
export function buildBorderChains(world: World): BorderSet {
  const edges = boundaryEdges(world);
  const count = edges.from.length;
  const nv = edges.vx.length;

  // Per vertex: how many boundary edges meet there, which pair, and the mean coast point.
  const degree = new Int32Array(nv);
  const pairA = new Int32Array(nv).fill(-2);
  const pairB = new Int32Array(nv).fill(-2);
  const mixed = new Uint8Array(nv);
  const coastSumX = new Float64Array(nv);
  const coastSumY = new Float64Array(nv);
  const coastN = new Int32Array(nv);
  const out = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    for (const v of [edges.from[i]!, edges.to[i]!]) {
      degree[v]!++;
      if (pairA[v] === -2) {
        pairA[v] = edges.a[i]!;
        pairB[v] = edges.b[i]!;
      } else if (pairA[v] !== edges.a[i] || pairB[v] !== edges.b[i]) mixed[v] = 1;
      if (edges.b[i]! < 0) {
        coastSumX[v]! += edges.px[i]!;
        coastSumY[v]! += edges.py[i]!;
        coastN[v]!++;
      }
    }
    const list = out.get(edges.from[i]!);
    if (list === undefined) out.set(edges.from[i]!, [i]);
    else list.push(i);
  }
  const isJunction = (v: number): boolean => degree[v] !== 2 || mixed[v] === 1;
  const nodeX = (v: number): number => (coastN[v]! > 0 ? coastSumX[v]! / coastN[v]! : edges.vx[v]!);
  const nodeY = (v: number): number => (coastN[v]! > 0 ? coastSumY[v]! / coastN[v]! : edges.vy[v]!);

  const used = new Uint8Array(count);
  const chains: BorderChain[] = [];
  const emit = (first: number, raw: number[], closed: boolean): void => {
    const a = edges.a[first]!;
    const b = edges.b[first]!;
    chains.push({ a, b, points: smooth(raw, b < 0, closed) });
  };
  // Open chains: from each junction along every unused edge that leaves it.
  for (let v = 0; v < nv; v++) {
    if (!isJunction(v)) continue;
    for (const start of out.get(v) ?? []) {
      if (used[start] === 1) continue;
      const raw: number[] = [nodeX(v), nodeY(v)];
      let cur = start;
      for (;;) {
        used[cur] = 1;
        raw.push(edges.px[cur]!, edges.py[cur]!);
        const w = edges.to[cur]!;
        if (isJunction(w)) {
          raw.push(nodeX(w), nodeY(w));
          break;
        }
        const next = out.get(w)?.find((x) => used[x] === 0);
        if (next === undefined) {
          raw.push(edges.vx[w]!, edges.vy[w]!);
          break;
        }
        cur = next;
      }
      emit(start, raw, false);
    }
  }
  // What is left lies on loops with no junction (a province alone in the water, or inside another).
  for (let start = 0; start < count; start++) {
    if (used[start] === 1) continue;
    const raw: number[] = [];
    let cur = start;
    for (;;) {
      used[cur] = 1;
      raw.push(edges.px[cur]!, edges.py[cur]!);
      const next = out.get(edges.to[cur]!)?.find((x) => used[x] === 0);
      if (next === undefined) break;
      cur = next;
    }
    raw.push(raw[0]!, raw[1]!);
    emit(start, raw, true);
  }

  const bounds = new Float32Array(4 * chains.length);
  chains.forEach((c, i) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let j = 0; j < c.points.length; j += 2) {
      const x = c.points[j]!;
      const y = c.points[j + 1]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    bounds.set([minX, minY, maxX, maxY], 4 * i);
  });

  const provinces = world.provinces.provinces.length;
  const start = new Int32Array(provinces + 1);
  chains.forEach((c) => {
    start[c.a + 1]!++;
    if (c.b >= 0) start[c.b + 1]!++;
  });
  for (let p = 0; p < provinces; p++) start[p + 1]! += start[p]!;
  const items = new Int32Array(start[provinces]!);
  const fill = start.slice(0, provinces);
  chains.forEach((c, i) => {
    items[fill[c.a]!++] = i;
    if (c.b >= 0) items[fill[c.b]!++] = i;
  });
  return { chains, chainsOfProvince: { start, items }, bounds };
}
