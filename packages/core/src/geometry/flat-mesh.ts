import Delaunator from "../vendor/delaunator";
import type { Prng } from "../rng/prng";
import type { FlatMesh, FlatMeshData, Mesh, MeshData } from "./mesh";
import { roundMeshFromData, roundMeshToData } from "./round-mesh";
import { siteIndex } from "./spatial-index";

const SQRT3_2 = Math.sqrt(3) / 2;
const JITTER = 0.3;
const MARGIN = 0.05;
const EDGE_EPS = 1e-9;

export interface FlatMeshOptions {
  width: number;
  height: number;
  spacing: number;
}

/**
 * A rectangular map of irregular cells: a Voronoi diagram over a jittered hex
 * lattice, clipped to the rectangle. Lengths are in km. The same options and
 * generator state always give bit-identical arrays.
 */
export function createFlatMesh(o: FlatMeshOptions, rng: Prng): FlatMesh {
  const { width, height, spacing } = o;
  if (!(Number.isFinite(width) && width > 0)) throw new RangeError(`Invalid width: ${width}`);
  if (!(Number.isFinite(height) && height > 0)) throw new RangeError(`Invalid height: ${height}`);
  if (!(Number.isFinite(spacing) && spacing > 0)) {
    throw new RangeError(`Invalid spacing: ${spacing}`);
  }
  if (spacing > Math.min(width, height) / 2) {
    throw new RangeError(`Spacing ${spacing} must be at most half the smaller map side`);
  }

  // Jittered hex lattice, centred so the cells reach every edge evenly.
  const rowStep = spacing * SQRT3_2;
  const rows = Math.max(1, Math.round(height / rowStep));
  const cols = Math.max(1, Math.round(width / spacing));
  const x0 = (width - (cols - 0.5) * spacing) / 2;
  const y0 = (height - (rows - 1) * rowStep) / 2;
  const lo = MARGIN * spacing;
  const jitter = JITTER * spacing;
  const cellCount = rows * cols;
  const x = new Float64Array(cellCount);
  const y = new Float64Array(cellCount);
  let n = 0;
  for (let r = 0; r < rows; r++) {
    const shift = r % 2 === 1 ? spacing / 2 : 0;
    for (let c = 0; c < cols; c++) {
      const jx = rng.range(-jitter, jitter);
      const jy = rng.range(-jitter, jitter);
      x[n] = Math.min(width - lo, Math.max(lo, x0 + c * spacing + shift + jx));
      y[n] = Math.min(height - lo, Math.max(lo, y0 + r * rowStep + jy));
      n++;
    }
  }

  // Ghost points one spacing outside the rectangle bound the outer cells. They are not cells.
  const ghostsX: number[] = [];
  const ghostsY: number[] = [];
  for (const gx of ticks(width + 2 * spacing, spacing)) {
    ghostsX.push(gx - spacing, gx - spacing);
    ghostsY.push(-spacing, height + spacing);
  }
  for (const gy of ticks(height, spacing)) {
    ghostsX.push(-spacing, width + spacing);
    ghostsY.push(gy, gy);
  }
  const total = cellCount + ghostsX.length;
  const coords = new Float64Array(total * 2);
  for (let i = 0; i < cellCount; i++) {
    coords[2 * i] = x[i]!;
    coords[2 * i + 1] = y[i]!;
  }
  for (let g = 0; g < ghostsX.length; g++) {
    coords[2 * (cellCount + g)] = ghostsX[g]!;
    coords[2 * (cellCount + g) + 1] = ghostsY[g]!;
  }

  const { triangles, halfedges } = new Delaunator(coords);

  // Circumcentre of every triangle.
  const triCount = triangles.length / 3;
  const ccx = new Float64Array(triCount);
  const ccy = new Float64Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const a = triangles[3 * t]!;
    const b = triangles[3 * t + 1]!;
    const c = triangles[3 * t + 2]!;
    const ax = coords[2 * a]!;
    const ay = coords[2 * a + 1]!;
    const dx = coords[2 * b]! - ax;
    const dy = coords[2 * b + 1]! - ay;
    const ex = coords[2 * c]! - ax;
    const ey = coords[2 * c + 1]! - ay;
    const bl = dx * dx + dy * dy;
    const cl = ex * ex + ey * ey;
    const d = 0.5 / (dx * ey - dy * ex);
    ccx[t] = ax + (ey * bl - dy * cl) * d;
    ccy[t] = ay + (dx * cl - ex * bl) * d;
  }

  // One incoming half-edge per point (the leftmost on the hull), to walk around it.
  const incoming = new Int32Array(total).fill(-1);
  for (let e = 0; e < triangles.length; e++) {
    const p = triangles[e - (e % 3) + ((e + 1) % 3)]!;
    if (incoming[p] === -1 || halfedges[e] === -1) incoming[p] = e;
  }

  const area = new Float64Array(cellCount);
  const isMapEdge = new Uint8Array(cellCount);
  const neighborStart = new Int32Array(cellCount + 1);
  const polygonStart = new Int32Array(cellCount + 1);
  const neighbours: number[] = [];
  const px: number[] = [];
  const py: number[] = [];

  for (let i = 0; i < cellCount; i++) {
    let vx: number[] = [];
    let vy: number[] = [];
    const first = incoming[i]!;
    if (first === -1)
      throw new Error(`flat mesh: site ${i} is in no triangle (a duplicate point?)`);
    let e = first;
    do {
      const from = triangles[e]!;
      if (from < cellCount) neighbours.push(from);
      vx.push(ccx[(e / 3) | 0]!);
      vy.push(ccy[(e / 3) | 0]!);
      const outgoing = e - (e % 3) + ((e + 1) % 3);
      e = halfedges[outgoing]!;
    } while (e !== -1 && e !== first);
    neighborStart[i + 1] = neighbours.length;

    [vx, vy] = clipToRect(vx, vy, width, height);
    let a = shoelace(vx, vy);
    if (a < 0) {
      vx.reverse();
      vy.reverse();
      a = -a;
    }
    area[i] = a;
    let edge = 0;
    for (let k = 0; k < vx.length; k++) {
      px.push(vx[k]!);
      py.push(vy[k]!);
      if (
        vx[k]! <= EDGE_EPS ||
        vx[k]! >= width - EDGE_EPS ||
        vy[k]! <= EDGE_EPS ||
        vy[k]! >= height - EDGE_EPS
      ) {
        edge = 1;
      }
    }
    isMapEdge[i] = edge;
    polygonStart[i + 1] = px.length;
  }

  const data: FlatMeshData = {
    kind: "flat",
    width,
    height,
    cellCount,
    x,
    y,
    area,
    neighborStart,
    neighborList: Int32Array.from(neighbours),
    polygonStart,
    polygonX: Float64Array.from(px),
    polygonY: Float64Array.from(py),
    isMapEdge,
  };
  return withMethods(data);
}

/** Rebuild the methods and the spatial index after the data crossed a worker boundary. */
export function meshFromData(d: FlatMeshData): FlatMesh;
export function meshFromData(d: MeshData): Mesh;
export function meshFromData(d: MeshData): Mesh {
  return d.kind === "flat" ? withMethods(d) : roundMeshFromData(d);
}

/** The plain data of a mesh: safe to structured-clone or transfer. Arrays are shared, not copied. */
export function meshToData(m: FlatMeshData): FlatMeshData;
export function meshToData(m: MeshData): MeshData;
export function meshToData(m: MeshData): MeshData {
  if (m.kind === "round") return roundMeshToData(m);
  return {
    kind: m.kind,
    width: m.width,
    height: m.height,
    cellCount: m.cellCount,
    x: m.x,
    y: m.y,
    area: m.area,
    neighborStart: m.neighborStart,
    neighborList: m.neighborList,
    polygonStart: m.polygonStart,
    polygonX: m.polygonX,
    polygonY: m.polygonY,
    isMapEdge: m.isMapEdge,
    ...(m.landCellKm2 === undefined ? {} : { landCellKm2: m.landCellKm2 }),
  };
}

function withMethods(data: FlatMeshData): FlatMesh {
  const index = siteIndex(data);
  const { x, y, width, height } = data;
  return {
    ...data,
    distance(a: number, b: number): number {
      const dx = x[a]! - x[b]!;
      const dy = y[a]! - y[b]!;
      return Math.sqrt(dx * dx + dy * dy);
    },
    cellAt(px: number, py: number): number {
      if (!(px >= 0 && px <= width && py >= 0 && py <= height)) return -1;
      return index.nearest(px, py);
    },
  };
}

/** 0, step, 2·step, … up to `length`, which is always the last value. */
function ticks(length: number, step: number): number[] {
  const out: number[] = [];
  for (let v = 0; v < length - step / 2; v += step) out.push(v);
  out.push(length);
  return out;
}

function shoelace(vx: number[], vy: number[]): number {
  let sum = 0;
  for (let k = 0; k < vx.length; k++) {
    const k2 = k + 1 === vx.length ? 0 : k + 1;
    sum += vx[k]! * vy[k2]! - vx[k2]! * vy[k]!;
  }
  return sum / 2;
}

/** Sutherland–Hodgman clip of a polygon to [0, w] × [0, h]. */
function clipToRect(vx: number[], vy: number[], w: number, h: number): [number[], number[]] {
  // Each plane is `sign · (axis value) ≤ sign · limit`, axis 0 = x, 1 = y.
  const planes: [number, number, number][] = [
    [0, -1, 0],
    [0, 1, w],
    [1, -1, 0],
    [1, 1, h],
  ];
  let cx = vx;
  let cy = vy;
  for (const [axis, sign, limit] of planes) {
    const nx: number[] = [];
    const ny: number[] = [];
    const m = cx.length;
    for (let k = 0; k < m; k++) {
      const j = k === 0 ? m - 1 : k - 1; // previous vertex
      const ax = cx[j]!;
      const ay = cy[j]!;
      const bx = cx[k]!;
      const by = cy[k]!;
      const aIn = sign * (axis === 0 ? ax : ay) <= sign * limit;
      const bIn = sign * (axis === 0 ? bx : by) <= sign * limit;
      if (aIn !== bIn) {
        if (axis === 0) {
          nx.push(limit);
          ny.push(ay + ((limit - ax) / (bx - ax)) * (by - ay));
        } else {
          nx.push(ax + ((limit - ay) / (by - ay)) * (bx - ax));
          ny.push(limit);
        }
      }
      if (bIn) {
        nx.push(bx);
        ny.push(by);
      }
    }
    cx = nx;
    cy = ny;
  }
  // Drop vertices that coincide with the previous one.
  const ox: number[] = [];
  const oy: number[] = [];
  for (let k = 0; k < cx.length; k++) {
    const last = ox.length - 1;
    if (
      last >= 0 &&
      Math.abs(cx[k]! - ox[last]!) < EDGE_EPS &&
      Math.abs(cy[k]! - oy[last]!) < EDGE_EPS
    ) {
      continue;
    }
    ox.push(cx[k]!);
    oy.push(cy[k]!);
  }
  while (
    ox.length > 1 &&
    Math.abs(ox[0]! - ox[ox.length - 1]!) < EDGE_EPS &&
    Math.abs(oy[0]! - oy[oy.length - 1]!) < EDGE_EPS
  ) {
    ox.pop();
    oy.pop();
  }
  return [ox, oy];
}
