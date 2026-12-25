import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../../src/version";
import {
  SIZE_TABLE,
  SettingsError,
  chosenSettings,
  resolveSettings,
} from "../../src/world/settings";

/** What the seed "stable" drew in every version up to 0.5.0. */
const DRAWN = {
  landFraction: 0.43260059898253533,
  latitudeCenter: 45.514608444646,
  latitudeSpan: 26.54042673204094,
  rain: 1,
  foundingPeoples: 3,
  turbulence: 0.5549477229826153,
};

describe("resolveSettings", () => {
  it("defaults to the standard size, and the history length by size", () => {
    expect(resolveSettings({ seed: "x" })).toMatchObject({
      size: "standard",
      width: 5000,
      height: 3200,
      spacing: 15,
      historyYears: 1500,
    });
    expect(resolveSettings({ seed: "x", size: "tiny" }).historyYears).toBe(400);
    expect(resolveSettings({ seed: "x", size: "deep" }).historyYears).toBe(1500);
  });

  it("takes each override up to its limits and shifts no other drawn value", () => {
    const base = resolveSettings({ seed: "stable" });
    expect(resolveSettings({ seed: "stable" })).toEqual(base);
    for (const over of [
      { landFraction: 0.6 },
      { latitudeCenter: -20 },
      { latitudeSpan: 40 },
      { historyYears: 100 },
      { historyYears: 3000 },
      { foundingPeoples: 1 },
      { foundingPeoples: 16 },
      { turbulence: 0 },
      { turbulence: 1 },
      { rain: 0.2 },
      { rain: 1.2 },
    ]) {
      expect(resolveSettings({ seed: "stable", ...over })).toEqual({ ...base, ...over });
    }
  });

  it("tells what was chosen by drawing again, as the version that made the world drew", () => {
    const chosen = { landFraction: 0.6, foundingPeoples: 12 };
    const made = resolveSettings({ seed: "stable", size: "deep", ...chosen });
    expect(chosenSettings(made, GENERATOR_VERSION)).toEqual(chosen);
    // If this changes, every world made before seems to have been made with settings of its own:
    // its links grow long and it is not found among the kept worlds.
    const old = { ...resolveSettings({ seed: "stable" }), ...DRAWN };
    for (const version of ["0.2.0", "0.4.2", "0.5.0"]) {
      expect(chosenSettings(old, version)).toEqual({});
      expect(chosenSettings({ ...old, turbulence: 0.9 }, version)).toEqual({ turbulence: 0.9 });
    }
    // The same seed draws another land, climate and unrest now, and what it drew of the rest stays.
    const { landFraction, latitudeCenter, rain, turbulence } = DRAWN;
    expect(chosenSettings(old, GENERATOR_VERSION)).toEqual({
      landFraction,
      latitudeCenter,
      rain,
      turbulence,
    });
  });

  it("puts worlds anywhere from the tropics to the cold, with little land or much, calm or wild", () => {
    const drawn = Array.from({ length: 200 }, (_, i) => resolveSettings({ seed: `range-${i}` }));
    const share = (is: (s: (typeof drawn)[number]) => boolean): number =>
      drawn.filter(is).length / drawn.length;
    expect(share((s) => s.latitudeCenter < 23)).toBeGreaterThan(0.15);
    expect(share((s) => s.latitudeCenter > 50)).toBeGreaterThan(0.1);
    expect(share((s) => s.landFraction < 0.22)).toBeGreaterThan(0.1);
    expect(share((s) => s.landFraction > 0.42)).toBeGreaterThan(0.1);
    expect(share((s) => s.rain < 0.5)).toBeGreaterThan(0.1);
    expect(share((s) => s.rain > 0.9)).toBeGreaterThan(0.1);
    expect(share((s) => s.turbulence < 0.2)).toBeGreaterThan(0.1);
    expect(share((s) => s.turbulence > 0.8)).toBeGreaterThan(0.1);
  });

  it("draws every value inside its range over 200 seeds of each size", () => {
    const peoples = { tiny: [2, 3], standard: [3, 8], deep: [4, 10] } as const;
    for (const size of ["tiny", "standard", "deep"] as const) {
      const seen = new Set<number>();
      for (let i = 0; i < 200; i++) {
        const s = resolveSettings({ seed: `range-${i}`, size });
        for (const [name, lo, hi] of [
          ["landFraction", 0.16, 0.48],
          ["latitudeCenter", 10, 60],
          ["latitudeSpan", 22, 34],
          ["rain", 0.4, 1],
          ["continentalShare", 0.3, 0.5],
          ["maxPeak", 3500, 6000],
          ["maxDepth", 4000, 6000],
          ["turbulence", 0.05, 0.95],
          ["plateCount", SIZE_TABLE[size].plates[0], SIZE_TABLE[size].plates[1] + 1],
          ["foundingPeoples", peoples[size][0], peoples[size][1] + 1],
        ] as const) {
          expect(s[name], name).toBeGreaterThanOrEqual(lo);
          expect(s[name], name).toBeLessThan(hi);
        }
        expect(Number.isInteger(s.foundingPeoples)).toBe(true);
        seen.add(s.foundingPeoples);
      }
      expect(seen.size).toBe(peoples[size][1] - peoples[size][0] + 1);
    }
  });

  it("accepts any seed of 1 to 256 characters that is not blank", () => {
    for (const seed of ["🌍 Ünïcode", "x".repeat(256), " leading space"]) {
      expect(resolveSettings({ seed }).seed).toBe(seed);
    }
    for (const seed of ["", "   ", "x".repeat(257)]) {
      expect(() => resolveSettings({ seed }), `"${seed}"`).toThrow(SettingsError);
    }
  });

  it("rejects what is out of range, naming the setting", () => {
    for (const [field, value] of [
      ["size", "huge"],
      ["landFraction", 0.05],
      ["landFraction", 0.71],
      ["landFraction", NaN],
      ["latitudeCenter", 80],
      ["latitudeCenter", -76],
      ["latitudeCenter", Infinity],
      ["latitudeSpan", 4],
      ["latitudeSpan", 61],
      ["latitudeSpan", NaN],
      ["historyYears", 99],
      ["historyYears", 3001],
      ["historyYears", 150.5],
      ["foundingPeoples", 0],
      ["foundingPeoples", 17],
      ["foundingPeoples", 2.5],
      ["turbulence", -0.1],
      ["turbulence", 1.1],
      ["turbulence", NaN],
      ["rain", 0.1],
      ["rain", 1.3],
      ["rain", NaN],
    ] as const) {
      let error: unknown;
      try {
        resolveSettings({ seed: "x", [field]: value } as never);
      } catch (e) {
        error = e;
      }
      expect(error, `${field} ${value}`).toBeInstanceOf(SettingsError);
      expect((error as SettingsError).message).toContain(field);
    }
    // Each is fine alone, but together they leave [-90, 90].
    expect(() => resolveSettings({ seed: "x", latitudeCenter: 75, latitudeSpan: 60 })).toThrow(
      SettingsError,
    );
  });
});
