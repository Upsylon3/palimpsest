import { generateWorld, stateAt } from "@palimpsest/core";
import { expect, it } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { groupLoops, type WashLoop } from "../../src/map/overlay/wash.js";
import { ownerOf } from "../../src/state/year-state.js";

const world = generateWorld({ seed: "h", size: "tiny" });
const atlas = buildAtlasScene(world);
const { chains } = buildOverlayScene(world, atlas);

/** How often the outlines run round a point: what the nonzero fill goes by. */
function winding(loops: readonly WashLoop[], x: number, y: number): number {
  let turns = 0;
  for (const { points: p } of loops) {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const [x0, y0, x1, y1] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
      if (y0 <= y === y1 <= y || x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) <= x) continue;
      turns += y1 > y0 ? 1 : -1;
    }
  }
  return turns;
}

it("washes the land of each realm and no other land, in any year", () => {
  const { mesh } = world.geography;
  for (const share of [0.6, 1]) {
    const state = stateAt(world.society.history, share * world.settings.historyYears);
    const washes = groupLoops(chains, (p) => ownerOf(state, p));
    expect(washes.size).toBeGreaterThan(1);
    let right = 0;
    let wrong = 0;
    world.provinces.provinceOf.forEach((province, cell) => {
      const owner = province < 0 ? -1 : ownerOf(state, province);
      for (const [realm, loops] of washes) {
        const washed = winding(loops, mesh.x[cell]!, mesh.y[cell]!) !== 0;
        if (washed !== (realm === owner)) wrong++;
        else if (washed) right++;
      }
    });
    expect(right).toBeGreaterThan(30);
    // A smoothed border may cut the middle of a small cell off.
    expect(wrong / right).toBeLessThan(0.01);
  }
});

it("ends at the coast exactly where the atlas draws it", () => {
  const drawn = new Set(
    [...atlas.waters.coastlines, ...atlas.waters.lakeShores].flatMap(({ points }) =>
      Array.from({ length: points.length / 2 }, (_, i) =>
        [points[2 * i]!, points[2 * i + 1]!].map(Math.fround).join(),
      ),
    ),
  );
  const coasts = chains.filter((c) => c.b < 0);
  expect(coasts.length).toBeGreaterThan(10);
  for (const { points } of coasts) {
    for (let i = 0; i < points.length; i += 2) {
      expect(drawn.has(`${points[i]},${points[i + 1]}`)).toBe(true);
    }
  }
});
