import type { MeshData } from "@palimpsest/core";
import type { Polyline } from "./scene.js";

/** Voronoi vertices closer than this (km) are the same vertex. */
const EPS = 1e-6;
const QUANT = 1e6;

/**
 * The outlines of a set of cells. A boundary edge is a Voronoi edge shared by a cell inside the
 * set and a neighbour outside it. The mesh stores polygons, not vertex ids, so vertices are
 * matched by their coordinates quantised to 1e-6 km. Edges are chained into loops, which are
 * closed because a cell on the map's edge is never part of a coast's land (it is water).
 *
 * Every loop has the set on its left: a polygon is counter-clockwise, and each edge is taken in
 * its own cell's direction. Outer coasts therefore run counter-clockwise and the holes (lakes
 * or inner seas) clockwise, so a nonzero fill of all the loops paints exactly the set.
 */
export function extractCoastlines(mesh: MeshData, inSet: Uint8Array): Polyline[] {
  const ids = new Map<string, number>();
  const xs: number[] = [];
  const ys: number[] = [];
  const idOf = (x: number, y: number): number => {
    const key = `${Math.round(x * QUANT)},${Math.round(y * QUANT)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = xs.length;
      ids.set(key, id);
      xs.push(x);
      ys.push(y);
    }
    return id;
  };

  // Directed boundary edges, from a vertex to the next with the set on the left.
  const from: number[] = [];
  const to: number[] = [];

  for (let c = 0; c < mesh.cellCount; c++) {
    if (inSet[c] !== 1) continue;
    const a0 = mesh.polygonStart[c]!;
    const a1 = mesh.polygonStart[c + 1]!;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (inSet[nb] === 1) continue;
      const b0 = mesh.polygonStart[nb]!;
      const b1 = mesh.polygonStart[nb + 1]!;
      // The edge of c both of whose ends are vertices of nb.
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
        if (hasVertex(ax, ay) && hasVertex(bx, by)) {
          from.push(idOf(ax, ay));
          to.push(idOf(bx, by));
          break;
        }
      }
    }
  }

  // Chain the edges. A vertex has at most one way out unless two cells of the set touch only at
  // a corner, in which case either choice gives valid loops.
  const out = new Map<number, number[]>();
  for (let e = 0; e < from.length; e++) {
    const list = out.get(from[e]!);
    if (list === undefined) out.set(from[e]!, [e]);
    else list.push(e);
  }
  const used = new Uint8Array(from.length);
  const lines: Polyline[] = [];
  for (let start = 0; start < from.length; start++) {
    if (used[start] === 1) continue;
    const pts: number[] = [];
    let e = start;
    let closed: boolean;
    for (;;) {
      used[e] = 1;
      pts.push(xs[from[e]!]!, ys[from[e]!]!);
      const next = out.get(to[e]!)?.find((x) => used[x] === 0);
      if (next === undefined) {
        closed = to[e] === from[start];
        if (!closed) pts.push(xs[to[e]!]!, ys[to[e]!]!);
        break;
      }
      e = next;
    }
    lines.push({ points: Float64Array.from(pts), closed });
  }
  return lines;
}
