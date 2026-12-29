/**
 * Where a cell lies, how far apart two are, which way one lies from the other and what lies
 * between them, on a flat map or a round one. Whoever asks here need not know which it is.
 */
import type { FlatMeshData, Mesh, MeshData } from "./mesh";
import { siteIndex } from "./spatial-index";

/** A point, km. On a flat map z is 0. */
export interface Place {
  x: number;
  y: number;
  z: number;
}

/** Vertices this close (km) to the bisector of two sites lie on the side they share. */
const BISECTOR_EPS = 1e-4;

/** `mesh`, known to be flat: a planet's answers come with its cells. */
function flat(mesh: MeshData): FlatMeshData {
  if (mesh.kind !== "flat") throw new Error("a round map has no answer to this yet");
  return mesh;
}

export function placeOf(mesh: MeshData, cell: number): Place {
  const { x, y } = flat(mesh);
  return { x: x[cell]!, y: y[cell]!, z: 0 };
}

/** The middle of some cells. */
export function middleOf(mesh: MeshData, cells: ArrayLike<number>): Place {
  const m = flat(mesh);
  let x = 0;
  let y = 0;
  for (let i = 0; i < cells.length; i++) {
    x += m.x[cells[i]!]!;
    y += m.y[cells[i]!]!;
  }
  const n = Math.max(1, cells.length);
  return { x: x / n, y: y / n, z: 0 };
}

/** Over the ground from one cell to another, km. */
export function kmApart(mesh: MeshData, a: number, b: number): number {
  return Math.sqrt(apart2(mesh, a, b));
}

/** Over the ground from one place to another, km. */
export function kmBetween(mesh: MeshData, a: Place, b: Place): number {
  flat(mesh);
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Straight and squared from one cell to another, for comparing only. */
export function apart2(mesh: MeshData, a: number, b: number): number {
  const { x, y } = flat(mesh);
  const dx = x[a]! - x[b]!;
  const dy = y[a]! - y[b]!;
  return dx * dx + dy * dy;
}

/** Straight and squared from a place to a cell, for comparing only. */
export function away2(mesh: MeshData, from: Place, cell: number): number {
  const { x, y } = flat(mesh);
  const dx = x[cell]! - from.x;
  const dy = y[cell]! - from.y;
  return dx * dx + dy * dy;
}

/** The way to `to` as a map at `from` shows it, km. */
export function wayTo(mesh: MeshData, from: number, to: number): { east: number; south: number } {
  const { x, y } = flat(mesh);
  return { east: x[to]! - x[from]!, south: y[to]! - y[from]! };
}

/** The cell so many km east and south of `cell`; the edge of a flat map holds it back. */
export function cellAway(mesh: Mesh, cell: number, east: number, south: number): number {
  if (mesh.kind !== "flat") throw new Error("a round map has no answer to this yet");
  return mesh.cellAt(
    Math.min(mesh.width, Math.max(0, mesh.x[cell]! + east)),
    Math.min(mesh.height, Math.max(0, mesh.y[cell]! + south)),
  );
}

/**
 * What lies between two cells: one cell every `step` km, from a step and a half after the one to
 * as much before the other, until `visit` returns false.
 */
export function walkBetween(
  mesh: MeshData,
  a: number,
  b: number,
  step: number,
  visit: (cell: number) => boolean,
): void {
  const m = flat(mesh);
  const index = siteIndex(m);
  const km = kmApart(m, a, b);
  const [ax, ay] = [m.x[a]!, m.y[a]!];
  const [bx, by] = [m.x[b]!, m.y[b]!];
  for (let t = step * 1.5; t < km - step * 1.5; t += step) {
    if (!visit(index.nearest(ax + ((bx - ax) * t) / km, ay + ((by - ay) * t) / km))) return;
  }
}

/** The whole map, km². */
export function surfaceKm2(mesh: MeshData): number {
  const { width, height } = flat(mesh);
  return width * height;
}

/** A mean cell, km². */
export function meanCellKm2(mesh: MeshData): number {
  return surfaceKm2(mesh) / Math.max(1, mesh.cellCount);
}

/** Length of the side that two neighbours share, km (0 if it is a point). */
export function sideKm(mesh: MeshData, a: number, b: number): number {
  const m = flat(mesh);
  const dx = m.x[b]! - m.x[a]!;
  const dy = m.y[b]! - m.y[a]!;
  const len = Math.sqrt(dx * dx + dy * dy);
  const nx = dx / len;
  const ny = dy / len;
  const mx = (m.x[a]! + m.x[b]!) / 2;
  const my = (m.y[a]! + m.y[b]!) / 2;
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = m.polygonStart[a]!; k < m.polygonStart[a + 1]!; k++) {
    const vx = m.polygonX[k]! - mx;
    const vy = m.polygonY[k]! - my;
    // The side lies on the bisector, the line through the midpoint normal to a->b.
    if (Math.abs(vx * nx + vy * ny) > BISECTOR_EPS) continue;
    const along = -vx * ny + vy * nx;
    if (along < lo) lo = along;
    if (along > hi) hi = along;
  }
  return hi > lo ? hi - lo : 0;
}

/** Whether a cell touches the edge of a flat map. A round one has no edge. */
export function onEdge(mesh: MeshData, cell: number): boolean {
  return mesh.kind === "flat" && mesh.isMapEdge[cell] === 1;
}

/** 1 for the cells of the open ocean: the sea (`isSea`) that reaches the edge of the map. */
export function openOcean(mesh: MeshData, isSea: Uint8Array): Uint8Array {
  const { cellCount, neighborStart, neighborList } = flat(mesh);
  const open = new Uint8Array(cellCount);
  const stack: number[] = [];
  for (let c = 0; c < cellCount; c++) {
    if (isSea[c] === 1 && onEdge(mesh, c)) {
      open[c] = 1;
      stack.push(c);
    }
  }
  while (stack.length > 0) {
    const c = stack.pop()!;
    for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
      const nb = neighborList[k]!;
      if (open[nb] === 0 && isSea[nb] === 1) {
        open[nb] = 1;
        stack.push(nb);
      }
    }
  }
  return open;
}
