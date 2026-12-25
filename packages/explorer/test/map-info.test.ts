import { Biome, type Geography } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { biomeName } from "../src/map/atlas/climate.js";
import { RIVER_DISCHARGE, SCALE_BAR_MAX_PX, cellFigures, scaleBar } from "../src/ui/map-info.js";

describe("scaleBar", () => {
  it("picks 1, 2 or 5 times a power of ten that fits in 120 px", () => {
    // 0.2 px per km: 120 px is 600 km, so 500 km.
    expect(scaleBar(0.2)).toEqual({ length: 500, px: 100, label: "500 km" });
    // 1 px per km: 120 km fits, so 100.
    expect(scaleBar(1)).toEqual({ length: 100, px: 100, label: "100 km" });
    // 0.5 px per km: 240 km fits, so 200.
    expect(scaleBar(0.5)).toEqual({ length: 200, px: 100, label: "200 km" });
    expect(scaleBar(12)).toEqual({ length: 10, px: 120, label: "10 km" });
  });

  it("never draws wider than the limit and uses more than a third of it", () => {
    for (let scale = 0.05; scale <= 12; scale *= 1.07) {
      const bar = scaleBar(scale);
      expect(bar.px).toBeLessThanOrEqual(SCALE_BAR_MAX_PX + 1e-9);
      expect(bar.px).toBeGreaterThan(SCALE_BAR_MAX_PX * 0.4);
      expect(bar.px).toBeCloseTo(bar.length * scale, 9);
      expect(String(bar.length)).toMatch(/^[125]0*$|^0\.[125]$|^0\.0[125]$/);
    }
  });

  it("groups thousands and handles lengths under a kilometre", () => {
    expect(scaleBar(0.05).label).toBe("2,000 km");
    expect(scaleBar(100).label).toBe("1 km");
    expect(scaleBar(1000).label).toBe("0.1 km");
  });
});

describe("biomeName", () => {
  it("names every biome in plain English, each differently", () => {
    const names = Object.values(Biome).map((b) => biomeName(b));
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => /^[A-Z][a-z]+( [a-z]+)*$/.test(n))).toBe(true);
    expect(biomeName(Biome.TemperateForest)).toBe("Temperate forest");
    expect(biomeName(Biome.Ocean)).toBe("Sea");
    expect(biomeName(Biome.Lake)).toBe("Lake");
  });
});

function geography(): Pick<
  Geography,
  "elevation" | "temperature" | "precipitation" | "biome" | "hydrology"
> {
  // Cells: 0 sea, 1 lake, 2 dry land, 3 river, 4 lake-less wetland with a big river.
  return {
    elevation: Float32Array.from([-1234.4, 310.2, 1234.6, 80, 5]),
    temperature: Float32Array.from([14, 6.04, -3.26, 12.35, 20]),
    precipitation: Float32Array.from([900, 700, 412.4, 1530.6, 2200]),
    biome: Uint8Array.from([
      Biome.Ocean,
      Biome.Lake,
      Biome.Tundra,
      Biome.TemperateForest,
      Biome.Wetland,
    ]),
    hydrology: {
      discharge: Float32Array.from([0, 10, RIVER_DISCHARGE - 0.5, RIVER_DISCHARGE, 12345.6]),
      lakeOf: Int32Array.from([-1, 0, -1, -1, -1]),
      lakes: [{ id: 0, surface: 305.7 }],
    } as unknown as Geography["hydrology"],
  };
}

describe("cellFigures", () => {
  const g = geography();

  it("shows the depth of the sea", () => {
    expect(cellFigures(g, 0)).toEqual({ title: "Sea", rows: [["Depth", "1,234 m"]] });
  });

  it("shows the surface height of a lake", () => {
    expect(cellFigures(g, 1)).toEqual({ title: "Lake", rows: [["Surface height", "306 m"]] });
  });

  it("shows biome, elevation, temperature and rain on land, without a river below 30 m3/s", () => {
    expect(cellFigures(g, 2)).toEqual({
      title: "Tundra",
      rows: [
        ["Land", "Tundra, 1,235 m"],
        ["Climate", "-3.3 °C, 412 mm/yr"],
      ],
    });
  });

  it("adds the river's discharge from 30 m3/s up", () => {
    expect(cellFigures(g, 3)?.rows.at(-1)).toEqual(["River", "30 m³/s"]);
    expect(cellFigures(g, 4)?.rows.at(-1)).toEqual(["River", "12,346 m³/s"]);
    expect(cellFigures(g, 3)?.title).toBe("Temperate forest");
  });

  it("returns null for no cell", () => {
    expect(cellFigures(g, -1)).toBeNull();
  });
});
