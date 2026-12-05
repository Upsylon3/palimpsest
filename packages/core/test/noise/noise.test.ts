import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { createNoise2D } from "../../src/noise/gradient-noise";
import { fbm, ridged } from "../../src/noise/fbm";

function makeNoise(seed: string) {
  return createNoise2D(createStreams(seed)("noise"));
}

function points(seed: string, n: number, span: number): [number, number][] {
  const rng = createStreams(seed)("points");
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([rng.range(-span, span), rng.range(-span, span)]);
  return out;
}

describe("createNoise2D", () => {
  it("is deterministic for the same seed", () => {
    const a = makeNoise("same");
    const b = makeNoise("same");
    for (const [x, y] of points("p", 1000, 500)) expect(a(x, y)).toBe(b(x, y));
  });

  it("is zero at lattice points and handles negative coordinates", () => {
    const n = makeNoise("lattice");
    expect(n(0, 0)).toBe(0);
    expect(n(-3, 7)).toBe(0);
    expect(Number.isFinite(n(-123.456, -0.001))).toBe(true);
  });

  it("stays within [-1, 1] and has a near-zero mean", () => {
    const n = makeNoise("stats");
    let max = 0;
    let sum = 0;
    const pts = points("stats-pts", 100000, 500);
    for (const [x, y] of pts) {
      const v = n(x, y);
      max = Math.max(max, Math.abs(v));
      sum += v;
    }
    const mean = sum / pts.length;
    expect(max).toBeLessThanOrEqual(1);
    expect(Math.abs(mean)).toBeLessThan(0.02);
  });

  it("is continuous", () => {
    const n = makeNoise("cont");
    let maxStep = 0;
    for (const [x, y] of points("cont-pts", 20000, 500)) {
      maxStep = Math.max(maxStep, Math.abs(n(x + 1e-4, y) - n(x, y)));
    }
    expect(maxStep).toBeLessThan(0.01);
  });

  it("is uncorrelated between two seeds", () => {
    const a = makeNoise("seed-a");
    const b = makeNoise("seed-b");
    const pts = points("corr", 10000, 500);
    const va = pts.map(([x, y]) => a(x, y));
    const vb = pts.map(([x, y]) => b(x, y));
    const ma = va.reduce((s, v) => s + v, 0) / va.length;
    const mb = vb.reduce((s, v) => s + v, 0) / vb.length;
    let cov = 0;
    let sa = 0;
    let sb = 0;
    for (let i = 0; i < va.length; i++) {
      cov += (va[i]! - ma) * (vb[i]! - mb);
      sa += (va[i]! - ma) ** 2;
      sb += (vb[i]! - mb) ** 2;
    }
    const r = cov / Math.sqrt(sa * sb);
    expect(Math.abs(r)).toBeLessThan(0.2);
  });
});

describe("fbm and ridged", () => {
  const n = makeNoise("fractal");

  it("fbm stays in [-1, 1]", () => {
    for (const [x, y] of points("fbm-pts", 20000, 300)) {
      const v = fbm(n, x, y, 6);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("ridged stays in [0, 1]", () => {
    for (const [x, y] of points("ridged-pts", 20000, 300)) {
      const v = ridged(n, x, y, 6);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("with one octave fbm equals the base noise", () => {
    expect(fbm(n, 1.3, 2.7, 1)).toBe(n(1.3, 2.7));
  });

  it("rejects invalid parameters", () => {
    expect(() => fbm(n, 0, 0, 0)).toThrow(RangeError);
    expect(() => fbm(n, 0, 0, 1.5)).toThrow(RangeError);
    expect(() => fbm(n, 0, 0, 3, 0)).toThrow(RangeError);
    expect(() => fbm(n, 0, 0, 3, 2, -1)).toThrow(RangeError);
    expect(() => fbm(n, 0, 0, 3, Infinity)).toThrow(RangeError);
    expect(() => ridged(n, 0, 0, 0)).toThrow(RangeError);
    expect(() => ridged(n, 0, 0, 2.5)).toThrow(RangeError);
  });
});

describe("frozen values", () => {
  const n = createNoise2D(createStreams("palimpsest")("noise"));

  it("matches the recorded outputs", () => {
    expect(n(0.37, 0.61)).toBe(0.11840967694539824);
    expect(n(12.5, -7.25)).toBe(0.11376576333308709);
    expect(n(-100.1, 55.9)).toBe(0.07362790330613893);
    expect(fbm(n, 3.3, 4.4, 5)).toBe(0.03500378947757367);
    expect(ridged(n, 3.3, 4.4, 5)).toBe(0.8209198345974459);
  });
});
