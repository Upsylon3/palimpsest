import { describe, expect, it } from "vitest";
import type { FlatMeshData } from "../../src/geometry/mesh";
import { extractCoastlines } from "../../src/lines/coast";
import { generateWorld } from "../../src/world/generate";
import { block, gridMesh, setOf, signedArea } from "./grid-mesh";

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
    // The hole runs clockwise (negative), the outer coast counter-clockwise. Points sit on the
    // sites' segments, so the areas are close to, not exactly, the cells' areas.
    expect(areas[0]!).toBeLessThan(0);
    expect(areas[0]!).toBeGreaterThan(-400);
    expect(areas[1]!).toBeGreaterThan(0.85 * 8 * 6 * 100);
    expect(areas[1]!).toBeLessThan(8 * 6 * 100);
  });

  it("puts each point on the segment between the sites, at the zero contour, clamped to 0.15..0.85", () => {
    const mesh = gridMesh(W, H);
    const set = setOf(mesh, W, block(3, 3, 6, 6));
    const elevation = new Float32Array(mesh.cellCount).fill(-10);
    for (const [i, j] of block(3, 3, 6, 6)) elevation[j * W + i] = 10;
    // The west column is barely above sea level: the contour hugs its site, so t clamps to 0.15.
    for (let j = 3; j <= 6; j++) elevation[j * W + 3] = 0.01;
    const [line] = extractCoastlines(mesh, set, elevation);
    expect(line!.points.length / 2).toBe(16);
    const xs = Array.from({ length: 16 }, (_, k) => line!.points[2 * k]!);
    // Site x of column 3 is 35, of its western neighbour 25: t = 0.15 gives x = 35 - 1.5.
    expect(xs.some((x) => Math.abs(x - 33.5) < 1e-9)).toBe(true);
    // East column: elevation +10 against -10 gives t = 0.5, x = 65 + 5.
    expect(xs.some((x) => Math.abs(x - 70) < 1e-9)).toBe(true);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(33.5 - 1e-9);
      expect(x).toBeLessThanOrEqual(70 + 1e-9);
    }
  });

  it("returns nothing for an empty set", () => {
    const mesh = gridMesh(W, H);
    expect(extractCoastlines(mesh, new Uint8Array(mesh.cellCount))).toEqual([]);
  });
});

/** Is (x, y) on the segment from a land site to a neighbouring water site, with t in [lo, hi]? */
function onSiteSegment(
  mesh: FlatMeshData,
  isIn: Uint8Array,
  x: number,
  y: number,
  lo: number,
  hi: number,
): boolean {
  const eps = 1e-6;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (isIn[c] !== 1) continue;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (isIn[nb] === 1) continue;
      const dx = mesh.x[nb]! - mesh.x[c]!;
      const dy = mesh.y[nb]! - mesh.y[c]!;
      const len2 = dx * dx + dy * dy;
      const t = ((x - mesh.x[c]!) * dx + (y - mesh.y[c]!) * dy) / len2;
      if (t < lo - 1e-9 || t > hi + 1e-9) continue;
      if (Math.hypot(mesh.x[c]! + t * dx - x, mesh.y[c]! + t * dy - y) <= eps) return true;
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

  it("puts every raw vertex on the segment between a land site and a neighbouring water site, t in [0.15, 0.85]", () => {
    const lines = extractCoastlines(g.mesh, notSea, g.elevation);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.closed).toBe(true);
      for (let i = 0; i < line.points.length; i += 2)
        expect(
          onSiteSegment(g.mesh, notSea, line.points[i]!, line.points[i + 1]!, 0.15, 0.85),
        ).toBe(true);
    }
  });

  it("puts lake-shore points halfway between the sites", () => {
    const isLake = new Uint8Array(notSea.length);
    for (let c = 0; c < isLake.length; c++) isLake[c] = g.hydrology.lakeOf[c]! >= 0 ? 1 : 0;
    const lines = extractCoastlines(g.mesh, isLake);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines)
      for (let i = 0; i < line.points.length; i += 2)
        expect(onSiteSegment(g.mesh, isLake, line.points[i]!, line.points[i + 1]!, 0.5, 0.5)).toBe(
          true,
        );
  });

  it("orients outer coasts counter-clockwise: the total area is close to the area of the set", () => {
    const lines = extractCoastlines(g.mesh, notSea, g.elevation);
    let area = 0;
    for (const l of lines) area += signedArea(l.points);
    let expected = 0;
    for (let c = 0; c < notSea.length; c++) if (notSea[c] === 1) expected += g.mesh.area[c]!;
    expect(area / expected).toBeGreaterThan(0.75);
    expect(area / expected).toBeLessThan(1.1);
  });
});
