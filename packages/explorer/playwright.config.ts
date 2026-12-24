import { defineConfig, devices } from "@playwright/test";

const PORT = 4317;

export default defineConfig({
  testDir: "e2e",
  outputDir: "../../test-results",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // One browser for every two cores starves a desktop with many: pages then miss their timeouts.
  // The CI runner's four cores give two.
  ...(process.env.CI ? {} : { workers: 5 }),
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "../../playwright-report", open: "never" }]]
    : "list",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://localhost:${PORT}/palimpsest/`,
    trace: "retain-on-failure",
  },
  webServer: {
    // The e2e build also contains the test harness page; the production build never does.
    command: `npm run serve:e2e -- --port ${PORT}`,
    url: `http://localhost:${PORT}/palimpsest/`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
  projects: [
    {
      name: "determinism-chromium",
      testMatch: "determinism.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "determinism-firefox",
      testMatch: "determinism.spec.ts",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "determinism-webkit",
      testMatch: "determinism.spec.ts",
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "tiles-chromium",
      testMatch: "tiles.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "tiles-firefox",
      testMatch: "tiles.spec.ts",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "tiles-webkit",
      testMatch: "tiles.spec.ts",
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "smoke-chromium",
      testMatch: "smoke.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "history-chromium",
      testMatch: "history.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "tour-chromium",
      testMatch: "tour.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "plan-chromium",
      testMatch: "plan.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "plan-webkit",
      testMatch: "plan.spec.ts",
      grep: /@engines/,
      // It draws the plans on the page, without a graphics card on the CI runner: up to five times
      // slower there than on a desktop.
      timeout: 180_000,
      expect: { timeout: 60_000 },
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "saves-chromium",
      testMatch: "saves.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "saves-firefox",
      testMatch: "saves.spec.ts",
      grep: /@engines/,
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "store-chromium",
      testMatch: "store.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "store-firefox",
      testMatch: "store.spec.ts",
      use: {
        ...devices["Desktop Firefox"],
        // In kB, for all sites; one site gets a fifth of it, but 10 MB at least.
        launchOptions: {
          firefoxUserPrefs: { "dom.quotaManager.temporaryStorage.fixedLimit": 40_000 },
        },
      },
    },
    {
      name: "store-webkit",
      testMatch: "store.spec.ts",
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
