import type { EntityKind } from "@palimpsest/core";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  details,
  generate,
  generateTiny,
  hook,
  hoverText,
  labelInk,
  map,
  nextFrames,
  openSettings,
  placeAtRest,
  placeOnScreen,
  type Ref,
} from "./helpers.js";

const slider = (page: Page) => page.getByRole("slider", { name: "Year" });
const yearText = (page: Page) => page.locator(".timeline-year");

test("year 0 has no realm tint and names the people with No realm; the present has tint", async ({
  page,
}) => {
  await generateTiny(page, "e2e-history");
  await expect(slider(page)).toHaveValue("400");
  await expect(yearText(page)).toHaveText("Year 400");
  await expect.poll(() => hook(page, "tintPixels")).toBeGreaterThan(100);

  await slider(page).fill("0");
  await expect(yearText(page)).toHaveText("Year 0");
  await expect.poll(() => hook(page, "year")).toBe(0);
  await expect.poll(() => hook(page, "tintPixels")).toBe(0);

  // Over a cradle the card names the province and its people and says No realm; where nobody lives,
  // Uninhabited.
  let cradle: string | null = null;
  let empty: string | null = null;
  for (let j = 1; j <= 14 && cradle === null; j++) {
    for (let i = 1; i <= 14 && cradle === null; i++) {
      const text = await hoverText(page, i / 15, j / 15);
      if (text === null || !/mm\/yr/.test(text)) continue;
      expect(text).not.toMatch(/Ruled by (Kingdom|Chiefdom|City|[\w' ]+ Empire)/);
      if (/Ruled by No realm/.test(text)) cradle = text;
      else if (/Ruled by Uninhabited/.test(text)) empty ??= text;
    }
  }
  expect(cradle, "no cradle found on the grid").not.toBeNull();
  expect(cradle).toMatch(/^\S.* province Ruled by/);
  expect(cradle).toMatch(/People \S+/);
  if (empty !== null) expect(empty).not.toMatch(/People /);

  await page.getByRole("button", { name: "Present" }).click();
  await expect(yearText(page)).toHaveText("Year 400");
  await expect.poll(() => hook(page, "tintPixels")).toBeGreaterThan(100);
});

test("route pixels appear at the present on a standard world and not at year 0", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await generate(page, "palimpsest");
  // The present has routes open (a dozen or more on this world), drawn from the second zoom level.
  expect(await hook(page, "routePixels")).toBeGreaterThan(100);
  await page.evaluate(() => window.__palimpsest!.setYear(0));
  await expect.poll(() => hook(page, "year")).toBe(0);
  expect(await hook(page, "routePixels")).toBe(0);
});

test("dragging the slider to the middle and back never leaves the map blank", async ({ page }) => {
  await generateTiny(page, "e2e-drag");
  // Watch every animation frame: the map canvas must always hold land, sea and ink.
  await page.evaluate(() => {
    const seen = { frames: 0, worst: { land: 1e9, sea: 1e9, ink: 1e9 } };
    (window as unknown as { __watch: { seen: typeof seen; stop(): void } }).__watch = {
      seen,
      stop: () => (stopped = true),
    };
    let stopped = false;
    const canvas = document.querySelector<HTMLCanvasElement>(".map-canvas")!;
    const ctx = canvas.getContext("2d")!;
    const near = (a: number, b: number): boolean => Math.abs(a - b) <= 12;
    const tick = (): void => {
      if (stopped) return;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let land = 0;
      let sea = 0;
      let ink = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i]!;
        const g = data[i + 1]!;
        const b = data[i + 2]!;
        if (r + g + b < 330) ink++;
        else if (near(r, 203) && near(g, 210) && near(b, 203)) sea++;
        else if (r - b > 20) land++;
      }
      seen.frames++;
      seen.worst.land = Math.min(seen.worst.land, land);
      seen.worst.sea = Math.min(seen.worst.sea, sea);
      seen.worst.ink = Math.min(seen.worst.ink, ink);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // Let the first full frame settle, so the watch starts from a drawn map.
  await expect.poll(() => hook(page, "tintPixels")).toBeGreaterThan(100);
  await nextFrames(page);

  const box = (await slider(page).boundingBox())!;
  const at = (fraction: number): number => box.x + 8 + (box.width - 16) * fraction;
  const y = box.y + box.height / 2;
  await page.mouse.move(at(1), y);
  await page.mouse.down();
  // A fast drag: to the middle in a few big jumps, then straight back.
  for (const f of [0.9, 0.7, 0.55, 0.5, 0.52, 0.8, 1]) await page.mouse.move(at(f), y);
  await page.mouse.up();
  await expect.poll(() => hook(page, "year")).toBe(400);
  await expect(slider(page)).toHaveValue("400");
  await nextFrames(page);

  const seen = await page.evaluate(() => {
    const w = (window as unknown as { __watch: { seen: unknown; stop(): void } }).__watch;
    w.stop();
    return w.seen as { frames: number; worst: { land: number; sea: number; ink: number } };
  });
  expect(seen.frames).toBeGreaterThan(5);
  expect(seen.worst.land).toBeGreaterThan(200);
  expect(seen.worst.sea).toBeGreaterThan(200);
  expect(seen.worst.ink).toBeGreaterThan(20);
});

test("the keyboard steps the year: arrows by 1, Page Up and Page Down by 10, Home and End", async ({
  page,
}) => {
  await generateTiny(page, "e2e-keys");
  const year = (): Promise<number> => hook(page, "year");
  await slider(page).focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(year).toBe(399);
  await page.keyboard.press("ArrowDown");
  await expect.poll(year).toBe(398);
  await page.keyboard.press("PageDown");
  await expect.poll(year).toBe(388);
  await page.keyboard.press("PageUp");
  await expect.poll(year).toBe(398);
  await page.keyboard.press("ArrowRight");
  await expect.poll(year).toBe(399);
  await page.keyboard.press("Home");
  await expect.poll(year).toBe(0);
  await page.keyboard.press("PageDown"); // never below the dawn
  await nextFrames(page);
  expect(await year()).toBe(0);
  await page.keyboard.press("End");
  await expect.poll(year).toBe(400);
  await expect(yearText(page)).toHaveText("Year 400");
});

test("the years play from the dawn, and stop at the present or at a year the reader picks", async ({
  page,
}) => {
  await generateTiny(page, "e2e-play");
  const year = (): Promise<number> => hook(page, "year");
  const play = page.getByRole("button", { name: "Play the years" });
  await play.click();
  await expect.poll(year).toBeLessThan(200);
  const seen = await year();
  await expect.poll(year).toBeGreaterThan(seen);
  await page.getByRole("button", { name: "Back 1 year" }).click();
  await expect(play).toBeVisible();
  const picked = await year();
  await nextFrames(page);
  expect(await year()).toBe(picked);

  await slider(page).fill("350");
  await expect.poll(year).toBe(350);
  await map(page).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Stop the years" })).toBeVisible();
  await expect.poll(year).toBe(400);
  await expect(play).toBeVisible();
});

test("the buttons step by 10 and 1 and go to the present; each has an accessible name", async ({
  page,
}) => {
  await generateTiny(page, "e2e-buttons-year");
  const year = (): Promise<number> => hook(page, "year");
  await page.getByRole("button", { name: "Back 10 years" }).click();
  await expect.poll(year).toBe(390);
  await page.getByRole("button", { name: "Back 1 year" }).click();
  await expect.poll(year).toBe(389);
  await page.getByRole("button", { name: "Forward 1 year" }).click();
  await expect.poll(year).toBe(390);
  await page.getByRole("button", { name: "Forward 10 years" }).click();
  await expect.poll(year).toBe(400);
  // At the present a forward step stays there.
  await page.getByRole("button", { name: "Forward 10 years" }).click();
  await nextFrames(page);
  expect(await year()).toBe(400);
  await page.getByRole("button", { name: "Back 10 years" }).click();
  await page.getByRole("button", { name: "Present" }).click();
  await expect.poll(year).toBe(400);
  await expect(yearText(page)).toHaveText("Year 400");
  // The year text is not announced on every change; a status region says it after a button press.
  await expect(page.getByRole("group", { name: "Timeline" }).getByRole("status")).toHaveText(
    "Year 400",
  );
  await expect(yearText(page)).not.toHaveAttribute("aria-live", /.+/);
});

test("the hover panel names the settlement under the pointer, the province, the realm and the people", async ({
  page,
}) => {
  await generateTiny(page, "e2e-hover-names");
  const drawn = await hook(page, "drawnSettlements");
  const box = (await map(page).boundingBox())!;
  // Symbols well clear of the controls (the buttons, the timeline bar, the panel's corner).
  const clear = drawn.filter(
    (s) => s.x > 150 && s.x < box.width - 300 && s.y > 60 && s.y < box.height - 200,
  );
  const town = clear.find((s) => s.role !== "Ruins");
  expect(town, `a drawn settlement clear of the controls among ${drawn.length}`).toBeDefined();
  await page.mouse.move(box.x + town!.x, box.y + town!.y);
  await nextFrames(page);
  const text = (await details(page).innerText()).replace(/\s+/g, " ");
  expect(text).toMatch(/^(?!Unnamed).+ province Ruled by \S+/);
  expect(text).toMatch(/People \S+/);
  const its = text.slice(text.indexOf(`${town!.role} ${town!.name}, `));
  expect(its).toMatch(/, [\d,]+ people/);

  // The overlay tile drawn with and without the symbols differs under this symbol (borders,
  // coasts and rivers are in both and cancel), and not on open ground far from every symbol but
  // those of a volcano or a landmark.
  const probe = (x: number, y: number): Promise<number> =>
    page.evaluate(([px, py]) => window.__palimpsest!.symbolInkAt(px, py), [x, y] as const);
  expect(await probe(town!.x, town!.y)).toBeGreaterThan(5);
  const open = [];
  for (let gx = 160; gx < box.width - 300; gx += 40) {
    for (let gy = 70; gy < box.height - 200; gy += 40) {
      if (drawn.every((s) => Math.hypot(s.x - gx, s.y - gy) > 60)) open.push([gx, gy] as const);
    }
  }
  expect(open.length, "points far from every drawn symbol").toBeGreaterThan(3);
  const inks = [];
  for (const [gx, gy] of open) inks.push(await probe(gx, gy));
  expect(inks.filter((ink) => ink > 0).length / inks.length).toBeLessThan(0.1);

  // 11 px away from a symbol with no other drawn within 40 px the settlement is gone.
  const alone = clear.find((a) =>
    drawn.every((b) => a === b || Math.hypot(a.x - b.x, a.y - b.y) > 40),
  );
  expect(alone, "a drawn settlement with none near it").toBeDefined();
  await page.mouse.move(box.x + alone!.x + 11, box.y + alone!.y);
  await nextFrames(page);
  await expect(details(page)).toBeVisible();
  // Its row, that is: a house named after its seat may still name the place (the ruler's row).
  expect((await details(page).innerText()).replace(/\s+/g, " ")).not.toContain(
    `${alone!.role} ${alone!.name.replace("Ruins of ", "")}`,
  );
});

test("a fast burst of range input events within one frame applies the latest year once", async ({
  page,
}) => {
  await generateTiny(page, "e2e-throttle");
  await nextFrames(page);
  await hook(page, "resetYearApplications");
  // Fifty input events inside one animation frame, from 399 down to 350.
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => {
          const input = document.querySelector<HTMLInputElement>("#timeline-range")!;
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
          for (let v = 399; v >= 350; v--) {
            set.call(input, String(v));
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
          done();
        }),
      ),
  );
  await expect.poll(() => hook(page, "year")).toBe(350);
  await nextFrames(page);
  // The timeline handed the map one year (the latest), not fifty.
  expect(await hook(page, "yearApplications")).toBe(1);
  await expect(yearText(page)).toHaveText("Year 350");
});

test("the corner of the info panel is clear of names from the start: the first hover loses none", async ({
  page,
}) => {
  await generateTiny(page, "e2e-corner");
  await expect.poll(() => labelInk(page)).toBeGreaterThan(500);
  await nextFrames(page);
  const before = await labelInk(page);
  // None of it is in the corner the panel will take.
  const panel = (await page.locator(".hover-sizer").boundingBox())!;
  const inCorner = await page.locator(".label-canvas").evaluate((canvas: HTMLCanvasElement, r) => {
    const k = canvas.width / canvas.clientWidth;
    const { data } = canvas
      .getContext("2d")!
      .getImageData(r.x * k, r.y * k, r.width * k, r.height * k);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 0) n++;
    return n;
  }, panel);
  expect(inCorner).toBe(0);
  // The hover shows the panel at its tallest, and the names stay as they were.
  expect(await hoverText(page, 0.5, 0.5)).not.toBeNull();
  await nextFrames(page);
  expect(await labelInk(page)).toBe(before);
  const shown = (await details(page).boundingBox())!;
  expect(shown.x).toBeCloseTo(panel.x, 0);
  expect(shown.width).toBeCloseTo(panel.width, 0);
  expect(shown.height).toBeLessThanOrEqual(panel.height + 0.5);
});

const open = (page: Page, kind: EntityKind, id: number): Promise<void> =>
  page.evaluate((ref) => window.__palimpsest!.openPage(ref), { kind, id });
const openWorldPage = (page: Page): Promise<void> => open(page, "world", 0);
const opened = (page: Page): Promise<Ref | null> => hook(page, "openedPage");
const panel = (page: Page) => page.getByRole("complementary", { name: "Page" });
const pageTitle = (page: Page) => panel(page).getByRole("heading", { level: 2 });
/** The value cell of a key fact on the open page. */
const fact = (page: Page, label: string) =>
  panel(page)
    .locator("dl > div")
    .filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) })
    .locator("dd");

/** The links of a fact to what it names, and not the one that says why it is so. */
const factLink = (page: Page, label: string) => fact(page, label).locator("a:not(.event-why)");

test("clicking a city opens its page; its realm link opens the realm; Back returns; year 0 says not yet founded", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  const drawn = await hook(page, "drawnSettlements");
  const box = (await map(page).boundingBox())!;
  // Symbols clear of the controls and of the panel, which will take the right 380 px.
  const clear = drawn.filter(
    (s) =>
      s.role !== "Ruins" &&
      s.x > 150 &&
      s.x < box.width - 420 &&
      s.y > 60 &&
      s.y < box.height - 200,
  );
  expect(
    clear.length,
    `drawn settlements clear of the controls among ${drawn.length}`,
  ).toBeGreaterThan(0);

  // The first whose page names a realm (a village on no one's land has none).
  let city: (typeof clear)[number] | undefined;
  for (const s of clear) {
    await page.mouse.click(box.x + s.x, box.y + s.y);
    await expect(pageTitle(page)).toHaveText(s.name);
    if ((await factLink(page, "Realm").count()) > 0) {
      city = s;
      break;
    }
  }
  expect(city, "a clicked settlement ruled by a realm").toBeDefined();
  await expect(panel(page)).toBeVisible();
  await expect(fact(page, "Population")).toContainText(/\d/);

  const realmLink = factLink(page, "Realm");
  const realmName = (await realmLink.innerText()).trim();
  await realmLink.click();
  await expect(pageTitle(page)).toHaveText(realmName);
  await expect(fact(page, "Capital")).toBeVisible();

  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(city!.name);
  await panel(page).getByRole("button", { name: "Forward", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(realmName);
  await panel(page).getByRole("button", { name: "Back", exact: true }).click();

  await slider(page).fill("0");
  await expect.poll(() => hook(page, "year")).toBe(0);
  await expect(pageTitle(page)).toHaveText(city!.name);
  await expect(panel(page)).toContainText(/Not yet founded — founded in Year \d+/);
  await expect(fact(page, "Population")).toHaveCount(0);

  await panel(page).getByRole("button", { name: "Close page" }).click();
  await expect(panel(page)).toHaveCount(0);
});

test("from a realm page to why its ruler rules, then to the ruler, dynasty and back", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  const arms = panel(page).getByRole("img", { name: /^Arms of / });
  // The first realm with a ruler of a house at the present: its page shows that house's arms.
  let realm = "";
  for (let id = 0; id < 40 && realm === ""; id++) {
    await open(page, "realm", id);
    await expect(fact(page, "Form")).toBeVisible();
    if ((await fact(page, "Ruler").count()) > 0 && (await arms.count()) > 0) {
      realm = (await pageTitle(page).innerText()).trim();
    }
  }
  expect(realm, "a realm ruled by a house at the present").not.toBe("");
  await expect(fact(page, "Succession")).toContainText(/: the /);
  await expect(panel(page).getByRole("heading", { name: "Rulers" })).toBeVisible();

  const rulerLink = factLink(page, "Ruler");
  const ruler = (await rulerLink.innerText()).trim();
  // The page opens with what the realm is, and a fact leads to the event that made it so.
  const lead = panel(page).locator(".page-lead");
  await expect(lead).toContainText(`${realm} rules`);
  await expect(lead).toContainText(`under ${ruler}`);
  await fact(page, "Ruler")
    .getByRole("link", { name: /^Why: the / })
    .click();
  await expect(pageTitle(page)).toHaveText(/ in Year \d+$/);
  await expect(lead).toContainText(ruler.split(" ")[0]!);
  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await rulerLink.click();
  await expect(pageTitle(page)).toHaveText(ruler);
  await expect(fact(page, "Born")).toContainText(/Year \d+/);
  await expect(panel(page).locator("dt", { hasText: /^Titles?$/ })).toHaveCount(1);

  const houseLink = fact(page, "House").getByRole("link");
  const house = (await houseLink.innerText()).trim();
  await houseLink.click();
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${house}$`, "i"));
  await expect(fact(page, "Arms")).toContainText(/^[A-Z][a-z]/);
  await expect(panel(page).getByRole("img").first()).toBeVisible();
  const tree = panel(page).getByRole("tree", { name: /^Family tree of / });
  await expect(tree).toBeVisible();
  await expect(tree.getByRole("treeitem").first()).toBeVisible();

  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(ruler);
  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(realm);
});

test("an event's page tells why: a cause that is an earlier event is a link that opens that event", async ({
  page,
}) => {
  await generateTiny(page, "e2e-why");
  // A battle whose one cause is an earlier event (the war it belongs to), found by the hook.
  const battle = (await hook(page, "battleWithOneCause"))!;
  expect(battle, "the world has such a battle").not.toBeNull();
  await open(page, "event", battle.id);
  await expect(pageTitle(page)).toHaveText(new RegExp(`^The .+ in Year ${battle.year}$`));
  await expect(fact(page, "Year")).toHaveText(`Year ${battle.year}`);
  const cause = fact(page, "Because").getByRole("link");
  await expect(cause, "the cause is a link").toHaveCount(1);
  const target = Number((await cause.getAttribute("href"))!.replace("#event-", ""));
  expect(target).toBe(battle.cause);
  // The cause reads "the ... in Year N" and its page's title reads "The ... in Year N".
  const causeText = (await cause.innerText()).trim();
  const causeYear = Number(/ in Year (\d+)$/.exec(causeText)?.[1]);
  const effectYear = Number((await fact(page, "Year").innerText()).replace("Year ", ""));
  expect(causeYear, "the cause is strictly before its effect").toBeLessThan(effectYear);
  await cause.click();
  await expect.poll(() => opened(page)).toEqual({ kind: "event", id: battle.cause });
  await expect(pageTitle(page)).toHaveText(causeText.charAt(0).toUpperCase() + causeText.slice(1));
  await expect(fact(page, "Year")).toHaveText(`Year ${causeYear}`);
});

test("the keyboard follows a link, the focus is on the new title, and Escape closes and gives the focus back", async ({
  page,
}) => {
  await generateTiny(page, "e2e-why");
  await map(page).focus();
  await openWorldPage(page);
  await expect(pageTitle(page)).toBeFocused();
  const link = panel(page).locator(".page-facts a.page-link").first();
  const name = (await link.innerText()).trim();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(pageTitle(page)).toHaveText(name);
  await expect(pageTitle(page)).toBeFocused();
  // Back is a button that does nothing while it has nowhere to go.
  const backButton = panel(page).getByRole("button", { name: "Back", exact: true });
  await expect(backButton).toHaveAttribute("aria-disabled", "false");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(map(page)).toBeFocused();
});

test("a double click on the map zooms and opens no page", async ({ page }) => {
  await generateTiny(page, "e2e-pages");
  const box = (await map(page).boundingBox())!;
  const scale = (): Promise<string> => page.locator(".scale-label").innerText();
  const before = await scale();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(scale).not.toBe(before);
  await page.waitForTimeout(600);
  await expect(panel(page)).toHaveCount(0);
});

test("the hover panel never overlaps the page panel (900 px and up), and gives way to the sheet below", async ({
  page,
}) => {
  for (const [width, height] of [
    [900, 700],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await generateTiny(page, "e2e-pages");
    await openWorldPage(page);
    await expect(panel(page)).toBeVisible();
    await hoverText(page, 0.3, 0.5);
    await expect(details(page)).toBeVisible();
    const hover = (await details(page).boundingBox())!;
    const sheet = (await panel(page).boundingBox())!;
    expect(
      hover.x + hover.width,
      `${width}: hover panel ends before the page panel`,
    ).toBeLessThanOrEqual(sheet.x);
  }
  await page.setViewportSize({ width: 800, height: 600 });
  await generateTiny(page, "e2e-pages");
  await openWorldPage(page);
  await expect(panel(page)).toBeVisible();
  await hoverText(page, 0.3, 0.2);
  await expect(details(page)).toBeHidden();
});

test("while a page is open no name is drawn under the panel", async ({ page }) => {
  await generateTiny(page, "e2e-pages");
  // The ink of the names inside a rectangle of the window (CSS px).
  const nameInk = (r: { x: number; y: number; width: number; height: number }): Promise<number> =>
    page.locator(".label-canvas").evaluate((c: HTMLCanvasElement, box) => {
      const k = c.width / c.clientWidth;
      const { data } = c
        .getContext("2d")!
        .getImageData(box.x * k, box.y * k, box.width * k, box.height * k);
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) n++;
      return n;
    }, r);
  // Without a page, names are drawn where the panel will be (else this test proves nothing).
  const view = (await page.locator(".label-canvas").boundingBox())!;
  const strip = { x: view.width - 380, y: 0, width: 380, height: view.height };
  await expect.poll(() => nameInk(strip)).toBeGreaterThan(200);
  await openWorldPage(page);
  await expect(panel(page)).toBeVisible();
  await nextFrames(page);
  const rect = (await panel(page).boundingBox())!;
  expect(rect.width).toBeCloseTo(380, 0);
  await expect
    .poll(() =>
      nameInk({ x: rect.x - view.x, y: rect.y - view.y, width: rect.width, height: rect.height }),
    )
    .toBe(0);
  // Closing it gives the names back.
  await panel(page).getByRole("button", { name: "Close page" }).click();
  await expect.poll(() => nameInk(strip)).toBeGreaterThan(200);
});

test("at 800x600 the page is a sheet that leaves the controls reachable and the close button visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await generateTiny(page, "e2e-sheet");
  await openWorldPage(page);
  await expect(panel(page)).toBeVisible();
  await nextFrames(page);
  const close = panel(page).getByRole("button", { name: "Close page" });
  await expect(close).toBeInViewport({ ratio: 1 });
  // Each control is what a click at its centre hits.
  const reachable = async (name: RegExp | string, role: "button" | "slider"): Promise<boolean> => {
    const target = page.getByRole(role, { name }).first();
    await target.scrollIntoViewIfNeeded();
    const b = (await target.boundingBox())!;
    return target.evaluate(
      (el, p) => {
        const hit = document.elementFromPoint(p.x, p.y);
        return hit === el || el.contains(hit);
      },
      { x: b.x + b.width / 2, y: b.y + b.height / 2 },
    );
  };
  expect(await reachable("New world", "button")).toBe(true);
  expect(await reachable("Zoom in", "button")).toBe(true);
  expect(await reachable("Zoom out", "button")).toBe(true);
  expect(await reachable("Year", "slider")).toBe(true);
  expect(await reachable("Present", "button")).toBe(true);
  // The sheet stays inside the window.
  const sheet = (await panel(page).boundingBox())!;
  expect(sheet.x).toBeGreaterThanOrEqual(0);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(800);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(600);
});

const search = (page: Page) => page.getByRole("combobox", { name: "Search the world" });
const hits = (page: Page) => page.getByRole("listbox", { name: "Search results" });

/**
 * A living realm's own name (without "Kingdom of", "Empire" and the like) at the year shown: the
 * first of more than 3 letters, so that its first three letters are not the whole name.
 */
async function aRealmName(page: Page): Promise<string> {
  const names = await hook(page, "realmNames");
  expect(names.length).toBeGreaterThan(0);
  const bare = names
    .map((n) => n.replace(/^(Kingdom|Chiefdom|City) of /, "").replace(/ Empire$/, ""))
    .find((n) => n.length > 3);
  expect(bare, "a living realm with a name of more than 3 letters").toBeDefined();
  return bare!;
}

test("the first three letters of a realm and Enter open that realm's page; closing gives the focus back to the search", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  const prefix = (await aRealmName(page)).slice(0, 3);
  await search(page).fill(prefix);
  await expect(hits(page)).toBeVisible();
  await expect(search(page)).toHaveAttribute("aria-expanded", "true");
  await search(page).press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => opened(page).then((o) => o?.kind)).toBe("realm");
  await expect(pageTitle(page)).toHaveText(new RegExp(`(^|\\s)${prefix}`, "i"));
  await expect(pageTitle(page)).toBeFocused();
  await expect(hits(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(search(page)).toBeFocused();
});

/** Where an entity's place is on the map now, CSS px from its top-left corner. */
test("closing a page recentres the map on what was in the middle of the part left in view", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  await search(page).fill(await aRealmName(page));
  await search(page).press("Enter");
  await expect(panel(page)).toBeVisible();
  const realm = (await opened(page))!;
  expect(realm.kind).toBe("realm");
  const box = (await map(page).boundingBox())!;
  const side = (await panel(page).boundingBox())!;
  // The capital comes to the middle of the map left of the panel...
  const leftMiddle = (side.x - box.x) / 2;
  await expect
    .poll(async () => Math.abs((await placeOnScreen(page, realm))!.x - leftMiddle))
    .toBeLessThan(24);
  // ...and once the panel closes, to the middle of the whole map.
  await panel(page).getByRole("button", { name: "Close page" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect
    .poll(async () => {
      const at = (await placeOnScreen(page, realm))!;
      return Math.hypot(at.x - box.width / 2, at.y - box.height / 2);
    })
    .toBeLessThan(24);
});

test("arrow keys move through the hits and Enter opens the one chosen; a click on a hit opens it too", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  // One letter that most names hold gives several hits.
  await search(page).fill("a");
  const options = hits(page).getByRole("option");
  await expect(options.first()).toBeVisible();
  expect(await options.count()).toBeGreaterThan(2);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await search(page).press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(search(page)).toHaveAttribute(
    "aria-activedescendant",
    (await options.nth(1).getAttribute("id"))!,
  );
  const second = (await options.nth(1).locator(".search-text").innerText()).trim();
  await search(page).press("Enter");
  await expect(pageTitle(page)).toHaveText(second);
  await panel(page).getByRole("button", { name: "Close page" }).click();

  await search(page).fill("a");
  const third = (await options.nth(2).locator(".search-text").innerText()).trim();
  await options.nth(2).click();
  await expect(pageTitle(page)).toHaveText(third);
  await expect(pageTitle(page)).toBeFocused();
});

test("search offers the names of the year shown: before a realm exists its page says so", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  const prefix = (await aRealmName(page)).slice(0, 3);
  await slider(page).fill("0");
  await expect.poll(() => hook(page, "year")).toBe(0);
  await search(page).fill(prefix);
  // The realm itself is among the hits, marked as not yet founded, and its page says so.
  const later = hits(page)
    .getByRole("option")
    .filter({ hasText: /, from Year \d+/ });
  await expect(later.first()).toBeVisible();
  await later.first().click();
  await expect(panel(page)).toContainText(/Not yet founded — founded in Year \d+/);
});

test("an empty search shows no list; Escape closes the list and empties the box", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  await search(page).focus();
  await expect(hits(page)).toHaveCount(0);
  await search(page).fill("   ");
  await expect(hits(page)).toHaveCount(0);
  const status = page.locator(".map-search [role=status]");
  await search(page).fill("zzzqx");
  await expect(hits(page)).toHaveCount(0);
  await expect(status).toHaveText("No name matches.");
  await expect(search(page)).not.toHaveAttribute("aria-controls", /.+/);
  await search(page).fill("a");
  await expect(hits(page)).toBeVisible();
  await expect(status).toHaveText(/^(\d+ names? found|First 12 names shown)\.$/);
  await search(page).press("Escape");
  await expect(hits(page)).toHaveCount(0);
  await expect(search(page)).toHaveValue("");
  await expect(search(page)).toBeFocused();
});

test("a page opened with nothing focused hands the focus to the map when it closes", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  await expect(map(page)).not.toBeFocused();
  await openWorldPage(page);
  await expect(pageTitle(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(map(page)).toBeFocused();
});

/**
 * Moves the keyboard focus to the map with Tab: forward from nothing (the map is the first stop),
 * back from a control.
 */
async function tabToMap(page: Page): Promise<void> {
  const onBody = await page.evaluate(() => document.activeElement === document.body);
  for (let i = 0; i < 12; i++) {
    if (await map(page).evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press(onBody ? "Tab" : "Shift+Tab");
  }
  await expect(map(page)).toBeFocused();
}

test("keyboard picks a place: the reticle names what is at the middle and Enter opens it", async ({
  page,
}) => {
  await generateTiny(page, "e2e-search");
  // A realm's page brings its capital to the middle; closing it recentres the whole map on it.
  await search(page).fill(await aRealmName(page));
  await search(page).press("Enter");
  const realm = (await opened(page))!;
  await placeAtRest(page, realm);
  await panel(page).getByRole("button", { name: "Close page" }).click();
  await expect(panel(page)).toHaveCount(0);
  await placeAtRest(page, realm);
  await tabToMap(page);
  await expect(map(page)).toHaveAttribute("data-reticle", "on");
  const row = details(page).locator("div", {
    has: page.locator("dt", { hasText: /^(Village|Town|City)$/ }),
  });
  const name = (await row.locator("dd").innerText()).replace(/, [\d,]+ people$/, "");
  await page.keyboard.press("Enter");
  await expect(pageTitle(page)).toHaveText(name);
  // The pointer takes over from the keys.
  await page.keyboard.press("Escape");
  await expect(map(page)).toBeFocused();
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + 0.5 * box.width, box.y + 0.4 * box.height);
  await page.mouse.move(box.x + 0.5 * box.width + 30, box.y + 0.4 * box.height + 40);
  await expect(map(page)).toHaveAttribute("data-reticle", "off");
});

test("the hover panel follows the reticle as the arrow keys pan", async ({ page }) => {
  await generateTiny(page, "e2e-history");
  await tabToMap(page);
  await expect(details(page)).toBeVisible();
  const before = await details(page).innerText();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(() => details(page).innerText()).not.toBe(before);
});

test("a shared link opens the same world, year and page", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await generateTiny(page, "e2e-share");
  await page.evaluate(() => {
    const h = window.__palimpsest!;
    h.setYear(250);
    h.openPage({ kind: "realm", id: 0 });
  });
  const title = await pageTitle(page).innerText();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());
  expect(link).toMatch(/#seed=e2e-share&size=tiny&years=400&v=[^&]+&year=250&page=realm%3A0$/);

  // A fresh tab skips the start screen and shows the same world, year and page.
  const other = await context.newPage();
  await other.goto(link);
  await expect(map(other)).toBeVisible();
  await expect(other.getByText(/^Seed "e2e-share" · tiny · /)).toBeVisible();
  await expect(yearText(other)).toHaveText("Year 250");
  await expect(pageTitle(other)).toHaveText(title);
  await expect(other.getByText(/^This link was made with version/)).toHaveCount(0);

  // New world forgets the link.
  await other.getByRole("button", { name: "New world" }).click();
  await expect(other.getByRole("heading", { name: "Palimpsest" })).toBeVisible();
  expect(new URL(other.url()).hash).toBe("");
});

test("an older version shows the notice", async ({ page }) => {
  await page.goto("#seed=e2e-old&size=tiny&years=400&v=0.0.1&year=100");
  await expect(map(page)).toBeVisible();
  await expect(yearText(page)).toHaveText("Year 100");
  const notice = page.getByText(
    /^This link was made with version 0\.0\.1\. This is version \d+\.\d+\.\d+\S*, so the world may not be the same\.$/,
  );
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toHaveCount(0);
});

// Milestone 3: rulers, houses, faiths and landmarks, end to end.

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Opens the `i`th hit of a search for `words`; false when there are not that many hits. */
async function openHit(page: Page, words: string, i: number): Promise<boolean> {
  await search(page).fill(words);
  const options = hits(page).getByRole("option");
  await expect(options.first()).toBeVisible();
  if (i >= (await options.count())) return false;
  await options.nth(i).click();
  return true;
}

/** Goes from the first ruler listed whose house has a cadet branch to that branch; null when none has. */
async function openCadetBranch(page: Page): Promise<{ ruler: string; branch: string } | null> {
  for (let i = 0; i < 12; i++) {
    if (!(await openHit(page, "ruler", i))) return null;
    await expect.poll(async () => (await opened(page))?.kind).toBe("character");
    const ruler = (await pageTitle(page).innerText()).trim();
    const house = fact(page, "House").getByRole("link");
    if ((await house.count()) === 0) continue;
    await house.click();
    await expect.poll(async () => (await opened(page))?.kind).toBe("dynasty");
    const tree = panel(page).getByRole("tree", { name: /^Family tree of / });
    await expect(tree.getByRole("treeitem").first()).toBeVisible();
    const cadet = fact(page, "Cadet branches").getByRole("link");
    if ((await cadet.count()) === 0) continue;
    const branch = (await cadet.first().innerText()).trim();
    await cadet.first().click();
    return { ruler, branch };
  }
  return null;
}

test("a standard world: a ruler from search, the house, its tree and a cadet branch; Year 0 says not yet born; a faith and a landmark open", async ({
  page,
}) => {
  test.setTimeout(180_000);
  // Not every world has a ruler of today among a house with a cadet branch: a few are looked through.
  let found: { ruler: string; branch: string } | null = null;
  for (const seed of ["look-2", "look-0", "hello", "a"]) {
    await generate(page, seed);
    found = await openCadetBranch(page);
    if (found !== null) break;
  }
  expect(found, "a listed ruler whose house has a cadet branch").not.toBeNull();
  const { ruler, branch } = found!;
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${escapeRe(branch)}$`, "i"));
  await expect(fact(page, "Senior line").getByRole("link")).toBeVisible();

  // Back to the ruler, then to Year 0: the page says the ruler is not born yet.
  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await panel(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(ruler);
  await slider(page).focus();
  await page.keyboard.press("Home");
  await expect(yearText(page)).toHaveText("Year 0");
  await expect(panel(page)).toContainText(/Not yet born — born in Year \d+/);
  await page.keyboard.press("End");
  await expect(yearText(page)).not.toHaveText("Year 0");

  expect(await openHit(page, "faith", 0)).toBe(true);
  await expect.poll(async () => (await opened(page))?.kind).toBe("religion");
  await expect(fact(page, "Holds sacred")).toContainText(/\w/);
  expect(await openHit(page, "landmark", 0)).toBe(true);
  await expect.poll(async () => (await opened(page))?.kind).toBe("landmark");
  await expect(fact(page, "State")).toContainText(/\w/);
});

test("a shared link reopens a ruler's page and a landmark's page", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await generateTiny(page, "e2e-share");
  for (const [words, kind] of [
    ["ruler", "character"],
    ["landmark", "landmark"],
  ] as const) {
    expect(await openHit(page, words, 0)).toBe(true);
    const ref = (await opened(page))!;
    expect(ref.kind).toBe(kind);
    const title = await pageTitle(page).innerText();
    await page.getByRole("button", { name: "Copy link" }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(new RegExp(`&page=${kind}%3A${ref.id}$`));
    const other = await context.newPage();
    await other.goto(link);
    await expect(pageTitle(other)).toHaveText(title);
    await other.close();
  }
});

/** Brings a landmark under the reticle, zoomed in until its row names it; "" when none comes there. */
async function reachLandmark(page: Page): Promise<string> {
  const landmarkRow = details(page).locator("div", {
    has: page.locator("dt", { hasText: /^Landmark$/ }),
  });
  const box = (await map(page).boundingBox())!;
  for (let i = 0; i < 12; i++) {
    if (!(await openHit(page, "landmark", i))) break;
    const ref = (await opened(page))!;
    // The page pans the map to the landmark, and closing it brings it to the middle, where it
    // stays as the map zooms in: but for one so near the map's edge that it cannot come there.
    await placeAtRest(page, ref);
    await panel(page).getByRole("button", { name: "Close page" }).click();
    await expect(panel(page)).toHaveCount(0);
    const at = await placeAtRest(page, ref);
    if (Math.hypot(at.x - box.width / 2, at.y - box.height / 2) > 1) continue;
    await tabToMap(page);
    for (let z = 0; z < 8 && (await landmarkRow.count()) === 0; z++) {
      await page.keyboard.press("+");
      await nextFrames(page);
    }
    if ((await landmarkRow.count()) === 0) continue;
    return (await landmarkRow.locator("dd").innerText()).replace(/ \((ruined|damaged)\)$/, "");
  }
  return "";
}

test("the keyboard picks a landmark: the reticle names it and Enter opens its page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // It takes a landmark away from every settlement, such as a hillfort, or a settlement wins the
  // reticle. Not every tiny world has one, so a few are looked through.
  let name = "";
  for (const seed of ["e2e-20", "e2e-9", "e2e-14", "e2e-10", "e2e-history"]) {
    await generateTiny(page, seed);
    name = await reachLandmark(page);
    if (name !== "") break;
  }
  expect(name, "a landmark the reticle names").not.toBe("");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await opened(page))?.kind).toBe("landmark");
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${escapeRe(name)}$`, "i"));
});

test("a 3,000-year tiny world opens and its timeline reaches the end", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("?size=tiny&tour=off");
  await openSettings(page);
  await page.getByLabel("Seed").fill("e2e-long");
  const length = page.getByRole("slider", { name: "History length in years" });
  await length.focus();
  await length.press("End");
  await expect(length).toHaveValue("3000");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible({ timeout: 150_000 });
  await slider(page).focus();
  await page.keyboard.press("End");
  await expect(yearText(page)).toHaveText("Year 3000");
  await page.keyboard.press("Home");
  await expect(yearText(page)).toHaveText("Year 0");
});

/** What a name in text has lit up, and what the last frame drew for it (test hook). */
const lit = (page: Page) =>
  page.evaluate(() => {
    const h = window.__palimpsest!;
    return { ref: h.highlighted(), ...h.highlightDrawn() };
  });

/** Opens the first settlement page (by id) whose Realm fact is a link; returns the settlement's name. */
async function aTownInARealm(page: Page): Promise<string> {
  for (let id = 0; id < 60; id++) {
    await open(page, "settlement", id);
    await expect(fact(page, "Role")).toBeVisible();
    if ((await factLink(page, "Realm").count()) > 0) {
      return (await pageTitle(page).innerText()).trim();
    }
  }
  throw new Error("no settlement in a realm among the first 60");
}

test("hovering a realm in a page outlines it on the map", async ({ page }) => {
  await generateTiny(page, "e2e-pages");
  await aTownInARealm(page);
  const realm = factLink(page, "Realm");
  const name = (await realm.innerText()).trim();
  await realm.hover();
  await expect
    .poll(async () => (await lit(page)).names, { message: "the realm's name on the map" })
    .toContain(name);
  expect((await lit(page)).ref?.kind).toBe("realm");
  // The card follows after a pause, tied to the link.
  const card = page.getByRole("tooltip");
  await expect(card).toContainText(name);
  await expect(realm).toHaveAttribute("aria-describedby", (await card.getAttribute("id"))!);
  // Off the name, nothing stays lit and the card goes.
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height - 60);
  await expect.poll(async () => (await lit(page)).ref).toBeNull();
  await expect(card).toHaveCount(0);
});

test("a thing off screen gets an arrow", async ({ page }) => {
  await generateTiny(page, "e2e-pages");
  const town = await aTownInARealm(page);
  // Opening the page brought the town to the middle of what is left in view: zoom in, then drag
  // the map 700 px to the left, which takes the town off the map's left edge.
  await map(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("+");
  const box = (await map(page).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 760, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, y, { steps: 8 });
  await page.mouse.up();
  await panel(page).getByRole("link", { name: town, exact: true }).first().hover();
  await expect.poll(async () => (await lit(page)).arrows.map((a) => a.text)).toEqual([town]);
  const [arrow] = (await lit(page)).arrows;
  expect(arrow!.x).toBeLessThan(box.width / 2);
});

test("a typed year moves the map there", async ({ page }) => {
  await generateTiny(page, "e2e-history");
  await map(page).focus();
  await page.keyboard.press("y");
  const field = page.getByRole("textbox", { name: "Go to year" });
  await expect(field).toBeFocused();
  await field.fill("300");
  await page.keyboard.press("Enter");
  await expect(yearText(page)).toHaveText("Year 300");
  await expect(field).toHaveCount(0);
  await expect(map(page)).toBeFocused();
  await expect.poll(() => page.url()).toContain("year=300");
});

test("a year in an event list moves the timeline and Back returns", async ({ page }) => {
  await generateTiny(page, "e2e-pages");
  await aTownInARealm(page);
  await factLink(page, "Realm").click();
  await expect.poll(async () => (await opened(page))?.kind).toBe("realm");
  const present = (await yearText(page).innerText()).trim();
  const title = (await pageTitle(page).innerText()).trim();
  // An event of an earlier year than the present, so the jump changes the year.
  const years = panel(page).locator(".event-list .year-link");
  let link = years.first();
  for (let i = 0; i < (await years.count()); i++) {
    if ((await years.nth(i).innerText()).trim() !== present) {
      link = years.nth(i);
      break;
    }
  }
  const to = (await link.innerText()).trim();
  await link.click();
  await expect(yearText(page)).toHaveText(to);
  expect((await opened(page))?.kind).toBe("realm");
  await panel(page).getByRole("button", { name: "Back" }).click();
  await expect(yearText(page)).toHaveText(present);
  await expect(pageTitle(page)).toHaveText(title);
  expect((await opened(page))?.kind).toBe("realm");
});

const viewButton = (page: Page, label: string) =>
  page.getByRole("button", { name: `Map view: ${label}` });

test("a map opens painted, on blue-grey water; classic is one key away, and stays the reader's choice", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  const style = (name: string) =>
    page.getByRole("radiogroup", { name: "Map style" }).getByRole("radio", { name });
  /** The share of the map that has the colour of the painted sea. */
  const sea = () =>
    map(page).evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let blue = 0;
      for (let i = 0; i < data.length; i += 4) {
        const near = [203, 210, 203].every((v, k) => Math.abs(data[i + k]! - v) <= 10);
        if (near) blue++;
      }
      return (4 * blue) / data.length;
    });
  await expect(style("Painted")).toBeChecked();
  await expect.poll(sea).toBeGreaterThan(0.2);
  const washed = await hook(page, "tintPixels");
  expect(page.url()).not.toContain("style=");
  await map(page).focus();
  await page.keyboard.press("p");
  await expect(style("Classic")).toBeChecked();
  await expect.poll(() => page.url()).toMatch(/&style=classic(&|$)/);
  await expect.poll(sea).toBeLessThan(0.02);
  // Each realm's whole land has its colour when it is painted, and only its edge when it is not.
  expect(washed).toBeGreaterThan(1.5 * (await hook(page, "tintPixels")));
  // The next world opens as the reader likes it; a link of 1.3 to the painted view still is painted.
  await generateTiny(page, "e2e-share");
  await expect(style("Classic")).toBeChecked();
  const link = page.url().replace(/&style=classic/, "&view=painted");
  await page.goto("about:blank");
  await page.goto(link);
  await expect(style("Painted")).toBeChecked({ timeout: 60_000 });
  await expect(viewButton(page, "Political")).toBeVisible();
});

const legendOf = (page: Page, title: string): Locator =>
  page.getByRole("group", { name: `Legend: ${title}` });

/** The share of the map under the thin paper that lies over everything but what is lit. */
const veiled = (page: Page): Promise<number> =>
  page.locator(".label-canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let some = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) some++;
    return (4 * some) / data.length;
  });

test("a legend lights up what it lists, and leaves it alone in colour through the years", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  await expect(legendOf(page, "Realms, by land")).toBeVisible();
  await map(page).focus();
  await page.keyboard.press("2");
  await expect(viewButton(page, "Faith")).toBeVisible();
  await expect.poll(() => page.url()).toMatch(/&view=faith(&|$)/);
  // It lists the faiths, the largest first; pointing at one makes the rest of the map pale.
  const legend = legendOf(page, "Faiths, by followers");
  const faiths = legend.getByRole("listitem").getByRole("button");
  const first = faiths.first();
  const name = await first.locator(".legend-text").innerText();
  await expect.poll(() => veiled(page)).toBeLessThan(0.5);
  await first.hover();
  await expect(page.getByRole("tooltip")).toContainText(name);
  await expect.poll(() => veiled(page)).toBeGreaterThan(0.8);
  // A click on another leaves it alone in colour, in other years as well.
  const second = faiths.nth(1);
  const all = await hook(page, "tintPixels");
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  const its = await hook(page, "tintPixels");
  expect(its).toBeGreaterThan(0);
  expect(its).toBeLessThan(0.8 * all);
  const chosen = await second.locator(".legend-text").innerText();
  const goTo = (year: number): Promise<void> =>
    page.evaluate((y) => window.__palimpsest!.setYear(y), year);
  await goTo(1300);
  await expect(legend.getByRole("button", { pressed: true })).toContainText(chosen);
  // Escape brings the others back.
  await page.keyboard.press("Escape");
  await expect(legend.getByRole("button", { pressed: true })).toHaveCount(0);
  await goTo(1500);
  await expect.poll(() => hook(page, "tintPixels")).toBe(all);
  // The keyboard does the same: the arrows go through the list, and the light goes with them.
  await page.mouse.move(700, 700);
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(second).toBeFocused();
  await expect.poll(() => veiled(page)).toBeGreaterThan(0.8);
  await page.keyboard.press("Enter");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await legend.getByRole("button", { name: "Show all" }).click();
  await expect(second).toHaveAttribute("aria-pressed", "false");
  // The arrow beside an entry opens its page.
  await legend.getByRole("link", { name: `Page of ${name}` }).click();
  await expect(page.locator(".page-panel").getByRole("heading").first()).toContainText(name);
  // Back to the realms: the other legend, and nothing left lit.
  await page.keyboard.press("Escape");
  await map(page).focus();
  await page.keyboard.press("1");
  await expect(legend).toHaveCount(0);
  await expect.poll(() => veiled(page)).toBeLessThan(0.5);
  // The view button opens the views; a click on one picks it and closes the list.
  await viewButton(page, "Political").click();
  const list = page.getByRole("radiogroup", { name: "Map view" });
  await expect(list.getByRole("radio", { name: "Political" })).toBeFocused();
  await list.getByRole("radio", { name: "Population" }).click();
  await expect(viewButton(page, "Population")).toBeFocused();
  await expect(list).toHaveCount(0);
  await expect(legendOf(page, "People per km²")).toBeVisible();
});

test("the land view lists the climates, and the key lifts the signs it names off the map", async ({
  page,
}) => {
  await generateTiny(page, "e2e-pages");
  await map(page).focus();
  await page.keyboard.press("7");
  const legend = legendOf(page, "Climates, by area");
  await expect(legend).toBeVisible();
  await expect.poll(() => page.url()).toMatch(/&view=land(&|$)/);
  await legend.getByRole("listitem").getByRole("button").first().hover();
  await expect.poll(() => veiled(page)).toBeGreaterThan(0.8);
  // The key opens in the place of the legend. Pointing at a sign makes the rest of the map pale.
  const key = page.getByRole("group", { name: "Key to the map signs" });
  await key.getByRole("button", { name: "Map signs" }).click();
  await expect(legend.getByRole("listitem")).toHaveCount(0);
  await expect.poll(() => veiled(page)).toBeLessThan(0.5);
  const capital = key.getByRole("button", { name: "Capital" });
  await capital.hover();
  await expect.poll(() => veiled(page)).toBeGreaterThan(0.8);
  // A click keeps it so, with the key folded as well, until Escape.
  await capital.click();
  await expect(capital).toHaveAttribute("aria-pressed", "true");
  await legend.getByRole("button", { name: "Climates, by area" }).click();
  await expect(key.getByRole("listitem")).toHaveCount(1);
  await page.mouse.move(700, 700);
  await expect.poll(() => veiled(page)).toBeGreaterThan(0.8);
  await page.keyboard.press("Escape");
  await expect(capital).toHaveCount(0);
  await expect.poll(() => veiled(page)).toBeLessThan(0.5);
});

test("a shared link reopens the view", async ({ page, context }) => {
  await generateTiny(page, "e2e-share");
  await page.evaluate(() => window.__palimpsest!.setView("wealth"));
  await expect.poll(() => page.url()).toMatch(/&view=wealth(&|$)/);
  // Wealth goes by what a person has, until the reader asks what all have.
  const by = (at: Page, name: string) =>
    legendOf(at, "Provinces, by wealth").getByRole("radio", { name });
  await expect(by(page, "Per person")).toBeChecked();
  await by(page, "In all").click();
  await expect.poll(() => page.url()).toMatch(/&view=wealth&wealth=all(&|$)/);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(map(other)).toBeVisible();
  await expect(viewButton(other, "Wealth")).toBeVisible();
  await expect(by(other, "In all")).toBeChecked();
});

test("on a phone the timeline and its buttons have the whole width", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 375, height: 700 });
  await generateTiny(page, "phone");
  const box = async (at: Locator) => (await at.boundingBox())!;
  const bar = await box(page.locator(".bottom-bar"));
  expect((await box(slider(page))).width).toBeGreaterThan(180);
  for (const name of ["Back 10 years", "Present", "Copy link", "Save"]) {
    const button = await box(page.getByRole("button", { name, exact: true }));
    expect(button.x, name).toBeGreaterThanOrEqual(bar.x);
    expect(button.x + button.width, name).toBeLessThanOrEqual(bar.x + bar.width);
  }
  for (const above of [".scale-bar", ".compass"]) {
    const { y, height } = await box(page.locator(above));
    expect(y + height, above).toBeLessThanOrEqual(bar.y);
  }

  // The top row: three things side by side, on one line.
  const newWorld = page.getByRole("button", { name: "New world" });
  const records = page.getByRole("button", { name: "Records", exact: true });
  let end = 0;
  for (const at of [newWorld, page.getByPlaceholder("Search names"), records]) {
    const { x, width } = await box(at);
    expect(x).toBeGreaterThanOrEqual(end);
    end = x + width;
  }
  expect(end).toBeLessThanOrEqual(375);
  expect((await box(newWorld)).height).toBe((await box(records)).height);
  await page.getByPlaceholder("Search names").fill("a");
  const hits = await box(page.locator(".search-drop"));
  expect(hits.x).toBeGreaterThanOrEqual(0);
  expect(hits.x + hits.width).toBeLessThanOrEqual(375);
  await page.getByPlaceholder("Search names").fill("");

  // Copy link answers on its own button, so the one beside it stays under the finger.
  const save = page.getByRole("button", { name: "Save", exact: true });
  const before = await box(save);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  expect(await box(save)).toEqual(before);
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
  });
  await page.getByRole("button", { name: /^Cop(y link|ied)$/ }).click();
  const sentence = await box(page.getByText(/could not be copied/));
  expect(sentence.x).toBeGreaterThanOrEqual(bar.x);
  expect(sentence.x + sentence.width).toBeLessThanOrEqual(bar.x + bar.width);
});

test.describe("by finger on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

  /** The buttons and fields that can be reached now and are less than 40 px high. */
  const tooSmall = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("button, input, [role=option]")].flatMap((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        const hit = document.elementFromPoint(left + width / 2, top + height / 2);
        if (width === 0 || !el.contains(hit) || height >= 39.5) return [];
        return [`${el.getAttribute("aria-label") ?? el.textContent}: ${height}`];
      }),
    );

  test("the town tapped stays in sight above its page, and the map comes back once it closes", async ({
    page,
  }) => {
    await generateTiny(page, "hello");
    expect(await tooSmall(page)).toEqual([]);
    const towns = await hook(page, "drawnSettlements");
    const lowest = towns.reduce((a, b) => (b.y > a.y ? b : a));
    await page.touchscreen.tap(lowest.x, lowest.y);
    await expect(panel(page)).toBeVisible();
    const town = (await opened(page))!;
    expect(town.kind).toBe("settlement");
    const sheet = (await panel(page).boundingBox())!;
    expect(lowest.y).toBeGreaterThan(sheet.y);
    const at = await placeAtRest(page, town);
    expect(at.y).toBeLessThan(sheet.y - 40);
    expect(at.y).toBeGreaterThan(60);
    expect(await tooSmall(page)).toEqual([]);

    await panel(page).getByRole("button", { name: "Close page" }).tap();
    await expect(panel(page)).toBeHidden();
    const back = await placeAtRest(page, town);
    expect(Math.hypot(back.x - lowest.x, back.y - lowest.y)).toBeLessThan(2);
  });

  test("the legend folds once something is chosen in it, and keeps that in sight", async ({
    page,
  }) => {
    await generateTiny(page, "hello");
    const legend = page.getByRole("group", { name: /^Legend: Realms/ });
    await legend.getByRole("button", { name: /^Realms/ }).tap();
    const entries = legend.locator("button.legend-entry");
    expect(await entries.count()).toBeGreaterThan(2);
    const chosen = await entries.nth(1).innerText();
    await entries.nth(1).tap();
    await expect(entries).toHaveCount(1);
    expect(await entries.innerText()).toBe(chosen);
    await legend.getByRole("button", { name: "Show all" }).tap();
    await expect(entries).toHaveCount(0);
  });
});
