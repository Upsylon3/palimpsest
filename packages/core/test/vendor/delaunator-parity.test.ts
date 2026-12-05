import Original from "delaunator";
import { describe, expect, it } from "vitest";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import { createStreams } from "../../src/rng/streams";
import Vendored from "../../src/vendor/delaunator";

function same(coords: Float64Array): void {
  const a = new Vendored(coords);
  const b = new Original(coords);
  for (const key of ["triangles", "halfedges", "hull"] as const) {
    expect(a[key].length).toBe(b[key].length);
    expect(Array.from(a[key])).toEqual(Array.from(b[key]));
  }
}

function random(n: number, seed: string): Float64Array {
  const rng = createStreams(seed)("pts");
  const c = new Float64Array(n * 2);
  for (let i = 0; i < c.length; i++) c[i] = rng.range(0, 1000);
  return c;
}

function ticks(length: number, step: number): number[] {
  const out: number[] = [];
  for (let v = 0; v < length - step / 2; v += step) out.push(v);
  out.push(length);
  return out;
}

describe("vendored delaunator matches the npm original", () => {
  for (const n of [10, 1000, 20000]) {
    it(`gives identical output for ${n} seeded random points`, () => same(random(n, `n${n}`)));
  }

  it("gives identical output for the tiny-map mesh input (sites plus ghost ring)", () => {
    const W = 1600;
    const H = 1000;
    const s = 40;
    const m = createFlatMesh(
      { width: W, height: H, spacing: s },
      createStreams("palimpsest")("mesh"),
    );
    const pts: number[] = [];
    for (let i = 0; i < m.cellCount; i++) pts.push(m.x[i]!, m.y[i]!);
    for (const gx of ticks(W + 2 * s, s)) pts.push(gx - s, -s, gx - s, H + s);
    for (const gy of ticks(H, s)) pts.push(-s, gy, W + s, gy);
    same(Float64Array.from(pts));
  });

  it("gives identical output for collinear points", () => {
    const c: number[] = [];
    for (let i = 0; i < 12; i++) c.push(i * 3, i * 3);
    same(Float64Array.from(c));
    const v: number[] = [];
    for (let i = 0; i < 9; i++) v.push(5, 20 - i);
    same(Float64Array.from(v));
  });

  it("gives identical output when points are duplicated", () => {
    const base = random(300, "dup");
    const c = new Float64Array(base.length * 2);
    c.set(base);
    c.set(base.subarray(0, 200), base.length);
    same(c);
  });
});
