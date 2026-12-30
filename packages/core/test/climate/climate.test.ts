import { describe, expect, it } from "vitest";
import { createFlatMesh } from "../../src/geometry/flat-mesh";
import type { FlatMesh } from "../../src/geometry/mesh";
import { createRoundMesh } from "../../src/geometry/round-mesh";
import { prevailingWind } from "../../src/climate/air";
import { cellLatitudes } from "../../src/climate/latitude";
import { computeTemperature } from "../../src/climate/temperature";
import { computePrecipitation } from "../../src/climate/precipitation";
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
  mesh: FlatMesh;
  elevation: Float32Array;
  latitude: Float64Array;
  temperature: Float32Array;
  precipitation: Float32Array;
}

function climateOf(mesh: FlatMesh, elevation: Float32Array): Climate {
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
function seaAndLand(mesh: FlatMesh, ridge: boolean): Float32Array {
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

describe("latitude and temperature", () => {
  it("run from center + span/2 in the north to center - span/2 in the south, and by the pinned formula", () => {
    const mesh = tinyMesh();
    const elevation = elevationFrom(mesh, (x, y) => (x < 400 ? -500 : y * 3));
    const latitude = cellLatitudes(mesh, SETTINGS);
    const t = computeTemperature(mesh, elevation, latitude);
    for (let i = 0; i < mesh.cellCount; i++) {
      const lat = 45 + 10 - (mesh.y[i]! / mesh.height) * 20;
      expect(latitude[i]).toBeCloseTo(lat, 12);
      // The sea counts as sea level, however deep.
      const e = Math.max(0, elevation[i]!);
      expect(t[i]).toBeCloseTo(28 - 0.006 * lat * lat - (6.5 * e) / 1000, 4);
    }
  });
});

describe("prevailingWind", () => {
  it("blows westerlies at 45° and easterlies at 15° and 65°, mirrored in the south", () => {
    const n = Math.sqrt(1 + 0.09);
    expect(prevailingWind(45)).toEqual({ x: 1 / n, y: -0.3 / n });
    expect(prevailingWind(15)).toEqual({ x: -1 / n, y: 0.3 / n });
    expect(prevailingWind(65)).toEqual({ x: -1 / n, y: 0.3 / n });
    expect(prevailingWind(-45)).toEqual({ x: 1 / n, y: 0.3 / n });
    expect(prevailingWind(-15)).toEqual({ x: -1 / n, y: -0.3 / n });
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
});

describe("precipitation", () => {
  it("wets a windward coast, dries slowly inland and casts a rain shadow", () => {
    const mesh = tinyMesh();
    const flat = climateOf(mesh, seaAndLand(mesh, false));
    const coast = bandMean(flat, 320, 420);
    expect(coast).toBeGreaterThan(700);
    expect(coast).toBeLessThan(1400);
    // 1000 km inland, on flat land.
    expect(bandMean(flat, 1320, 1420) / coast).toBeGreaterThanOrEqual(0.6);
    expect(bandMean(flat, 1320, 1420)).toBeLessThan(coast);
    const ridge = climateOf(mesh, seaAndLand(mesh, true));
    expect(bandMean(ridge, 650, 750)).toBeGreaterThan(1.5 * bandMean(ridge, 850, 950));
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

  it("does not depend on how wide the cells of a planet are either", () => {
    // One land from pole to pole, a third of the way round, and its mean rain every 20 degrees.
    const [wide, narrow] = [70, 20].map((spacing) => {
      const mesh = createRoundMesh({ radius: 2000, spacing }, createStreams("m")("mesh"));
      const elevation = Float32Array.from(mesh.spaceX, (x, c) =>
        x > 0.5 * Math.hypot(x, mesh.spaceY[c]!) ? 100 : -3000,
      );
      const latitude = cellLatitudes(mesh, SETTINGS);
      const temperature = computeTemperature(mesh, elevation, latitude);
      const rng = createStreams("climate")("climate");
      const p = computePrecipitation(mesh, elevation, latitude, temperature, rng);
      const bands = Array.from({ length: 7 }, () => ({ mm: 0, km2: 0 }));
      for (let c = 0; c < mesh.cellCount; c++) {
        if (elevation[c]! < 0 || Math.abs(latitude[c]!) >= 70) continue;
        const band = bands[Math.floor((latitude[c]! + 70) / 20)]!;
        band.mm += p[c]! * mesh.area[c]!;
        band.km2 += mesh.area[c]!;
      }
      return bands.map((b) => b.mm / b.km2);
    });
    const ratios = wide!.map((mm, i) => mm / narrow![i]!);
    for (const ratio of ratios) expect(Math.abs(ratio - 1), ratios.join(" ")).toBeLessThan(0.1);
  });
});

// The geography is frozen (world/geography-digest.test.ts), so this can only move when it is
// changed on purpose: it runs in the slow suite (HISTORY_SLOW=1).
describe.skipIf(process.env.HISTORY_SLOW !== "1")("the climate of standard worlds", () => {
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
    expect(mean(means)).toBeGreaterThanOrEqual(600);
    expect(mean(means)).toBeLessThanOrEqual(1250);
    expect(mean(dry)).toBeLessThanOrEqual(0.01);
  });
});
