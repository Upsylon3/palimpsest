import { describe, expect, it } from "vitest";
import { chaikin } from "../../src/map/atlas/smooth.js";

describe("chaikin", () => {
  const open = Float64Array.from([0, 0, 10, 0, 10, 10, 20, 10]);
  const loop = Float64Array.from([0, 0, 10, 0, 10, 10, 0, 10]);

  it("keeps the endpoints of an open line", () => {
    for (const n of [1, 2, 3]) {
      const out = chaikin(open, n, false);
      expect([out[0], out[1]]).toEqual([0, 0]);
      expect([out[out.length - 2], out[out.length - 1]]).toEqual([20, 10]);
      expect(out.length).toBeGreaterThan(open.length);
    }
  });

  it("doubles the vertex count per iteration on a closed line", () => {
    expect(chaikin(loop, 1, true).length / 2).toBe(8);
    expect(chaikin(loop, 2, true).length / 2).toBe(16);
    expect(chaikin(loop, 3, true).length / 2).toBe(32);
  });

  it("returns the input for zero iterations, and short lines unchanged when open", () => {
    expect(Array.from(chaikin(open, 0, false))).toEqual(Array.from(open));
    const two = Float64Array.from([1, 2, 3, 4]);
    expect(Array.from(chaikin(two, 2, false))).toEqual([1, 2, 3, 4]);
  });

  it("keeps every new vertex inside the convex hull of the old ones", () => {
    const out = chaikin(loop, 2, true);
    for (let i = 0; i < out.length; i += 2) {
      expect(out[i]!).toBeGreaterThanOrEqual(0);
      expect(out[i]!).toBeLessThanOrEqual(10);
      expect(out[i + 1]!).toBeGreaterThanOrEqual(0);
      expect(out[i + 1]!).toBeLessThanOrEqual(10);
    }
  });
});
