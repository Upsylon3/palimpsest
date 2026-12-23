import { describe, expect, it } from "vitest";
import { WORLDS, portraitAt, readLimits } from "../src/sameness";
import { pastLimits, samenessOf, tightened } from "../src/sameness-measures";

describe("the sameness check", () => {
  it("finds that tiny worlds stay different", () => {
    const worlds = Array.from({ length: WORLDS.tiny }, (_, i) => portraitAt("tiny", i));
    expect(pastLimits(samenessOf(worlds), readLimits().tiny)).toEqual([]);
  }, 60_000);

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
