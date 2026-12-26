import { describe, expect, it } from "vitest";
import { WORLDS, portraitAt, readLimits } from "../src/sameness";
import { median, mixTheyShare, pastLimits, samenessOf, tightened } from "../src/sameness-measures";
import { TURNS, likeness } from "../src/sameness-plans";

describe("the sameness check", () => {
  it("finds that tiny worlds stay different", () => {
    const worlds = Array.from({ length: WORLDS.tiny }, (_, i) => portraitAt("tiny", i));
    expect(pastLimits(samenessOf(worlds), readLimits().tiny)).toEqual([]);
  }, 240_000);

  it("compares what fills two histories, however long they are", () => {
    expect(mixTheyShare({ fire: 1, battle: 1 }, { fire: 300, flood: 100 })).toBe(0.5);
    expect(mixTheyShare({ fire: 2, battle: 6 }, { fire: 1, battle: 3 })).toBe(1);
    expect(mixTheyShare({ fire: 2 }, { flood: 5 })).toBe(0);
  });

  it("takes the middle between two middle values", () => {
    expect(median([0.9, 0.5, 0.7])).toBe(0.7);
    expect(median([0.75, 0.25, 0.5, 1])).toBe(0.625);
    expect(median([])).toBe(0);
  });

  it("knows a plan again when it is turned and mirrored", () => {
    const { town, city } = portraitAt("tiny", 0).places;
    const turned = (parts: number[]): number[] =>
      parts.map((_, i) => parts[i - (i % TURNS) + ((TURNS + 9 - (i % TURNS)) % TURNS)]!);
    const { houses, water } = town!.print;
    const again = { houses: turned(houses), water: turned(water) };
    expect(likeness(town!.print, again)).toBeCloseTo(1, 2);
    expect(likeness(town!.print, city!.print)).toBeLessThan(0.9);
  });

  it("only ever tightens a limit", () => {
    const limits = { "shapes shared": 0.5, "names shared": 0.01, "spread of wars": 0.2 };
    const measured = { "shapes shared": 0.3, "names shared": 0.05, "spread of wars": 0.5 };
    expect(tightened(limits, measured)).toEqual({
      "shapes shared": 0.4,
      "names shared": 0.01,
      "spread of wars": 0.4,
    });
    expect(tightened(limits, { ...measured, "spread of wars": 0.1 })["spread of wars"]).toBe(0.2);
  });
});
