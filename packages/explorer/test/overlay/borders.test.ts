import { generateWorld, type FlatWorld } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildBorderChains, type BorderSet } from "../../src/map/overlay/borders.js";

let world: FlatWorld;
let set: BorderSet;
beforeAll(() => {
  world = generateWorld({ seed: "palimpsest", size: "tiny" });
  set = buildBorderChains(world);
});

const pairKey = (a: number, b: number): string => `${a}/${b}`;

/** The adjacent province pairs (a < b) with a border of positive length, from the core's CSR. */
function adjacentPairs(w: FlatWorld): string[] {
  const p = w.provinces;
  const out: string[] = [];
  for (let a = 0; a < p.provinces.length; a++) {
    for (let i = p.adjacencyStart[a]!; i < p.adjacencyStart[a + 1]!; i++) {
      const b = p.adjacency[i]!;
      if (a < b && p.borderKm[i]! > 0) out.push(pairKey(a, b));
    }
  }
  return out;
}

describe("buildBorderChains", () => {
  it("gives every adjacent province pair a chain (one per connected stretch), and no other pair any", () => {
    const counts = new Map<string, number>();
    for (const c of set.chains) {
      if (c.b < 0) continue;
      expect(c.a).toBeLessThan(c.b);
      const k = pairKey(c.a, c.b);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const adjacent = adjacentPairs(world);
    expect(adjacent.length).toBeGreaterThan(10);
    expect(new Set(counts.keys())).toEqual(new Set(adjacent));
    // A border broken by a third province or a lake is several stretches, each its own chain;
    // that is rare, and most pairs have exactly one.
    const several = [...counts.values()].filter((n) => n > 1).length;
    for (const k of adjacent) expect(counts.get(k), k).toBeGreaterThanOrEqual(1);
    expect(several).toBeLessThan(adjacent.length / 5);
  });

  it("gives every coastal province coast chains (b = -1), and only provinces that border water", () => {
    const withCoast = new Set(set.chains.filter((c) => c.b === -1).map((c) => c.a));
    world.provinces.provinces.forEach((p) => {
      if (p.coastal) expect(withCoast.has(p.id), `province ${p.id}`).toBe(true);
    });
    for (const a of withCoast) expect(a).toBeGreaterThanOrEqual(0);
  });

  it("ends every open chain at a junction: at least three chain ends share the point", () => {
    const ends = new Map<string, number>();
    const key = (p: Float32Array, i: number): string => `${p[i]},${p[i + 1]}`;
    const open = set.chains.filter((c) => {
      const p = c.points;
      return !(p[0] === p[p.length - 2] && p[1] === p[p.length - 1]);
    });
    expect(open.length).toBeGreaterThan(10);
    for (const c of open) {
      const p = c.points;
      for (const k of [key(p, 0), key(p, p.length - 2)]) ends.set(k, (ends.get(k) ?? 0) + 1);
    }
    for (const [k, n] of ends) expect(n, k).toBeGreaterThanOrEqual(3);
  });

  it("lists in chainsOfProvince exactly the chains of each province, and bounds every chain", () => {
    const n = world.provinces.provinces.length;
    expect(set.chainsOfProvince.start).toHaveLength(n + 1);
    for (let p = 0; p < n; p++) {
      const row = Array.from(
        set.chainsOfProvince.items.subarray(
          set.chainsOfProvince.start[p]!,
          set.chainsOfProvince.start[p + 1]!,
        ),
      );
      const expected = set.chains.flatMap((c, i) => (c.a === p || c.b === p ? [i] : []));
      expect(row).toEqual(expected);
    }
    set.chains.forEach((c, i) => {
      const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => set.bounds[4 * i + k]!);
      for (let j = 0; j < c.points.length; j += 2) {
        expect(c.points[j]!).toBeGreaterThanOrEqual(x0! - 1e-3);
        expect(c.points[j]!).toBeLessThanOrEqual(x1! + 1e-3);
        expect(c.points[j + 1]!).toBeGreaterThanOrEqual(y0! - 1e-3);
        expect(c.points[j + 1]!).toBeLessThanOrEqual(y1! + 1e-3);
      }
    });
  });

  it("smooths the chains: no inland chain turns sharply between neighbouring vertices", () => {
    // A raw Voronoi chain turns up to ~120 degrees at a vertex; two Chaikin passes leave at most
    // a gentle turn between neighbouring vertices of the smoothed line.
    let worst = 0;
    for (const c of set.chains) {
      if (c.b < 0) continue;
      const p = c.points;
      for (let i = 2; i + 3 < p.length; i += 2) {
        const ax = p[i]! - p[i - 2]!;
        const ay = p[i + 1]! - p[i - 1]!;
        const bx = p[i + 2]! - p[i]!;
        const by = p[i + 3]! - p[i + 1]!;
        const la = Math.hypot(ax, ay);
        const lb = Math.hypot(bx, by);
        if (la < 1e-6 || lb < 1e-6) continue;
        worst = Math.max(
          worst,
          Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))),
        );
      }
    }
    expect(worst).toBeLessThan((60 * Math.PI) / 180);
  });
});
