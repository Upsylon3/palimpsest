import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { generate, generateTiny, hook, map } from "./helpers.js";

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
/** A small world as a file, with two of its settlements opened. */
const FEN = fileURLToPath(
  new URL("../../core/test/fixtures/worlds/format-8.palimpsest", import.meta.url),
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

/** Makes the record of a kept world one of the first format, which no longer opens. */
const makeOlder = async (id: string): Promise<void> => {
  const opening = indexedDB.open("palimpsest-worlds");
  await new Promise((done) => (opening.onsuccess = done));
  const records = () => opening.result.transaction("records", "readwrite").objectStore("records");
  const through = (bytes: ArrayBuffer, stream: GenericTransformStream): Promise<ArrayBuffer> =>
    new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  const reading = records().get(id);
  await new Promise((done) => (reading.onsuccess = done));
  const record = await through(reading.result, new DecompressionStream("gzip"));
  new DataView(record).setUint32(0, 1, true);
  const packed = await through(record, new CompressionStream("gzip"));
  const writing = records().put(packed, id);
  await new Promise((done) => (writing.onsuccess = done));
  opening.result.close();
};

test("a world in an older form says so, and its seed makes it again", async ({ page }) => {
  await generateTiny(page, "older");
  const realms = await hook(page, "realmNames");
  const id = `${VERSION}/tiny/400/older`;
  await stored(page, id);
  await page.evaluate(makeOlder, id);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("in a form that this one no longer reads.");
  await expect(page.getByText("Its seed makes the very same world.")).toBeVisible();
  await button(page, "Make a world from its seed").click();
  await expect(map(page)).toBeVisible();
  expect(await hook(page, "realmNames")).toEqual(realms);
  await stored(page, id);
  await page.reload();
  await expect(map(page)).toBeVisible();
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

/** Lets the browser keep no more than so many bytes. */
async function leaveRoom(page: Page, quotaSize: number): Promise<void> {
  await page.goto("");
  const { origin } = new URL(page.url());
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Storage.overrideQuotaForOrigin", { origin, quotaSize });
}

test("a planet that finds no room says so by itself, and can be looked at all the same", async ({
  page,
}) => {
  await leaveRoom(page, 20_000);
  await generate(page, "p0", "?size=tiny-planet");
  await expect(page.getByText(/no room to keep this planet/)).toBeVisible();
  await expect(page.getByLabel(/^Globe of/)).toBeVisible();
});

test("Save says when the browser has no room, and the map goes on", async ({ page }) => {
  await leaveRoom(page, 20_000);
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

test("a world opens from a file, and leaves as one", ENGINES, async ({ page, browser }) => {
  const open = (at: Page, file: string) => at.getByLabel("Open a file").setInputFiles(file);
  await page.goto("?tour=off");
  await open(page, FEN);
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(seedLine(page)).toHaveText('Seed "fen" · tiny · v1.5.0');
    await expect(page.getByText(/^This link was made with/)).toBeHidden();
    await expect(button(page, "Save")).toBeVisible();
    await stored(page, "1.5.0/tiny/800/fen");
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
  await expect(seedLine(elsewhere)).toHaveText('Seed "fen" · tiny · v1.5.0');
  await button(elsewhere, "New world").click();
  await expect(listed(elsewhere).getByRole("heading")).toHaveText(NAME);
});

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
