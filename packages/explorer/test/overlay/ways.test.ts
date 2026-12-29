import { generateWorld, type FlatWorld } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { Ways, type Stretch } from "../../src/map/overlay/ways.js";

describe("the ways of roads", () => {
  let world: FlatWorld;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
  });

  /** The road between the two sides of a bay, three cells wide and `depth` cells deep. */
  const acrossBay = (depth: number): { way: readonly Stretch[]; isBay(c: number): boolean } => {
    const { mesh } = world.geography;
    const cells = Array.from(mesh.x, (_, c) => c);
    const size = Math.sqrt((mesh.width * mesh.height) / cells.length);
    const middle = mesh.width / 2;
    const isBay = (c: number): boolean =>
      Math.abs(mesh.x[c]! - middle) < 1.5 * size && mesh.y[c]! < depth * size;
    const land = {
      geography: { ...world.geography, isLand: Uint8Array.from(cells, (c) => (isBay(c) ? 0 : 1)) },
      provinces: {
        ...world.provinces,
        provinceOf: Int32Array.from(cells, (c) => (isBay(c) ? -1 : 0)),
      },
    };
    const spots = Float32Array.from(cells.flatMap((c) => [mesh.x[c]!, mesh.y[c]!]));
    const nearest = (x: number): number => {
      const far = (c: number): number => Math.hypot(mesh.x[c]! - x, mesh.y[c]! - 1.5 * size);
      return cells.reduce((best, c) => (far(c) < far(best) ? c : best));
    };
    const ways = new Ways(land, spots);
    return { way: ways.byRoad(nearest(middle - 4 * size), nearest(middle + 4 * size)), isBay };
  };

  it("go round a shallow bay, and cross a deep one by ship", () => {
    expect(acrossBay(0).way.map((s) => [s.isShip, s.line.length / 2])).toEqual([[false, 2]]);
    const round = acrossBay(3).way;
    expect(round.map((s) => s.isShip)).toEqual([false]);
    expect(round[0]!.line.length / 2).toBeGreaterThan(2);
    const across = acrossBay(10).way;
    expect(across.map((s) => s.isShip)).toEqual([false, true, false]);
    // Road and ship meet at the quay.
    for (const [a, b] of [across.slice(0, 2), across.slice(1)] as [Stretch, Stretch][])
      expect(a.line.slice(-2)).toEqual(b.line.slice(0, 2));
  });

  it("run unbroken from market to market, on land but for the crossings", () => {
    const overlay = buildOverlayScene(world);
    const { settlements, routes } = world.society.history;
    expect(routes.some((r) => r.mode !== "sea")).toBe(true);
    for (const r of routes) {
      const { roads, ships } = overlay.routes.lines[r.id]!;
      if (r.mode === "sea") continue;
      const ends = [r.from, r.to].map((id) => settlements[id]!.cell);
      const pieces = [...roads, ...ships];
      // Each end of a piece is an end of the route, or the end of one other piece.
      const count = new Map<string, number>();
      const add = (x: number, y: number): void => {
        const key = `${x.toFixed(2)} ${y.toFixed(2)}`;
        count.set(key, (count.get(key) ?? 0) + 1);
      };
      for (const p of pieces) {
        add(p[0]!, p[1]!);
        add(p.at(-2)!, p.at(-1)!);
      }
      for (const cell of ends) add(overlay.spotXY[2 * cell]!, overlay.spotXY[2 * cell + 1]!);
      expect([...count.values()].every((n) => n === 2)).toBe(true);
    }
  });
});
