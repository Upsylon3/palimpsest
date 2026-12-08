import { beforeAll, describe, expect, it } from "vitest";
import { historyStats, type HistoryStats } from "../../src/history/stats";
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

    it("has 2,000 to 6,000 settlements at the present", () => {
      expect(stats.settlements).toBeGreaterThanOrEqual(2000);
      expect(stats.settlements).toBeLessThanOrEqual(6000);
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
