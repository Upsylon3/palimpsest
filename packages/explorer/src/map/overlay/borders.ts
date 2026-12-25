import type { Geography, MeshData, World } from "@palimpsest/core";
import type { Csr } from "../../worker/index-build.js";
import { roughen } from "../atlas/detail.js";
import {
  COAST_DETAIL,
  COAST_DETAIL_LEVELS,
  COAST_SMOOTHING,
  type Polyline,
} from "../atlas/scene.js";
import { chaikin } from "../atlas/smooth.js";

/**
 * One stretch of boundary between two provinces, or two lands of different climate (`b` is -1 where
 * `a` meets water), as a smoothed line of x,y points in km. `a` is on the left of the direction of travel (in the mesh's own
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

/** The lines between regions of the land. */
export interface Chains {
  /** Every boundary between two regions and between a region and water. */
  chains: BorderChain[];
  /** minX, minY, maxX, maxY per chain, km. */
  bounds: Float32Array;
}

export interface BorderSet extends Chains {
  /** Chain ids per province (row `p` holds the chains with `a` or `b` equal to `p`). */
  chainsOfProvince: Csr;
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
 * The boundary edges, each directed along the polygon of the cell of region `a` (so `a` is on
 * the left): for two regions the one with the lower id is `a`; against water the region is.
 * The edge's point is the middle of the edge between regions, and against water the point
 * on the segment between the two sites where the atlas puts its own coast point, so a coast
 * chain follows the drawn coastline.
 */
function boundaryEdges(g: Geography, regionOf: ArrayLike<number>): Edges {
  const mesh: MeshData = g.mesh;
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
    const rc = regionOf[c]!;
    if (rc < 0) continue;
    const a0 = mesh.polygonStart[c]!;
    const a1 = mesh.polygonStart[c + 1]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      const rn = regionOf[nb]!;
      if (rn === rc || (rn >= 0 && rn < rc)) continue;
      // `regionOf` is -1 only on water, so a -1 neighbour is sea or a lake; a land cell without
      // a region (none is expected) would make no chain rather than a false coast.
      if (rn < 0 && g.isLand[nb] === 1) continue;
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
        e.a.push(rc);
        e.b.push(rn);
        if (rn >= 0) {
          // Between regions: the middle of the Voronoi edge, so a chain runs on in order.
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

/** A vertex of a drawn shore: which line, and which of its vertices. */
interface ShorePoint {
  line: number;
  vertex: number;
}

/** The vertex of the closed `shores` nearest to each x,y point, or null when none is within `reach` km. */
function nearestOnShores(
  points: readonly number[],
  shores: readonly Polyline[],
  reach: number,
): (ShorePoint | null)[] {
  const count = points.length / 2;
  const found: (ShorePoint | null)[] = new Array<ShorePoint | null>(count).fill(null);
  const best = new Float64Array(count).fill(reach * reach);
  // Each point waits in its own box and the eight around it for the vertices that pass.
  const WIDE = 1 << 20;
  const box = (x: number, y: number): number =>
    Math.floor(y / reach) * WIDE + Math.floor(x / reach);
  const waiting = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    for (const dx of [-reach, 0, reach]) {
      for (const dy of [-reach, 0, reach]) {
        const key = box(points[2 * i]! + dx, points[2 * i + 1]! + dy);
        const list = waiting.get(key);
        if (list) list.push(i);
        else waiting.set(key, [i]);
      }
    }
  }
  shores.forEach((shore, line) => {
    if (!shore.closed) return;
    for (let k = 0; k < shore.points.length; k += 2) {
      const x = shore.points[k]!;
      const y = shore.points[k + 1]!;
      for (const i of waiting.get(box(x, y)) ?? []) {
        const d = (x - points[2 * i]!) ** 2 + (y - points[2 * i + 1]!) ** 2;
        if (d >= best[i]!) continue;
        best[i] = d;
        found[i] = { line, vertex: k / 2 };
      }
    }
  });
  return found;
}

function lengthOf(points: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 2; i < points.length; i += 2) {
    sum += Math.hypot(points[i]! - points[i - 2]!, points[i + 1]! - points[i - 1]!);
  }
  return sum;
}

/**
 * The stretch of a drawn shore that a raw coast chain follows, from the shore's vertex at its start
 * by the one near its middle to the one at its end (all round for a loop). Null when the three do
 * not lie on one shore, or the stretch is not about as long as the chain.
 */
function alongShore(
  raw: readonly number[],
  closed: boolean,
  [start, middle, end]: readonly (ShorePoint | null)[],
  shores: readonly Polyline[],
): Float32Array | null {
  if (!start || !middle || !end || start.line !== middle.line || start.line !== end.line)
    return null;
  const shore = shores[start.line]!.points;
  const n = shore.length / 2;
  const ahead = (to: number): number => (to - start.vertex + n) % n;
  if (start.vertex === middle.vertex || end.vertex === middle.vertex) return null;
  if (!closed && start.vertex === end.vertex) return null;
  const forward = ahead(middle.vertex) < ahead(end.vertex);
  const steps = closed ? n : forward ? ahead(end.vertex) : n - ahead(end.vertex);
  const points = new Float32Array(2 * (steps + 1));
  for (let i = 0; i <= steps; i++) {
    const k = (start.vertex + (forward ? i : n - (i % n))) % n;
    points[2 * i] = shore[2 * k]!;
    points[2 * i + 1] = shore[2 * k + 1]!;
  }
  const share = lengthOf(points) / lengthOf(raw);
  return share > 0.7 && share < 1.6 ? points : null;
}

/**
 * Every boundary between regions (`regionOf` says which one a cell is of, -1 on water) and between
 * a region and water, as smoothed chains. The boundary edges (Voronoi edges between cells of
 * different regions) are chained at the
 * vertices where the boundary branches (three or more edges, or a change of region pair). Each
 * chain runs through one point per edge (the middle of the edge, or on the coast the atlas's
 * own coast point) instead of through the Voronoi vertices, whose sawtooth would show; both ends
 * sit at the junction, which is the Voronoi vertex, or for a junction on the coast the mean of
 * the coast points there.
 * Inland chains are then cut with Chaikin twice. With the atlas's `shores` a coast chain is the
 * very stretch of the drawn shore, and a junction on the coast is a vertex of it, so what is painted
 * up to the coast ends at its ink. Without them, or where the stretch cannot be told, it gets the
 * atlas's own detail and one Chaikin pass, which is close.
 */
function buildChains(
  geography: Geography,
  regionOf: ArrayLike<number>,
  shores: readonly Polyline[],
): Chains {
  const edges = boundaryEdges(geography, regionOf);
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
  // A junction on the coast sits on the drawn shore; where that is not known, amid the coast points.
  const { mesh } = geography;
  const reach = Math.sqrt((mesh.width * mesh.height) / mesh.cellCount);
  const onCoast: number[] = [];
  for (let v = 0; v < nv; v++) if (coastN[v]! > 0 && isJunction(v)) onCoast.push(v);
  const middles = onCoast.flatMap((v) => [coastSumX[v]! / coastN[v]!, coastSumY[v]! / coastN[v]!]);
  const shoreAt = new Map<number, ShorePoint | null>();
  const nodes = new Map<number, readonly [number, number]>();
  nearestOnShores(middles, shores, reach).forEach((at, i) => {
    shoreAt.set(onCoast[i]!, at);
    const line = at ? shores[at.line]!.points : middles;
    const k = 2 * (at ? at.vertex : i);
    nodes.set(onCoast[i]!, [line[k]!, line[k + 1]!]);
  });
  const nodeX = (v: number): number => nodes.get(v)?.[0] ?? edges.vx[v]!;
  const nodeY = (v: number): number => nodes.get(v)?.[1] ?? edges.vy[v]!;

  const used = new Uint8Array(count);
  const chains: BorderChain[] = [];
  /** The coast chains, whose lines are cut from the shores once all of them are known. */
  const coasts: { chain: number; raw: number[]; closed: boolean; from: number; to: number }[] = [];
  const emit = (first: number, raw: number[], closed: boolean, from = -1, to = -1): void => {
    const a = edges.a[first]!;
    const b = edges.b[first]!;
    if (b < 0 && shores.length > 0) coasts.push({ chain: chains.length, raw, closed, from, to });
    chains.push({ a, b, points: smooth(raw, b < 0, closed) });
  };
  // Open chains: from each junction along every unused edge that leaves it.
  for (let v = 0; v < nv; v++) {
    if (!isJunction(v)) continue;
    for (const start of out.get(v) ?? []) {
      if (used[start] === 1) continue;
      const raw: number[] = [nodeX(v), nodeY(v)];
      let cur = start;
      let end = -1;
      for (;;) {
        used[cur] = 1;
        raw.push(edges.px[cur]!, edges.py[cur]!);
        const w = edges.to[cur]!;
        if (isJunction(w)) {
          raw.push(nodeX(w), nodeY(w));
          end = w;
          break;
        }
        const next = out.get(w)?.find((x) => used[x] === 0);
        if (next === undefined) {
          raw.push(edges.vx[w]!, edges.vy[w]!);
          break;
        }
        cur = next;
      }
      emit(start, raw, false, v, end);
    }
  }
  // What is left lies on loops with no junction (a region alone in the water, or inside another).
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
  // Where each coast chain passes the shore: at its middle, and for a loop at each third.
  const at = (raw: readonly number[], share: number): [number, number] => {
    const k = 2 * Math.floor((raw.length / 2 - 1) * share);
    return [raw[k]!, raw[k + 1]!];
  };
  const passes = nearestOnShores(
    coasts.flatMap(({ raw, closed }) =>
      closed ? [...at(raw, 0), ...at(raw, 1 / 3), ...at(raw, 2 / 3)] : at(raw, 0.5),
    ),
    shores,
    reach,
  );
  let pass = 0;
  for (const { chain, raw, closed, from, to } of coasts) {
    const by = closed
      ? passes.slice(pass, pass + 3)
      : [shoreAt.get(from) ?? null, passes[pass]!, shoreAt.get(to) ?? null];
    pass += closed ? 3 : 1;
    const points = alongShore(raw, closed, by, shores);
    if (points) chains[chain]!.points = points;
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
  return { chains, bounds };
}

/** The boundaries of the provinces, with those of each. */
export function buildBorderChains(
  world: Pick<World, "geography" | "provinces">,
  shores: readonly Polyline[] = [],
): BorderSet {
  const { chains, bounds } = buildChains(world.geography, world.provinces.provinceOf, shores);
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

/** The boundaries between the climates of the land: a region is a biome. */
export function buildClimateChains(
  { geography }: Pick<World, "geography">,
  shores: readonly Polyline[] = [],
): Chains {
  const { biome, isLand } = geography;
  const climateOf = Int32Array.from(biome, (b, c) => (isLand[c] === 1 ? b : -1));
  return buildChains(geography, climateOf, shores);
}
