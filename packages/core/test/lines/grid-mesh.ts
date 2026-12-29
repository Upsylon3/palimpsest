import type { FlatMeshData } from "../../src/geometry/mesh";

/** A w x h grid of 10 km square cells, counter-clockwise polygons, 4-neighbour adjacency. */
export function gridMesh(w: number, h: number): FlatMeshData {
  const n = w * h;
  const S = 10;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const area = new Float64Array(n).fill(S * S);
  const neighborStart = new Int32Array(n + 1);
  const neighbors: number[] = [];
  const polygonStart = new Int32Array(n + 1);
  const px: number[] = [];
  const py: number[] = [];
  const isMapEdge = new Uint8Array(n);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const c = j * w + i;
      x[c] = (i + 0.5) * S;
      y[c] = (j + 0.5) * S;
      for (const [di, dj] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ] as const) {
        const a = i + di;
        const b = j + dj;
        if (a >= 0 && a < w && b >= 0 && b < h) neighbors.push(b * w + a);
      }
      neighborStart[c + 1] = neighbors.length;
      // Counter-clockwise on a y-down page is still positive shoelace area.
      px.push(i * S, (i + 1) * S, (i + 1) * S, i * S);
      py.push(j * S, j * S, (j + 1) * S, (j + 1) * S);
      polygonStart[c + 1] = px.length;
      if (i === 0 || j === 0 || i === w - 1 || j === h - 1) isMapEdge[c] = 1;
    }
  }
  return {
    kind: "flat",
    width: w * S,
    height: h * S,
    cellCount: n,
    x,
    y,
    area,
    neighborStart,
    neighborList: Int32Array.from(neighbors),
    polygonStart,
    polygonX: Float64Array.from(px),
    polygonY: Float64Array.from(py),
    isMapEdge,
  };
}

export function setOf(mesh: FlatMeshData, w: number, cells: Array<[number, number]>): Uint8Array {
  const out = new Uint8Array(mesh.cellCount);
  for (const [i, j] of cells) out[j * w + i] = 1;
  return out;
}

export function block(i0: number, j0: number, i1: number, j1: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push([i, j]);
  return out;
}

export function signedArea(points: Float64Array): number {
  let a = 0;
  const n = points.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += points[2 * i]! * points[2 * j + 1]! - points[2 * j]! * points[2 * i + 1]!;
  }
  return a / 2;
}
