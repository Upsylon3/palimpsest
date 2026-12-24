import { STAGES, type StageId } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { TimeLeft, timeLeft } from "../../src/ui/show/time-left.js";

/** When each stage ended in real runs in the browser, ms after the start, and every 250th year. */
const RUNS = {
  standard: {
    land: [247, 323, 538, 797, 873, 911, 912, 1299, 1317, 1392, 1566],
    years: [1676, 1861, 2255, 2697, 3083, 3576],
    end: 4022,
  },
  deep: {
    land: [558, 811, 1920, 3163, 3489, 3673, 3681, 5554, 5606, 5819, 5969],
    years: [6141, 6358, 6861, 7844, 9106, 10484],
    end: 12173,
  },
};

describe("the time left", () => {
  // A slow phone takes about six times as long as the machine these runs were measured on.
  it.each([1, 6])("is told to about a third, on a machine %i times as slow", (slow) => {
    for (const [size, { land, years, end }] of Object.entries(RUNS)) {
      const clock = new TimeLeft({ size: size as "standard" | "deep" }, 0);
      const heard: [stage: StageId, at: number, year?: number][] = [
        ...land.map((at, i): [StageId, number] => [STAGES[i]!, at]),
        ...years.map((at, i): [StageId, number, number] => ["history", at, 250 * (i + 1)]),
        ["history", years.at(-1)!],
      ];
      let share = 0;
      for (const [stage, at, year] of heard) {
        const event = { stage, stageIndex: STAGES.indexOf(stage), stageCount: STAGES.length };
        clock.hear(year === undefined ? event : { ...event, year, years: 1500 }, at * slow);
        const told = clock.read(at * slow);
        expect(told.share).toBeGreaterThanOrEqual(share);
        share = told.share;
        if (at < land[2]!) expect(told.seconds).toBeNull();
        else {
          const left = ((end - at) * slow) / 1000;
          expect(Math.abs(told.seconds! - left)).toBeLessThan(0.35 * left + 0.3 * slow);
        }
      }
    }
  });

  it("is said roughly", () => {
    const said = [null, 1, 6.6, 18, 58, 130].map(timeLeft);
    expect(said).toEqual([
      "",
      "nearly there",
      "about 7 seconds left",
      "about 20 seconds left",
      "about a minute left",
      "about 2 minutes left",
    ]);
  });
});
