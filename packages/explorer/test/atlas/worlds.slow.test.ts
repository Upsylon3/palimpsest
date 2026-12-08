import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { buildAtlasScene, type Polyline } from "../../src/map/atlas/scene.js";

/**
 * Slow check on whole worlds, skipped unless ATLAS_SLOW=1:
 *   ATLAS_SLOW=1 npx vitest run --project explorer packages/explorer/test/atlas/worlds.slow.test.ts
 * Every river ends on the final coast, on a lake shore or on the river it joins, and no coast or
 * lake loop crosses itself or another.
 */
const slow = process.env["ATLAS_SLOW"] === "1";

function distToLines(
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
      if (Math.abs(ax - x) > best + 60 && Math.abs(p[2 * j]! - x) > best + 60) continue;
      const dx = p[2 * j]! - ax;
      const dy = p[2 * j + 1]! - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
  }
  return best;
}

/** An independent crossing counter: segments of every loop in a 10 km grid, tested pairwise per cell. */
function crossings(loops: Polyline[]): number {
  const segs: number[][] = [];
  loops.forEach((l, k) => {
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
  const cell = 10;
  const grid = new Map<number, number[]>();
  segs.forEach((s, id) => {
    for (
      let gx = Math.floor(Math.min(s[0]!, s[2]!) / cell);
      gx <= Math.floor(Math.max(s[0]!, s[2]!) / cell);
      gx++
    )
      for (
        let gy = Math.floor(Math.min(s[1]!, s[3]!) / cell);
        gy <= Math.floor(Math.max(s[1]!, s[3]!) / cell);
        gy++
      ) {
        const key = gx * 100003 + gy;
        const list = grid.get(key);
        if (list) list.push(id);
        else grid.set(key, [id]);
      }
  });
  const seen = new Set<number>();
  let count = 0;
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const ia = list[a]!;
        const ib = list[b]!;
        const key = ia * 4000037 + ib;
        if (seen.has(key)) continue;
        seen.add(key);
        const s = segs[ia]!;
        const t = segs[ib]!;
        if (s[4] === t[4]) {
          const gap = Math.abs(s[5]! - t[5]!);
          if (gap <= 1 || gap === s[6]! - 1) continue;
        }
        const d1 = (s[2]! - s[0]!) * (t[1]! - s[1]!) - (s[3]! - s[1]!) * (t[0]! - s[0]!);
        const d2 = (s[2]! - s[0]!) * (t[3]! - s[1]!) - (s[3]! - s[1]!) * (t[2]! - s[0]!);
        const d3 = (t[2]! - t[0]!) * (s[1]! - t[1]!) - (t[3]! - t[1]!) * (s[0]! - t[0]!);
        const d4 = (t[2]! - t[0]!) * (s[3]! - t[1]!) - (t[3]! - t[1]!) * (s[2]! - t[0]!);
        if (d1 * d2 < 0 && d3 * d4 < 0) count++;
      }
    }
  }
  return count;
}

const worlds = [
  ["palimpsest", "standard"],
  ["a", "standard"],
  ["e", "standard"],
  ["a", "deep"],
] as const;

describe.skipIf(!slow)("whole worlds (slow)", () => {
  for (const [seed, size] of worlds) {
    it(
      `${size} "${seed}": rivers end on shore, coast and lake loops never cross`,
      { timeout: 300_000 },
      () => {
        const world = generateWorld({ seed, size });
        const scene = buildAtlasScene(world);
        const hyd = world.geography.hydrology;
        const bad: string[] = [];
        hyd.rivers.forEach((r, i) => {
          const line = scene.rivers[i]!;
          const x = line.points[line.points.length - 2]!;
          const y = line.points[line.points.length - 1]!;
          let d = 0;
          if (r.endsIn === "sea") d = distToLines(x, y, scene.coastlines);
          else if (r.endsIn === "lake") d = distToLines(x, y, scene.lakeShores);
          else if (r.endsIn === "river")
            d = distToLines(x, y, [{ points: scene.rivers[r.joins]!.points, closed: false }]);
          if (d >= 1e-6)
            bad.push(`river ${i} (${r.endsIn}) ends ${d.toExponential(2)} km from its target`);
        });
        expect(bad.slice(0, 10)).toEqual([]);
        expect(crossings([...scene.coastlines, ...scene.lakeShores])).toBe(0);
      },
    );
  }
});
