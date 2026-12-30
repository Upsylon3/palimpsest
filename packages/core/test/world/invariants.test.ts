import { describe, expect, it } from "vitest";
import { generateWorld } from "../../src/world/generate";
import { checkGeographyInvariants } from "../../src/world/invariants";
import type { FlatWorld } from "../../src/world/types";
import type { WorldSettingsInput } from "../../src/world/settings";

function summary(world: FlatWorld): string {
  return checkGeographyInvariants(world)
    .map((v) => `${v.code}: ${v.message}`)
    .join("\n");
}

// Default settings are checked over 30 tiny worlds and two standard ones in sweep.test.ts.
describe("checkGeographyInvariants", () => {
  const edges: Omit<WorldSettingsInput, "seed" | "size">[] = [
    { landFraction: 0.16 },
    { landFraction: 0.48 },
    { latitudeCenter: 10, latitudeSpan: 22 },
    { latitudeCenter: 60, latitudeSpan: 34 },
  ];
  it("passes every invariant at the edges of the parameter ranges", () => {
    for (const edge of edges) {
      for (let i = 0; i < 4; i++) {
        const world = generateWorld({ seed: `edge-${i}`, size: "tiny", ...edge });
        expect(summary(world), `seed edge-${i}`).toBe("");
      }
    }
  });

  it("names what is wrong", () => {
    const corruptions: [code: string, corrupt: (g: FlatWorld["geography"]) => void][] = [
      [
        "river-broken",
        (g) => {
          const river = g.hydrology.rivers.find((r) => r.cells.length >= 3)!;
          river.cells[1] = river.cells[0]!;
        },
      ],
      ["land-fraction", (g) => g.elevation.fill(-10)],
      ["nan", (g) => (g.temperature[3] = Number.NaN)],
      ["biome-mismatch", (g) => (g.biome[g.isLand.indexOf(1)] = 0)],
      ["temperature-range", (g) => (g.temperature[g.isLand.indexOf(1)] = 80)],
      [
        "drainage-cycle",
        (g) => {
          const { downhill } = g.hydrology;
          const c = g.isLand.findIndex((land, i) => land === 1 && downhill[i]! >= 0);
          downhill[downhill[c]!] = c;
        },
      ],
    ];
    const sound = generateWorld({ seed: "inv-0", size: "tiny" });
    expect(summary(sound)).toBe("");
    for (const [code, corrupt] of corruptions) {
      const world = structuredClone(sound);
      corrupt(world.geography);
      expect(checkGeographyInvariants(world).map((v) => v.code)).toContain(code);
    }
  });
});
