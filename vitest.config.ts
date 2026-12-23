import { defineConfig } from "vitest/config";

const shared = {
  environment: "node",
  // Many standard worlds at once starve each other of memory bandwidth on a many-core machine; a
  // few workers finish the whole suite as soon (docs/PERFORMANCE.md).
  maxWorkers: 6,
  // Only there to end a test that hangs: one that makes a standard world takes a few seconds
  // alone, and ten times as long on a busy machine.
  testTimeout: 120_000,
};

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      { test: { ...shared, name: "core", include: ["packages/core/test/**/*.test.ts"] } },
      { test: { ...shared, name: "tools", include: ["tools/test/**/*.test.ts"] } },
      {
        test: {
          ...shared,
          name: "explorer",
          include: ["packages/explorer/test/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
