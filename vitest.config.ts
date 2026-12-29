import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

/**
 * Only there to end a test that hangs, so no test needs a limit of its own: one that makes a
 * standard world takes a few seconds alone, and up to forty on the build server.
 */
const LONGEST_MS = 300_000;

const shared = {
  environment: "node",
  // Many standard worlds at once starve each other of memory bandwidth on a many-core machine; a
  // few workers finish the whole suite as soon (docs/PERFORMANCE.md).
  maxWorkers: Math.min(6, availableParallelism()),
  testTimeout: LONGEST_MS,
  hookTimeout: LONGEST_MS,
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
