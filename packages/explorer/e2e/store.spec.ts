import { expect, test, type Page } from "@playwright/test";

// The store of kept worlds on its own, with stand-ins for the worlds: each browser has its own way
// of keeping data, and of refusing to.

declare global {
  interface Window {
    harnessStore: typeof import("../src/saves/store.js");
  }
}

const MB = 1_000_000;

/** Keeps a world of `bytes` random bytes for each name, one after the other; "!" saves it. */
const keep = (page: Page, names: string[], bytes: number): Promise<void> =>
  page.evaluate(
    async ([names, bytes]) => {
      for (const [opened, name] of names.entries()) {
        const record = new Uint8Array(bytes);
        for (let at = 0; at < bytes; at += 65_536)
          crypto.getRandomValues(record.subarray(at, at + 65_536));
        const facts = { seed: name, size: "tiny", years: 800, version: "0.0.0" } as const;
        const saved = name.endsWith("!");
        const world = { id: name, name, ...facts, saved, opened, picture: null };
        await window.harnessStore.keepWorld(world, record.buffer);
      }
    },
    [names, bytes] as const,
  );

/** The names of the kept worlds, the one opened last first. */
const names = (page: Page): Promise<string[]> =>
  page.evaluate(async () => (await window.harnessStore.listWorlds()).map((w) => w.name));

test("keeps the saved worlds and the last five of the others, records and all", async ({
  page,
}) => {
  await page.goto("test-harness.html");
  await keep(page, ["a!", "b", "c", "d", "e", "f", "g"], 1000);
  await page.reload();
  expect(await names(page)).toEqual(["g", "f", "e", "d", "c", "a!"]);
  const sizes = await page.evaluate(() =>
    Promise.all(
      ["a!", "b", "c"].map(
        async (id) => (await window.harnessStore.readRecord(id))?.byteLength ?? null,
      ),
    ),
  );
  expect(sizes).toEqual([1000, null, 1000]);
});

test("without room, the unsaved worlds make way for a new one", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "has no setting for how much a site may store");
  await page.goto("test-harness.html");
  // Firefox gets its limit of 10 MB from its project's settings.
  if (browserName === "chromium") {
    const { origin } = new URL(page.url());
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 10 * MB });
  }
  await keep(page, ["a!", "b", "c", "d"], 3 * MB);
  const kept = await names(page);
  expect(kept).toContain("d");
  expect(kept).toContain("a!");
  expect(kept).not.toContain("b");
});
