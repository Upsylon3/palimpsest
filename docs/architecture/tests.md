# End-to-end tests

`npm run e2e` runs Playwright (`packages/explorer/playwright.config.ts`, tests in `packages/explorer/e2e/`). Its web server runs `vite build --mode e2e` and `vite preview` on port 4317 with the base `/palimpsest/`. The e2e build writes to `dist-e2e` and adds a second page, `test-harness.html`, whose `harness.ts` exposes `window.harnessDigest(seed, size)`: it generates a world in a dedicated worker (`harness.worker.ts`) and returns `worldDigest`. The e2e build and the development server also install `window.__palimpsest` on the map screen (see the test hook in [pages-and-search.md](pages-and-search.md)). The production build (`npm run build`, folder `dist`) has no harness page and no hook. `globalSetup` runs `npm run gen -- --seed S --size Z [--history-years N] --digest` once for each determinism world (tiny `e2e-det`, and standard `det-0` with `historyYears` 600) and hands the digests to the tests. The harness takes the same three arguments: `window.harnessDigest(seed, size, historyYears?)`.

On CI the tests run in Playwright's own image (`mcr.microsoft.com/playwright`), which holds the three browsers and their system packages. Its version is read from `package-lock.json`, so updating `@playwright/test` updates the image too.

- `determinism.spec.ts` runs in Chromium, Firefox and WebKit and checks that every browser's digest of a tiny world and of a standard world with 600 years of history equals Node's. The digest is `worldDigest`, which covers the geography, the provinces and the whole society (languages, peoples, names, every event with its causes and effects, the snapshots, settlements, realms and wars), so the history is compared down to its last event, not just the land. The standard seed `det-0` has 2 endorheic lakes and 3 dry basins, so the lake resize and sink paths are compared too.
- `helpers.ts` holds what the files share: opening a world, reading the test hook, and finding a label's ink. A test waits a fixed time only to see that something does not happen; `placeAtRest` waits until the map has stopped moving, since a key pressed during a pan stops it short.
- `tiles.spec.ts` runs in Chromium, Firefox and WebKit. Four level-2 tiles of a tiny world look the same, painted and classic, drawn by the tile worker and on a page opened with `?tiles=main` (`atlasTilePixels` in the hook, to 2 of 255); WebKit skips this one: on CI its page died while drawing the first tiles, in 4 of 11 runs. In all three browsers a small window shows a map with land, sea and ink in both styles, not a blank; in Chromium, a 2 s drag across a zoomed-in standard world has no long task of 50 ms or more (`PerformanceObserver`, `longtask`).
- `smoke.spec.ts` runs in Chromium:

  - generate a tiny world and see a map with land- and sea-coloured pixels;
  - hover shows the cell's figures and hides them off the map;
  - the wheel changes the scale bar;
  - a world is seen in the making (the year, the time left, the events, realms in their colours), Cancel stops it in the middle of its history, and a second run then completes;
  - a world made with a setting of its own is the same one in another browser that has only its link, and the drawer keeps the setting, not the seed, for the next world;
  - the political layer changes with the year (the test hook sets year 0, the canvas must differ from the present's by hundreds of pixels, and back at the present it is pixel for pixel the same);
  - the overlay tile budget in every view and style (every fit-level tile of a standard world drawn and read back through the hook, in each of the six views, painted and classic: median at most 16 ms, 95th percentile at most 48 ms);
  - the label placement budget (a standard world places a (level, year) from scratch with the real text widths: the best of three cold runs and the median of five warm runs at most 30 ms, or 45 ms on CI, any single run at most three times that);
  - the labels (a tiny world at fit has label ink on the label canvas, every drawn realm name is the display name of a living realm in capitals, and at year 0 there is no realm name and less ink);
  - the first view (standard "look-2", where every large realm and the biggest landmass have room for their names, at 1280 x 800 and 800 x 600: every living realm holding at least 2.5 % (1280 x 800) or 5 % (800 x 600) of the land is among the drawn names, but for one the controls mostly cover (more than half of its land cells, `realmUnderControls`: a realm under the hover corner at 800 x 600, whose land is hidden too whenever the pointer is over the map), and the biggest landmass is named; the unit test `test/labels/realm-names.test.ts` makes the same check on "look-2" and "palimpsest").

  The tests wait on visible state (list items, canvas pixels, panel text), never on fixed delays.

- `history.spec.ts` (the project `history-chromium`) runs on a tiny world: at year 0 the overlay has no realm-tint pixels (`tintPixels()` is 0) and a hover over a cradle names the province, the people and "No realm" (where nobody lives it says "Uninhabited" and names no people), and at the present there are tint pixels; on a standard world the routes open at the present add pixels to the overlay's tiles at level 1 and none at year 0 (`routePixels()`); a fast drag of the slider to the middle and back never leaves a frame without paper, sea and ink pixels on the map canvas and ends on the present; the keyboard (arrows by 1, Page Up and Page Down by 10, Home and End, never past the ends) and the buttons (by name, "Present") set the year and the year text, and a status line announces a button press; a hover over a drawn settlement names it with its role and population, and 11 px away does not, and the overlay tile drawn with and without symbols differs under that symbol and nowhere on open ground; a burst of 50 input events in one frame hands the map exactly one year (the latest); and no name is drawn in the info panel's reserved corner, so the first hover loses none.

  The pages are covered too (a click opens a settlement's page and a link leads on, Back and Forward, the "why" of an event leads to its cause with a title that matches the link, the focus goes to the title and comes back on Escape, also to the map when nothing had it, the hover panel and the page panel never overlap, the sheet at 800 x 600 leaves the controls reachable, and no name is drawn under the panel).

  Keyboard picking is covered by a test that brings a capital to the middle, tabs to the map, reads the settlement the hover panel names under the reticle and opens it with Enter (then checks that the pointer hides the reticle), and by one that checks the panel changes as the arrow keys pan.

  Search is covered by tests that type the first three letters of a realm and press Enter (its page opens, and closing returns the focus to the box), move with the arrow keys and click a hit, find a realm at year 0 under "not yet founded", and check that an empty query and Escape show no list; another opens a realm from search and checks that its capital comes to the middle of the map beside the panel, then to the middle of the whole map once the panel closes.

  Share links are covered by a test that sets a year, opens a realm, copies the link (the clipboard holds the address), opens it in a fresh tab (same seed, year and page title, no notice) and checks that New world takes the hash away, and by one that opens a link of version 0.0.1 and dismisses its notice.

  From a realm ruled by a house, the Ruler link opens the character (born, a title), its House link the house page (its blazon, arms and family tree), and Back returns to the character and the realm.

  The milestone 3 journey runs on a standard world: the first ruler from a search for "ruler" whose house has a cadet branch opens, then the house (its family tree), then the branch (its senior line); Back returns to the ruler, whose page at Year 0 says "Not yet born"; a search for "faith" and one for "landmark" open those pages.

  On tiny worlds a shared link reopens a ruler's page and a landmark's page in a fresh tab, the keyboard picks a landmark (each landmark from search is brought to the middle, the map is zoomed in with "+" until the reticle's panel has a Landmark row, and Enter opens that landmark's page), and a 3,000-year world opens with a timeline that runs from Year 0 to Year 3000.

  In a window as narrow as a phone the timeline and its buttons have the whole width, below the scale bar and the compass.

  A tiny world opens painted, on blue-grey water; P makes it classic and says so in the address, the next world opens classic too, and a link of 1.3 to the painted view opens painted. The key 2 colours a tiny world by faith, with the view in the address; pointing at the legend's first faith lights it with its card, and 1 takes the legend away and leaves nothing lit; a link made in the wealth view reopens in it, with its legend.

- `tour.spec.ts` (the project `tour-chromium`) opens a new standard world: the tour starts by itself, Next shows another story and its years play, dragging the map stops them and leaves the story, Escape ends the tour on the whole map in the present, and a reload opens the same world without it. The other files start their worlds with `?tour=off` (`generate` adds it).

- `plan.spec.ts` (`plan-chromium`; `plan-webkit` runs the one tagged `@engines`, where the page draws the plans itself, with three times the time, as the CI runner has no graphics card) turns the wheel over a city of a tiny world until its plan opens, takes its houses away and back with the timeline, opens it again from its link, and turns the wheel back until the map is where it was. At the size of a phone a tap on a town wall says when it was built and leads to why. The page of a city shows what it is short of, a family and a legend beside the truth, its small plan is empty in the first year, and a click opens the plan. A town opens from its page in 1 s (measured without the flight).
- `saves.spec.ts` (the project `saves-chromium`; `saves-firefox` runs those tagged `@engines`, where the browser itself packs, stores or downloads) covers the kept worlds on tiny ones:

  - the link to a world made by generator 0.3.0, stored beforehand from the file the guard uses, opens that world and not a new one, also after a reload;
  - a saved world comes back after a reload with the same realms, still saved, and the list of generation steps never shows;
  - without room (Chromium's tools can take it away) Save says so and the map goes on;
  - the start page lists the worlds: a new name saves one, Delete asks once more and hands the focus on, and a world deleted in one tab is saved again from the map of another;
  - the 0.3.0 file opens as the world it is, also after a reload, and its download opens in a fresh browser under the name it was given;
  - a file that is not a world is refused in a sentence.

- `store.spec.ts` (`store-chromium`, `store-firefox`, `store-webkit`) drives the store alone, on the harness page (`window.harnessStore`), with random bytes for worlds: the saved ones and the last five of the others are kept, and without room the unsaved ones make way. Firefox gets its limit from its project's settings; WebKit has none, and skips that one.
