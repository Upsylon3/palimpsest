import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { drawContinentCount } from "../../src/terrain/plates";

/** The number of continents the seed draws, as assignPlates does it. */
function continentsOf(seed: string): number {
  return drawContinentCount(createStreams(seed)("plates").fork("continents"));
}

describe("plates", () => {
  it("draws 1 to 4 continents with weights 0.10, 0.35, 0.35 and 0.20", () => {
    const counts = [0, 0, 0, 0];
    const seeds = 1000;
    for (let i = 0; i < seeds; i++) counts[continentsOf(`s${i}`) - 1]!++;
    const freq = counts.map((n) => n / seeds);
    console.info(
      `continent counts over ${seeds} seeds: ${freq.map((f) => f.toFixed(3)).join(" ")}`,
    );
    [0.1, 0.35, 0.35, 0.2].forEach((weight, i) => {
      expect(Math.abs(freq[i]! - weight)).toBeLessThanOrEqual(0.03);
    });
  });

  it("draws the same number of continents for the same seed", () => {
    expect(continentsOf("palimpsest")).toBe(continentsOf("palimpsest"));
  });
});
