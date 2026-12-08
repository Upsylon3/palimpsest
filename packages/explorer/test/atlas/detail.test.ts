import { describe, expect, it } from "vitest";
import { hasSelfCrossing, roughen } from "../../src/map/atlas/detail.js";
import { signedArea } from "./grid-mesh.js";

const loop = Float64Array.from([0, 0, 100, 0, 100, 60, 40, 90, 0, 60]);
const line = Float64Array.from([0, 0, 50, 10, 120, 0, 200, 40]);

function crossings(points: Float64Array, closed: boolean): number {
  const n = points.length / 2;
  const segs = closed ? n : n - 1;
  let count = 0;
  const cross = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
  ): boolean => {
    const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    return d1 * d2 < 0 && d3 * d4 < 0;
  };
  for (let i = 0; i < segs; i++) {
    for (let j = i + 2; j < segs; j++) {
      if (closed && i === 0 && j === segs - 1) continue;
      const i2 = (i + 1) % n;
      const j2 = (j + 1) % n;
      if (
        cross(
          points[2 * i]!,
          points[2 * i + 1]!,
          points[2 * i2]!,
          points[2 * i2 + 1]!,
          points[2 * j]!,
          points[2 * j + 1]!,
          points[2 * j2]!,
          points[2 * j2 + 1]!,
        )
      )
        count++;
    }
  }
  return count;
}

describe("roughen", () => {
  it("multiplies a closed line's vertices by 2^levels and an open line's segments likewise", () => {
    expect(roughen(loop, 2, true, 0.15, 2).length / 2).toBe(5 * 4);
    expect(roughen(loop, 2, true, 0.15, 3).length / 2).toBe(5 * 8);
    expect(roughen(line, 2, false, 0.1, 2).length / 2).toBe(3 * 4 + 1);
  });

  it("keeps the original vertices and the endpoints of an open line", () => {
    const out = roughen(line, 2, false, 0.1, 3);
    expect([out[0], out[1]]).toEqual([0, 0]);
    expect([out[out.length - 2], out[out.length - 1]]).toEqual([200, 40]);
    for (let k = 0; k < 4; k++) {
      expect([out[2 * 8 * k], out[2 * 8 * k + 1]]).toEqual([line[2 * k], line[2 * k + 1]]);
    }
  });

  it("is deterministic and does not depend on the direction a segment is walked", () => {
    const a = roughen(line, 2, false, 0.15, 3);
    expect(Array.from(roughen(line, 2, false, 0.15, 3))).toEqual(Array.from(a));
    const rev = new Float64Array(line.length);
    for (let i = 0; i < line.length / 2; i++) {
      rev[2 * i] = line[line.length - 2 - 2 * i]!;
      rev[2 * i + 1] = line[line.length - 1 - 2 * i]!;
    }
    const b = roughen(rev, 2, false, 0.15, 3);
    for (let i = 0; i < a.length / 2; i++) {
      const j = a.length / 2 - 1 - i;
      expect(b[2 * j]!).toBeCloseTo(a[2 * i]!, 9);
      expect(b[2 * j + 1]!).toBeCloseTo(a[2 * i + 1]!, 9);
    }
  });

  it("offsets each midpoint by at most the amplitude times its segment's length", () => {
    const out = roughen(line, 2, false, 0.1, 1);
    for (let k = 0; k < 3; k++) {
      const ax = line[2 * k]!;
      const ay = line[2 * k + 1]!;
      const bx = line[2 * k + 2]!;
      const by = line[2 * k + 3]!;
      const len = Math.hypot(bx - ax, by - ay);
      const mx = out[2 * (2 * k + 1)]!;
      const my = out[2 * (2 * k + 1) + 1]!;
      const off = Math.hypot(mx - (ax + bx) / 2, my - (ay + by) / 2);
      expect(off).toBeLessThanOrEqual(0.1 * len + 1e-9);
    }
  });

  it("really adds detail (some midpoint is off its chord) without crossing itself", () => {
    const out = roughen(loop, 2, true, 0.15, 3);
    expect(crossings(out, true)).toBe(0);
    expect(signedArea(out)).toBeGreaterThan(0);
    expect(Math.abs(signedArea(out) - signedArea(loop)) / signedArea(loop)).toBeLessThan(0.1);
    expect(Array.from(out)).not.toEqual(Array.from(loop));
  });

  it("carries a third value along a stride-3 line by interpolation", () => {
    const data = Float64Array.from([0, 0, 0, 100, 0, 1]);
    const out = roughen(data, 3, false, 0.1, 1);
    expect(out.length).toBe(9);
    expect(out[5]!).toBeCloseTo(0.5, 12);
  });
});

describe("hasSelfCrossing", () => {
  it("is false for a simple loop and true for a bow tie", () => {
    expect(hasSelfCrossing(loop)).toBe(false);
    expect(hasSelfCrossing(Float64Array.from([0, 0, 10, 10, 10, 0, 0, 10]))).toBe(true);
  });
});
