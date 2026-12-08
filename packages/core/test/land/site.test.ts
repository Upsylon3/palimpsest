import { describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { computeLand } from "../../src/land/land";
import { computeSiteQuality } from "../../src/land/site";
import { createStreams } from "../../src/rng/streams";
import { landTerrain } from "../fixtures/synthetic";

/** The land cell on the coast with a sea neighbour, and that neighbour. */
function coast(t: ReturnType<typeof landTerrain>): { cell: number; sea: number } {
  const { mesh, g } = t;
  for (let c = 0; c < mesh.cellCount; c++) {
    if (g.isLand[c] !== 1) continue;
    for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
      const nb = mesh.neighborList[i]!;
      if (g.isLand[nb] !== 1) return { cell: c, sea: nb };
    }
  }
  throw new Error("no coast");
}

const quality = (t: ReturnType<typeof landTerrain>) =>
  computeSiteQuality(t.mesh, t.g, computeLand(t.mesh, t.g, createStreams("site")("land")));

describe("computeSiteQuality", () => {
  it("gives a river-mouth cell a higher site quality than an inland Desert cell", () => {
    const { cell, sea } = coast(landTerrain());
    const t = landTerrain({
      discharge: (c) => (c === cell ? 100 : 0),
      downhill: (c) => (c === cell ? sea : -1),
    });
    const q = quality(t);
    expect(q[cell]!).toBeGreaterThan(q[t.mesh.cellAt(1400, 800)]!);
    // Full fertility (0.35), a river (0.2) and its mouth (0.15), plus a sheltered coast.
    expect(q[cell]!).toBeGreaterThanOrEqual(0.7 - 1e-6);
  });

  it("scores an inland Desert cell by its fertility alone", () => {
    const t = landTerrain();
    const q = quality(t);
    const inland = t.mesh.cellAt(1400, 800);
    expect(q[inland]!).toBeCloseTo((0.35 * 0.5) / 40, 6);
  });

  it("adds 0.1 at a confluence", () => {
    const t0 = landTerrain();
    const c = t0.mesh.cellAt(1000, 500);
    const ups = [
      t0.mesh.neighborList[t0.mesh.neighborStart[c]!]!,
      t0.mesh.neighborList[t0.mesh.neighborStart[c]! + 1]!,
    ];
    const flow = (cell: number) => (cell === c ? 60 : ups.includes(cell) ? 30 : 0);
    const joined = quality(
      landTerrain({ discharge: flow, downhill: (x) => (ups.includes(x) ? c : -1) }),
    );
    const single = quality(
      landTerrain({ discharge: flow, downhill: (x) => (x === ups[0] ? c : -1) }),
    );
    expect(joined[c]! - single[c]!).toBeCloseTo(0.1, 6);
  });

  it("takes 0.2 off a Wetland and 0.3 off an Alpine cell, and never goes below 0", () => {
    const wet = landTerrain({ biome: Biome.Wetland });
    const alpine = landTerrain({ biome: Biome.Alpine });
    const c = wet.mesh.cellAt(1000, 500);
    expect(quality(wet)[c]).toBe(0);
    expect(quality(alpine)[c]).toBe(0);
  });

  it("adds 0.05 on a hill 50 to 300 m above its neighbours", () => {
    const flat = landTerrain({ biome: Biome.TemperateForest });
    const c = flat.mesh.cellAt(1000, 500);
    const hillSite = flat.mesh.cellAt(1000, 500);
    const hill = landTerrain({
      biome: Biome.TemperateForest,
      elevation: (x, y) => (x < 320 ? -1000 : flat.mesh.cellAt(x, y) === hillSite ? 250 : 100),
    });
    expect(quality(hill)[c]! - quality(flat)[c]!).toBeCloseTo(0.05, 6);
  });

  it("judges a hill against land neighbours only, so a level coast is no hill", () => {
    const at = (sea: number, raised = -1) => {
      const base = landTerrain({ biome: Biome.TemperateForest });
      return landTerrain({
        biome: Biome.TemperateForest,
        elevation: (x, y) => (x < 320 ? sea : base.mesh.cellAt(x, y) === raised ? 250 : 100),
      });
    };
    const shallow = quality(at(-1));
    const deep = at(-200);
    const q = quality(deep);
    // A coastal cell 300 m above a -200 m seabed is level with the land around it.
    for (let c = 0; c < deep.mesh.cellCount; c++) expect(q[c], `cell ${c}`).toBe(shallow[c]);
    // A coastal cell 150 m above its land neighbours is still a hill.
    const { cell } = coast(deep);
    const hill = quality(at(-200, cell));
    expect(hill[cell]! - q[cell]!).toBeCloseTo(0.05, 6);
  });

  it("scores water cells 0", () => {
    const t = landTerrain();
    expect(quality(t)[t.mesh.cellAt(100, 500)]).toBe(0);
  });
});
