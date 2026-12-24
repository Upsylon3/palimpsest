import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { generateTiny, hook, map } from "./helpers.js";

// The worlds kept in the browser: through reloads, updates of the app and a full disk.

/** Packing, storing and downloading are the browser's own work: these run in Firefox as well. */
const ENGINES = { tag: "@engines" };

const seedLine = (page: Page) => page.getByText(/^Seed "/);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const listed = (page: Page) =>
  page.getByRole("list", { name: "Your worlds" }).getByRole("listitem");
/** The version of the generator, as the source has it: this file runs in Node, without the core. */
const VERSION = /"(.+)"/.exec(
  readFileSync(new URL("../../core/src/version.ts", import.meta.url), "utf8"),
)![1]!;
const FEN = fileURLToPath(
  new URL("../../core/test/fixtures/worlds/format-1.palimpsest", import.meta.url),
);

/** Waits until the worker has stored a world: from then on a reload finds it. */
const stored = (page: Page, id: string) =>
  expect.poll(() => page.evaluate(isStored, id)).toBe(true);

const isStored = async (id: string): Promise<boolean> => {
  if ((await indexedDB.databases()).length === 0) return false;
  const opening = indexedDB.open("palimpsest-worlds");
  await new Promise((done) => (opening.onsuccess = done));
  const key = opening.result.transaction("records").objectStore("records").getKey(id);
  await new Promise((done) => (key.onsuccess = done));
  opening.result.close();
  return key.result !== undefined;
};

/** A name with what a careless file name, file or page would trip over. */
const NAME = `Île d'"Or" <b>`;

test("a world kept by an earlier version opens from its link as it was", async ({ page }) => {
  const file = readFileSync(FEN);
  // Stored as version 0.4.1 does it, before the app is there: this is what must go on being read.
  await page.route("**/before", (route) => route.fulfill({ contentType: "text/html", body: "" }));
  await page.goto("before");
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

test(
  "a reload brings the world back without making it again, still saved",
  ENGINES,
  async ({ page }) => {
    await generateTiny(page, "kept");
    await button(page, "Save").click();
    await expect(button(page, "Saved")).toBeVisible();
    const realms = await hook(page, "realmNames");
    await page.addInitScript(() => {
      const look = (): void => {
        const { dataset } = document.documentElement;
        if (document.querySelector(".generating")) dataset.made = "yes";
        if (document.querySelector("button.save")?.textContent === "Save") dataset.unsaved = "yes";
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await expect(map(page)).toBeVisible();
    await expect(button(page, "Saved")).toBeVisible();
    expect(await hook(page, "realmNames")).toEqual(realms);
    // Not even for a moment did it look like a new world, or like one not saved.
    expect(await page.locator("html").getAttribute("data-made")).toBeNull();
    expect(await page.locator("html").getAttribute("data-unsaved")).toBeNull();
  },
);

test("Save says when the browser has no room, and the map goes on", async ({ page }) => {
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
  await expect(button(page, "Save")).toBeFocused();
});

test("a browser that blocks a site's data shows the app all the same", async ({ page }) => {
  await page.addInitScript(() => {
    function refuse(): never {
      throw new DOMException("The operation is insecure.", "SecurityError");
    }
    Object.assign(window, { BroadcastChannel: refuse });
    IDBFactory.prototype.open = refuse;
  });
  await generateTiny(page, "unkept");
  await button(page, "Save").click();
  await expect(page.getByText(/does not let Palimpsest keep worlds/)).toBeVisible();
});

test("the start page lists the kept worlds, to open, name, save and delete", async ({
  page,
  context,
}) => {
  await generateTiny(page, "first");
  await button(page, "New world").click();
  await expect(listed(page)).toHaveCount(1);
  await generateTiny(page, "second");
  await button(page, "New world").click();
  await expect(listed(page)).toHaveCount(2);
  await expect(listed(page).first()).toContainText(
    `seed "second" · tiny · 400 years · v${VERSION}`,
  );

  // A name saves the world, and stays with it.
  const first = listed(page).last();
  await first.getByRole("button", { name: /^Rename/ }).click();
  await page.keyboard.type(NAME);
  await page.keyboard.press("Enter");
  await expect(first.getByRole("heading")).toHaveText(NAME);
  await expect(first).toContainText("· saved");
  // The list changes in silence: this line is for those who cannot see it.
  const said = page.locator(".worlds").getByRole("status");
  await expect(said).toHaveText(/ is now called Île d'"Or" <b>$/);
  await first.getByRole("button", { name: /^Open/ }).click();
  await expect(seedLine(page)).toHaveText(/^Seed "first"/);
  await expect(button(page, "Saved")).toBeVisible();

  // Deleted in one tab, a world can still be saved from the map of another.
  const other = await context.newPage();
  await generateTiny(other, "second");
  await button(page, "New world").click();
  await expect(listed(page).first()).toContainText('seed "second"');
  const second = listed(page).filter({ hasText: 'seed "second"' });
  // One world asks at a time, so that an answer never lands on another.
  await listed(page)
    .last()
    .getByRole("button", { name: /^Delete:/ })
    .click();
  await second.getByRole("button", { name: /^Delete:/ }).focus();
  // Pressed for a while: that does not also answer the question.
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.getByRole("button", { name: /^Delete for good:/ })).toHaveCount(1);
  await second.getByRole("button", { name: /^Delete for good:/ }).click();
  await expect(listed(page)).toHaveCount(1);
  await expect(listed(page).getByRole("button", { name: /^Open/ })).toBeFocused();
  await expect(said).toHaveText(/ is deleted$/);
  await button(other, "Save").click();
  await expect(listed(page).first()).toContainText(/seed "second" .* saved/);
});

test(
  "a world of an earlier version opens from a file, and leaves as one",
  ENGINES,
  async ({ page, browser }) => {
    const open = (at: Page, file: string) => at.getByLabel("Open a file").setInputFiles(file);
    await page.goto("?tour=off");
    await open(page, FEN);
    for (const again of [false, true]) {
      if (again) await page.reload();
      await expect(seedLine(page)).toHaveText('Seed "fen" · tiny · v0.3.0');
      await expect(page.getByText(/^This link was made with/)).toBeHidden();
      await expect(button(page, "Save")).toBeVisible();
      await stored(page, "0.3.0/tiny/800/fen");
    }
    await button(page, "New world").click();
    await listed(page).getByRole("button", { name: "Rename: Teseisauch" }).click();
    await page.keyboard.type(NAME);
    await page.keyboard.press("Enter");
    const download = page.waitForEvent("download");
    await listed(page)
      .getByRole("button", { name: `Download: ${NAME}` })
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.palimpsest$/);

    const elsewhere = await (await browser.newContext()).newPage();
    await elsewhere.goto("?tour=off");
    await open(elsewhere, await file.path());
    await expect(seedLine(elsewhere)).toHaveText('Seed "fen" · tiny · v0.3.0');
    await button(elsewhere, "New world").click();
    await expect(listed(elsewhere).getByRole("heading")).toHaveText(NAME);
  },
);

test("a file that is not a world is refused in a sentence", async ({ page }) => {
  await page.goto("");
  const buffer = Buffer.from("Dear diary,\nno world today.");
  await page
    .getByLabel("Open a file")
    .setInputFiles({ name: "diary.txt", mimeType: "text/plain", buffer });
  await expect(page.getByRole("alert")).toHaveText(
    "diary.txt could not be opened. It is not a Palimpsest world.",
  );
  await button(page, "Back").click();
  await expect(button(page, "New world")).toBeVisible();
});
