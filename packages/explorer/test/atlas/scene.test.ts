import { generateWorld, type FlatWorld } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAtlasScene, type AtlasScene } from "../../src/map/atlas/scene.js";
import { maxTileLevel } from "../../src/map/tiles.js";

let world: FlatWorld;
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
    expect(scene.waters.rivers).toHaveLength(rivers.length);
    for (const r of scene.waters.rivers) {
      expect(r.points.length / 2).toBe(r.widths.length);
      for (const w of r.widths) {
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }
    }
  });

  it("builds every tile level's view with the scene, nested from coarse to fine", () => {
    const m = world.geography.mesh;
    expect(scene.levels).toHaveLength(maxTileLevel({ width: m.width, height: m.height }) + 1);
    for (let z = 1; z < scene.levels.length; z++) {
      const prev = scene.levels[z - 1]!.rivers.length;
      expect(scene.levels[z]!.rivers.length).toBeGreaterThanOrEqual(prev);
    }
    expect(scene.levels[scene.levels.length - 1]!.rivers.length).toBeGreaterThan(0);
    for (const v of scene.levels) {
      expect(v.coasts.length).toBeGreaterThan(0);
      expect(v.coastsCoarse.length).toBeGreaterThan(0);
    }
  });

  it("leaves no coastline or lake shore crossing itself or another", () => {
    for (const lines of [scene.waters.coastlines, scene.waters.lakeShores]) {
      const segs: number[][] = [];
      lines.forEach((l, k) => {
        const n = l.points.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          segs.push([
            l.points[2 * i]!,
            l.points[2 * i + 1]!,
            l.points[2 * j]!,
            l.points[2 * j + 1]!,
            k,
            i,
            n,
          ]);
        }
      });
      let crossings = 0;
      for (let a = 0; a < segs.length; a++) {
        const s = segs[a]!;
        for (let b = a + 1; b < segs.length; b++) {
          const t = segs[b]!;
          if (
            Math.max(s[0]!, s[2]!) < Math.min(t[0]!, t[2]!) ||
            Math.max(t[0]!, t[2]!) < Math.min(s[0]!, s[2]!)
          )
            continue;
          if (
            Math.max(s[1]!, s[3]!) < Math.min(t[1]!, t[3]!) ||
            Math.max(t[1]!, t[3]!) < Math.min(s[1]!, s[3]!)
          )
            continue;
          if (
            s[4] === t[4] &&
            (Math.abs(s[5]! - t[5]!) <= 1 || Math.abs(s[5]! - t[5]!) === s[6]! - 1)
          )
            continue;
          const d1 = (s[2]! - s[0]!) * (t[1]! - s[1]!) - (s[3]! - s[1]!) * (t[0]! - s[0]!);
          const d2 = (s[2]! - s[0]!) * (t[3]! - s[1]!) - (s[3]! - s[1]!) * (t[2]! - s[0]!);
          const d3 = (t[2]! - t[0]!) * (s[1]! - t[1]!) - (t[3]! - t[1]!) * (s[0]! - t[0]!);
          const d4 = (t[2]! - t[0]!) * (s[3]! - t[1]!) - (t[3]! - t[1]!) * (s[2]! - t[0]!);
          if (d1 * d2 < 0 && d3 * d4 < 0) crossings++;
        }
      }
      expect(crossings).toBe(0);
    }
  });

  it("smooths coastlines (closed) and places glyphs", () => {
    expect(scene.waters.coastlines.length).toBeGreaterThan(0);
    for (const c of scene.waters.coastlines) {
      expect(c.closed).toBe(true);
      expect(c.points.length / 2).toBeGreaterThanOrEqual(12);
    }
    expect(scene.glyphs.x.length).toBeGreaterThan(0);
  });

  it("ends every river that reaches the sea on a coastline, and a lake river on a shore", () => {
    const hyd = world.geography.hydrology;
    let seaEnds = 0;
    hyd.rivers.forEach((r, i) => {
      const line = scene.waters.rivers[i]!;
      const x = line.points[line.points.length - 2]!;
      const y = line.points[line.points.length - 1]!;
      if (r.endsIn === "sea") {
        seaEnds++;
        expect(distToPolylines(x, y, scene.waters.coastlines)).toBeLessThan(1e-6);
      } else if (r.endsIn === "lake") {
        expect(distToPolylines(x, y, scene.waters.lakeShores)).toBeLessThan(1e-6);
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
      const line = scene.waters.rivers[i]!;
      const x = line.points[line.points.length - 2]!;
      const y = line.points[line.points.length - 1]!;
      expect(
        distToPolylines(x, y, [{ points: scene.waters.rivers[r.joins]!.points, closed: false }]),
      ).toBeLessThan(1e-6);
    });
    expect(joined).toBeGreaterThan(0);
  });

  it("grows river widths downstream", () => {
    for (const r of scene.waters.rivers) {
      for (let i = 1; i < r.widths.length; i++)
        expect(r.widths[i]!).toBeGreaterThanOrEqual(r.widths[i - 1]! - 1e-6);
    }
  });
});
