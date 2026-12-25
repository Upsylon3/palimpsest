import { expect, test } from "@playwright/test";
import { generate, hook, map, placeAtRest } from "./helpers.js";

/** How long the test watches for something that must not happen. */
const WATCH_MS = 1500;

test("a new world opens with a tour of its stories, and the reader comes first", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await generate(page, "1", "?tour=on");
  const card = page.getByRole("region", { name: "Stories of this world" });
  const year = (): Promise<number> => hook(page, "year");
  // Where this town is on the screen tells what the map shows.
  const town = { kind: "settlement", id: 0 } as const;

  await expect(card).toContainText(/^Story 1 of [3-6]/);
  const title = await card.getByRole("heading").innerText();
  await card.getByRole("button", { name: "Next" }).click();
  // The map flies to the next story, and then its years play.
  await expect(card).toContainText(/^Story 2 of [3-6]/);
  await expect(card.getByRole("heading")).not.toHaveText(title);
  const from = await year();
  expect(from).toBeLessThan(1500);
  await expect.poll(year).toBeGreaterThan(from);

  // Dragging the map stops them there, and leaves the story.
  await page.mouse.move(900, 300);
  await page.mouse.down();
  await page.mouse.move(850, 340, { steps: 4 });
  await page.mouse.up();
  const stopped = await year();
  const atStory = await placeAtRest(page, town);
  await page.waitForTimeout(WATCH_MS);
  expect(await year()).toBe(stopped);
  await expect(card).toContainText(/^Story 2 of/);

  // Escape ends the tour, on the whole map in the present.
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(page.locator(".timeline-year")).toHaveText("Year 1500");
  const whole = await placeAtRest(page, town);
  expect(whole).not.toEqual(atStory);

  // Records opens the page of the world: who holds what, then its stories. Picking one takes the
  // tour up there.
  await page.getByRole("button", { name: "Records", exact: true }).click();
  const records = page.getByRole("region", { name: "Record holders" });
  await records.getByRole("button", { name: "Largest settlement" }).click();
  await expect(records.getByRole("listitem")).toHaveCount(20);
  const third = page.getByRole("region", { name: "Its stories" }).getByRole("button").nth(2);
  const picked = await third.innerText();
  await third.click();
  await expect(card).toContainText(/^Story 3 of [3-6]/);
  await expect(card.getByRole("heading")).toHaveText(picked);
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);

  // The address leads back to this world without the tour, once it says the present again.
  await expect(page).toHaveURL(/[#&]year=1500/);
  await page.reload();
  await expect(map(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => window.__palimpsest !== undefined);
  await page.waitForTimeout(WATCH_MS);
  await expect(card).toHaveCount(0);
  const again = await placeAtRest(page, town);
  expect(again.x).toBeCloseTo(whole.x, 3);
  expect(again.y).toBeCloseTo(whole.y, 3);
});
