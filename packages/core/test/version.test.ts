import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../src/index.js";

describe("generator version", () => {
  it("exposes a semver generator version starting at 0.1.0", () => {
    expect(GENERATOR_VERSION).toBe("0.1.0");
  });
});
