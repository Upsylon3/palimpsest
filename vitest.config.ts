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
          include: ["packages/explorer/test/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
