import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "core",
          environment: "node",
          // Standard-world tests take several seconds; CI runners are slower than a desktop.
          testTimeout: 30_000,
          // Many standard worlds at once starve each other of memory bandwidth on a many-core
          // machine and tests time out; a few workers finish the whole suite sooner (docs/PERFORMANCE.md).
          maxWorkers: 6,
          // Projects with different worker limits must run in different groups.
          sequence: { groupOrder: 1 },
          include: ["packages/core/test/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "tools",
          environment: "node",
          include: ["tools/test/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "explorer",
          environment: "node",
          // Some tests generate standard worlds too, and under the whole suite's load on a
          // many-core machine they take longer than the 5 s default.
          testTimeout: 30_000,
          include: ["packages/explorer/test/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
