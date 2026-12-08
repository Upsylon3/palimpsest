import { generateWorld, type World } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAtlasScene, type AtlasScene } from "../../src/map/atlas/scene.js";

let world: World;
let scene: AtlasScene;
beforeAll(() => {
  world = generateWorld({ seed: "palimpsest", size: "tiny" });
  scene = buildAtlasScene(world);
});

function distToPolylines(
  x: number,
  y: number,
  lines: Array<{ points: Float64Array; closed: boolean }>,
): number {
  let best = Infinity;
  for (const l of lines) {
    const p = l.points;
    const n = p.length / 2;
    const segs = l.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const ax = p[2 * i]!;
      const ay = p[2 * i + 1]!;
      const dx = p[2 * j]! - ax;
      const dy = p[2 * j + 1]! - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
  }
  return best;
}

describe("buildAtlasScene", () => {
  it("has one river line per hydrology river, with one width per vertex in 0..1", () => {
    const rivers = world.geography.hydrology.rivers;
    expect(rivers.length).toBeGreaterThan(0);
    expect(scene.rivers).toHaveLength(rivers.length);
    for (const r of scene.rivers) {
      expect(r.points.length / 2).toBe(r.widths.length);
      for (const w of r.widths) {
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }
    }
  });

  it("smooths coastlines (closed) and keeps glyphs empty until the next task", () => {
    expect(scene.coastlines.length).toBeGreaterThan(0);
    for (const c of scene.coastlines) {
      expect(c.closed).toBe(true);
      expect(c.points.length / 2).toBeGreaterThanOrEqual(12);
    }
    expect(scene.glyphs).toEqual([]);
  });

  it("ends every river that reaches the sea on a coastline, and a lake river on a shore", () => {
    const hyd = world.geography.hydrology;
    let seaEnds = 0;
    hyd.rivers.forEach((r, i) => {
      const line = scene.rivers[i]!;
      const x = line.points[line.points.length - 2]!;
      const y = line.points[line.points.length - 1]!;
      if (r.endsIn === "sea") {
        seaEnds++;
        expect(distToPolylines(x, y, scene.coastlines)).toBeLessThan(1e-6);
      } else if (r.endsIn === "lake") {
        expect(distToPolylines(x, y, scene.lakeShores)).toBeLessThan(1e-6);
      }
    });
    expect(seaEnds).toBeGreaterThan(0);
  });

  it("ends every tributary on the river it joins", () => {
    const hyd = world.geography.hydrology;
    let joined = 0;
    hyd.rivers.forEach((r, i) => {
      if (r.endsIn !== "river") return;
      joined++;
      const line = scene.rivers[i]!;
      const x = line.points[line.points.length - 2]!;
      const y = line.points[line.points.length - 1]!;
      expect(
        distToPolylines(x, y, [{ points: scene.rivers[r.joins]!.points, closed: false }]),
      ).toBeLessThan(1e-6);
    });
    expect(joined).toBeGreaterThan(0);
  });

  it("grows river widths downstream", () => {
    for (const r of scene.rivers) {
      for (let i = 1; i < r.widths.length; i++)
        expect(r.widths[i]!).toBeGreaterThanOrEqual(r.widths[i - 1]! - 1e-6);
    }
  });
});
