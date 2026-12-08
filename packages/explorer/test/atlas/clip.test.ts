import { describe, expect, it } from "vitest";
import { clipPolygon } from "../../src/map/atlas/clip.js";
import { signedArea } from "./grid-mesh.js";

describe("clipPolygon", () => {
  it("keeps a polygon inside the rectangle as it is", () => {
    const p = Float64Array.from([1, 1, 3, 1, 3, 3, 1, 3]);
    expect(Array.from(clipPolygon(p, 0, 0, 10, 10))).toEqual(Array.from(p));
  });

  it("cuts a polygon at the rectangle and keeps its orientation", () => {
    const p = Float64Array.from([-5, -5, 5, -5, 5, 5, -5, 5]);
    const out = clipPolygon(p, 0, 0, 10, 10);
    expect(signedArea(out)).toBeCloseTo(25, 9);
  });

  it("returns the whole rectangle when the polygon surrounds it, and nothing when apart", () => {
    const big = Float64Array.from([-50, -50, 50, -50, 50, 50, -50, 50]);
    expect(signedArea(clipPolygon(big, 0, 0, 10, 10))).toBeCloseTo(100, 9);
    const far = Float64Array.from([20, 20, 30, 20, 30, 30]);
    expect(clipPolygon(far, 0, 0, 10, 10)).toHaveLength(0);
  });
});
