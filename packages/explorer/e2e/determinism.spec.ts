import { expect, test } from "@playwright/test";
import { DETERMINISM_WORLDS, digestVariable } from "./global-setup.js";

declare global {
  interface Window {
    harnessDigest(seed: string, size: string, historyYears?: number): Promise<string>;
  }
}

for (const { seed, size, historyYears } of DETERMINISM_WORLDS) {
  test(`the same ${size} world digest, history included, in every engine and in Node (${seed})`, async ({
    page,
  }) => {
    const nodeDigest = process.env[digestVariable(seed, size)];
    expect(nodeDigest).toMatch(/^[0-9a-f]{32}$/);
    await page.goto("test-harness.html");
    await page.waitForFunction(() => typeof window.harnessDigest === "function");
    const digest = await page.evaluate(
      ([s, z, y]) =>
        window.harnessDigest(s as string, z as string, (y as number | null) ?? undefined),
      [seed, size, historyYears ?? null],
    );
    expect(digest).toBe(nodeDigest);
  });
}
