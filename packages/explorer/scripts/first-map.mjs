// Draws the pictures behind the title of the first screen anew (npm run first-map): with the map's
// own code, in a browser, from the seed and at the years that src/ui/first-map/first-map.ts names.
// The names on them need the font Palatino Linotype, which Windows has.
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const server = await createServer({ root, mode: "e2e", server: { port: 0 }, logLevel: "warn" });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const { port } = server.httpServer.address();
  await page.goto(`http://localhost:${port}/palimpsest/test-harness.html`);
  await page.waitForFunction(() => globalThis.harnessFirstMap !== undefined);
  const pictures = await page.evaluate(() => [...globalThis.harnessFirstMap()]);
  for (const { file, data } of pictures) {
    const bytes = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
    await writeFile(new URL(`../src/ui/first-map/${file}`, import.meta.url), bytes);
    console.log(`${file}: ${Math.round(bytes.length / 1024)} KB`);
  }
} finally {
  await browser.close();
  await server.close();
}
