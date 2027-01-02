import { expect, test, type Page } from "@playwright/test";
import { generateTiny, hook, map, nextFrames, placeAtRest } from "./helpers.js";

// A settlement up close: the way there from the map, its years, and the way back.

/** Drawn in a worker in one engine and on the page in the other. */
const ENGINES = { tag: "@engines" };

const plan = (page: Page) => page.getByLabel(/^Plan of /);
const card = (page: Page) => page.getByRole("group", { name: "Settlement" });

/** The plan's picture, as the mean brightness of each of 32 x 18 parts of it. */
const picture = (page: Page) =>
  plan(page).evaluate((canvas: HTMLCanvasElement) => {
    const small = document.createElement("canvas");
    [small.width, small.height] = [320, 180];
    const c = small.getContext("2d")!;
    c.drawImage(canvas, 0, 0, 320, 180);
    const { data } = c.getImageData(0, 0, 320, 180);
    const parts = new Array<number>(32 * 18).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [(i / 4) % 320, Math.floor(i / 4 / 320)];
      parts[Math.floor(y / 10) * 32 + Math.floor(x / 10)]! +=
        (data[i]! + data[i + 1]! + data[i + 2]!) / 300;
    }
    return parts;
  });
/** How many of the parts differ between two pictures. */
const changed = (a: number[], b: number[]): number =>
  a.filter((v, i) => Math.abs(v - b[i]!) > 4).length;
/** The settlement whose plan the address links to. */
const linked = (page: Page) => Number(new URLSearchParams(new URL(page.url()).hash).get("plan"));

/** Waits until the plan is there, and drawn in a year of these 400. */
const drawn = (page: Page, year = 400) =>
  expect
    .poll(() => page.evaluate(() => window.__palimpsest?.plan()), { intervals: [100] })
    .toMatchObject({ year, isOpen: true, isSharp: true });

/** The first city or town that the map shows, clear of the controls if there is one, and where. */
const firstOf = async (page: Page, role: "City" | "Town") => {
  const { width, height } = (await map(page).boundingBox())!;
  const all = (await hook(page, "drawnSettlements")).filter((s) => s.role === role);
  const clear = all.find((s) => s.x > 150 && s.x < width - 300 && s.y > 60 && s.y < height - 200);
  return clear ?? all[0]!;
};

/** Holds back the worker that the plans come from, and gives what lets it go. */
const plansHeld = async (page: Page): Promise<() => void> => {
  let letGo = (): void => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(/plan\.worker/, async (route) => {
    await held;
    await route.continue();
  });
  return letGo;
};

test("zooming on leads into a city, and out again to the same spot", ENGINES, async ({ page }) => {
  await generateTiny(page, "hello");
  const city = await firstOf(page, "City");
  await page.mouse.move(city.x, city.y);
  await expect
    .poll(
      async () => {
        await page.mouse.wheel(0, -300);
        return plan(page).isVisible();
      },
      { intervals: [50] },
    )
    .toBe(true);
  await drawn(page);
  await expect(card(page)).toContainText(new RegExp(`${city.name}.*City of [\\d,]+ people`, "s"));
  // It fills the view, as the map did.
  expect(await plan(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });

  // The timeline takes its houses away and brings them back.
  const now = await picture(page);
  const years = page.getByRole("slider", { name: "Year" });
  await years.press("Home");
  await expect(card(page)).toContainText(/Open land until Year \d+/);
  await drawn(page, 0);
  expect(changed(await picture(page), now)).toBeGreaterThan(20);
  await years.press("End");
  await drawn(page);
  expect(changed(await picture(page), now)).toBe(0);

  // The link opens it again, as it was.
  await expect.poll(() => page.url()).toContain("plan=");
  const id = linked(page);
  await page.reload();
  await drawn(page);
  expect(changed(await picture(page), now)).toBe(0);

  // Out past the whole sheet; a turn of the wheel too many would move the map.
  await page.mouse.move(400, 300);
  await expect
    .poll(
      async () => {
        await page.mouse.wheel(0, 300);
        await nextFrames(page);
        return (await hook(page, "plan"))?.isOpen;
      },
      { intervals: [50] },
    )
    .toBe(false);
  await expect(plan(page)).toBeHidden();
  await expect(map(page)).toBeFocused();
  await expect.poll(() => page.url()).not.toContain("plan=");
  // Where the map was when the plan was opened: close by, with the city in the middle.
  const { width, height } = page.viewportSize()!;
  const at = await placeAtRest(page, { kind: "settlement", id });
  expect(Math.hypot(at.x - width / 2, at.y - height / 2)).toBeLessThan(2);
  await expect(page.getByRole("group", { name: "Scale" })).toHaveText("10 km");
});

test("the page of a city begins with its plan and tells its legends beside the truth", async ({
  page,
}) => {
  await generateTiny(page, "hello");
  const city = await firstOf(page, "City");
  await page.mouse.click(city.x, city.y);
  const sheet = page.getByRole("complementary", { name: "Page" });
  await expect(sheet.getByText("Makes", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Among the founders").first()).toBeVisible();
  const told = /Told .+What happened in (Year )?\d+/s;
  await expect(sheet.locator(".legend").first()).toContainText(told);
  // The small plan is drawn in the year of the timeline: at its beginning, without a house.
  const small = sheet.getByRole("button", { name: "See it up close" });
  const houses = () =>
    small.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
      // Roofs are dark and brown, and nothing else round a town is.
      let brown = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (r > g + 15 && r + g + b < 460) brown++;
      }
      return brown / (width * height);
    });
  await expect.poll(houses).toBeGreaterThan(0.03);
  await page.getByRole("slider", { name: "Year" }).press("Home");
  await expect.poll(houses).toBeLessThan(0.002);
  await expect(sheet.locator(".legend")).toHaveCount(0);
  await small.click();
  await drawn(page, 0);
});

test("plan budget: a town opens from its page in 1 s", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await generateTiny(page, "hello");
  const town = await firstOf(page, "Town");
  await page.mouse.click(town.x, town.y);
  await expect(page.getByRole("button", { name: "See it up close" })).toBeVisible();
  const ms = await page.evaluate(async () => {
    const start = performance.now();
    document.querySelector<HTMLElement>(".plan-link")!.click();
    while (!window.__palimpsest!.plan()?.isSharp) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  expect(ms).toBeLessThan(1000);
  await page.keyboard.press("Escape");
  await expect(plan(page)).toBeHidden();
});

test("zooming out while a plan is still laid out calls it off", async ({ page }) => {
  const letGo = await plansHeld(page);
  await generateTiny(page, "hello");
  const city = await firstOf(page, "City");
  await page.mouse.click(city.x, city.y);
  await page.getByRole("button", { name: "See it up close" }).click();
  await expect(card(page)).toContainText("Laying out its streets");
  await expect.poll(() => page.url()).toContain("plan=");
  const at = await placeAtRest(page, { kind: "settlement", id: linked(page) });
  await page.mouse.move(at.x, at.y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
  await nextFrames(page);
  letGo();
  await expect(card(page)).toBeHidden();
  await expect(plan(page)).toBeHidden();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

  test("a tap on the map while a plan is still laid out opens no page over it", async ({
    page,
  }) => {
    // So that the tap comes in time.
    const letGo = await plansHeld(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await generateTiny(page, "hello");
    const city = await firstOf(page, "City");
    await page.touchscreen.tap(city.x, city.y);
    await page.getByRole("button", { name: "See it up close" }).tap();
    await expect(card(page)).toContainText("Laying out its streets");
    // Away from that button, or the two taps would count as one double tap.
    await page.touchscreen.tap(120, 300);
    letGo();
    await drawn(page);
    await expect(page.getByRole("complementary", { name: "Page" })).toBeHidden();
    await card(page).getByRole("button", { name: "Back to the map" }).tap();
    await expect(plan(page)).toBeHidden();
  });

  test("a tap on the name of a wall says when and why it was built", async ({ page }) => {
    // A tall phone has room for the whole of a city and the names round it.
    await page.setViewportSize({ width: 412, height: 915 });
    // Most cities of this world have a wall.
    await generateTiny(page, "moat");
    const city = await firstOf(page, "City");
    await page.touchscreen.tap(city.x, city.y);
    await page.getByRole("button", { name: "See it up close" }).tap();
    await drawn(page);
    // The whole of a great city is too small on a phone for the name of its wall.
    const wall = page.getByRole("button", { name: "Town wall" });
    for (let i = 0; i < 3 && !(await wall.isVisible()); i++) {
      await page.getByRole("button", { name: "Zoom in" }).tap();
      await drawn(page);
    }
    // The finger goes through the name to the plan, which knows what was meant.
    const name = (await wall.boundingBox())!;
    await page.touchscreen.tap(name.x + name.width / 2, name.y + name.height / 2);
    await expect(card(page)).toContainText(/Town wall\s*Year \d+ .* walls?\b/);
    await card(page).getByRole("link", { name: "Why: the walls raised" }).tap();
    await expect(page.getByRole("complementary")).toContainText(/walls raised/i);
  });
});
