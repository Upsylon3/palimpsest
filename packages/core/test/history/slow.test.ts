import { beforeAll, describe, expect, it } from "vitest";
import { historyStats, type HistoryStats } from "../../src/history/stats";
import { lexiconDistance } from "../../src/language/sound-change";
import { generateWorld } from "../../src/world/generate";

// Opt in with HISTORY_SLOW=1: each seed generates a standard world with 1500 years of history.
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "history targets on standard %s (1500 years)",
  (seed) => {
    let stats: HistoryStats;
    beforeAll(() => {
      stats = historyStats(generateWorld({ seed, size: "standard", historyYears: 1500 }));
      console.log(
        `${seed}: ${stats.settlements} settlements, largest ${Math.round(stats.largestSettlement)}, settled ${stats.settledProvinces}/${stats.cradleProvinces}`,
      );
    }, 300_000);

    it("has 700 to 2,500 settlements at the present", () => {
      expect(stats.settlements).toBeGreaterThanOrEqual(700);
      expect(stats.settlements).toBeLessThanOrEqual(2500);
    });
    it("has a largest city of 30,000 to 400,000 people", () => {
      expect(stats.largestSettlement).toBeGreaterThanOrEqual(30_000);
      expect(stats.largestSettlement).toBeLessThanOrEqual(400_000);
    });
    it("has at least 80 % of the continents' provinces settled", () => {
      expect(stats.settledProvinces / stats.cradleProvinces).toBeGreaterThanOrEqual(0.8);
    });
  },
);

// With the distance of 1 200 km most standard worlds never split a people: `palimpsest` and `a`
// keep their founders, `hello` splits twice and `det-0` once.
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["hello", "det-0"])(
  "people splits on standard %s (1500 years)",
  (seed) => {
    let world: ReturnType<typeof generateWorld>;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard", historyYears: 1500 });
      const stats = historyStats(world);
      console.log(`${seed}: ${stats.peoplesAlive} peoples alive, ${stats.peoplesTotal} in all`);
    }, 300_000);

    it("has more peoples than it was founded with", () => {
      const founded = world.society.history.events.filter((e) => e.type === "people-founded");
      expect(world.society.peoples.length).toBeGreaterThan(founded.length);
    });
    it("derives every daughter language 0.1 to 0.5 from its parent's", () => {
      const { peoples, languages } = world.society;
      for (const p of peoples.filter((q) => q.parent >= 0)) {
        const d = lexiconDistance(
          languages[peoples[p.parent]!.languageId]!,
          languages[p.languageId]!,
        );
        expect(d).toBeGreaterThanOrEqual(0.1);
        expect(d).toBeLessThanOrEqual(0.5);
      }
    });
  },
);
