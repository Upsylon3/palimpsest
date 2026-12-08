import { STAGES } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { GENERATION_STEPS } from "../src/ui/stages.js";

describe("generation steps", () => {
  it("lists the eight core stages and then Drawing the map", () => {
    expect(GENERATION_STEPS).toHaveLength(STAGES.length + 1);
    expect(GENERATION_STEPS[GENERATION_STEPS.length - 1]).toBe("Drawing the map");
  });
});
