import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { foldName } from "../../src/language/names";
import { geographyDigest, worldDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";
import { resolveSettings } from "../../src/world/settings";
import { checkGeographyInvariants } from "../../src/world/invariants";
import type { FlatWorld } from "../../src/world/types";
import { findStories } from "../../src/stories/find";
import { nameStats } from "../history/name-stats";
import { checkProvinces } from "../provinces/structure";
import { storyProblems } from "../stories/check";
import { readSentences } from "../text/check";

// Every check that needs many worlds, on worlds built once: building one takes twenty times as
// long as checking it.

/** Fails with the seed and every rule of the geography, the history and the provinces it breaks. */
function checkWorld(world: FlatWorld): void {
  const broken = [...checkGeographyInvariants(world), ...checkHistoryInvariants(world)];
  const seed = `seed ${world.settings.seed}`;
  expect(broken.map((v) => `${v.code}: ${v.message}`).join("\n"), seed).toBe("");
  checkProvinces(world);
}

/** Standard deviation over the mean of a count across worlds. */
function spread(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return mean === 0 ? 0 : Math.sqrt(variance) / mean;
}

describe("30 tiny worlds", () => {
  let worlds: FlatWorld[];
  beforeAll(() => {
    worlds = Array.from({ length: 30 }, (_, i) =>
      generateWorld({ seed: `inv-${i}`, size: "tiny" }),
    );
  }, 120_000);

  it("keep every rule of the geography, the history and the provinces", () => {
    for (const world of worlds) checkWorld(world);
  });

  it("tell stories that hold in the record", () => {
    for (const world of worlds) expect(storyProblems(world), world.settings.seed).toEqual([]);
  });

  it("add to a sentence only what the log holds by then, and never name more than three places", () => {
    for (const world of worlds)
      expect(readSentences(world).problems, world.settings.seed).toEqual([]);
  });

  it("are all different: in digest, in shape and in history", () => {
    expect(new Set(worlds.map(worldDigest)).size).toBe(30);
    expect(new Set(worlds.map((w) => w.geography.landmasses.length)).size).toBeGreaterThan(2);
    const land = worlds.map((w) => w.settings.landFraction);
    expect(Math.max(...land) - Math.min(...land)).toBeGreaterThanOrEqual(0.1);
    for (const [what, count] of [
      ["realms", (w: FlatWorld) => w.society.history.realms.length],
      ["wars", (w: FlatWorld) => w.society.history.wars.length],
      ["peoples", (w: FlatWorld) => w.society.peoples.length],
    ] as const) {
      expect(spread(worlds.map(count)), what).toBeGreaterThanOrEqual(0.2);
    }
  });

  it("share at most 2 % of their settlement names, and each people spreads its own", () => {
    const worldsWith = new Map<string, Set<FlatWorld>>();
    const names: string[] = [];
    let news = 0;
    let checked = 0;
    for (const world of worlds) {
      for (const s of world.society.history.settlements) {
        const name = foldName(world.society.names[s.nameId]!.text);
        names.push(name);
        worldsWith.set(name, (worldsWith.get(name) ?? new Set()).add(world));
      }
      const stats = nameStats(world);
      news += stats.newCount;
      // The standard-world targets are in history/slow.test.ts.
      for (const p of stats.peoples.filter((q) => q.settlements >= 10)) {
        checked++;
        const message = `${world.settings.seed}, people ${p.people}: ${p.topHead}`;
        expect(p.topHeadShare, message).toBeLessThanOrEqual(0.5);
      }
    }
    expect(checked).toBeGreaterThan(20);
    const shared = names.filter((n) => worldsWith.get(n)!.size > 1).length;
    expect(shared / names.length).toBeLessThanOrEqual(0.02);
    expect(news / names.length, 'names with "new"').toBeLessThanOrEqual(0.05);
  });
});

describe("the standard worlds det-0 and det-2", () => {
  // The size users get. Both have endorheic lakes and dry basins.
  let worlds: FlatWorld[];
  beforeAll(() => {
    worlds = ["det-0", "det-2"].map((seed) => generateWorld({ seed, size: "standard" }));
  }, 120_000);

  it("keep every rule, and det-0 its milestone 1 geography where it used to lie", () => {
    for (const world of worlds) checkWorld(world);
    // Captured at milestone 1 and never edited, like the values of geography-digest.test.ts.
    const asked = { seed: "det-0", size: "standard", historyYears: 100 } as const;
    const { landFraction, latitudeCenter, rain } = resolveSettings(asked, "0.5.0");
    expect(geographyDigest(generateWorld({ ...asked, landFraction, latitudeCenter, rain }))).toBe(
      "25aa20fd737cc059dc4959979bee2ca7",
    );
  });

  it("add to their sentences many kinds of facts, all of them in the log", () => {
    for (const world of worlds) {
      const { problems, added } = readSentences(world);
      expect(problems, world.settings.seed).toEqual([]);
      expect(added.size, world.settings.seed).toBeGreaterThan(25);
    }
  });

  it("tell stories that hold in the record, a full tour of them", () => {
    for (const world of worlds) {
      expect(storyProblems(world), world.settings.seed).toEqual([]);
      expect(findStories(world).tour.length, world.settings.seed).toBeGreaterThanOrEqual(4);
    }
  });
});
