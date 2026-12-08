import { generateWorld, type MeshData } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { extractCoastlines } from "../../src/map/atlas/coast.js";
import { block, gridMesh, setOf, signedArea } from "./grid-mesh.js";

const W = 14;
const H = 10;

describe("extractCoastlines", () => {
  it("gives exactly one closed loop for a square island", () => {
    const mesh = gridMesh(W, H);
    const lines = extractCoastlines(mesh, setOf(mesh, W, block(3, 3, 6, 6)));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.closed).toBe(true);
    expect(lines[0]!.points.length / 2).toBe(16);
  });

  it("gives two loops for two islands", () => {
    const mesh = gridMesh(W, H);
    const set = setOf(mesh, W, [...block(2, 2, 4, 4), ...block(8, 5, 11, 7)]);
    expect(extractCoastlines(mesh, set)).toHaveLength(2);
  });

  it("gives an outer and an inner loop for an island with a lake, oriented with land on the left", () => {
    const mesh = gridMesh(W, H);
    const set = setOf(mesh, W, block(2, 2, 9, 7));
    for (const [i, j] of block(5, 4, 6, 5)) set[j * W + i] = 0;
    const lines = extractCoastlines(mesh, set);
    expect(lines).toHaveLength(2);
    const areas = lines.map((l) => signedArea(l.points)).sort((a, b) => a - b);
    // The hole runs clockwise (negative), the outer coast counter-clockwise.
    expect(areas[0]!).toBeCloseTo(-400, 6);
    expect(areas[1]!).toBeCloseTo(8 * 6 * 100, 6);
  });

  it("returns nothing for an empty set", () => {
    const mesh = gridMesh(W, H);
    expect(extractCoastlines(mesh, new Uint8Array(mesh.cellCount))).toEqual([]);
  });
});

function onVoronoiBoundary(mesh: MeshData, isIn: Uint8Array, x: number, y: number): boolean {
  const eps = 1e-6;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (isIn[c] !== 1) continue;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (isIn[nb] === 1) continue;
      // The shared edge: the vertices of c that are also vertices of nb.
      const shared: Array<[number, number]> = [];
      for (let i = mesh.polygonStart[c]!; i < mesh.polygonStart[c + 1]!; i++) {
        for (let j = mesh.polygonStart[nb]!; j < mesh.polygonStart[nb + 1]!; j++) {
          if (
            Math.abs(mesh.polygonX[i]! - mesh.polygonX[j]!) < eps &&
            Math.abs(mesh.polygonY[i]! - mesh.polygonY[j]!) < eps
          )
            shared.push([mesh.polygonX[i]!, mesh.polygonY[i]!]);
        }
      }
      if (shared.length < 2) continue;
      const [a, b] = [shared[0]!, shared[1]!];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
      if (Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y) <= eps) return true;
    }
  }
  return false;
}

describe("extractCoastlines on a generated world", () => {
  const world = generateWorld({ seed: "coast", size: "tiny" });
  const g = world.geography;
  const notSea = new Uint8Array(g.mesh.cellCount);
  for (let c = 0; c < notSea.length; c++)
    notSea[c] = g.isLand[c] === 1 || g.hydrology.lakeOf[c]! >= 0 ? 1 : 0;

  it("puts every vertex on a Voronoi edge between a land cell and a water cell", () => {
    const lines = extractCoastlines(g.mesh, notSea);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.closed).toBe(true);
      for (let i = 0; i < line.points.length; i += 2)
        expect(onVoronoiBoundary(g.mesh, notSea, line.points[i]!, line.points[i + 1]!)).toBe(true);
    }
  });

  it("orients outer coasts counter-clockwise: the total area is the area of the set", () => {
    const lines = extractCoastlines(g.mesh, notSea);
    let area = 0;
    for (const l of lines) area += signedArea(l.points);
    let expected = 0;
    for (let c = 0; c < notSea.length; c++) if (notSea[c] === 1) expected += g.mesh.area[c]!;
    expect(area / expected).toBeCloseTo(1, 6);
  });
});
