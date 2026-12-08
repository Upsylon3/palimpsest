import { describe, expect, it } from "vitest";
import { PAPER_SIZE, paperPixels } from "../../src/map/atlas/paper.js";

describe("paper texture", () => {
  const a = paperPixels();

  it("is 512 px square RGBA and the same every time", () => {
    expect(PAPER_SIZE).toBe(512);
    expect(a).toHaveLength(512 * 512 * 4);
    expect(Array.from(paperPixels().subarray(0, 4096))).toEqual(Array.from(a.subarray(0, 4096)));
  });

  it("is low contrast: alpha stays well under half", () => {
    let max = 0;
    for (let i = 3; i < a.length; i += 4) max = Math.max(max, a[i]!);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThan(128);
  });

  it("is seamless: the step across the wrap is no bigger than a typical step inside", () => {
    const alpha = (x: number, y: number): number => a[(y * 512 + x) * 4 + 3]!;
    let inside = 0;
    let wrap = 0;
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 511; x++) inside += Math.abs(alpha(x + 1, y) - alpha(x, y));
      wrap += Math.abs(alpha(0, y) - alpha(511, y));
    }
    for (let x = 0; x < 512; x++) {
      wrap += Math.abs(alpha(x, 0) - alpha(x, 511)) * (511 / 512);
    }
    // Per-step averages, with the wrap counting both axes.
    const insideAvg = inside / (511 * 512);
    const wrapAvg = wrap / (512 + 512 * (511 / 512));
    expect(wrapAvg).toBeLessThan(insideAvg * 1.5);
  });

  it("has no regular lattice: the coarse-scale autocorrelation is far from its peak", () => {
    const n = 512;
    const signed = new Float64Array(n * n);
    let mean = 0;
    for (let i = 0; i < n * n; i++) {
      const alpha = a[i * 4 + 3]!;
      signed[i] = a[i * 4] === 255 ? alpha : -alpha;
      mean += signed[i]!;
    }
    mean /= n * n;
    for (let i = 0; i < n * n; i++) signed[i] = signed[i]! - mean;
    const corr = (dx: number, dy: number): number => {
      let sum = 0;
      for (let y = 0; y < n; y += 2) {
        for (let x = 0; x < n; x += 2) {
          sum += signed[y * n + x]! * signed[((y + dy) % n) * n + ((x + dx) % n)]!;
        }
      }
      return sum;
    };
    const peak = corr(0, 0);
    for (const [dx, dy] of [
      [128, 0],
      [0, 128],
      [256, 0],
      [0, 256],
      [128, 128],
      [256, 256],
    ] as const) {
      expect(Math.abs(corr(dx, dy) / peak)).toBeLessThan(0.3);
    }
  });
});
