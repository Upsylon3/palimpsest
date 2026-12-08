import { expect, test } from "@playwright/test";
import { DETERMINISM_SEED, DETERMINISM_SIZE } from "./global-setup.js";

declare global {
  interface Window {
    harnessDigest(seed: string, size: string): Promise<string>;
  }
}

test("the same tiny world digest in every engine and in Node", async ({ page }) => {
  const nodeDigest = process.env.E2E_NODE_DIGEST;
  expect(nodeDigest).toMatch(/^[0-9a-f]{32}$/);
  await page.goto("test-harness.html");
  await page.waitForFunction(() => typeof window.harnessDigest === "function");
  const digest = await page.evaluate(
    ([seed, size]) => window.harnessDigest(seed!, size!),
    [DETERMINISM_SEED, DETERMINISM_SIZE],
  );
  expect(digest).toBe(nodeDigest);
});
