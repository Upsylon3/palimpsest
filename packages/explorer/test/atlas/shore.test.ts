import { describe, expect, it } from "vitest";
import { ShoreIndex, endAtShore } from "../../src/map/atlas/shore.js";

/** A straight shore along y = 0 from x = -1000 to 1000. */
const shore = new ShoreIndex([{ points: Float64Array.from([-1000, 0, 1000, 0]), closed: false }]);

/** An x,y,w river line from (x, y) pairs, widths all 0.5. */
function river(...xy: number[]): Float64Array {
  const out = new Float64Array((xy.length / 2) * 3);
  for (let i = 0; i < xy.length / 2; i++) {
    out[3 * i] = xy[2 * i]!;
    out[3 * i + 1] = xy[2 * i + 1]!;
    out[3 * i + 2] = 0.5;
  }
  return out;
}

describe("endAtShore", () => {
  it("cuts a river at the crossing nearest its end, not at an earlier wiggle across the shore", () => {
    // Land is y > 0. The river dips into the water (y < 0) at x = 10, returns to land, then
    // runs down to the sea at x = 200.
    const line = river(0, 50, 10, 20, 10, -20, 20, 20, 100, 40, 200, 20, 200, -60);
    const out = endAtShore(line, shore);
    const n = out.length / 3;
    expect(out[3 * (n - 1) + 1]!).toBeCloseTo(0, 9);
    expect(out[3 * (n - 1)]!).toBeCloseTo(200, 9);
    // The early wiggle is kept: the river still has its vertices at x = 10.
    expect(Array.from(out).slice(0, 12)).toEqual(Array.from(line).slice(0, 12));
  });

  it("looks beyond a short window: a long tail of segments before the crossing is searched", () => {
    const pts: number[] = [];
    for (let i = 0; i < 200; i++) pts.push(i, 500 - i * 2);
    pts.push(199, 100, 199, -50);
    const out = endAtShore(river(...pts), shore);
    expect(out[out.length - 2]!).toBeCloseTo(0, 9);
  });

  it("ends a river that never crosses the shore on the nearest point of the shore", () => {
    // The river stops 30 km short of the shore (above it) at x = 50.
    const line = river(50, 400, 50, 200, 50, 30);
    const out = endAtShore(line, shore);
    const n = out.length / 3;
    expect(out[3 * (n - 1)]!).toBeCloseTo(50, 9);
    expect(out[3 * (n - 1) + 1]!).toBeCloseTo(0, 9);
    expect(n).toBe(3);
  });

  it("ends a river whose last vertex is already in the water, with no crossing found, on the shore", () => {
    const line = river(50, -400, 50, -200, 50, -30);
    const out = endAtShore(line, shore);
    const n = out.length / 3;
    expect(Math.abs(out[3 * (n - 1) + 1]!)).toBeLessThan(1e-9);
  });
});

describe("ShoreIndex.nearest", () => {
  it("finds the nearest point even when it lies several grid cells away", () => {
    const p = shore.nearest(300, 500)!;
    expect(p.x).toBeCloseTo(300, 9);
    expect(Math.abs(p.y)).toBeLessThan(1e-9);
  });
});
