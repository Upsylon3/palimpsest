import { expect, test, type Page } from "@playwright/test";

/** A name the canvas draws, as the hook reports it (`drawnLabels`). */
interface DrawnLabel {
  kind: string;
  /** The name in full. */
  text: string;
  /** The wording drawn: the full name, the name alone, or the lines joined by a space. */
  shown: string;
  ref: { kind: string; id: number };
  x: number;
  y: number;
  /** The rectangle the name covers, CSS px from the map's top-left corner. */
  box: { left: number; top: number; right: number; bottom: number };
}

// The map screen's test hook (src/test-hook.ts), which the e2e build installs.
declare global {
  interface Window {
    __palimpsest?: {
      years: number;
      year(): number;
      setYear(year: number): void;
      timeFitOverlayTiles(): number[];
      setView(view: string): void;
      placedLabels(): { kind: string; text: string }[];
      drawnLabels(): DrawnLabel[];
      labelExclusions(): { left: number; top: number; right: number; bottom: number }[];
      realmShares(): { id: number; name: string; share: number; covered: number }[];
      largestLandmass(): number;
      realmNames(): string[];
      timeLabelPlacement(warm: boolean): { ms: number; placed: number };
    };
  }
}

const LAND = [239, 228, 198];
const SEA = [224, 212, 182];
const TOLERANCE = 12;

const map = (page: Page) => page.getByLabel(/^Map of the world/);
const scaleLabel = (page: Page) => page.getByRole("group", { name: "Scale" });
const details = (page: Page) => page.getByRole("group", { name: "Cell details" });

/** Two animation frames: React has committed whatever the last pointer event asked for. */
const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** The hover panel's text with the pointer at a fraction of the map, or null off the cells. */
async function hoverText(page: Page, fx: number, fy: number): Promise<string | null> {
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await nextFrames(page);
  if (!(await details(page).isVisible())) return null;
  return (await details(page).innerText()).replace(/\s+/g, " ");
}

/** The median colour of a 15 x 15 block of the map canvas around a fraction of its size. */
async function medianColour(page: Page, fx: number, fy: number): Promise<number[]> {
  return map(page).evaluate(
    (canvas: HTMLCanvasElement, [x, y]) => {
      const ctx = canvas.getContext("2d")!;
      const cx = Math.round(canvas.width * x!);
      const cy = Math.round(canvas.height * y!);
      const { data } = ctx.getImageData(cx - 7, cy - 7, 15, 15);
      const median = (channel: number): number => {
        const values: number[] = [];
        for (let i = channel; i < data.length; i += 4) values.push(data[i]!);
        return values.sort((p, q) => p - q)[values.length >> 1]!;
      };
      return [median(0), median(1), median(2)];
    },
    [fx, fy] as const,
  );
}

const luminance = (c: number[]): number => (c[0]! + c[1]! + c[2]!) / 3;
const medianOf = (values: number[]): number =>
  [...values].sort((p, q) => p - q)[values.length >> 1]!;

/**
 * Samples the canvas where the hover panel says Sea and where it says land, and compares the
 * two: the paint under the pointer must be land-coloured on land, sea-coloured on the sea, and
 * land must be clearly paler than sea. Returns null until there are at least three of each.
 */
async function landSeaPaint(page: Page): Promise<{ land: number[]; sea: number[] } | null> {
  const land: number[][] = [];
  const sea: number[][] = [];
  for (let i = 1; i <= 11; i++) {
    for (let j = 1; j <= 11; j++) {
      const text = await hoverText(page, i / 12, j / 12);
      if (text === null) continue;
      if (/Sea/.test(text)) sea.push(await medianColour(page, i / 12, j / 12));
      else if (/mm\/yr/.test(text)) land.push(await medianColour(page, i / 12, j / 12));
    }
  }
  if (land.length < 3 || sea.length < 3) return null;
  const channels = (colours: number[][]): number[] =>
    [0, 1, 2].map((k) => medianOf(colours.map((c) => c[k]!)));
  return { land: channels(land), sea: channels(sea) };
}

const within = (colour: number[], target: number[]): boolean =>
  colour.every((v, k) => Math.abs(v - target[k]!) <= TOLERANCE);

async function generateTiny(page: Page, seed: string): Promise<void> {
  await page.goto("?size=tiny");
  await page.getByLabel("Seed").fill(seed);
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
}

test("history length defaults to 1,500 years and can be set up to 3,000", async ({ page }) => {
  await page.goto("");
  const history = page.getByRole("slider", { name: "History length in years" });
  await expect(history).toHaveAttribute("min", "100");
  await expect(history).toHaveAttribute("max", "3000");
  await expect(history).toHaveAttribute("step", "100");
  await expect(history).toHaveValue("1500");
  await history.focus();
  await history.press("End");
  await expect(history).toHaveValue("3000");
  await expect(page.getByText("History length: 3,000 years")).toBeVisible();
});

test("generates a world and shows the atlas", async ({ page }) => {
  await page.goto("?size=tiny");
  await page.getByLabel("Seed").fill("e2e-atlas");
  await page.getByRole("button", { name: "New world" }).click();

  const stages = page.getByRole("list", { name: "Stages" }).getByRole("listitem");
  await expect(stages).toHaveCount(13);
  await expect(stages.first()).toHaveText("Laying out the cells");
  await expect(stages.last()).toHaveText("Drawing the map");

  await expect(map(page)).toBeVisible();
  // Land is land-coloured where the panel says land, sea is sea-coloured where it says Sea, and
  // land is clearly paler than sea (the two colours differ by about 16 per channel).
  await expect
    .poll(async () => {
      const paint = await landSeaPaint(page);
      return (
        paint !== null &&
        within(paint.land, LAND) &&
        within(paint.sea, SEA) &&
        luminance(paint.land) - luminance(paint.sea) >= 8
      );
    })
    .toBe(true);
});

test("the generation screen shows the history year and its ticker", async ({ page }) => {
  // A tiny world's history takes well under a second, so a poll could miss it: watch the page
  // for every year line and ticker line it shows while the world is made.
  await page.addInitScript(() => {
    const seen = {
      years: new Set<string>(),
      lines: new Set<string>(),
      lastShown: 0,
      cancelTops: new Set<number>(),
    };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    const scan = (): void => {
      const current = document.querySelector(".stages li.current")?.textContent ?? "";
      const year = /Year (\d+) of (\d+)/.exec(current);
      if (year) seen.years.add(year[0]);
      const lines = document.querySelectorAll(".ticker li");
      lines.forEach((li) => seen.lines.add(li.textContent ?? ""));
      seen.lastShown = Math.max(seen.lastShown, lines.length);
      const cancel = document.querySelector(".generating > button");
      if (cancel) seen.cancelTops.add(Math.round(cancel.getBoundingClientRect().top));
    };
    new MutationObserver(scan).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await generateTiny(page, "e2e-ticker");
  const seen = await page.evaluate(() => {
    const s = (
      window as unknown as {
        __seen: {
          years: Set<string>;
          lines: Set<string>;
          lastShown: number;
          cancelTops: Set<number>;
        };
      }
    ).__seen;
    return {
      years: [...s.years],
      lines: [...s.lines],
      lastShown: s.lastShown,
      cancelTops: [...s.cancelTops],
    };
  });
  expect(seen.years.length).toBeGreaterThan(0);
  for (const y of seen.years) expect(y).toMatch(/^Year \d+ of 400$/);
  expect(seen.lines.length).toBeGreaterThan(0);
  for (const line of seen.lines) expect(line).toMatch(/^[A-Z].*\.$/);
  // Never more than the last 5 on show.
  expect(seen.lastShown).toBeLessThanOrEqual(5);
  // Cancel stays where it is from the first step to the last, before and after the ticker fills.
  expect(seen.cancelTops.length, `Cancel was seen at ${seen.cancelTops.join(", ")} px`).toBe(1);
});

test("hover shows the cell's figures", async ({ page }) => {
  await generateTiny(page, "e2e-hover");
  const seen = new Set<string>();
  let land = false;
  let sea = false;
  for (let i = 1; i <= 7 && !(land && sea); i++) {
    for (let j = 1; j <= 7 && !(land && sea); j++) {
      const text = await hoverText(page, i / 8, j / 8);
      if (text === null) continue;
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
  await nextFrames(page);
  const before = await details(page).innerText();
  // The arrow keys pan the map under the pointer, which does not move. Keep panning until the
  // cell under it changes; the panel must then show the new cell.
  await map(page).focus();
  await expect
    .poll(async () => {
      await page.keyboard.press("ArrowLeft");
      await nextFrames(page);
      // A panel that is hidden or empty is not a different cell: only visible text counts.
      if (!(await details(page).isVisible())) return before;
      const text = (await details(page).innerText()).trim();
      return text === "" ? before : text;
    })
    .not.toBe(before);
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

test("the seed chip shows the seed, the size and the generator version", async ({ page }) => {
  await generateTiny(page, "e2e-chip");
  const chip = page.getByText(/^Seed "/);
  await expect(chip).toHaveText(/^Seed "e2e-chip" · tiny · v\d+\.\d+\.\d+(-[0-9a-z.]+)?$/);
  // It sits clear of the scale bar, the compass and the zoom buttons.
  const box = (await chip.boundingBox())!;
  for (const other of [
    scaleLabel(page),
    page.getByRole("img", { name: /^Compass rose/ }),
    page.getByRole("group", { name: "Zoom" }),
  ]) {
    const o = (await other.boundingBox())!;
    const apart =
      box.x + box.width <= o.x ||
      o.x + o.width <= box.x ||
      box.y + box.height <= o.y ||
      o.y + o.height <= box.y;
    expect(apart).toBe(true);
  }
});

test("the zoom buttons zoom in and out about the centre", async ({ page }) => {
  await generateTiny(page, "e2e-buttons");
  const km = async (): Promise<number> =>
    parseFloat((await scaleLabel(page).innerText()).replace(/,/g, ""));
  const start = await km();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(km).toBeLessThan(start);
  const zoomed = await km();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(km).toBeGreaterThan(zoomed);
});

/** What the shown world says at nine fixed points: a fingerprint of which world it is. */
async function fingerprint(page: Page): Promise<string> {
  const texts: string[] = [];
  for (const fy of [0.25, 0.5, 0.75]) {
    for (const fx of [0.25, 0.5, 0.75]) texts.push((await hoverText(page, fx, fy)) ?? "-");
  }
  return texts.join(" | ");
}

// A standard world takes about 1.4 s to generate on the development machine; the cancelled run
// is watched for 8 s after the second run is on screen (about 5 times as long), so a result that
// leaked out of the cancelled run would have arrived by then.
const LEAK_WATCH_MS = 8_000;

test("cancel returns to the start screen and a second run then completes", async ({ page }) => {
  // A standard world is the slow one, so Cancel lands while a stage is running.
  await page.goto("");
  await page.getByRole("button", { name: "New world" }).click();
  const stages = page.getByRole("list", { name: "Stages" }).getByRole("listitem");
  await expect(stages).toHaveCount(13);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Palimpsest" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New world" })).toBeVisible();
  await expect(map(page)).toHaveCount(0);

  // The second run is a tiny one (the address changes without a reload).
  await page.evaluate(() => history.replaceState(null, "", "?size=tiny"));
  await page.getByLabel("Seed").fill("e2e-second");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
  const shown = await fingerprint(page);
  expect(shown).toContain("mm/yr");

  // The cancelled run must never replace it: the same world stays on screen for the whole watch.
  const until = Date.now() + LEAK_WATCH_MS;
  while (Date.now() < until) {
    expect(await fingerprint(page)).toBe(shown);
    await expect(map(page)).toHaveCount(1);
    await expect(page.getByRole("list", { name: "Stages" })).toHaveCount(0);
  }
});

/**
 * Stores a copy of the map canvas under `name` once it has stopped changing (the same pixels for
 * eight frames running), so the test never races the tile renderer.
 */
async function settledSnapshot(page: Page, name: string): Promise<void> {
  await map(page).evaluate(async (canvas: HTMLCanvasElement, key: string) => {
    const ctx = canvas.getContext("2d")!;
    const read = (): Uint8ClampedArray =>
      ctx.getImageData(0, 0, canvas.width, canvas.height).data.slice();
    const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    };
    const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()));
    let last = read();
    for (let stable = 0; stable < 8;) {
      await frame();
      const now = read();
      stable = same(last, now) ? stable + 1 : 0;
      last = now;
    }
    const w = window as unknown as { __snaps?: Record<string, Uint8ClampedArray> };
    (w.__snaps ??= {})[key] = last;
  }, name);
}

/** How many pixels differ between two stored snapshots. */
function pixelsDiffering(page: Page, a: string, b: string): Promise<number> {
  return page.evaluate(
    ([x, y]) => {
      const s = (window as unknown as { __snaps: Record<string, Uint8ClampedArray> }).__snaps;
      let n = 0;
      for (let i = 0; i < s[x!]!.length; i += 4) {
        if (s[x!]![i] !== s[y!]![i] || s[x!]![i + 1] !== s[y!]![i + 1]) n++;
      }
      return n;
    },
    [a, b] as const,
  );
}

test("the political layer follows the year: bare at year 0, drawn at the present", async ({
  page,
}) => {
  await generateTiny(page, "e2e-overlay");
  await page.waitForFunction(() => window.__palimpsest !== undefined);
  const years = await page.evaluate(() => window.__palimpsest!.years);
  expect(years).toBe(400);
  expect(await page.evaluate(() => window.__palimpsest!.year())).toBe(years);

  await settledSnapshot(page, "present");
  await page.evaluate(() => window.__palimpsest!.setYear(0));
  expect(await page.evaluate(() => window.__palimpsest!.year())).toBe(0);
  await settledSnapshot(page, "dawn");
  // Realm borders, tints and the settlements of 400 years change plenty of pixels.
  expect(await pixelsDiffering(page, "present", "dawn")).toBeGreaterThan(300);

  // Back to the present: the same picture as before, nothing left over from year 0.
  await page.evaluate(() => window.__palimpsest!.setYear(9999));
  expect(await page.evaluate(() => window.__palimpsest!.year())).toBe(years);
  await settledSnapshot(page, "again");
  expect(await pixelsDiffering(page, "present", "again")).toBe(0);
});

test("overlay tile budget: a standard world draws every fit-level overlay tile in 16 ms (median), in every view", async ({
  page,
}) => {
  await page.goto("");
  await page.getByLabel("Seed").fill("palimpsest");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
  await page.waitForFunction(() => window.__palimpsest !== undefined);
  // Let the base map's own tiles finish, so the draws are not competing with them.
  await settledSnapshot(page, "idle");
  for (const [kind, label] of [
    ["political", "Political"],
    ["faith", "Faith"],
    ["peoples", "Peoples"],
    ["wealth", "Wealth"],
    ["population", "Population"],
    ["trade", "Trade"],
  ] as const) {
    await page.evaluate((k) => window.__palimpsest!.setView(k), kind);
    await expect(page.getByRole("button", { name: `Map view: ${label}` })).toBeVisible();
    // Every tile of the level the whole map fits at, drawn into a scratch canvas and read back,
    // so the browser has really rasterised it. The first draw of each is timed.
    const times = await page.evaluate(() => window.__palimpsest!.timeFitOverlayTiles());
    expect(times.length).toBeGreaterThan(10);
    const sorted = [...times].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1]!;
    const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
    const max = sorted[sorted.length - 1]!;
    console.log(
      `overlay tiles, ${kind} view, ${times.length}: median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`,
    );
    // The budget is the median. The ceiling is generous, since CI runners are slower, and holds
    // the 95th percentile: over six views' 288 draws one pause of the machine (55 ms once, in the
    // full parallel run) is not a slow view.
    expect(median, kind).toBeLessThanOrEqual(16);
    expect(p95, kind).toBeLessThanOrEqual(48);
  }
});

/** The dark pixels on the label canvas, which holds nothing but names in ink and paper halos. */
const labelInk = (page: Page): Promise<number> =>
  page.locator(".label-canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200 && data[i]! < 110) ink++;
    return ink;
  });

test("names the realms, seas and settlements: label ink at fit, a drawn name for a living realm, none before there are realms", async ({
  page,
}) => {
  await generateTiny(page, "e2e-labels");
  await page.waitForFunction(() => window.__palimpsest !== undefined);
  await expect.poll(() => labelInk(page)).toBeGreaterThan(500);
  const presentInk = await labelInk(page);

  const { drawn, realms } = await page.evaluate(() => ({
    drawn: window.__palimpsest!.drawnLabels(),
    realms: window.__palimpsest!.realmNames(),
  }));
  expect(realms.length).toBeGreaterThan(0);
  // A realm is named by its government in capitals ("Kingdom of X" shows as "KINGDOM OF X", or,
  // where it does not fit, as "X"): the drawn list says which realm each name is.
  const realmLabels = drawn.filter((l) => l.kind === "realm");
  expect(realmLabels.length).toBeGreaterThan(0);
  for (const label of realmLabels) {
    expect(realms.map((r) => r.toUpperCase())).toContain(label.text);
    expect(label.text.endsWith(label.shown) || label.text.startsWith(label.shown)).toBe(true);
  }
  expect(drawn.some((l) => l.kind === "water")).toBe(true);
  expect(drawn.some((l) => l.kind === "capital")).toBe(true);

  // At the dawn there is no realm to name, and the label canvas follows the year.
  await page.evaluate(() => window.__palimpsest!.setYear(0));
  const realmLabelCount = (): Promise<number> =>
    page.evaluate(
      () => window.__palimpsest!.drawnLabels().filter((l) => l.kind === "realm").length,
    );
  await expect.poll(realmLabelCount).toBe(0);
  await expect.poll(() => labelInk(page)).toBeLessThan(presentInk);
  await page.evaluate(() => window.__palimpsest!.setYear(9999));
  await expect.poll(() => labelInk(page)).toBe(presentInk);
});

// The first view of a standard world is the promise of the app: the realms that hold the most
// land and the landmass that holds the most must be named in what is drawn, not only placed. The
// share of the land a realm needs to be named at fit is 2.5 % in a 1280 x 800 window and 5 % in
// an 800 x 600 one (the unit test of the same rule: test/labels/realm-names.test.ts).
// A realm the hover corner mostly covers (more than half of its land) is left out: its name has no
// room clear of the corner, and its land is hidden too while the pointer is over the map.
for (const { width, height, share } of [
  { width: 1280, height: 800, share: 0.025 },
  { width: 800, height: 600, share: 0.05 },
]) {
  test(`names the biggest realms and the biggest landmass at fit on "look-check", standard, at ${width} x ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("");
    await page.getByLabel("Seed").fill("look-check");
    await page.getByRole("button", { name: "New world" }).click();
    await expect(map(page)).toBeVisible();
    await page.waitForFunction(() => window.__palimpsest !== undefined);
    await settledSnapshot(page, "idle");
    await expect
      .poll(() => page.evaluate(() => window.__palimpsest!.drawnLabels().length))
      .toBeGreaterThan(20);
    const { drawn, shares, landmass, exclusions } = await page.evaluate(() => ({
      drawn: window.__palimpsest!.drawnLabels(),
      shares: window.__palimpsest!.realmShares(),
      landmass: window.__palimpsest!.largestLandmass(),
      exclusions: window.__palimpsest!.labelExclusions(),
    }));
    // The hover corner is reserved, as in the app, and no drawn name meets a control or another name.
    expect(exclusions.length).toBeGreaterThanOrEqual(5);
    const meets = (a: DrawnLabel["box"], b: DrawnLabel["box"]): boolean =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    expect(
      drawn.filter((l) => exclusions.some((x) => meets(l.box, x))).map((l) => l.text),
      "drawn names that meet a control",
    ).toEqual([]);
    const crossing: string[] = [];
    for (let i = 0; i < drawn.length; i++) {
      for (let j = i + 1; j < drawn.length; j++) {
        if (meets(drawn[i]!.box, drawn[j]!.box))
          crossing.push(`${drawn[i]!.text} / ${drawn[j]!.text}`);
      }
    }
    expect(crossing, "drawn names that meet one another").toEqual([]);
    const large = shares.filter((r) => r.share >= share && r.covered <= 0.5);
    expect(large.length).toBeGreaterThan(2);
    const named = new Set(drawn.filter((l) => l.kind === "realm").map((l) => l.ref.id));
    const unnamed = large
      .filter((r) => !named.has(r.id))
      .map((r) => `${r.name}: ${(100 * r.share).toFixed(1)} %`);
    expect(
      unnamed,
      `realms with at least ${share * 100} % of the land that no drawn name stands for`,
    ).toEqual([]);
    // The landmass with the most land is named, and a realm's name is its full name or the name
    // alone, never a different word.
    expect(drawn.some((l) => l.kind === "continent" && l.ref.id === landmass)).toBe(true);
    for (const label of drawn.filter((l) => l.kind === "realm")) {
      expect(label.text.includes(label.shown.split(" ")[0]!)).toBe(true);
    }
    // And the canvas shows them: ink on it.
    expect(await labelInk(page)).toBeGreaterThan(2000);
  });
}

test("label placement budget: a standard world places the names of a (level, year) in 30 ms, cold (best of 3) and warm (median of 5)", async ({
  page,
}) => {
  await page.goto("");
  await page.getByLabel("Seed").fill("palimpsest");
  await page.getByRole("button", { name: "New world" }).click();
  await expect(map(page)).toBeVisible();
  await page.waitForFunction(() => window.__palimpsest !== undefined);
  await settledSnapshot(page, "idle");
  // From scratch each time: a fresh year state, the candidates and the placement, with the real
  // text widths. A cold run measures the words afresh with a new canvas measure, as the first
  // placement of a session does (the page's code is warm by now); a warm run reuses the
  // measure's cache. One sample on a loaded machine is noise, so the budget is for the best of
  // three cold runs and the median of five warm ones, with a loose ceiling for any single run.
  const time = (warm: boolean): Promise<{ ms: number; placed: number }> =>
    page.evaluate((w) => window.__palimpsest!.timeLabelPlacement(w), warm);
  const cold: { ms: number; placed: number }[] = [];
  for (let i = 0; i < 3; i++) cold.push(await time(false));
  const warm: { ms: number; placed: number }[] = [];
  for (let i = 0; i < 5; i++) warm.push(await time(true));
  const best = Math.min(...cold.map((r) => r.ms));
  const median = warm.map((r) => r.ms).sort((a, b) => a - b)[2]!;
  const slowest = Math.max(...cold.map((r) => r.ms), ...warm.map((r) => r.ms));
  console.log(
    `label placement: cold ${cold.map((r) => r.ms.toFixed(1)).join(", ")} ms (best ${best.toFixed(1)}, ${cold[0]!.placed} names), warm ${warm.map((r) => r.ms.toFixed(1)).join(", ")} ms (median ${median.toFixed(1)}), slowest ${slowest.toFixed(1)}`,
  );
  expect(cold[0]!.placed).toBeGreaterThan(20);
  expect(best).toBeLessThanOrEqual(30);
  expect(median).toBeLessThanOrEqual(30);
  expect(slowest).toBeLessThanOrEqual(90);
});
