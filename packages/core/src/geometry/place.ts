/**
 * Where a cell lies, how far apart two are, which way one lies from the other and what lies
 * between them, on a flat map or a round one. Whoever asks here need not know which it is.
 */
import { TAU, dcos, dsin } from "../math/dmath";
import { arcKm } from "./arc";
import type { FlatMeshData, Mesh, MeshData, RoundMeshData } from "./mesh";
import { siteIndex } from "./spatial-index";

/** A point, km. On a flat map z is 0; on a round one all three count from the middle of the planet. */
export interface Place {
  x: number;
  y: number;
  z: number;
}

/** Vertices this close (km) to the bisector of two sites lie on the side they share. */
const BISECTOR_EPS = 1e-4;
/** On a planet a sea is open ocean when it covers at least this share of it. */
const OPEN_SHARE = 0.01;

export function placeOf(mesh: MeshData, cell: number): Place {
  return mesh.kind === "flat"
    ? { x: mesh.x[cell]!, y: mesh.y[cell]!, z: 0 }
    : { x: mesh.spaceX[cell]!, y: mesh.spaceY[cell]!, z: mesh.spaceZ[cell]! };
}

/** The middle of some cells. */
export function middleOf(mesh: MeshData, cells: ArrayLike<number>): Place {
  let x = 0;
  let y = 0;
  let z = 0;
  if (mesh.kind === "flat") {
    for (let i = 0; i < cells.length; i++) {
      x += mesh.x[cells[i]!]!;
      y += mesh.y[cells[i]!]!;
    }
    const n = Math.max(1, cells.length);
    return { x: x / n, y: y / n, z };
  }
  for (let i = 0; i < cells.length; i++) {
    x += mesh.spaceX[cells[i]!]!;
    y += mesh.spaceY[cells[i]!]!;
    z += mesh.spaceZ[cells[i]!]!;
  }
  return onGround(mesh, x, y, z);
}

/** The place on the ground of a planet that lies this way from its middle. */
export function onGround({ radius }: RoundMeshData, x: number, y: number, z: number): Place {
  const k = radius / (Math.sqrt(x * x + y * y + z * z) || 1);
  return { x: x * k, y: y * k, z: z * k };
}

/** Over the ground from one cell to another, km. */
export function kmApart(mesh: MeshData, a: number, b: number): number {
  const chord = Math.sqrt(apart2(mesh, a, b));
  return mesh.kind === "flat" ? chord : arcKm(chord, mesh.radius);
}

/** Over the ground from one place to another, km. */
export function kmBetween(mesh: MeshData, a: Place, b: Place): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  if (mesh.kind === "flat") return Math.sqrt(dx * dx + dy * dy);
  const dz = a.z - b.z;
  return arcKm(Math.sqrt(dx * dx + dy * dy + dz * dz), mesh.radius);
}

/** Straight and squared from one cell to another, for comparing only. */
export function apart2(mesh: MeshData, a: number, b: number): number {
  if (mesh.kind === "flat") {
    const dx = mesh.x[a]! - mesh.x[b]!;
    const dy = mesh.y[a]! - mesh.y[b]!;
    return dx * dx + dy * dy;
  }
  const dx = mesh.spaceX[a]! - mesh.spaceX[b]!;
  const dy = mesh.spaceY[a]! - mesh.spaceY[b]!;
  const dz = mesh.spaceZ[a]! - mesh.spaceZ[b]!;
  return dx * dx + dy * dy + dz * dz;
}

/** Straight and squared from a place to a cell, for comparing only. */
export function away2(mesh: MeshData, from: Place, cell: number): number {
  if (mesh.kind === "flat") {
    const dx = mesh.x[cell]! - from.x;
    const dy = mesh.y[cell]! - from.y;
    return dx * dx + dy * dy;
  }
  const dx = mesh.spaceX[cell]! - from.x;
  const dy = mesh.spaceY[cell]! - from.y;
  const dz = mesh.spaceZ[cell]! - from.z;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * The way to `to` as a map at `from` shows it, km. On a planet that map is the plane of the ground
 * there: right for what lies near, and from farther away only the direction counts.
 */
export function wayTo(mesh: MeshData, from: number, to: number): { east: number; south: number } {
  if (mesh.kind === "flat") {
    return { east: mesh.x[to]! - mesh.x[from]!, south: mesh.y[to]! - mesh.y[from]! };
  }
  const { radius, spaceX, spaceY, spaceZ } = mesh;
  const x = spaceX[from]! / radius;
  const y = spaceY[from]! / radius;
  const z = spaceZ[from]! / radius;
  const dx = spaceX[to]! - spaceX[from]!;
  const dy = spaceY[to]! - spaceY[from]!;
  const dz = spaceZ[to]! - spaceZ[from]!;
  // East of (x, y, z) is (-y, x, 0) and south of it (z x, z y, -(x x + y y)), both this long. A cell
  // right on a pole has neither.
  const out = Math.sqrt(x * x + y * y) || 1;
  return {
    east: (x * dy - y * dx) / out,
    south: (z * (x * dx + y * dy) - out * out * dz) / out,
  };
}

/** The cell so many km east and south of `cell`; the edge of a flat map holds it back. */
export function cellAway(mesh: Mesh, cell: number, east: number, south: number): number {
  if (mesh.kind === "flat") {
    return mesh.cellAt(
      Math.min(mesh.width, Math.max(0, mesh.x[cell]! + east)),
      Math.min(mesh.height, Math.max(0, mesh.y[cell]! + south)),
    );
  }
  const km = Math.sqrt(east * east + south * south);
  if (km === 0) return cell;
  const { x, y, z } = placeOf(mesh, cell);
  const out = Math.sqrt(x * x + y * y) || 1;
  const [e, s] = [east / (km * out), south / (km * out)];
  const near = dcos(km / mesh.radius);
  const far = dsin(km / mesh.radius);
  return mesh.cellAt({
    x: near * x + far * (s * z * x - e * mesh.radius * y),
    y: near * y + far * (s * z * y + e * mesh.radius * x),
    z: near * z - far * s * out * out,
  });
}

/**
 * What lies between two cells: one cell every `step` km, from a step and a half after the one to
 * as much before the other, until `visit` returns false. On a planet the way is the shortest one.
 */
export function walkBetween(
  mesh: Mesh,
  a: number,
  b: number,
  step: number,
  visit: (cell: number) => boolean,
): void {
  const km = kmApart(mesh, a, b);
  if (mesh.kind === "flat") {
    const index = siteIndex(mesh);
    const [ax, ay] = [mesh.x[a]!, mesh.y[a]!];
    const [bx, by] = [mesh.x[b]!, mesh.y[b]!];
    for (let t = step * 1.5; t < km - step * 1.5; t += step) {
      if (!visit(index.nearest(ax + ((bx - ax) * t) / km, ay + ((by - ay) * t) / km))) return;
    }
    return;
  }
  const [from, to] = [placeOf(mesh, a), placeOf(mesh, b)];
  let cell = a;
  for (let t = step * 1.5; t < km - step * 1.5; t += step) {
    const [u, v] = [dsin((km - t) / mesh.radius), dsin(t / mesh.radius)];
    const here = { x: u * from.x + v * to.x, y: u * from.y + v * to.y, z: u * from.z + v * to.z };
    cell = mesh.cellAt(here, cell);
    if (!visit(cell)) return;
  }
}

/** The whole map, km². */
export function surfaceKm2(mesh: MeshData): number {
  return mesh.kind === "flat" ? mesh.width * mesh.height : 2 * TAU * mesh.radius * mesh.radius;
}

/** A mean cell, km². */
export function meanCellKm2(mesh: MeshData): number {
  return surfaceKm2(mesh) / Math.max(1, mesh.cellCount);
}

/** How far across a cell of land usually is, km. */
export const cellKm = (mesh: FlatMeshData): number =>
  Math.sqrt(mesh.landCellKm2 ?? meanCellKm2(mesh));

/** Whether a cell of a sheet stands for all that lies elsewhere on the planet: it alone has no neighbours. */
export const isElsewhere = ({ neighborStart }: FlatMeshData, cell: number): boolean =>
  neighborStart[cell] === neighborStart[cell + 1];

/** Length of the side that two neighbours share, km (0 if it is a point). */
export function sideKm(mesh: MeshData, a: number, b: number): number {
  return mesh.kind === "flat" ? flatSideKm(mesh, a, b) : roundSideKm(mesh, a, b);
}

function flatSideKm(m: FlatMeshData, a: number, b: number): number {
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

function roundSideKm(m: RoundMeshData, a: number, b: number): number {
  const [from, end] = [m.neighborStart[a]!, m.neighborStart[a + 1]!];
  const k = m.neighborList.subarray(from, end).indexOf(b) + from;
  if (k < from) return 0;
  // The side to a neighbour runs from the corner before it to its own.
  const p = m.corner[k === from ? end - 1 : k - 1]!;
  const q = m.corner[k]!;
  const dx = m.cornerX[p]! - m.cornerX[q]!;
  const dy = m.cornerY[p]! - m.cornerY[q]!;
  const dz = m.cornerZ[p]! - m.cornerZ[q]!;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Whether a cell touches the edge of a flat map. A round one has no edge. */
export function onEdge(mesh: MeshData, cell: number): boolean {
  return mesh.kind === "flat" && mesh.isMapEdge[cell] === 1;
}

/**
 * 1 for the cells of the open ocean: the sea (`isSea`) that reaches the edge of a flat map, and on
 * a planet every sea that covers a hundredth of it, 5 million km² on one as large as the Earth.
 */
export function openOcean(mesh: MeshData, isSea: Uint8Array): Uint8Array {
  const { cellCount, neighborStart, neighborList, area } = mesh;
  const open = new Uint8Array(cellCount);
  const seen = mesh.kind === "flat" ? open : new Uint8Array(cellCount);
  const least = mesh.kind === "flat" ? 0 : OPEN_SHARE * surfaceKm2(mesh);
  for (let start = 0; start < cellCount; start++) {
    if (isSea[start] !== 1 || seen[start] === 1) continue;
    if (mesh.kind === "flat" && mesh.isMapEdge[start] !== 1) continue;
    seen[start] = 1;
    const sea = [start];
    let km2 = 0;
    for (let i = 0; i < sea.length; i++) {
      const c = sea[i]!;
      km2 += area[c]!;
      for (let k = neighborStart[c]!; k < neighborStart[c + 1]!; k++) {
        const nb = neighborList[k]!;
        if (isSea[nb] !== 1 || seen[nb] === 1) continue;
        seen[nb] = 1;
        sea.push(nb);
      }
    }
    if (km2 >= least) for (const c of sea) open[c] = 1;
  }
  return open;
}
