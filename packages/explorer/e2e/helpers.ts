import type { EntityKind } from "@palimpsest/core";
import { expect, type Locator, type Page } from "@playwright/test";
import type { TestHook } from "../src/test-hook.js";

// What the browser tests share. Importing the hook's type also declares `window.__palimpsest`, so
// a call to a method the app no longer has does not compile.

/** The methods of the app's test hook that take no argument. */
type Reading = {
  [K in keyof TestHook]: TestHook[K] extends () => unknown ? K : never;
}[keyof TestHook];

/** Calls a method of the test hook that takes no argument. */
export const hook = <K extends Reading>(page: Page, name: K): Promise<ReturnType<TestHook[K]>> =>
  page.evaluate(
    (n) => (window.__palimpsest as unknown as Record<string, () => unknown>)[n]!(),
    name as string,
  ) as Promise<ReturnType<TestHook[K]>>;

export const map = (page: Page): Locator => page.getByLabel(/^Map of the world/);
export const globe = (page: Page): Locator => page.getByLabel(/^Globe of the world/);
export const details = (page: Page): Locator => page.getByRole("group", { name: "Cell details" });

/** Two animation frames: React has committed whatever the last event asked for. */
export const nextFrames = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

export type Ref = { kind: EntityKind; id: number };

export const placeOnScreen = (page: Page, ref: Ref) =>
  page.evaluate((r) => window.__palimpsest!.placeOnScreen(r), ref);

/**
 * Where an entity's place is once the map has stopped moving. Opening or closing a page pans the
 * map for a third of a second, and a key pressed before the pan ends stops it half way; the tour
 * flies for 1.2 s.
 */
export async function placeAtRest(page: Page, ref: Ref): Promise<{ x: number; y: number }> {
  await nextFrames(page); // the pan has begun
  let at = (await placeOnScreen(page, ref))!;
  await expect
    .poll(
      async () => {
        const before = at;
        await nextFrames(page);
        at = (await placeOnScreen(page, ref))!;
        return Math.hypot(at.x - before.x, at.y - before.y);
      },
      { intervals: [100] },
    )
    .toBe(0);
  return at;
}

/** The hover panel's text with the pointer at a fraction of the map, or null off the cells. */
export async function hoverText(page: Page, fx: number, fy: number): Promise<string | null> {
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await nextFrames(page);
  if (!(await details(page).isVisible())) return null;
  return (await details(page).innerText()).replace(/\s+/g, " ");
}

/** The dark pixels on the label canvas, which holds nothing but names in ink and paper halos. */
export const labelInk = (page: Page): Promise<number> =>
  page.locator(".label-canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200 && data[i]! < 110) ink++;
    return ink;
  });

/** Opens the drawer with the settings of the next world, on the start screen. */
export const openSettings = (page: Page): Promise<void> => page.getByText("Settings").click();

/**
 * Makes the world of `seed` from the start screen, opened with `query`, and waits for its map or
 * its globe and for the test hook. Without a query the world is a standard one. Its tour would move
 * the map under the tests, so it stays closed unless the query says otherwise.
 */
export async function generate(page: Page, seed: string, query = ""): Promise<void> {
  const params = new URLSearchParams(query);
  if (!params.has("tour")) params.set("tour", "off");
  await page.goto(`?${params}`);
  await openSettings(page);
  await page.getByLabel("Seed").fill(seed);
  await page.getByRole("button", { name: "New world" }).click();
  // A standard world takes a few seconds, and many more on a loaded machine.
  await expect(map(page).or(globe(page))).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => window.__palimpsest !== undefined);
}

export const generateTiny = (page: Page, seed: string, query = ""): Promise<void> =>
  generate(page, seed, `?size=tiny${query}`);
