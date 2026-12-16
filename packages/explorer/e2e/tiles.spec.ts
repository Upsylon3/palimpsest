import { expect, test, type Page } from "@playwright/test";

// The part of the map screen's test hook (src/test-hook.ts) these tests use.
interface Hook {
  tileMode(): "worker" | "main";
  atlasTileDigest(z: number, tx: number, ty: number): Promise<string>;
}
const hook = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __palimpsest?: Hook }).__palimpsest);

const map = (page: Page) => page.getByLabel(/^Map of the world/);

async function generateTiny(page: Page, seed: string, query = ""): Promise<void> {
  await page.goto(`?size=tiny${query}`);
  await page.getByLabel("Seed").fill(seed);
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
  await hook(page);
}

const tileMode = (page: Page) =>
  page.evaluate(() => (window as unknown as { __palimpsest: Hook }).__palimpsest.tileMode());

/** The digests of the four middle tiles of level 2. */
const digests = (page: Page) =>
  page.evaluate(async () => {
    const h = (window as unknown as { __palimpsest: Hook }).__palimpsest;
    const out: string[] = [];
    for (const [tx, ty] of [
      [1, 1],
      [2, 1],
      [1, 2],
      [2, 2],
    ] as const) {
      out.push(await h.atlasTileDigest(2, tx, ty));
    }
    return out;
  });

test("worker and main thread draw identical tiles", async ({ page, context, browserName }) => {
  // WebKit on the Linux CI runner takes 40 s or more for the two worlds and eight tiles.
  test.slow(browserName === "webkit", "WebKit draws slowly on the CI runner");
  await generateTiny(page, "e2e-tiles");
  // A browser without OffscreenCanvas draws on the main thread, and both pages then do.
  const offscreen = await page.evaluate(
    () =>
      typeof OffscreenCanvas === "function" &&
      typeof OffscreenCanvas.prototype.transferToImageBitmap === "function",
  );
  expect(await tileMode(page)).toBe(offscreen ? "worker" : "main");
  const fromWorker = await digests(page);

  const main = await context.newPage();
  await generateTiny(main, "e2e-tiles", "&tiles=main");
  expect(await tileMode(main)).toBe("main");
  expect(await digests(main)).toEqual(fromWorker);
});

test("main thread stays free while panning", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium reports long tasks");
  await page.goto("?size=standard");
  await page.getByLabel("Seed").fill("e2e-pan");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible({ timeout: 60_000 });
  await hook(page);
  // Chromium draws tiles in the worker: the test is about that path.
  expect(await tileMode(page)).toBe("worker");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await page.waitForTimeout(1500);

  await page.evaluate(() => {
    const w = window as unknown as { longTasks: number[] };
    w.longTasks = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.longTasks.push(e.duration);
    }).observe({ type: "longtask" });
  });
  // A 2 s drag across the map, through tiles that are not drawn yet.
  const box = (await map(page).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(box.x + box.width * (0.8 - 0.015 * i), y + 4 * Math.sin(i / 3));
    await page.waitForTimeout(50);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const longest = await page.evaluate(() =>
    Math.max(0, ...(window as unknown as { longTasks: number[] }).longTasks),
  );
  expect(longest).toBeLessThan(50);
});
