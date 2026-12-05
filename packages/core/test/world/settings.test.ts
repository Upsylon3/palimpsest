import { describe, expect, it } from "vitest";
import { SIZE_TABLE, SettingsError, resolveSettings } from "../../src/world/settings";

describe("resolveSettings", () => {
  it("resolves the same input to the same settings", () => {
    expect(resolveSettings({ seed: "palimpsest" })).toEqual(
      resolveSettings({ seed: "palimpsest" }),
    );
  });

  it("defaults to the standard size", () => {
    const s = resolveSettings({ seed: "x" });
    expect(s.size).toBe("standard");
    expect(s.width).toBe(5000);
    expect(s.height).toBe(3200);
    expect(s.spacing).toBe(15);
  });

  it("respects explicit overrides", () => {
    const s = resolveSettings({
      seed: "x",
      size: "deep",
      landFraction: 0.5,
      latitudeCenter: -20,
      latitudeSpan: 40,
    });
    expect(s.size).toBe("deep");
    expect(s.width).toBe(6000);
    expect(s.landFraction).toBe(0.5);
    expect(s.latitudeCenter).toBe(-20);
    expect(s.latitudeSpan).toBe(40);
  });

  it("does not shift other drawn values when one is overridden", () => {
    const a = resolveSettings({ seed: "stable" });
    const b = resolveSettings({ seed: "stable", landFraction: 0.6 });
    expect({ ...b, landFraction: a.landFraction }).toEqual(a);
  });

  it("keeps every drawn value inside its range over 200 seeds", () => {
    for (const size of ["tiny", "standard", "deep"] as const) {
      for (let i = 0; i < 200; i++) {
        const s = resolveSettings({ seed: `range-${i}`, size });
        const [lo, hi] = SIZE_TABLE[size].plates;
        expect(s.landFraction).toBeGreaterThanOrEqual(0.28);
        expect(s.landFraction).toBeLessThan(0.45);
        expect(s.latitudeCenter).toBeGreaterThanOrEqual(35);
        expect(s.latitudeCenter).toBeLessThan(55);
        expect(s.latitudeSpan).toBeGreaterThanOrEqual(22);
        expect(s.latitudeSpan).toBeLessThan(34);
        expect(s.continentalShare).toBeGreaterThanOrEqual(0.3);
        expect(s.continentalShare).toBeLessThan(0.5);
        expect(s.maxPeak).toBeGreaterThanOrEqual(3500);
        expect(s.maxPeak).toBeLessThan(6000);
        expect(s.maxDepth).toBeGreaterThanOrEqual(4000);
        expect(s.maxDepth).toBeLessThan(6000);
        expect(s.plateCount).toBeGreaterThanOrEqual(lo);
        expect(s.plateCount).toBeLessThanOrEqual(hi);
      }
    }
  });

  it.each(["", "   ", "x".repeat(257)])("rejects seed %j", (seed) => {
    expect(() => resolveSettings({ seed })).toThrow(SettingsError);
  });

  it.each(["🌍 Ünïcode", "x".repeat(256), " leading space"])(
    "accepts seed %j deterministically",
    (seed) => {
      const a = resolveSettings({ seed });
      expect(a.seed).toBe(seed);
      expect(resolveSettings({ seed })).toEqual(a);
    },
  );

  it("rejects an unknown size", () => {
    expect(() => resolveSettings({ seed: "x", size: "huge" as never })).toThrow(SettingsError);
  });

  it.each([
    ["landFraction", { landFraction: 0.05 }],
    ["landFraction", { landFraction: 0.71 }],
    ["landFraction", { landFraction: NaN }],
    ["latitudeCenter", { latitudeCenter: 80 }],
    ["latitudeCenter", { latitudeCenter: -76 }],
    ["latitudeCenter", { latitudeCenter: Infinity }],
    ["latitudeSpan", { latitudeSpan: 4 }],
    ["latitudeSpan", { latitudeSpan: 61 }],
    ["latitudeSpan", { latitudeSpan: NaN }],
  ])("rejects an out-of-range %s", (field, override) => {
    let error: unknown;
    try {
      resolveSettings({ seed: "x", ...override });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SettingsError);
    expect((error as SettingsError).name).toBe("SettingsError");
    expect((error as SettingsError).message).toContain(field);
  });

  it("rejects a latitude band that leaves [-90, 90]", () => {
    expect(() => resolveSettings({ seed: "x", latitudeCenter: 75, latitudeSpan: 60 })).toThrow(
      SettingsError,
    );
  });
});
