import { STAGES } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import {
  GENERATION_STEPS,
  STAGE_LABELS,
  TICKER_SHOWN,
  addTicker,
  historyLine,
} from "../src/ui/stages.js";

describe("generation steps", () => {
  it("lists every core stage and then Drawing the map", () => {
    expect(GENERATION_STEPS).toHaveLength(STAGES.length + 1);
    expect(GENERATION_STEPS[GENERATION_STEPS.length - 1]).toBe("Drawing the map");
  });
});

describe("history progress text", () => {
  it("words the running year of the history", () => {
    expect(historyLine(812, 1500)).toBe("Year 812 of 1500");
    expect(STAGE_LABELS.history).toBe("Living through the centuries");
  });

  it("keeps the last 5 ticker lines, oldest first", () => {
    let lines: string[] = [];
    lines = addTicker(lines, ["a", "b", "c"]);
    expect(lines).toEqual(["a", "b", "c"]);
    lines = addTicker(lines, ["d", "e", "f"]);
    expect(lines).toEqual(["b", "c", "d", "e", "f"]);
    expect(addTicker(lines, [])).toBe(lines);
    expect(TICKER_SHOWN).toBe(5);
  });
});
