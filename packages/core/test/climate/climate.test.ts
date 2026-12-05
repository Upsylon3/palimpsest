import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { Mesh } from "../../src/geometry/mesh";
import { cellLatitudes } from "../../src/climate/latitude";
import { computeTemperature } from "../../src/climate/temperature";
import { computePrecipitation, prevailingWind } from "../../src/climate/precipitation";
import { createStreams } from "../../src/rng/streams";
import { assignPlates } from "../../src/terrain/plates";
import { computeElevation } from "../../src/terrain/elevation";
import { erode } from "../../src/terrain/erosion";
import { SIZE_TABLE, resolveSettings } from "../../src/world/settings";
import { elevationFrom, tinyMesh } from "../fixtures/synthetic";

// A 20 degree span centred on 45 N keeps the whole tiny map inside the westerly belt (35-55 N).
const SETTINGS = resolveSettings({
  seed: "climate",
  size: "tiny",
  latitudeCenter: 45,
  latitudeSpan: 20,
});

interface Climate {
  mesh: Mesh;
  elevation: Float32Array;
  latitude: Float64Array;
  temperature: Float32Array;
  precipitation: Float32Array;
}

function climateOf(mesh: Mesh, elevation: Float32Array): Climate {
  const latitude = cellLatitudes(mesh, SETTINGS);
  const temperature = computeTemperature(mesh, elevation, latitude);
  const precipitation = computePrecipitation(
    mesh,
    elevation,
    latitude,
    temperature,
    createStreams("climate")("climate"),
  );
  return { mesh, elevation, latitude, temperature, precipitation };
}

/** Sea for x < 320 km, land at 100 m elsewhere, plus an optional N-S ridge at x 760-840. */
function seaAndLand(mesh: Mesh, ridge: boolean): Float32Array {
  return elevationFrom(mesh, (x) => {
    if (x < 320) return -1000;
    if (ridge && x >= 760 && x <= 840) return 2500;
    return 100;
  });
}

function bandMean(c: Climate, x0: number, x1: number): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < c.mesh.cellCount; i++) {
    const x = c.mesh.x[i]!;
    if (x >= x0 && x <= x1) {
      sum += c.precipitation[i]!;
      n++;
    }
  }
  return sum / n;
}

/** Standard worlds the land climate test averages over. */
const STANDARD_SEEDS = ["palimpsest", "a", "c", "e"];

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

const landClimates = new Map<string, { mean: number; dry: number }>();

/** Mean precipitation over the land of a standard world, mm, and the share of it below 80 mm. */
function standardLandClimate(seed: string): { mean: number; dry: number } {
  let result = landClimates.get(seed);
  if (!result) {
    const s = resolveSettings({ seed, size: "standard" });
    const streams = createStreams(seed);
    const mesh = createFlatMesh(SIZE_TABLE.standard, streams("mesh"));
    const plates = assignPlates(mesh, s, streams("plates"));
    const elevation = erode(mesh, computeElevation(mesh, plates, s, streams("elevation")), s);
    const latitude = cellLatitudes(mesh, s);
    const temperature = computeTemperature(mesh, elevation, latitude);
    const p = computePrecipitation(mesh, elevation, latitude, temperature, streams("climate"));
    let sum = 0;
    let n = 0;
    let dry = 0;
    for (let i = 0; i < mesh.cellCount; i++) {
      if (elevation[i]! < 0) continue;
      sum += p[i]!;
      n++;
      if (p[i]! < 80) dry++;
    }
    result = { mean: sum / n, dry: dry / n };
    landClimates.set(seed, result);
  }
  return result;
}

describe("latitude", () => {
  it("runs from center + span/2 at the north edge to center - span/2 at the south edge", () => {
    const mesh = tinyMesh();
    const lat = cellLatitudes(mesh, SETTINGS);
    for (let i = 0; i < mesh.cellCount; i++) {
      const expected = 45 + 10 - (mesh.y[i]! / mesh.height) * 20;
      expect(lat[i]).toBeCloseTo(expected, 12);
    }
  });
});

describe("temperature", () => {
  it("computes temperature with the pinned formula", () => {
    const mesh = tinyMesh();
    const elevation = elevationFrom(mesh, (x, y) => (x < 400 ? -500 : y * 3));
    const latitude = cellLatitudes(mesh, SETTINGS);
    const t = computeTemperature(mesh, elevation, latitude);
    expect(t).toBeInstanceOf(Float32Array);
    for (let i = 0; i < mesh.cellCount; i++) {
      const lat = latitude[i]!;
      const e = Math.max(0, elevation[i]!);
      expect(t[i]).toBeCloseTo(28 - 0.006 * lat * lat - (6.5 * e) / 1000, 4);
    }
  });

  it("treats sea cells as sea level and cools with height and latitude", () => {
    const mesh = tinyMesh();
    const lat = new Float64Array(mesh.cellCount).fill(40);
    const sea = computeTemperature(mesh, new Float32Array(mesh.cellCount).fill(-3000), lat);
    const flat = computeTemperature(mesh, new Float32Array(mesh.cellCount), lat);
    const high = computeTemperature(mesh, new Float32Array(mesh.cellCount).fill(2000), lat);
    expect(sea[0]).toBe(flat[0]);
    expect(flat[0]! - high[0]!).toBeCloseTo(13, 4);
    const pole = computeTemperature(
      mesh,
      new Float32Array(mesh.cellCount),
      new Float64Array(mesh.cellCount).fill(70),
    );
    expect(pole[0]!).toBeLessThan(flat[0]!);
  });
});

describe("prevailingWind", () => {
  it("blows westerlies at 45°N and easterlies at 15°N and 65°N", () => {
    const n = Math.sqrt(1 + 0.09);
    expect(prevailingWind(45)).toEqual({ x: 1 / n, y: -0.3 / n });
    expect(prevailingWind(15)).toEqual({ x: -1 / n, y: 0.3 / n });
    expect(prevailingWind(65)).toEqual({ x: -1 / n, y: 0.3 / n });
  });

  it("keeps the pinned vectors outside the 4° blend zones and turns inside them", () => {
    expect(prevailingWind(25.99).x).toBeLessThan(0);
    expect(prevailingWind(34).x).toBeGreaterThan(0);
    expect(prevailingWind(55.99).x).toBeGreaterThan(0);
    expect(prevailingWind(64).x).toBeLessThan(0);
    // Half way through a zone the wind is at right angles to the band vector.
    for (const [lat, band] of [
      [30, { x: -1, y: 0.3 }],
      [60, { x: 1, y: -0.3 }],
    ] as const) {
      const w = prevailingWind(lat);
      expect(Math.abs(w.x * band.x + w.y * band.y)).toBeLessThan(1e-9);
    }
  });

  it("turns continuously across the band boundaries", () => {
    for (const boundary of [30, 60]) {
      let previous = prevailingWind(boundary - 8);
      for (let lat = boundary - 7; lat <= boundary + 8; lat++) {
        const w = prevailingWind(lat);
        const dot = w.x * previous.x + w.y * previous.y;
        const cross = w.x * previous.y - w.y * previous.x;
        const step = (Math.abs(Math.atan2(cross, dot)) * 180) / Math.PI;
        expect(step).toBeLessThan(30);
        previous = w;
      }
    }
  });

  it("flips the y component in the southern hemisphere", () => {
    const north = prevailingWind(45);
    const south = prevailingWind(-45);
    expect(south.x).toBe(north.x);
    expect(south.y).toBe(-north.y);
    const southTrade = prevailingWind(-15);
    expect(southTrade.x).toBeLessThan(0);
    expect(southTrade.y).toBeLessThan(0);
  });

  it("returns unit vectors", () => {
    for (const lat of [-80, -45, -15, 0, 15, 45, 65, 80]) {
      const w = prevailingWind(lat);
      expect(Math.abs(Math.sqrt(w.x * w.x + w.y * w.y) - 1)).toBeLessThan(1e-15);
    }
  });
});

describe("precipitation", () => {
  it("casts a rain shadow", () => {
    const mesh = tinyMesh();
    const c = climateOf(mesh, seaAndLand(mesh, true));
    expect(bandMean(c, 650, 750)).toBeGreaterThan(1.5 * bandMean(c, 850, 950));
  });

  it("wets a windward temperate coast", () => {
    const mesh = tinyMesh();
    const c = climateOf(mesh, seaAndLand(mesh, false));
    const coast = bandMean(c, 320, 420);
    expect(coast).toBeGreaterThan(700);
    expect(coast).toBeLessThan(1400);
  });

  it("keeps at least 60% of the coastal rain 1000 km inland on flat land", () => {
    const mesh = tinyMesh();
    const c = climateOf(mesh, seaAndLand(mesh, false));
    const ratio = bandMean(c, 1320, 1420) / bandMean(c, 320, 420);
    expect(ratio).toBeGreaterThanOrEqual(0.6);
    expect(ratio).toBeLessThan(1);
  });

  it("gives standard worlds a temperate land climate", () => {
    // Standard palimpsest, a, c and e: the mean precipitation over the land of each world, and the
    // share of the land below 80 mm. Means 824, 785, 997 and 1607 mm (mean 1053 mm): one seed moves
    // by 20% or more with any change in the plate or elevation streams, so the bounds are on the
    // mean (600 to 1250 mm, at least 18% headroom). No land lies below 80 mm now; the driest of
    // eight standard worlds has 0.15% of it (seed d), and an earlier version of standard palimpsest
    // had a rain-shadow basin down to 54 mm covering 0.6% of its land.
    const worlds = STANDARD_SEEDS.map((seed) => standardLandClimate(seed));
    const means = worlds.map((w) => w.mean);
    const dry = worlds.map((w) => w.dry);
    console.info(
      `land precipitation: means ${means.map((v) => v.toFixed(0)).join(" ")} mm, below 80 mm ${dry.map((v) => (100 * v).toFixed(2)).join("% ")}%`,
    );
    expect(mean(means)).toBeGreaterThanOrEqual(600);
    expect(mean(means)).toBeLessThanOrEqual(1250);
    expect(mean(dry)).toBeLessThanOrEqual(0.01);
  });

  it("dries out inland along the wind without mountains", () => {
    const mesh = tinyMesh();
    const c = climateOf(mesh, seaAndLand(mesh, false));
    expect(bandMean(c, 1450, 1550)).toBeLessThan(bandMean(c, 350, 450));
  });

  it("keeps precipitation finite within [0, 4500]", () => {
    const mesh = tinyMesh();
    const rugged = elevationFrom(mesh, (x, y) => 3000 * Math.sin(x / 90) * Math.cos(y / 70));
    for (const elevation of [seaAndLand(mesh, true), rugged]) {
      const { precipitation } = climateOf(mesh, elevation);
      expect(precipitation).toBeInstanceOf(Float32Array);
      for (const p of precipitation) {
        expect(Number.isFinite(p)).toBe(true);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(4500);
      }
    }
  });

  it("is deterministic and leaves its inputs untouched", () => {
    const mesh = tinyMesh();
    const elevation = seaAndLand(mesh, true);
    const copy = elevation.slice();
    const a = climateOf(mesh, elevation);
    const b = climateOf(mesh, elevation);
    expect(Array.from(a.precipitation)).toEqual(Array.from(b.precipitation));
    expect(Array.from(elevation)).toEqual(Array.from(copy));
  });

  it("mirrors the flow in the southern hemisphere", () => {
    const mesh = tinyMesh();
    const elevation = seaAndLand(mesh, false);
    const latitude = new Float64Array(mesh.cellCount).fill(-45);
    const temperature = computeTemperature(mesh, elevation, latitude);
    const p = computePrecipitation(
      mesh,
      elevation,
      latitude,
      temperature,
      createStreams("climate")("climate"),
    );
    // Westerlies still blow from the sea at the west, so the coast is wetter than the interior.
    let coast = 0;
    let inland = 0;
    let nc = 0;
    let ni = 0;
    for (let i = 0; i < mesh.cellCount; i++) {
      const x = mesh.x[i]!;
      if (x >= 320 && x <= 420) {
        coast += p[i]!;
        nc++;
      } else if (x >= 1450 && x <= 1550) {
        inland += p[i]!;
        ni++;
      }
    }
    expect(coast / nc).toBeGreaterThan(inland / ni);
  });

  it("does not depend on the mesh spacing", () => {
    const means: number[][] = [];
    for (const spacing of [40, 15]) {
      const mesh = createFlatMesh(
        { width: 1600, height: 1000, spacing },
        createStreams("m")("mesh"),
      );
      const c = climateOf(mesh, seaAndLand(mesh, false));
      means.push([bandMean(c, 400, 500), bandMean(c, 1400, 1500)]);
    }
    for (let k = 0; k < 2; k++) {
      expect(Math.abs(means[0]![k]! / means[1]![k]! - 1)).toBeLessThan(0.15);
    }
  });

  it("matches the frozen digest of the tiny 'palimpsest' pipeline", () => {
    const seed = "palimpsest";
    const s = resolveSettings({ seed, size: "tiny" });
    const streams = createStreams(seed);
    const mesh = createFlatMesh(SIZE_TABLE.tiny, streams("mesh"));
    const plates = assignPlates(mesh, s, streams("plates"));
    const elevation = erode(mesh, computeElevation(mesh, plates, s, streams("elevation")), s);
    const latitude = cellLatitudes(mesh, s);
    const temperature = computeTemperature(mesh, elevation, latitude);
    const precipitation = computePrecipitation(
      mesh,
      elevation,
      latitude,
      temperature,
      streams("climate"),
    );
    const digest = new Hasher().update(temperature).update(precipitation).digest();
    expect(digest).toBe("5f6340162312ca0e065de9ad2eee9418");
  });
});
