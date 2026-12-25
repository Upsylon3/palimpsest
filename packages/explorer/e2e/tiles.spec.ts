import { expect, test, type Page } from "@playwright/test";
import { generate, generateTiny, hook, map } from "./helpers.js";

/** The RGBA bytes of the four middle tiles of level 2, painted or classic. */
const middleTiles = async (page: Page, style: "painted" | "classic"): Promise<Buffer> => {
  await page.evaluate((s) => window.__palimpsest!.setStyle(s), style);
  await expect(page.getByRole("radio", { name: style, exact: false })).toBeChecked();
  const tiles = await page.evaluate(async () => {
    const out: string[] = [];
    for (const [tx, ty] of [
      [1, 1],
      [2, 1],
      [1, 2],
      [2, 2],
    ] as const) {
      out.push(await window.__palimpsest!.atlasTilePixels(2, tx, ty));
    }
    return out;
  });
  return Buffer.concat(tiles.map((t) => Buffer.from(t, "base64")));
};

test("worker and main thread draw the same tiles", async ({ page, context, browserName }) => {
  // Playwright's WebKit draws on the main thread, for want of OffscreenCanvas, so both pages would
  // draw the same way; and these tiles more at its two pixels per CSS px are too much for it on
  // the CI runner, where the page died in 4 runs of 11.
  test.skip(browserName === "webkit", "Playwright's WebKit has no tile worker");
  await generateTiny(page, "e2e-tiles");
  expect(await hook(page, "tileMode")).toBe("worker");
  const main = await context.newPage();
  await generateTiny(main, "e2e-tiles", "&tiles=main");
  expect(await hook(main, "tileMode")).toBe("main");
  for (const style of ["painted", "classic"] as const) {
    const fromWorker = await middleTiles(page, style);
    const fromPage = await middleTiles(main, style);
    // A picture scaled up (the colours of the ground) may round otherwise on the graphics card.
    let most = 0;
    fromPage.forEach((v, i) => (most = Math.max(most, Math.abs(v - fromWorker[i]!))));
    expect(most, style).toBeLessThanOrEqual(2);
  }
});

test.describe("in a small window", () => {
  // A few tiles at one pixel per CSS px: light enough for every engine on the CI runner.
  test.use({ viewport: { width: 480, height: 360 }, deviceScaleFactor: 1 });

  test("the map is drawn, not blank: land, sea and ink, painted and classic", async ({ page }) => {
    await generateTiny(page, "e2e-tiles");
    // Before the first realm, so that nothing but the ground colours the land.
    await page.evaluate(() => window.__palimpsest!.setYear(0));
    const paint = (sea: readonly number[]) =>
      map(page).evaluate((canvas: HTMLCanvasElement, sea) => {
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        const near = (i: number, colour: readonly number[]): boolean =>
          colour.every((v, k) => Math.abs(data[i + k]! - v) <= 12);
        const seen = { land: 0, sea: 0, ink: 0 };
        for (let i = 0; i < data.length; i += 4) {
          if (near(i, [239, 228, 198])) seen.land++;
          else if (near(i, sea)) seen.sea++;
          else if (data[i]! + data[i + 1]! + data[i + 2]! < 330) seen.ink++;
        }
        return Math.min(seen.land, seen.sea, 10 * seen.ink);
      }, sea);
    await expect.poll(() => paint([203, 210, 203])).toBeGreaterThan(1000);
    await page.evaluate(() => window.__palimpsest!.setStyle("classic"));
    await expect.poll(() => paint([224, 212, 182])).toBeGreaterThan(1000);
  });
});

test("main thread stays free while panning", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium reports long tasks");
  await generate(page, "e2e-pan");
  // Chromium draws tiles in the worker: the test is about that path.
  expect(await hook(page, "tileMode")).toBe("worker");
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
  const stalls = await page.evaluate(
    () => (window as unknown as { longTasks: number[] }).longTasks,
  );
  // A slow machine takes over 50 ms once or twice to put the tiles that have just come on the
  // screen. With tiles inked on the main thread it stalls ten times.
  expect(stalls.length, `stalls of ${stalls.map(Math.round).join(", ")} ms`).toBeLessThan(4);
  expect(Math.max(0, ...stalls)).toBeLessThan(150);
});
