import { applyEffects, generateWorld, stateAt, type World } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { landmarksFor, TINTS } from "../../src/map/overlay/render-overlay.js";
import { placeOf } from "../../src/ui/pages/place-of.js";

/**
 * Realm pairs that were ever neighbours while both lived: a full scan of the province borders at
 * every snapshot, and after every event that changes an owner. Written separately from the
 * scene's own incremental scan so the two can disagree.
 */
function neighbourRealms(world: World): Set<string> {
  const h = world.society.history;
  const p = world.provinces;
  const found = new Set<string>();
  const scan = (owner: Int32Array, alive: Uint8Array): void => {
    for (let a = 0; a < p.provinces.length; a++) {
      for (let i = p.adjacencyStart[a]!; i < p.adjacencyStart[a + 1]!; i++) {
        const b = p.adjacency[i]!;
        const ra = owner[a]!;
        const rb = owner[b]!;
        if (ra < 0 || rb < 0 || ra === rb || alive[ra] !== 1 || alive[rb] !== 1) continue;
        found.add(`${Math.min(ra, rb)}/${Math.max(ra, rb)}`);
      }
    }
  };
  for (const s of h.snapshots) scan(s.provinceOwner, s.realmAlive);
  const state = stateAt(h, 0);
  for (const e of h.events) {
    if (e.year <= 0) continue;
    applyEffects(state, e.effects);
    if (e.effects.some((x) => x.kind === "owner")) scan(state.provinceOwner, state.realmAlive);
  }
  return found;
}

function expectDistinctTints(world: World, scene: OverlayScene): void {
  const realms = world.society.history.realms.length;
  expect(scene.realmTint).toHaveLength(realms);
  for (const t of scene.realmTint) expect(t).toBeLessThan(TINTS.length);
  const pairs = neighbourRealms(world);
  for (const k of pairs) {
    const [a, b] = k.split("/").map(Number) as [number, number];
    expect(scene.realmTint[a], `realms ${a} and ${b} touch while both live`).not.toBe(
      scene.realmTint[b],
    );
  }
  expect(scene.tintConflicts).toBe(0);
}

describe("the 8 tints", () => {
  it("are eight authored colour strings", () => {
    expect(TINTS).toHaveLength(8);
    expect(new Set(TINTS).size).toBe(8);
  });
});

describe("buildOverlayScene on the tiny fixture", () => {
  let world: World;
  let scene: OverlayScene;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    scene = buildOverlayScene(world);
  });

  it("puts every settlement at its site cell, in km", () => {
    const mesh = world.geography.mesh;
    const settlements = world.society.history.settlements;
    expect(scene.settlementXY).toHaveLength(2 * settlements.length);
    settlements.forEach((s, i) => {
      expect(scene.settlementXY[2 * i]!).toBeCloseTo(mesh.x[s.cell]!, 2);
      expect(scene.settlementXY[2 * i + 1]!).toBeCloseTo(mesh.y[s.cell]!, 2);
    });
  });

  it("stands a harbour on the shore the map draws, with all that is there", () => {
    const { mesh, isLand, elevation } = world.geography;
    const { history } = world.society;
    const atlas = buildAtlasScene(world);
    const shown = buildOverlayScene(world, atlas);
    const { settlementXY } = shown;
    const present = stateAt(history, history.years);
    // So close that a landmark beside its town is a tenth of a km from it.
    const marks = landmarksFor(shown, world, present, 3, 100);
    let built = 0;
    const harbours = world.society.history.settlements.filter(({ cell }) =>
      mesh.neighborList
        .subarray(mesh.neighborStart[cell], mesh.neighborStart[cell + 1])
        .some((n) => isLand[n] !== 1 && elevation[n]! < 0),
    );
    expect(harbours.length).toBeGreaterThan(3);
    for (const { id } of harbours) {
      const [x, y] = [settlementXY[2 * id]!, settlementXY[2 * id + 1]!];
      const nearest = Math.min(
        ...[...atlas.coastlines, ...atlas.lakeShores].flatMap(({ points }) =>
          Array.from({ length: points.length / 2 }, (_, i) =>
            Math.hypot(points[2 * i]! - x, points[2 * i + 1]! - y),
          ),
        ),
      );
      expect(nearest).toBeLessThan(1);
      expect(placeOf(world, shown, { kind: "settlement", id }, present)).toEqual({ x, y });
      for (const mark of marks) {
        if (history.landmarks[mark.id]!.settlement !== id) continue;
        built++;
        expect(Math.hypot(mark.x - x, mark.y - y)).toBeLessThan(0.2);
      }
    }
    expect(built).toBeGreaterThan(0);
  });

  it("tints realms that touch while both live differently", () => {
    expect(world.society.history.realms.length).toBeGreaterThan(2);
    expect(neighbourRealms(world).size).toBeGreaterThan(0);
    expectDistinctTints(world, scene);
  });
});

describe("buildOverlayScene on standard worlds", () => {
  for (const seed of ["palimpsest", "a"]) {
    it(`tints realms that touch while both live differently (seed ${seed})`, () => {
      const world = generateWorld({ seed, size: "standard" });
      const scene = buildOverlayScene(world);
      expect(neighbourRealms(world).size).toBeGreaterThan(5);
      expectDistinctTints(world, scene);
    }, 120_000);
  }
});
