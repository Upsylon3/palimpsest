import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../src/index.js";

describe("generator version", () => {
  it("exposes a semver generator version", () => {
    // A milestone's parts are numbered 0.3.0-alpha.1, -alpha.2 ... until its release.
    expect(GENERATOR_VERSION).toMatch(/^\d+\.\d+\.\d+(-dev|-alpha\.\d+)?$/);
  });
});
