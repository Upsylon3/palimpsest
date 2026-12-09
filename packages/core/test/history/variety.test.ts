import { beforeAll, describe, expect, it } from "vitest";
import { foldName } from "../../src/language/names";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

/** Standard deviation over the mean of a count across worlds (population standard deviation). */
function cv(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean === 0) return 0;
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / values.length;
  return Math.sqrt(variance) / mean;
}

describe("history variety across 20 tiny worlds", () => {
  let worlds: World[];
  beforeAll(() => {
    worlds = Array.from({ length: 20 }, (_, i) =>
      generateWorld({ seed: `variety-${i}`, size: "tiny" }),
    );
  }, 120_000);

  it.each([
    ["realms", (w: World) => w.society.history.realms.length],
    ["wars", (w: World) => w.society.history.wars.length],
    ["peoples", (w: World) => w.society.peoples.length],
  ] as const)("varies the %s count (coefficient of variation >= 0.2)", (name, count) => {
    const counts = worlds.map(count);
    console.log(`${name}: ${counts.join(" ")}, cv ${cv(counts).toFixed(3)}`);
    // The peoples count sits exactly on 0.2 (ten worlds of 2, ten of 3), so allow rounding error.
    expect(cv(counts)).toBeGreaterThanOrEqual(0.2 - 1e-9);
  });

  it("repeats at most 2 % of the settlement names in more than one world", () => {
    const worldsWith = new Map<string, Set<number>>();
    let total = 0;
    worlds.forEach((w, i) => {
      for (const s of w.society.history.settlements) {
        const key = foldName(w.society.names[s.nameId]!.text);
        let set = worldsWith.get(key);
        if (set === undefined) worldsWith.set(key, (set = new Set()));
        set.add(i);
        total++;
      }
    });
    // A settlement counts as repeated when its name is borne by a settlement of another world too.
    let repeated = 0;
    for (const w of worlds) {
      for (const s of w.society.history.settlements) {
        if (worldsWith.get(foldName(w.society.names[s.nameId]!.text))!.size > 1) repeated++;
      }
    }
    console.log(`settlement names: ${total}, in more than one world: ${repeated}`);
    expect(repeated / total).toBeLessThanOrEqual(0.02);
  });
});
