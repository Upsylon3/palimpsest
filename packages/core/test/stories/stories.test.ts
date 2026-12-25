import { describe, expect, it } from "vitest";
import { BASELINE, WORLD_SHARES } from "../../src/stories/baseline";
import { DETECTORS } from "../../src/stories/detectors";
import { findStories } from "../../src/stories/find";
import { GENERATOR_VERSION } from "../../src/version";
import { generateWorld } from "../../src/world/generate";
import { storyProblems } from "./check";

// That the stories of whole worlds hold in the record is checked in world/sweep.test.ts.

describe("the stories", () => {
  it("are weighed against worlds of this generator, with a row for every rule", () => {
    // While a version is in the making the table may still be that of the one before.
    if (!GENERATOR_VERSION.endsWith("-dev"))
      expect(BASELINE.generator, "run npm run baseline").toBe(GENERATOR_VERSION);
    expect(Object.keys(BASELINE.rows).sort()).toEqual(DETECTORS.map((d) => d.id).sort());
    // A rule that finds nothing in 97 of 100 worlds is seldom read, one that never does is broken.
    const at = WORLD_SHARES.indexOf(0.03);
    const idle = Object.entries(BASELINE.rows).filter(([, row]) => row.worlds[at] === 0);
    expect(idle.map(([id]) => id)).toEqual([]);
  });

  it("are few where little has happened", () => {
    const world = generateWorld({ seed: "short", size: "tiny", historyYears: 100 });
    expect(storyProblems(world)).toEqual([]);
    expect(findStories(world).tour.length).toBeLessThanOrEqual(4);
  });
});
