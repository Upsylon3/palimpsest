import { describe, expect, it } from "vitest";
import { PI, TAU, datan2, dcos, dexp, dlog, dpow, dsin } from "../../src/math/dmath";

describe("dmath accuracy against Math.*", () => {
  it("has exact constants", () => {
    expect(PI).toBe(3.141592653589793);
    expect(TAU).toBe(6.283185307179586);
  });

  it("matches Math.sin/cos within 1e-12 on [-1000, 1000]", () => {
    let worst = 0;
    for (let i = 0; i <= 200000; i++) {
      const x = -1000 + i * 0.01;
      worst = Math.max(worst, Math.abs(dsin(x) - Math.sin(x)), Math.abs(dcos(x) - Math.cos(x)));
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it("matches Math.sin/cos within 1e-12 near the documented limit (1e6)", () => {
    let worst = 0;
    for (let i = 0; i <= 2000; i++) {
      const x = 1e6 - i * 123.456;
      for (const v of [x, -x]) {
        worst = Math.max(worst, Math.abs(dsin(v) - Math.sin(v)), Math.abs(dcos(v) - Math.cos(v)));
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it("matches Math.exp within 1e-13 relative on [-700, 700]", () => {
    let worst = 0;
    for (let i = 0; i <= 140000; i++) {
      const x = -700 + i * 0.01;
      worst = Math.max(worst, Math.abs(dexp(x) / Math.exp(x) - 1));
    }
    expect(worst).toBeLessThan(1e-13);
  });

  it("matches Math.log within 1e-13 relative on 1e-300..1e300 (log-spaced, 10001 samples)", () => {
    let worst = 0;
    for (let i = 0; i <= 10000; i++) {
      const x = 10 ** (-300 + (600 * i) / 10000);
      const expected = Math.log(x);
      worst = Math.max(worst, Math.abs(dlog(x) - expected) / Math.max(Math.abs(expected), 1e-3));
    }
    expect(worst).toBeLessThan(1e-13);
  });

  it("matches Math.log tightly near 1 and for subnormals", () => {
    for (const x of [0.999999, 1.000001, 0.5, 2, Math.SQRT2, Math.SQRT1_2, 5e-324, 1e-310]) {
      expect(Math.abs(dlog(x) - Math.log(x))).toBeLessThan(
        1e-13 * Math.max(1, Math.abs(Math.log(x))),
      );
    }
  });

  it("matches Math.atan2 within 1e-13 on a 201x201 grid over [-50,50]^2", () => {
    let worst = 0;
    for (let i = 0; i <= 200; i++) {
      for (let j = 0; j <= 200; j++) {
        const y = -50 + i * 0.5;
        const x = -50 + j * 0.5;
        worst = Math.max(worst, Math.abs(datan2(y, x) - Math.atan2(y, x)));
      }
    }
    expect(worst).toBeLessThan(1e-13);
  });

  it("matches Math.atan2 for extreme magnitudes", () => {
    for (const [y, x] of [
      [1e-300, 1],
      [1, 1e-300],
      [1e300, 1e-300],
      [-1e300, -1e300],
      [3, -1e200],
    ] as const) {
      expect(Math.abs(datan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-13);
    }
  });

  it("matches Math.pow within 1e-12 relative for base in (0,1000], exponent in [-10,10]", () => {
    let worst = 0;
    for (let i = 1; i <= 400; i++) {
      const base = i * 2.5;
      for (let j = 0; j <= 80; j++) {
        const e = -10 + j * 0.25;
        worst = Math.max(worst, Math.abs(dpow(base, e) / Math.pow(base, e) - 1));
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });
});

describe("dmath special values", () => {
  it("returns exact special values", () => {
    expect(dexp(0)).toBe(1);
    expect(dlog(1)).toBe(0);
    expect(dsin(0)).toBe(0);
    expect(dcos(0)).toBe(1);
    expect(dlog(0)).toBe(-Infinity);
    expect(dlog(-1)).toBeNaN();
    expect(dexp(1000)).toBe(Infinity);
    expect(dexp(-1000)).toBe(0);
    expect(datan2(0, -1)).toBe(PI);
    expect(dpow(7, 0)).toBe(1);
    expect(dpow(0, 2)).toBe(0);
    expect(dpow(-2, 3)).toBe(-8);
    expect(dpow(-2, 0.5)).toBeNaN();
  });

  it("follows Math.* semantics for NaN and infinities", () => {
    expect(dsin(NaN)).toBeNaN();
    expect(dcos(NaN)).toBeNaN();
    expect(dsin(Infinity)).toBeNaN();
    expect(dcos(-Infinity)).toBeNaN();
    expect(dexp(NaN)).toBeNaN();
    expect(dexp(-Infinity)).toBe(0);
    expect(dexp(Infinity)).toBe(Infinity);
    expect(dlog(NaN)).toBeNaN();
    expect(dlog(Infinity)).toBe(Infinity);
    expect(datan2(NaN, 1)).toBeNaN();
    expect(datan2(1, NaN)).toBeNaN();
    expect(dpow(NaN, 0)).toBe(1);
    expect(dpow(NaN, 2)).toBeNaN();
    expect(dpow(2, NaN)).toBeNaN();
  });

  it("preserves signed zeros", () => {
    expect(Object.is(dsin(-0), -0)).toBe(true);
    expect(datan2(-0, -1)).toBe(-PI);
    expect(datan2(0, -0)).toBe(PI);
    expect(Object.is(datan2(-0, 0), -0)).toBe(true);
    expect(Object.is(datan2(0, 0), 0)).toBe(true);
    expect(datan2(1, 0)).toBe(PI / 2);
    expect(datan2(-1, 0)).toBe(-PI / 2);
  });

  it("handles pow edge cases like Math.pow", () => {
    expect(dpow(0, -1)).toBe(Infinity);
    expect(dpow(0, -2)).toBe(Infinity);
    expect(dpow(-0, -3)).toBe(-Infinity);
    expect(dpow(-0, 3)).toBe(-0);
    expect(dpow(-2, 2)).toBe(4);
    expect(dpow(-2, -3)).toBe(-0.125);
    expect(dpow(2, 10)).toBe(1024);
    expect(dpow(2, -1)).toBe(0.5);
    expect(dpow(1, 123.5)).toBe(1);
  });
});
