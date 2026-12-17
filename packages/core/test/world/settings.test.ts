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

  it("rejects an empty, blank or too long seed", () => {
    for (const seed of ["", "   ", "x".repeat(257)]) {
      expect(() => resolveSettings({ seed })).toThrow(SettingsError);
    }
  });

  it("accepts unicode, 256-character and spaced seeds deterministically", () => {
    for (const seed of ["🌍 Ünïcode", "x".repeat(256), " leading space"]) {
      const a = resolveSettings({ seed });
      expect(a.seed).toBe(seed);
      expect(resolveSettings({ seed })).toEqual(a);
    }
  });

  it("rejects an unknown size", () => {
    expect(() => resolveSettings({ seed: "x", size: "huge" as never })).toThrow(SettingsError);
  });

  it("rejects an out-of-range landFraction, latitudeCenter or latitudeSpan", () => {
    for (const [field, override] of [
      ["landFraction", { landFraction: 0.05 }],
      ["landFraction", { landFraction: 0.71 }],
      ["landFraction", { landFraction: NaN }],
      ["latitudeCenter", { latitudeCenter: 80 }],
      ["latitudeCenter", { latitudeCenter: -76 }],
      ["latitudeCenter", { latitudeCenter: Infinity }],
      ["latitudeSpan", { latitudeSpan: 4 }],
      ["latitudeSpan", { latitudeSpan: 61 }],
      ["latitudeSpan", { latitudeSpan: NaN }],
    ] as const) {
      let error: unknown;
      try {
        resolveSettings({ seed: "x", ...override });
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(SettingsError);
      expect((error as SettingsError).name).toBe("SettingsError");
      expect((error as SettingsError).message).toContain(field);
    }
  });

  it("rejects a latitude band that leaves [-90, 90]", () => {
    expect(() => resolveSettings({ seed: "x", latitudeCenter: 75, latitudeSpan: 60 })).toThrow(
      SettingsError,
    );
  });

  describe("history settings", () => {
    it("defaults historyYears by size without drawing it", () => {
      expect(resolveSettings({ seed: "x", size: "tiny" }).historyYears).toBe(400);
      expect(resolveSettings({ seed: "x", size: "standard" }).historyYears).toBe(1500);
      expect(resolveSettings({ seed: "x", size: "deep" }).historyYears).toBe(1500);
      expect(resolveSettings({ seed: "x" })).toMatchObject({ historyYears: 1500 });
    });

    it("accepts any historyYears from 100 to 3000", () => {
      for (const historyYears of [100, 1500, 3000, 777]) {
        expect(resolveSettings({ seed: "x", historyYears }).historyYears).toBe(historyYears);
      }
    });

    it("rejects an out-of-range historyYears, foundingPeoples or turbulence", () => {
      for (const [field, override] of [
        ["historyYears", { historyYears: 99 }],
        ["historyYears", { historyYears: 3001 }],
        ["historyYears", { historyYears: 150.5 }],
        ["foundingPeoples", { foundingPeoples: 0 }],
        ["foundingPeoples", { foundingPeoples: 17 }],
        ["foundingPeoples", { foundingPeoples: 2.5 }],
        ["turbulence", { turbulence: -0.1 }],
        ["turbulence", { turbulence: 1.1 }],
        ["turbulence", { turbulence: NaN }],
      ] as const) {
        let error: unknown;
        try {
          resolveSettings({ seed: "x", ...override });
        } catch (e) {
          error = e;
        }
        expect(error).toBeInstanceOf(SettingsError);
        expect((error as SettingsError).message).toContain(field);
      }
    });

    it("accepts the limits of foundingPeoples and turbulence", () => {
      for (const foundingPeoples of [1, 16]) {
        expect(resolveSettings({ seed: "x", foundingPeoples }).foundingPeoples).toBe(
          foundingPeoples,
        );
      }
      for (const turbulence of [0, 1]) {
        expect(resolveSettings({ seed: "x", turbulence }).turbulence).toBe(turbulence);
      }
    });

    it("draws foundingPeoples and turbulence inside their ranges over 200 seeds", () => {
      const ranges = { tiny: [2, 3], standard: [3, 8], deep: [4, 10] } as const;
      for (const size of ["tiny", "standard", "deep"] as const) {
        const seen = new Set<number>();
        for (let i = 0; i < 200; i++) {
          const s = resolveSettings({ seed: `hist-${i}`, size });
          const [lo, hi] = ranges[size];
          expect(Number.isInteger(s.foundingPeoples)).toBe(true);
          expect(s.foundingPeoples).toBeGreaterThanOrEqual(lo);
          expect(s.foundingPeoples).toBeLessThanOrEqual(hi);
          expect(s.turbulence).toBeGreaterThanOrEqual(0.2);
          expect(s.turbulence).toBeLessThan(0.8);
          seen.add(s.foundingPeoples);
        }
        expect(seen.size).toBe(ranges[size][1] - ranges[size][0] + 1);
      }
    });

    it("does not change any other value when a history setting is overridden", () => {
      const base = resolveSettings({ seed: "stable", size: "tiny" });
      const over = resolveSettings({
        seed: "stable",
        size: "tiny",
        historyYears: 900,
        foundingPeoples: 9,
        turbulence: 0.5,
      });
      expect({ ...over, historyYears: 0, foundingPeoples: 0, turbulence: 0 }).toEqual({
        ...base,
        historyYears: 0,
        foundingPeoples: 0,
        turbulence: 0,
      });
      const one = resolveSettings({ seed: "stable", size: "tiny", turbulence: 0.5 });
      expect(one.foundingPeoples).toBe(base.foundingPeoples);
    });
  });
});
