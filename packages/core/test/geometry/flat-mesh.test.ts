import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createStreams } from "../../src/rng/streams";
import { createFlatMesh, meshFromData, meshToData } from "../../src/geometry/flat-mesh";
import type { MeshData } from "../../src/geometry/mesh";

const W = 1600;
const H = 1000;
const SPACING = 40;

function build(seed = "palimpsest") {
  return createFlatMesh({ width: W, height: H, spacing: SPACING }, createStreams(seed)("mesh"));
}

function meshDigest(m: MeshData): string {
  const h = new Hasher();
  h.update(m.kind).update(m.width).update(m.height).update(m.cellCount);
  for (const a of [
    m.x,
    m.y,
    m.area,
    m.neighborStart,
    m.neighborList,
    m.polygonStart,
    m.polygonX,
    m.polygonY,
    m.isMapEdge,
  ]) {
    h.update(a);
  }
  return h.digest();
}

function signedArea(m: MeshData, i: number): number {
  const s = m.polygonStart[i]!;
  const e = m.polygonStart[i + 1]!;
  let sum = 0;
  for (let k = s; k < e; k++) {
    const k2 = k + 1 === e ? s : k + 1;
    sum += m.polygonX[k]! * m.polygonY[k2]! - m.polygonX[k2]! * m.polygonY[k]!;
  }
  return sum / 2;
}

function neighbours(m: MeshData, i: number): number[] {
  return Array.from(m.neighborList.subarray(m.neighborStart[i]!, m.neighborStart[i + 1]!));
}

describe("createFlatMesh", () => {
  const mesh = build();

  it("creates about width·height/(spacing²·√3/2) cells (±3%)", () => {
    const expected = (W * H) / (SPACING * SPACING * (Math.sqrt(3) / 2));
    expect(Math.abs(mesh.cellCount - expected) / expected).toBeLessThan(0.03);
    expect(mesh.kind).toBe("flat");
    expect(mesh.x.length).toBe(mesh.cellCount);
    expect(mesh.y.length).toBe(mesh.cellCount);
    expect(mesh.area.length).toBe(mesh.cellCount);
    expect(mesh.isMapEdge.length).toBe(mesh.cellCount);
    expect(mesh.neighborStart.length).toBe(mesh.cellCount + 1);
    expect(mesh.polygonStart.length).toBe(mesh.cellCount + 1);
  });

  it("covers the map exactly: total area = width·height ±0.1%", () => {
    let total = 0;
    for (let i = 0; i < mesh.cellCount; i++) {
      expect(mesh.area[i]).toBeGreaterThan(0);
      expect(mesh.area[i]).toBeCloseTo(signedArea(mesh, i), 6);
      total += mesh.area[i]!;
    }
    expect(Math.abs(total - W * H) / (W * H)).toBeLessThan(0.001);
  });

  it("keeps every site strictly inside the map", () => {
    for (let i = 0; i < mesh.cellCount; i++) {
      expect(mesh.x[i]).toBeGreaterThan(0);
      expect(mesh.x[i]).toBeLessThan(W);
      expect(mesh.y[i]).toBeGreaterThan(0);
      expect(mesh.y[i]).toBeLessThan(H);
    }
  });

  it("has symmetric adjacency, ≥2 neighbours everywhere and 4–9 for interior cells", () => {
    expect(mesh.neighborStart[0]).toBe(0);
    expect(mesh.neighborStart[mesh.cellCount]).toBe(mesh.neighborList.length);
    for (let i = 0; i < mesh.cellCount; i++) {
      const list = neighbours(mesh, i);
      expect(new Set(list).size).toBe(list.length);
      // A site near the boundary can be closed off by its two edge neighbours, which is valid
      // clipped-Voronoi geometry.
      // Interior cells have 4-9 neighbours. A cell squeezed against the map boundary
      // (a corner, or a site clamped to the edge) can lose one real neighbour to the
      // ghost points, so edge cells only need 2 (measured: never fewer, over 200 seeds).
      if (mesh.isMapEdge[i]) {
        expect(list.length).toBeGreaterThanOrEqual(2);
      } else {
        expect(list.length).toBeGreaterThanOrEqual(4);
        expect(list.length).toBeLessThanOrEqual(9);
      }
      for (const j of list) {
        expect(j).not.toBe(i);
        expect(j).toBeGreaterThanOrEqual(0);
        expect(j).toBeLessThan(mesh.cellCount);
        expect(neighbours(mesh, j)).toContain(i);
      }
    }
  });

  it("gives each cell a convex CCW polygon containing its site", () => {
    expect(mesh.polygonStart[0]).toBe(0);
    expect(mesh.polygonStart[mesh.cellCount]).toBe(mesh.polygonX.length);
    expect(mesh.polygonY.length).toBe(mesh.polygonX.length);
    const eps = 1e-6;
    for (let i = 0; i < mesh.cellCount; i++) {
      const s = mesh.polygonStart[i]!;
      const e = mesh.polygonStart[i + 1]!;
      expect(e - s).toBeGreaterThanOrEqual(3);
      expect(signedArea(mesh, i)).toBeGreaterThan(0);
      for (let k = s; k < e; k++) {
        const k2 = k + 1 === e ? s : k + 1;
        const k3 = k2 + 1 === e ? s : k2 + 1;
        const ax = mesh.polygonX[k2]! - mesh.polygonX[k]!;
        const ay = mesh.polygonY[k2]! - mesh.polygonY[k]!;
        const bx = mesh.polygonX[k3]! - mesh.polygonX[k2]!;
        const by = mesh.polygonY[k3]! - mesh.polygonY[k2]!;
        expect(ax * by - ay * bx).toBeGreaterThanOrEqual(-eps);
        const sx = mesh.x[i]! - mesh.polygonX[k]!;
        const sy = mesh.y[i]! - mesh.polygonY[k]!;
        expect(ax * sy - ay * sx).toBeGreaterThanOrEqual(-eps);
      }
    }
  });

  it("finds every site with cellAt and returns -1 outside the map", () => {
    for (let i = 0; i < mesh.cellCount; i++) {
      expect(mesh.cellAt(mesh.x[i]!, mesh.y[i]!)).toBe(i);
    }
    expect(mesh.cellAt(-0.001, 10)).toBe(-1);
    expect(mesh.cellAt(10, -0.001)).toBe(-1);
    expect(mesh.cellAt(W + 0.001, 10)).toBe(-1);
    expect(mesh.cellAt(10, H + 0.001)).toBe(-1);
    expect(mesh.cellAt(Number.NaN, 10)).toBe(-1);
    expect(mesh.cellAt(10, Number.NaN)).toBe(-1);
    expect(mesh.cellAt(Number.POSITIVE_INFINITY, 10)).toBe(-1);
    // The boundary is inside the map.
    for (const [px, py] of [
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
      [W / 2, 0],
      [W, H / 2],
    ] as const) {
      expect(mesh.cellAt(px, py)).toBeGreaterThanOrEqual(0);
    }
  });

  it("returns exactly the nearest site (brute force, ties to the lower index)", () => {
    const rng = createStreams("probe")("points");
    for (let n = 0; n < 2000; n++) {
      const px = rng.range(0, W);
      const py = rng.range(0, H);
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < mesh.cellCount; i++) {
        const dx = mesh.x[i]! - px;
        const dy = mesh.y[i]! - py;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      expect(mesh.cellAt(px, py)).toBe(best);
    }
  });

  it("measures distance in km", () => {
    expect(mesh.distance(3, 3)).toBe(0);
    const dx = mesh.x[5]! - mesh.x[9]!;
    const dy = mesh.y[5]! - mesh.y[9]!;
    expect(mesh.distance(5, 9)).toBe(Math.sqrt(dx * dx + dy * dy));
    expect(mesh.distance(9, 5)).toBe(mesh.distance(5, 9));
  });

  it("flags isMapEdge exactly for polygons touching the boundary (±1e-9)", () => {
    let edge = 0;
    for (let i = 0; i < mesh.cellCount; i++) {
      let touches = false;
      for (let k = mesh.polygonStart[i]!; k < mesh.polygonStart[i + 1]!; k++) {
        const px = mesh.polygonX[k]!;
        const py = mesh.polygonY[k]!;
        if (px <= 1e-9 || px >= W - 1e-9 || py <= 1e-9 || py >= H - 1e-9) touches = true;
      }
      expect(mesh.isMapEdge[i]).toBe(touches ? 1 : 0);
      if (touches) edge++;
    }
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(mesh.cellCount);
  });

  it("validates its options", () => {
    const rng = () => createStreams("v")("mesh");
    const bad = [
      { width: 0, height: 100, spacing: 10 },
      { width: 100, height: -1, spacing: 10 },
      { width: 100, height: 100, spacing: 0 },
      { width: Number.NaN, height: 100, spacing: 10 },
      { width: 100, height: Number.POSITIVE_INFINITY, spacing: 10 },
      { width: 100, height: 100, spacing: Number.NaN },
      { width: 100, height: 100, spacing: 51 },
    ];
    for (const o of bad) expect(() => createFlatMesh(o, rng())).toThrow(RangeError);
    expect(() => createFlatMesh({ width: 100, height: 100, spacing: 50 }, rng())).not.toThrow();
  });
});

describe("mesh determinism and transfer", () => {
  it("is deterministic for the same seed and differs for another", () => {
    expect(meshDigest(build())).toBe(meshDigest(build()));
    expect(meshDigest(build("other"))).not.toBe(meshDigest(build()));
  });

  it("survives meshToData/meshFromData with identical digests and cellAt", () => {
    const a = build();
    const data = meshToData(a);
    expect(Object.keys(data).sort()).toEqual(
      [
        "kind",
        "width",
        "height",
        "cellCount",
        "x",
        "y",
        "area",
        "neighborStart",
        "neighborList",
        "polygonStart",
        "polygonX",
        "polygonY",
        "isMapEdge",
      ].sort(),
    );
    const cloned = structuredClone(data);
    const b = meshFromData(cloned);
    expect(b.x).toBe(cloned.x);
    expect(meshDigest(b)).toBe(meshDigest(a));
    const rng = createStreams("probe")("rt");
    for (let n = 0; n < 2000; n++) {
      const px = rng.range(-50, W + 50);
      const py = rng.range(-50, H + 50);
      expect(b.cellAt(px, py)).toBe(a.cellAt(px, py));
    }
    expect(b.distance(1, 2)).toBe(a.distance(1, 2));
  });

  it("matches the frozen digest of the tiny world", () => {
    expect(meshDigest(build())).toBe("91a5d484be406ced67391f05b7dbd32b");
  });
});
