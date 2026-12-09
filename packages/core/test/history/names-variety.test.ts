import { beforeAll, describe, expect, it } from "vitest";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { nameStats } from "./name-stats";
import { HISTORY_SEEDS } from "./helpers";

// The standard-world targets (head share, "new" share) are in slow.test.ts; this is the cheap guard on tiny worlds.
describe("settlement names on tiny worlds", () => {
  let worlds: World[];
  beforeAll(() => {
    worlds = HISTORY_SEEDS.map((seed) => generateWorld({ seed, size: "tiny" }));
  }, 120_000);

  it("keeps any head concept under 50 % of a people's names once it has 10 settlements", () => {
    let checked = 0;
    for (const world of worlds) {
      for (const p of nameStats(world).peoples) {
        if (p.settlements < 10) continue;
        checked++;
        expect(
          p.topHeadShare,
          `${world.settings.seed} people ${p.people}: ${p.topHead}`,
        ).toBeLessThanOrEqual(0.5);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(5);
  });

  it("spreads the heads of a people over at least 6 concepts once it has 20 settlements", () => {
    let checked = 0;
    for (const world of worlds) {
      const heads = new Map<number, Set<string>>();
      for (const s of world.society.history.settlements) {
        const concepts = world.society.names[s.nameId]!.concepts;
        let set = heads.get(s.people);
        if (set === undefined) heads.set(s.people, (set = new Set()));
        set.add(concepts[concepts.length - 1]!);
      }
      for (const p of nameStats(world).peoples) {
        if (p.settlements < 20) continue;
        checked++;
        expect(
          heads.get(p.people)!.size,
          `${world.settings.seed} people ${p.people}`,
        ).toBeGreaterThanOrEqual(6);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it('uses "new" for at most 5 % of the settlement names (0.9 % measured over 11 tiny seeds)', () => {
    let names = 0;
    let news = 0;
    for (const world of worlds) {
      const s = nameStats(world);
      names += s.names;
      news += s.newCount;
    }
    expect(news / names).toBeLessThanOrEqual(0.05);
  });
});
