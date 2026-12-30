import { findStories, generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { boundsOfProvinces, buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { yearAt } from "../../src/ui/tour/tour-view.js";

describe("the stops of a tour", () => {
  it.each([
    { seed: "palimpsest", size: "standard" },
    { seed: "tour-tiny", size: "tiny", historyYears: 1500 },
  ] as const)("every stop of $seed has somewhere to fly", (settings) => {
    const world = generateWorld(settings);
    const scene = buildOverlayScene(world, buildAtlasScene(world));
    const { width, height } = world.geography.mesh;
    const { tour } = findStories(world);
    expect(tour.length).toBeGreaterThanOrEqual(3);
    for (const story of tour) {
      const [x0, y0, x1, y1] = boundsOfProvinces(scene, story.provinces)!;
      expect(x0).toBeGreaterThanOrEqual(0);
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(width);
      expect(y1).toBeLessThanOrEqual(height);
      expect(x1 - x0).toBeGreaterThan(0);
      expect(y1 - y0).toBeGreaterThan(0);
    }
  });

  it("plays a story's years from the first to the last, in 30 steps at most", () => {
    const shown = (from: number, to: number): number[] => [
      ...new Set(Array.from({ length: 301 }, (_, i) => yearAt(from, to, i / 300))),
    ];
    expect(shown(812, 815)).toEqual([812, 813, 814, 815]);
    const long = shown(100, 1100);
    expect([long[0], long.at(-1), long.length]).toEqual([100, 1100, 31]);
    expect(yearAt(300, 300, 0)).toBe(300);
  });
});
