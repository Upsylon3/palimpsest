import { describe, expect, it } from "vitest";
import { Hasher } from "../../src/hash";
import { createNoise2D } from "../../src/noise/gradient-noise";
import { fbm } from "../../src/noise/fbm";
import { createStreams } from "../../src/rng/streams";
import { accumulate, computeDrainage } from "../../src/hydrology/drainage";
import { elevationFrom, tinyMesh } from "../fixtures/synthetic";

const mesh = tinyMesh();

function noiseTerrain(i: number): Float32Array {
  const noise = createNoise2D(createStreams("drain-" + i)("noise"));
  return elevationFrom(mesh, (x, y) => 500 + 2500 * fbm(noise, x / 400, y / 400, 4));
}

function outletsOf(elevation: Float32Array): Uint8Array {
  const out = new Uint8Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) {
    out[c] = elevation[c]! < 0 || mesh.isMapEdge[c] === 1 ? 1 : 0;
  }
  return out;
}

describe("computeDrainage", () => {
  for (let i = 0; i < 10; i++) {
    it(`routes every cell to an outlet on noise terrain ${i}`, () => {
      const elevation = noiseTerrain(i);
      const isOutlet = outletsOf(elevation);
      const d = computeDrainage(mesh, elevation, isOutlet);
      let nonOutlets = 0;
      for (let c = 0; c < mesh.cellCount; c++) {
        expect(d.filled[c]!).toBeGreaterThanOrEqual(elevation[c]!);
        if (isOutlet[c] === 1) {
          expect(d.downhill[c]).toBe(-1);
          expect(d.filled[c]).toBe(elevation[c]);
          continue;
        }
        nonOutlets++;
        expect(d.filled[c]!).toBeGreaterThan(d.filled[d.downhill[c]!]!);
        let cur = c;
        let steps = 0;
        while (isOutlet[cur] === 0 && steps <= mesh.cellCount) {
          cur = d.downhill[cur]!;
          steps++;
        }
        expect(isOutlet[cur]).toBe(1);
        expect(steps).toBeLessThanOrEqual(mesh.cellCount);
      }
      expect(d.order.length).toBe(nonOutlets);

      const acc = accumulate(mesh, d, new Float64Array(mesh.cellCount).fill(1));
      let total = 0;
      for (let c = 0; c < mesh.cellCount; c++) if (isOutlet[c] === 1) total += acc[c]!;
      expect(total).toBe(nonOutlets);
    });
  }

  it("lists each non-outlet cell once, upstream before downstream", () => {
    const elevation = noiseTerrain(0);
    const isOutlet = outletsOf(elevation);
    const d = computeDrainage(mesh, elevation, isOutlet);
    const position = new Int32Array(mesh.cellCount).fill(-1);
    d.order.forEach((c, k) => {
      expect(isOutlet[c]).toBe(0);
      expect(position[c]).toBe(-1);
      position[c] = k;
    });
    for (let c = 0; c < mesh.cellCount; c++) {
      if (isOutlet[c] === 1) continue;
      expect(position[c]).toBeGreaterThanOrEqual(0);
      const down = d.downhill[c]!;
      if (isOutlet[down] === 0) expect(position[down]!).toBeGreaterThan(position[c]!);
    }
  });

  it("fills a crater up to its lowest rim point", () => {
    const cx = 800;
    const cy = 500;
    const dist = (x: number, y: number) => Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
    const elevation = elevationFrom(mesh, (x, y) => {
      const r = dist(x, y);
      if (r < 300) return 0;
      if (r <= 380) return x < cx && Math.abs(y - cy) < 60 ? 250 : 400;
      return 100;
    });
    const d = computeDrainage(mesh, elevation, Uint8Array.from(mesh.isMapEdge));
    let inner = 0;
    for (let c = 0; c < mesh.cellCount; c++) {
      if (dist(mesh.x[c]!, mesh.y[c]!) < 280) {
        inner++;
        expect(Math.abs(d.filled[c]! - 250)).toBeLessThan(0.5);
      }
    }
    expect(inner).toBeGreaterThan(50);
  });

  it("is deterministic", () => {
    const elevation = noiseTerrain(3);
    const isOutlet = outletsOf(elevation);
    const a = computeDrainage(mesh, elevation, isOutlet);
    const b = computeDrainage(mesh, elevation, isOutlet);
    expect(b.filled).toEqual(a.filled);
    expect(b.downhill).toEqual(a.downhill);
    expect(b.order).toEqual(a.order);
  });

  it("matches the frozen digest", () => {
    const elevation = noiseTerrain(7);
    const d = computeDrainage(mesh, elevation, outletsOf(elevation));
    const digest = new Hasher().update(d.filled).update(d.downhill).update(d.order).digest();
    expect(digest).toBe("577d1c474756583e0cf47e66b27aaf2c");
  });

  it("rejects bad input", () => {
    const elevation = new Float32Array(mesh.cellCount);
    const none = new Uint8Array(mesh.cellCount);
    expect(() => computeDrainage(mesh, elevation, none)).toThrow(RangeError);
    const some = Uint8Array.from(mesh.isMapEdge);
    expect(() => computeDrainage(mesh, new Float32Array(3), some)).toThrow(RangeError);
    expect(() => computeDrainage(mesh, elevation, new Uint8Array(3))).toThrow(RangeError);
  });
});
