import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { generateTiny, hook, map } from "./helpers.js";

// The worlds kept in the browser: through reloads, updates of the app and a full disk.

const seedLine = (page: Page) => page.getByText(/^Seed "/);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a world kept by an earlier version opens from its link as it was", async ({ page }) => {
  const file = readFileSync(
    new URL("../../core/test/fixtures/worlds/format-1.palimpsest", import.meta.url),
  );
  await page.goto("?tour=off");
  // Stored as version 0.4.1 does it, but not by the app: this is what must go on being read.
  await page.evaluate(
    async (packed) => {
      const opening = indexedDB.open("palimpsest-worlds", 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore("worlds", { keyPath: "id" });
        opening.result.createObjectStore("records");
      };
      await new Promise((done) => (opening.onsuccess = done));
      const t = opening.result.transaction(["worlds", "records"], "readwrite");
      const id = "0.3.0/tiny/800/fen";
      const facts = { name: "Fen", seed: "fen", size: "tiny", years: 800, version: "0.3.0" };
      t.objectStore("worlds").put({ id, ...facts, saved: false, opened: 1, picture: null });
      t.objectStore("records").put(new Uint8Array(packed).buffer, id);
      await new Promise((done) => (t.oncomplete = done));
      opening.result.close();
    },
    [...file.subarray(file.indexOf(10) + 1)],
  );
  await page.goto("?tour=off#seed=fen&size=tiny&years=800&v=0.3.0&year=400");
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(seedLine(page)).toHaveText('Seed "fen" · tiny · v0.3.0');
    expect(await hook(page, "year")).toBe(400);
    await expect(page.getByText(/^This link was made with/)).toBeHidden();
  }
});

test("a reload brings the world back without making it again, still saved", async ({ page }) => {
  await generateTiny(page, "kept");
  await button(page, "Save").click();
  await expect(button(page, "Saved")).toBeVisible();
  const realms = await hook(page, "realmNames");
  await page.addInitScript(() => {
    const look = (): void => {
      if (document.querySelector(".stages")) document.documentElement.dataset.made = "yes";
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(map(page)).toBeVisible();
  await expect(button(page, "Saved")).toBeVisible();
  expect(await hook(page, "realmNames")).toEqual(realms);
  expect(await page.locator("html").getAttribute("data-made")).toBeNull();
});

test("Save says when the browser has no room, and the map goes on", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only its tools can take the room away");
  await page.goto("");
  const { origin } = new URL(page.url());
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 20_000 });
  await generateTiny(page, "full");
  await button(page, "Save").click();
  await expect(page.getByText(/no room left/)).toBeVisible();
  await expect(button(page, "Save")).toBeVisible();
  await button(page, "Dismiss").click();
  await expect(page.getByText(/no room left/)).toBeHidden();
});
