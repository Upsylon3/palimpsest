import { expect, test, type Page } from "@playwright/test";

const LAND = [239, 228, 198];
const SEA = [224, 212, 182];
const TOLERANCE = 12;

const map = (page: Page) => page.getByLabel(/^Map of the world/);
const scaleLabel = (page: Page) => page.getByRole("group", { name: "Scale" });
const details = (page: Page) => page.getByRole("group", { name: "Cell details" });

/** Counts the pixels of the map canvas close to the land colour and to the sea colour. */
async function countPaint(page: Page): Promise<{ land: number; sea: number }> {
  return map(page).evaluate(
    (canvas: HTMLCanvasElement, [land, sea, tolerance]) => {
      const ctx = canvas.getContext("2d")!;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const near = (i: number, c: number[]): boolean =>
        Math.abs(data[i]! - c[0]!) <= tolerance! &&
        Math.abs(data[i + 1]! - c[1]!) <= tolerance! &&
        Math.abs(data[i + 2]! - c[2]!) <= tolerance!;
      let l = 0;
      let s = 0;
      for (let i = 0; i < data.length; i += 4 * 7) {
        if (near(i, land as number[])) l++;
        if (near(i, sea as number[])) s++;
      }
      return { land: l, sea: s };
    },
    [LAND, SEA, TOLERANCE] as const,
  );
}

async function generateTiny(page: Page, seed: string): Promise<void> {
  await page.goto("?size=tiny");
  await page.getByLabel("Seed").fill(seed);
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
}

test("generates a world and shows the atlas", async ({ page }) => {
  await page.goto("?size=tiny");
  await page.getByLabel("Seed").fill("e2e-atlas");
  await page.getByRole("button", { name: "New world" }).click();

  const stages = page.getByRole("list", { name: "Stages" }).getByRole("listitem");
  await expect(stages).toHaveCount(9);
  await expect(stages.first()).toHaveText("Laying out the cells");
  await expect(stages.last()).toHaveText("Drawing the map");

  await expect(map(page)).toBeVisible();
  await expect
    .poll(async () => {
      const { land, sea } = await countPaint(page);
      return land > 50 && sea > 50;
    })
    .toBe(true);
});

test("hover shows the cell's figures", async ({ page }) => {
  await generateTiny(page, "e2e-hover");
  const box = (await map(page).boundingBox())!;
  const seen = new Set<string>();
  let land = false;
  let sea = false;
  for (let i = 1; i <= 7 && !(land && sea); i++) {
    for (let j = 1; j <= 7 && !(land && sea); j++) {
      await page.mouse.move(box.x + (box.width * i) / 8, box.y + (box.height * j) / 8);
      await expect(details(page)).toBeVisible();
      const text = (await details(page).innerText()).replace(/\s+/g, " ");
      seen.add(text);
      if (/Sea/.test(text)) {
        sea = true;
        expect(text).toMatch(/Depth [\d,]+ m/);
      } else if (/mm\/yr/.test(text)) {
        land = true;
        expect(text).toMatch(/Elevation -?[\d,]+ m/);
        expect(text).toMatch(/Temperature -?\d+\.\d °C/);
        expect(text).toMatch(/Precipitation [\d,]+ mm\/yr/);
      }
    }
  }
  expect(land, `no land cell among ${[...seen].join(" | ")}`).toBe(true);
  expect(sea, `no sea cell among ${[...seen].join(" | ")}`).toBe(true);

  // Over the New world button the pointer has left the map, so the panel hides.
  await page.getByRole("button", { name: "New world" }).hover();
  await expect(details(page)).toBeHidden();
});

test("the hover panel follows a camera that moves under a still pointer", async ({ page }) => {
  await generateTiny(page, "e2e-follow");
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(details(page)).toBeVisible();
  const before = await details(page).innerText();
  // Plus zooms about the middle, so the point under the still pointer changes; try a few presses.
  await map(page).focus();
  const texts = new Set<string>([before]);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    texts.add(await details(page).innerText());
  }
  expect(texts.size).toBeGreaterThan(1);
});

test("wheel zoom changes the scale bar", async ({ page }) => {
  await generateTiny(page, "e2e-zoom");
  const box = (await map(page).boundingBox())!;
  const before = await scaleLabel(page).innerText();
  expect(before).toMatch(/^[\d,.]+ km$/);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -1000);
  await expect(scaleLabel(page)).not.toHaveText(before);
  const after = await scaleLabel(page).innerText();
  expect(after).toMatch(/^[\d,.]+ km$/);
  expect(parseFloat(after.replace(/,/g, ""))).toBeLessThan(parseFloat(before.replace(/,/g, "")));
});

test("cancel returns to the start screen and a second run then completes", async ({ page }) => {
  // A standard world takes seconds, so Cancel always lands while a stage is running.
  await page.goto("");
  await page.getByRole("button", { name: "New world" }).click();
  const stages = page.getByRole("list", { name: "Stages" }).getByRole("listitem");
  await expect(stages).toHaveCount(9);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Palimpsest" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New world" })).toBeVisible();
  await expect(map(page)).toHaveCount(0);

  // The second run is a tiny one (the address changes without a reload).
  await page.evaluate(() => history.replaceState(null, "", "?size=tiny"));
  await page.getByLabel("Seed").fill("e2e-second");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
  await expect(map(page)).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Stages" })).toHaveCount(0);
});
