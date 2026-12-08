import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../src/index.js";

describe("generator version", () => {
  it("exposes a semver generator version", () => {
    expect(GENERATOR_VERSION).toMatch(/^\d+\.\d+\.\d+(-dev)?$/);
  });
});
