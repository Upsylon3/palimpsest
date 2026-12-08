import { describe, expect, it } from "vitest";
import { generateWorld } from "../../src/world/generate";
import { checkGeographyInvariants } from "../../src/world/invariants";
import type { World } from "../../src/world/types";
import type { WorldSettingsInput } from "../../src/world/settings";

function summary(world: World): string {
  return checkGeographyInvariants(world)
    .map((v) => `${v.code}: ${v.message}`)
    .join("\n");
}

describe("checkGeographyInvariants", () => {
  it("passes every invariant for 30 tiny seeds", () => {
    for (let i = 0; i < 30; i++) {
      const world = generateWorld({ seed: `inv-${i}`, size: "tiny" });
      expect(summary(world), `seed inv-${i}`).toBe("");
    }
  });

  // The size users actually get. det-0 has endorheic lakes and dry basins, det-2 has both too.
  it.each(["det-0", "det-2"])("passes every invariant for the standard seed %s", (seed) => {
    const world = generateWorld({ seed, size: "standard" });
    expect(summary(world), `seed ${seed}`).toBe("");
  });

  const edges: Partial<WorldSettingsInput>[] = [
    { landFraction: 0.28 },
    { landFraction: 0.45 },
    { latitudeCenter: 35, latitudeSpan: 22 },
    { latitudeCenter: 55, latitudeSpan: 34 },
  ];
  it.each(edges)("passes every invariant at the edges of the parameter ranges %o", (edge) => {
    for (let i = 0; i < 4; i++) {
      const world = generateWorld({ seed: `edge-${i}`, size: "tiny", ...edge });
      expect(summary(world), `seed edge-${i}`).toBe("");
    }
  });

  function withRiver(): World {
    for (let i = 0; i < 30; i++) {
      const world = generateWorld({ seed: `inv-${i}`, size: "tiny" });
      if (world.geography.hydrology.rivers.some((r) => r.cells.length >= 3)) return world;
    }
    throw new Error("no tiny seed has a river of three cells");
  }

  it("reports a violation when a river is broken", () => {
    const world = withRiver();
    const river = world.geography.hydrology.rivers.find((r) => r.cells.length >= 3)!;
    river.cells[1] = river.cells[0]!;
    expect(checkGeographyInvariants(world).map((v) => v.code)).toContain("river-broken");
  });

  it("reports a violation when the land fraction is off", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    world.geography.elevation.fill(-10);
    expect(checkGeographyInvariants(world).map((v) => v.code)).toContain("land-fraction");
  });

  it("reports a non-finite value", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    world.geography.temperature[3] = Number.NaN;
    expect(checkGeographyInvariants(world).map((v) => v.code)).toContain("nan");
  });

  it("reports a wrong biome and an out-of-range temperature", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    const land = world.geography.isLand.indexOf(1);
    world.geography.biome[land] = 0;
    world.geography.temperature[land] = 80;
    const codes = checkGeographyInvariants(world).map((v) => v.code);
    expect(codes).toContain("biome-mismatch");
    expect(codes).toContain("temperature-range");
  });

  it("reports a drainage cycle", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    const { downhill } = world.geography.hydrology;
    const c = world.geography.isLand.indexOf(1);
    const d = downhill[c]!;
    if (d >= 0) downhill[d] = c;
    expect(checkGeographyInvariants(world).map((v) => v.code)).toContain("drainage-cycle");
  });
});
