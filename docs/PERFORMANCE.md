# Performance

Time to generate a world, from the mesh to the provinces (`npm run gen -- --seed perf-1 --size <size> --time --stats`). The budget is 30 s for a standard world.

**Machine:** Intel Core i7-12700F (20 threads), 32 GB RAM, Windows 11, Node 26.12. Generation is single-threaded. Times are one run, in milliseconds, and vary a few percent between runs.

| Stage     | standard (81,918 cells) | deep (325,496 cells) |
| --------- | ----------------------- | -------------------- |
| mesh      | 191                     | 643                  |
| plates    | 79                      | 248                  |
| elevation | 234                     | 1027                 |
| erosion   | 279                     | 1221                 |
| climate   | 77                      | 321                  |
| hydrology | 50                      | 200                  |
| biomes    | 3                       | 5                    |
| regions   | 12                      | 26                   |
| land      | 17                      | 29                   |
| provinces | 46                      | 139                  |
| **total** | **988**                 | **3860**             |

A standard world takes about a second, far inside the budget, and a deep one about 3.9 s, so no profiling or optimisation was needed. Deep has four times the cells and takes 3.9 times as long. Elevation and erosion together are about half the total; the land and provinces stages add about 6 % (standard) and 4 % (deep).

Timing lives in the CLI (`tools/src/generate.ts`), never in `packages/core`, which bans clocks.

**A planet (2.0.0).** Planet `d`, 2,336,596 cells and 12,525 provinces, with its 1,500 years, alone on the machine. It takes 1,554 MB at the most, its land up to 683. The plates stage has the whole ground: both passes, the chains of islands and the final cells. Climate carries the air of four seasons until it is settled.

| Stage     | seconds   |
| --------- | --------- |
| mesh      | 0.9       |
| plates    | 17.7      |
| erosion   | 24.8      |
| climate   | 9.7       |
| hydrology | 8.5       |
| regions   | 2.2       |
| land      | 0.3       |
| provinces | 4.2       |
| peoples   | 2.5       |
| history   | 97.5      |
| **total** | **168.2** |

**The globe (2.0.0).** The same planet in Chromium, with a GeForce RTX 3060. Its pictures, 2,048 dots along a side, take 7 s to paint, 1 s of it for the ways of trade and the rivers. They hold 167 MB, and as much on the card. After that all is quick: the globe turns while the years play at 60 pictures a second, at 1,600 by 1,000 px and at 3,840 by 2,160.

| At 3,840 by 2,160 px                                | ms         |
| --------------------------------------------------- | ---------- |
| the card, for a picture                             | 2.3 to 3.5 |
| the page, for a picture                             | 2          |
| the names of a new year, from 14 km a px to 2 km    | 7 to 13    |
| the state of the next year (`statesOf`)             | 1.6        |
| the colours of the next year, in the view of wealth | 27         |

Without a card, in a view of 1,000 by 625 px, a picture takes 24 ms while the globe turns, 9 while only the years go by, and 78 once it rests and is painted finely.

## Peoples and history

The two stages after the provinces (`npm run gen -- --seed perf-1 --size <size> --time --stats`, one run each, the history reports every 10 years and the CLI sums them). The history stage runs the year loop with the seven systems so far (demography, expansion, settlements, splits, realms, unrest, war) over the default 1 500 years.

| Stage                                 | standard (perf-1) | deep (perf-1) |
| ------------------------------------- | ----------------- | ------------- |
| peoples                               | 147 ms            | 352 ms        |
| history                               | 713 ms            | 3 038 ms      |
| **end to end, with the stages above** | **2 031 ms**      | **9 063 ms**  |

The history takes about a third of a standard world's time and a third of a deep one's (after the tuning pass, when most of the continents get settled), far inside the 45 s history budget (90 s end to end; 8 min for deep). The realms and unrest systems added about 15 % to a standard history (a yearly scan of the provinces); the war system adds a yearly scan of the provinces and, per war on, a few levy sums, within the noise of one run (the figures above are one run each; the realm rates were also re-tuned, which changes how many realms there are to scan); the budget leaves ample room for them. A tiny world's whole generation takes about 0.1 s.

## The finished history core (0.2.0)

All twelve core stages and all seven history systems, `npm run gen -- --seed palimpsest --size <size> --time` (one run each; history reports every 10 years and the CLI sums it). Targets, from the plan: a standard world end to end 90 s at most, of which the history 45 s; a deep world 8 min; a tiny world 2 s; `stateAt` 5 ms at standard.

| Stage     | standard (1 500 years) | deep (1 500 years) |
| --------- | ---------------------- | ------------------ |
| mesh      | 250 ms                 | 834 ms             |
| plates    | 92 ms                  | 337 ms             |
| elevation | 263 ms                 | 1 281 ms           |
| erosion   | 325 ms                 | 1 954 ms           |
| climate   | 90 ms                  | 646 ms             |
| hydrology | 58 ms                  | 451 ms             |
| biomes    | 3 ms                   | 14 ms              |
| regions   | 14 ms                  | 53 ms              |
| land      | 14 ms                  | 52 ms              |
| provinces | 64 ms                  | 231 ms             |
| peoples   | 89 ms                  | 169 ms             |
| history   | 637 ms                 | 2 174 ms           |
| **total** | **1 899 ms**           | **8 196 ms**       |
| target    | 90 s (history 45 s)    | 8 min              |

The history is about a third of a standard world and a quarter of a deep one, 70 times under its 45 s budget, so nothing needed profiling. A tiny world (400 years) takes about 0.18 s end to end, `stateAt` about 0.05 ms on a standard world (100 times under 5 ms).

History time against its length (`historyYears`, `palimpsest`, one run each; the first run of a process also pays for compiling the code):

| historyYears | tiny  | standard |
| ------------ | ----- | -------- |
| 100          | 5 ms  | 7 ms     |
| 400          | 17 ms | 35 ms    |
| 1 500        | 48 ms | 873 ms   |
| 3 000        | 74 ms | 2 144 ms |

Doubling the length from 1 500 to 3 000 years takes 2.5 times as long on a standard world (the worlds fill up and there is more to scan), still 20 times under the history budget at the longest setting.

### The test suite

`npm test` runs 117 files and 792 tests (74 more run only in the slow suite), in 100 s on the dev machine while it was also in use for other things. Thirty tiny worlds and two standard ones are generated once and shared by every check that holds for any world (`packages/core/test/world/sweep.test.ts`), and a test that repeated another is gone. Timing checks are not part of it: under the parallel run they measure the load as much as the code, and one of them failed the v0.3.0 release run. They run in the slow suite (`HISTORY_SLOW=1`, about 45 s for the core's part, which generates each of its eight standard worlds once), and the budgets that matter most are asserted in the browser on every run (overlay tiles and label placement). With one worker per thread (20 on the dev machine) the standard-world tests starve each other: three of the explorer's took 45 s instead of 14 s, and the suite was no quicker. So everything runs on at most 6 workers (`maxWorkers` in `vitest.config.ts`). A test may take 120 s, which is only there to end one that hangs; in that same run the slowest took 29 s.

The slowest files of a run (a file's time includes waiting for a free worker, so it is more than its own work, and the order changes a little from run to run):

| File                                                   | Time   |
| ------------------------------------------------------ | ------ |
| `packages/core/test/language/sound-change.test.ts`     | 21.9 s |
| `packages/explorer/test/overlay/overlay-scene.test.ts` | 18.0 s |
| `packages/core/test/world/sweep.test.ts`               | 15.6 s |
| `packages/core/test/world/generate.test.ts`            | 12.0 s |
| `packages/core/test/peoples/peoples.test.ts`           | 11.8 s |

## Trade

The plan's budget for trade is 30 % of the history on a standard world. Since version 1.3 it takes 4 to 10 %, measured per system on four standard worlds (1 500 years, each system's `step` timed in a throwaway script): 142 of 1 439 ms on `palimpsest`, 150 of 2 277 on `a`, 239 of 3 537 on `sameness-3` and 295 of 4 509 on `x1`, the largest of them.

What makes it cheap is that goods travel on the graph of the great markets, some 20 to 80 of them, and not on the one of the provinces. The provinces are searched once an interval, from all markets together, which gives every land its market and every market its neighbours. Then each market with something to sell searches the small graph once, for all its goods. Up to version 1.2 each good of each market had a search of its own over the provinces, for food up to 16 000 searches a run, and trade took 23 % of the history.

## Diplomacy

The diplomacy system works each year's relations out once from the state, and caches the score of each pair asked. Measured on standard `palimpsest` (1 500 years, each system's `step` timed in a throwaway script): history 1 086 ms, diplomacy 59 ms (5.4 %) and war 82 ms (7.5 %), against trade 204 ms and settlements 316 ms. In the CLI the history takes 1 272 ms (1 123 ms before it).

## Religion

The religion system reads the new crises from the log since its last step, and works each year's trade partners out from the open routes. Measured on standard `palimpsest` (1 500 years, each system's `step` timed in a throwaway script): history 1 107 ms, religion 83 ms (7.5 %), against trade 210 ms and settlements 275 ms. In the CLI the history takes 1 272 ms, as before it.

## Epidemics

The plague system works out the open routes and the outbreak factors each year, and the spread only while an epidemic rages. Measured on standard `palimpsest` (1 500 years, each system's `step` timed in a throwaway script): history 1 433 ms, plague 21 ms (1.5 %). The history is longer than before because epidemics change the world it makes: 102 realms ever against 66, so every realm-driven system does more work (characters 101 ms against 68, war 99 against 68). In the CLI the history takes 1 646 ms.

## Culture

The culture system scans the provinces once a year for changes of people and owner and for assimilation, and the settlements for renaming; the drift, every 10 years, adds up each people's coasts, trade and recent wars. The distances it checks assimilation against are worked out once per origin province and kept. Measured on standard `palimpsest` (1 500 years, each system's `step` timed in a throwaway script): culture 73 ms (2.7 %). The CLI times the history at 1 733 to 1 888 ms, against 1 747 to 1 774 ms without it, run on the same machine just before; that machine was slower than when epidemics were measured, at 1 646 ms.

## Innovations

The innovations system checks each province's facts (towns, cities, ports; a settlement's place on the sea is worked out once) only in the years an innovation can still appear, and its spread step only for the realms that lack an innovation of their era. Measured on standard `palimpsest` (1 500 years, each system's `step` timed in a throwaway script): innovations 75 ms (4.9 %). Drawing the assimilation chance before its dearer checks took the culture system from 197 ms to 37 ms in the same run. The CLI times the history at 1 816 to 1 846 ms, against 1 733 to 1 888 ms before them.

## Landmarks

The landmarks system reads each year's battles from the log (scanned backwards to the year's start) and works out the land it needs (rugged provinces, river provinces, each province's highest cell) once per geography. Measured on standard `palimpsest`: landmarks 33 ms (2.2 %). The CLI times the history at 1 760 to 1 794 ms, against 1 816 to 1 846 ms before them.

## The deeper history at every length

The budgets of the deeper history (0.3.0), measured on seed `palimpsest` (`npm run gen -- --time`, one run each; the payload and `stateAt` with a throwaway script in Node 26):

| What                                  | Measured                       | Budget |
| ------------------------------------- | ------------------------------ | ------ |
| Standard history (1 500 years)        | 1 834 ms (whole world 2 945)   | 6 s    |
| Deep history (1 500 years)            | 3 337 ms (whole world 7 390)   | 40 s   |
| Standard history of 3 000 years       | 6 654 ms (whole world 7 757)   | 15 s   |
| Deep `done` payload, structured clone | 129.8 MB                       | 160 MB |
| `stateAt` on standard                 | 0.027 ms on average, 0.13 most | 1 ms   |

The payload is the length of `v8.serialize({ world, scene, index })`, which counts what the transferred buffers leave out (the events, names and other records): 129.8 MB deep, of which 104.1 MB are the transferred buffers and 12.0 MB the society (45.5, 35.7 and 6.8 MB standard). `stateAt` was timed over 2 000 years spread across the history after a warm-up; it replays at most 50 years of effects from the nearest snapshot. Every figure is inside its budget, so nothing was optimised. At 1.3.0, with goods, books and great roads, it is 139.2 MB deep (society 11.7 MB, 16 825 events) and 43.0 MB standard.

## The map's new layers (0.3.0)

Seed `palimpsest`, standard, the present (year 1 500: 60 routes open, 103 landmarks standing, 7 named ranges), on the machine above. 0.3.0 added routes (from level 1), landmarks (from level 2), vassal hatching and range names to the overlay and the labels; none of them changed a world.

**Overlay tiles.** The e2e test "overlay tile budget" (Playwright's 1280 x 720 window, dpr 1, fit level 3, 48 tiles, first draw, read back), in the full parallel Playwright run: median 0.7 ms, p95 11.2 ms, max 13.1 ms, against 0.2 / 3.8 to 4.0 / 5.9 to 6.4 ms run alone at 0.2.0. The 16 ms median budget and the 48 ms ceiling hold. The route lines are built once per world (`buildRouteLayer`: smoothed, resampled and cut at the coast in the scene) and a tile only strokes the open routes whose bounds reach it, so the added cost is the strokes themselves.

**Labels.** In Node, the median of nine runs from a fresh `YearState`, run alone:

| Year | Level | Candidates | Placed | Candidates, ms | Placement, ms | Total, ms | Worst of nine, ms |
| ---- | ----- | ---------- | ------ | -------------- | ------------- | --------- | ----------------- |
| 1500 | 0     | 43         | 7      | 4.9            | 0.2           | 5.1       | 10.6              |
| 1500 | 1     | 105        | 17     | 4.2            | 0.3           | 4.5       | 5.1               |
| 1500 | 2     | 218        | 39     | 4.7            | 0.8           | 5.5       | 7.7               |
| 1500 | 3     | 753        | 107    | 5.5            | 1.0           | 6.5       | 7.9               |
| 1500 | 4     | 1 198      | 352    | 5.9            | 2.2           | 8.1       | 10.1              |
| 500  | 0     | 13         | 5      | 1.4            | 0.0           | 1.4       | 2.4               |
| 500  | 4     | 245        | 100    | 1.7            | 0.4           | 2.1       | 2.9               |

The candidates of the present cost about 2.5 ms more than at 0.2.0 (the range axes, cached per geography after the first call, the realms' tight wordings and the continent's smaller wordings), still under a third of the 30 ms budget. In the full parallel unit run, with every test file loading the machine, the level-4 test once took a median of 32 ms (25, 32 and 68 ms) and passed when run again alone; the margin under load is thinner than at 0.2.0. In Chromium with the real text widths (e2e "label placement budget", full parallel run): cold 34.3, 26.2 and 22.7 ms (best 22.7, 82 names placed), warm median 13.1 ms, slowest single run 34.3 ms, all inside the test's 30 ms (best cold, median warm) and 90 ms (any run) bounds.

## The highlight (0.3.1)

Seed `palimpsest`, standard, the present, the largest realm (Bomemä Empire, 25 % of the land, 121 provinces, 174 border chains of 14 552 points). Headless Chromium on the e2e build, 1280 x 720 at dpr 1, at fit, through the test hook's `timeHighlight` (median of the last seven of nine runs, three page loads): the geometry 1.4 to 1.7 ms (built once per name and year, then kept), the drawing 3.7 to 3.9 ms (on a canvas drawn on before, as the label canvas is, read back).

- The drawing first took 32 ms: every vertex of the outline, stroked twice (a paper halo, then the ink) and filled. Skipping vertices within 1.5 px of the last one drawn (at fit that keeps about one in five), leaving out chains off the map and dropping the halo along outlines (the wash already sets them off; rings, crosses and routes keep theirs) brought it to 3.8 ms. On a canvas used for the first time each run, the same drawing reads 6 to 10 ms: the readback then pays for setting the canvas up.
- So a hover of the largest realm costs about 5.3 ms in the frame it starts, and 3.8 ms in each later frame (a pan, a new year); the design's 4 ms is met by the redraw, not by that first frame. Smaller realms cost less: the cost follows the outline's length on screen.

## The painted view (0.7.0)

Seed `palimpsest`, standard, on the machine above; headless Chromium, 1280 x 820 at dpr 1.

| What                                                    | Political | Painted   |
| ------------------------------------------------------- | --------- | --------- |
| A frame while the timeline runs (10 years a frame)      | 43 ms     | 42 ms     |
| Overlay tiles at fit, median / p95 (the timed e2e test) | 0.2 / 5.9 | 0.7 / 8.1 |
| Nine base tiles from level 3 to 7, together             | 25 ms     | 24 ms     |

The shaded land costs about what the terrain glyphs do. When the view changes, the first new base tiles are there after a quarter of a second, with no frame over 45 ms.

The height grid adds 35 ms to the making of a standard world and 110 ms to a deep one. Cutting the coast chains out of the drawn shores takes no longer than smoothing them did.

The darker rim of a wash was first four strokes clipped to the realm's shape. That made a frame of the timeline 121 ms long, which the time spent in the drawing code did not show, since the browser paints later. Compare whole frames, or read a pixel back.

## Every view filled (1.4.0)

The timed e2e test on the machine above, alone, seed `palimpsest`, standard: 48 overlay tiles at fit, median / p95 in ms. "Before" is the painted style with washes along the borders only.

| View       | Painted, before | Painted, filled | Classic    |
| ---------- | --------------- | --------------- | ---------- |
| Political  | 1.6 / 12.3      | 1.9 / 11.9      | 0.4 / 9.9  |
| Faith      | 0.5 / 5.3       | 1.9 / 9.5       | 0.5 / 5.2  |
| Peoples    | 0.7 / 8.5       | 1.8 / 12.9      | 0.4 / 7.8  |
| Wealth     | 0.4 / 12.6      | 1.4 / 8.4       | 0.3 / 8.3  |
| Population | 0.5 / 10.2      | 1.6 / 8.3       | 0.4 / 9.1  |
| Trade      | 0.3 / 1.8       | 0.3 / 2.2       | 0.2 / 1.6  |
| Land       |                 | 3.5 / 11.4      | 1.1 / 10.9 |

A filled tile costs about 1 ms more than one with a band. The limits stay 16 and 48 ms. Cutting the paint to the land (`cutToLand`), which came with the legend, adds up to 1 ms on a tile with a coast: painted political is then at 2.6 / 13.8.

**The legend.** Pointing at an entry draws its light with the names, in the next frame: 5 to 18 ms, once 25, against 2 ms for a frame without it (seed `palimpsest`, standard, the whole world in view at 1280 x 820, one pixel read back). Nothing of it is kept, since the map stands still while the pointer is on the legend.

**Wealth by province.** `provinceWealth` takes 4 to 5 ms for a year of a standard world the first few times and 2 ms after that, and 5 to 9 ms for a deep one (seeds `palimpsest` and `b`, Node 26), once per year shown and only when something asks for it. A run through 120 years is as fast in the wealth view as in the population view. The ways of a land to its market need a graph without the open sea (`countryGraph`): 8 ms for a standard world and 14 for a deep one, once.

**The land view.** The outlines of the climates take 28 to 47 ms for a standard world and 84 ms for a deep one, once, in the worker, and are as long as those of the provinces (584 chains of 100,735 points against 1,397 of 115,553). They are the same in every year, so they are joined once per world, in 4 to 8 ms. The row for Land in the table was measured on a day when the others came out at up to 3.1 / 16.5.

**The key to the signs.** Listing the signs takes 1 ms at the opening zoom and 2 to 4 ms close in, once per level and year while the key is open.

**The years playing.** From year 1200, when the map is full, in a browser that draws with the graphics card (RTX 3060, 1440 x 900, the e2e build, 5 s each): a new year every 83 ms in the painted political view, 50 ms in the classic one, 67 for population, 84 for wealth and the land, 33 for trade, and every 33 ms over the plan of a town or a city. On 390 x 844 at dpr 3 it is every 117 ms. Frames stay at 17 ms, the 95th in a hundred at 20 (27 with the page of the world open, whose 1,722 notable events are all marked). A browser without a graphics card shows about a third as many years; over a plan a new one every 33 ms for a town, 67 for 13,000 people and 117 for 29,000. Joining the marks of a page takes under 1 ms, and 3 ms for the 6,000 notable events of a crowded world, once per page and width.

Giving out the twelve tints takes 20 to 50 ms for a standard world, in the worker, as part of the 100 to 155 ms of the overlay scene. It looks at who touches whom and at who shares a legend every two years, and tries at most 400 swaps.

## A world in the making (0.8.0)

Seconds from the request to the finished world, production builds in headless Chromium at 1280×820 on the same machine:

| World                                  | 0.7.0 | 0.8.0, with the show |
| -------------------------------------- | ----- | -------------------- |
| Standard, seed `palimpsest`, mean of 3 | 3.3   | 3.1                  |
| Standard, seed `a`, mean of 3          | 3.9   | 3.9                  |
| Deep, seed `b`, one run                | 11.4  | 11.8                 |

The lines of the atlas (0.45 s for a standard world, 1.9 s for a deep one) and the borders are made in the middle now instead of at the end. What only the show needs is two coarser grids of heights, the thinned borders and 150 times a few KB: too little to tell from the noise.

The page draws a frame in 2 ms while the land rises and in about 20 ms while realms grow, in a browser that paints without a GPU, so it runs at 60 and at 30 to 60 frames a second there. The ground is 54 tiles at 1280×820, 3 ms each, drawn while the land still rises. The longest frame, 0.13 s, is the arrival of the finished world, as before.

## Deep worlds (0.8.1)

The most memory that the page's process takes (page and workers together, sampled every 60 ms), and the seconds until the finished map; production builds in headless Chromium at 1280×820 on Windows:

| World                                  | Memory, 0.8.0 | Memory, 0.8.1 | Made, 0.8.0 | Made, 0.8.1 |
| -------------------------------------- | ------------- | ------------- | ----------- | ----------- |
| Standard, seed `palimpsest`            | 660 MB        | 490 MB        | 3.1 s       | 3.2 s       |
| Deep, seed `b`                         | 1310 MB       | 1190 MB       | 11.7 s      | 11.5 s      |
| Deep, seed `b`, 3 000 years (the most) | 2190 MB       | 1460 MB       | 22.7 s      | 23.7 s      |

At 1.1.0, with hordes, colonies and disasters, the three take 450, 930 and 1 340 MB, and 2.8, 9.7 and 21.2 s. At 1.2.0, with leagues, schools and books, they take 440, 910 and 1 480 MB, and 3.2, 10.7 and 22.9 s.

Version 1.3.0, with its many goods, crafts and great roads, was measured on another and much slower machine (Intel Core i7-4790K running at 2.2 GHz, 16 GB RAM, Windows 10), so only the comparison counts: both versions made each world there at the same time, in a browser each. Memory is the peak that Windows keeps for the process.

| World                                  | Memory, 1.2.0 | Memory, 1.3.0 | Made, 1.2.0 | Made, 1.3.0 |
| -------------------------------------- | ------------- | ------------- | ----------- | ----------- |
| Standard, seed `palimpsest`            | 470 MB        | 473 MB        | 27.8 s      | 27.5 s      |
| Deep, seed `b`                         | 1 030 MB      | 999 MB        | 70.5 s      | 78.7 s      |
| Deep, seed `b`, 3 000 years (the most) | 1 297 MB      | 1 343 MB      | 172.5 s     | 181.9 s     |

Version 1.6.0 keeps the events and the characters as numbers, writes the record 1 MB at a time and packs it before the world is handed over. It was measured beside 1.5.0 on the first machine, both in turn, alone, the middle of three runs:

| World                                  | Memory, 1.5.0 | Memory, 1.6.0 | At rest, 1.5.0 | At rest, 1.6.0 | Made, 1.5.0 | Made, 1.6.0 |
| -------------------------------------- | ------------- | ------------- | -------------- | -------------- | ----------- | ----------- |
| Standard, seed `palimpsest`            | 592 MB        | 481 MB        | 501 MB         | 454 MB         | 3.4 s       | 3.6 s       |
| Deep, seed `b`                         | 1 150 MB      | 746 MB        | 759 MB         | 637 MB         | 11.2 s      | 11.9 s      |
| Deep, seed `b`, 3 000 years (the most) | 1 563 MB      | 921 MB        | 935 MB         | 740 MB         | 27.6 s      | 27.4 s      |

The map comes a little later, for packing takes 0.2 to 0.7 s and is done first. The largest makes up for it while its history runs. The arrival of that world holds the page for 0.19 s instead of 0.33, and it opens again in 4.5 s instead of 5.6; the other two take as long as before. A page of the largest world that is opened again still finds the old page's memory beside it for a moment, 1.0 GB together; in a fresh tab it takes 0.75 GB.

- **Paths.** The show made its washes as `Path2D` objects. The browser's collector does not see how big those are and let them pile up: 0.4 GB in 1 500 years of a deep world, 1 GB in 3 000. Traced onto the canvas itself they leave nothing behind.
- **The finished world is handed over,** no longer copied. The worker makes the record and the picture before that, which is why the map comes 0.2 to 1 s later than it could.
- **What is really needed** is far less: after a full collection the largest world, its scenes and its index hold 340 MB: 190 MB of objects, mostly its history (113 000 events), and 150 MB of arrays. The rest of the peak is garbage of the last seconds, so a device with little memory gets by with less.
- **Opening a kept world** takes 3.2 s for a deep one (3.9 s before) and 0.7 s for a standard one. The search for the shore nearest to each symbol of the map compares squares, instead of calling `Math.hypot`, and skips the parts of its grid that are farther than what it has found (scene of a deep world: 1.9 to 1.25 s); the search for the ways of ships does the first of the two as well (1.2 to 1.1 s). The maps are the same to the last bit.
- **The arrival** of a deep world stops the page once, for 0.22 s: it unpacks the events and the names, which cannot be transferred. The picture stands still at that moment anyway.
- **Sharpness.** The deepest tiles have 48 px per km, as many as the closest zoom needs on a screen with 4 device px per CSS px, so no tile is ever scaled up.

## Map views and charts (0.3.1)

Seed `palimpsest`, standard, the present, on the machine above.

**The overlay scene.** `buildOverlayScene` now also works out which faiths and which peoples touch (one scan of the snapshots and one replay of the log for realms, faiths and peoples together, `touchingGroups`) and the density steps: in Node, 125 to 148 ms over a few runs, against 105 to 144 ms for the same build before. It runs once per world, in the worker.

**Overlay tiles in every view.** The e2e test "overlay tile budget … in every view" (Playwright's 1280 x 720 window, dpr 1, fit level 3, 48 tiles, first draw, read back), run alone:

| View       | Median, ms | p95, ms | Max, ms |
| ---------- | ---------- | ------- | ------- |
| Political  | 0.3        | 10.7    | 12.5    |
| Faith      | 0.7        | 11.3    | 18.9    |
| Peoples    | 0.6        | 7.4     | 9.2     |
| Wealth     | 0.3        | 8.0     | 10.2    |
| Population | 0.7        | 13.3    | 16.1    |
| Trade      | 0.3        | 3.1     | 4.3     |

Every view keeps the 16 ms median budget and the 48 ms ceiling. In the full parallel Playwright run the medians were 0.5 to 1.1 ms and the 95th percentiles 9.3 to 16.2 ms, but one population tile once took 55 ms: a pause of the loaded machine (the same view's slowest tile was 16 ms alone). Over six views' 288 draws the ceiling therefore holds each view's 95th percentile, no longer the single slowest draw. A view's bands cost about what the realm bands do (one comparison of groups per chain); the trade view draws no bands, only the open routes, from level 0.

**Charts.** `seriesOf` in Node, first call: 1.5 ms for the largest realm (provinces and people, 28 points each), 1.1 ms for the world (31 points each), under 1 ms for a faith or a people; later calls are a lookup. A page with charts opens well inside the 50 ms the design allows for them.

## Drawing the map

After the last core stage the worker builds the atlas scene (`buildAtlasScene`: coastlines, rivers, glyphs and the simplified view of every tile level), the thirteenth step, "Drawing the map". It is on the explorer side and not part of the core total above, but it is part of the wait.

| Step                          | standard (perf-1) | deep (perf-1) |
| ----------------------------- | ----------------- | ------------- |
| Drawing the map (scene build) | about 0.33 s      | about 3.1 s   |
| `done` message payload        | about 35 MB       | about 104 MB  |

Measured on the machine above, in Node 26 with a throwaway script that generated the world, ran `buildAtlasScene` once to warm up, then timed three further runs (all within 6% of each other) and summed the byte lengths of the buffers `transferablesOf({ world, scene })` returns, which is what the `done` message transfers (1 MB is 10^6 bytes). The payload moves between threads by transfer, not by copy, so its size costs memory and no time. A deep world's wait is therefore dominated by generation (3.9 s) and the scene build (3.1 s) together; tiles are then drawn on demand on the main thread.

**Glyphs as arrays, and a shorter search for roads (2.0).** The signs of the land are one array for each property instead of an object each, the grid of the climates is filled without a list per point, and the search for a road leaves out what can no longer be cheaper. The pictures are the same, to the last bit. Only a line of ships here and there is another one: that through the fewest cells, where it used to be one of the first found. Times are the middle of five runs, in seconds, alone on the fast cores.

| What is drawn once per world | standard (perf-1) before | now  | deep (perf-1) before | now  |
| ---------------------------- | ------------------------ | ---- | -------------------- | ---- |
| the ground                   | 0.34                     | 0.19 | 1.48                 | 0.50 |
| what lies over it            | 0.27                     | 0.21 | 0.66                 | 0.47 |

**A land of a planet (2.0).** Planet `d` has 30 sheets. `planAtlas` takes 0.7 s, once per planet, and so do the tints of its realms, faiths and peoples, 1.3 s. The longest step of `cutting` takes about 10 ms.

| Sheet of planet `d`        | cells   | signs   | cut    | ground | over it | in all |
| -------------------------- | ------- | ------- | ------ | ------ | ------- | ------ |
| the one with the most land | 465,356 | 884,093 | 0.53 s | 2.10 s | 1.01 s  | 3.64 s |
| the next                   | 436,600 | 836,562 | 0.65 s | 1.75 s | 1.01 s  | 3.41 s |
| a middling one             | 173,560 | 235,052 | 0.28 s | 0.63 s | 0.44 s  | 1.35 s |

**Denser glyphs (0.2.2).** Hill, forest and marsh cells offer three glyph candidates from 3 px/km (standard: 17 340 glyphs at the deepest level became 46 274). The standard scene build went from 0.31 to 0.38 s to 0.41 to 0.47 s (three runs each, Node 26, warm). Base-map tiles at the close levels stay cheap: in Chromium (Playwright's, headless) with the test hook's `timeAtlasTile`, 300 random tiles of each of levels 6 to 10 of the standard `palimpsest` world, first draw, tile read back, gave a median of 0.3 to 0.5 ms, a p95 of 1.1 to 2.3 ms and a maximum of 2.6 to 5.0 ms at dpr 1 and 2, apart from one 37 ms draw in one run (not repeated), against the 16 ms budget.

**Tile worker (0.2.2).** Base tiles are drawn in a worker of their own where the browser allows it (see ARCHITECTURE), so the main thread only asks for them and draws the bitmaps it gets back. On the machine above the change is not measurable: a scripted 2 s drag across a standard world zoomed in three times ran at 60 frames a second with no long task, both with the worker and with `?tiles=main` (two runs each, Chromium headless), since the 8 ms frame budget already kept the main thread free. What the worker removes is the base tiles' share of that budget (up to a few ms a tile), which matters on slower machines, and tiles no longer wait for a frame's budget to be drawn. The worker's bundle is 22 kB. The timing above (`timeAtlasTile`) draws on the main thread, so it is taken with `?tiles=main`.

**Tile memory.** `MapView` keeps three tile caches (the base map, the political overlay and the overlay of the year before, which a year change fades from), each of 192 tiles of 256 x 256 device px at 4 bytes a pixel plus the pinned levels 0 and 1. A tile is 262 144 bytes, so a cache of 192 is 50.3 MB and the three together about 151 MB (144 MiB) in the worst case, more when a very large window needs 1.5 x its visible tiles (`cacheCapacityFor`).

## The `done` message with the history (0.2.0)

The finished world now carries a society and the worker builds a `WorldIndex` (`worker/index-build.ts`) after the scene. Seed `palimpsest`, history of 1 500 years, in Node 26 with a throwaway script (the index is built once to warm up, then timed five times; the times below are the range of those five). Bytes are the buffers `transferablesOf({ world, scene, index })` lists (1 MB is 10^6 bytes).

| `done` payload          | standard      | deep          |
| ----------------------- | ------------- | ------------- |
| world and scene         | 34.90 MB      | 102.41 MB     |
| of which the society    | 0.47 MB       | 0.96 MB       |
| index                   | 0.09 MB       | 0.16 MB       |
| **total**               | **34.99 MB**  | **102.57 MB** |
| Events, names           | 4 773, 2 091  | 8 074, 4 378  |
| Time to build the index | 1.1 to 2.1 ms | 3.9 to 6.7 ms |

The index adds 0.25% (standard) and 0.16% (deep) to the payload and a few milliseconds to the wait. The ticker costs nothing measurable: standard worlds took 1.3 s and 2.3 s with progress reporting and 1.4 s and 2.6 s without it, deep worlds 8.3 s and 8.1 s with and 8.3 s and 8.1 s without, within the noise of the machine.

## The political overlay (0.2.0)

Seed `palimpsest`, standard, the present (year 1 500: 20 realms, 1 447 settlements alive, 7 ever abandoned). The target is an overlay tile in 16 ms at standard fit.

**Overlay tile time.** Measured in Chromium (Playwright's, headless) on the machine above with the test hook's `timeOverlayTile(z, tx, ty)`, which draws one tile into a scratch canvas and then reads a pixel back, so the browser has finished rasterising. It draws every tile of the map's fit level (all of them, including the empty ones), three runs per window; the first draw of each tile is listed, then the best of five draws of each.

| Window (fit level)          | Tiles per run | First draw, median / p95 / max | Best of five, max |
| --------------------------- | ------------- | ------------------------------ | ----------------- |
| 1280 x 800, dpr 1 (level 3) | 48            | 0.3 / 5.6 / 8.0 ms             | 7.0 ms            |
| 1280 x 800, dpr 2 (level 4) | 176           | 0.2 / 3.3 / 25.3 ms            | 4.6 ms            |
| 800 x 600, dpr 1 (level 2)  | 12            | 1.4 / 11.8 / 11.9 ms           | 11.8 ms           |

The busiest tile is a coast crowded with borders and settlements: 8 to 12 ms at dpr 1, up to 6 ms at dpr 2 (its tiles are smaller). All are inside 16 ms. The 25 ms at dpr 2 was one tile in one of eight runs and did not come back in four more (a garbage collection or a raster warm-up); no tile was slow twice. The cost is the lines and symbols inside the tile (a tile takes the border stretches within 20 px of it, with vertices closer than 0.6 px dropped, and the symbols thinned per level and cached per year), so it does not grow with the world's size. `renderOverlayTile` against a recording context (the geometry and path building without the raster) takes under 1 ms per tile (first draw, 48 tiles at 1280 x 800); the slow suite (`HISTORY_SLOW=1`) guards that geometry, and the budget itself is asserted on every run by the end-to-end test on real tiles.

**Scene.** `buildOverlayScene` takes 42 ms (`palimpsest`), 76 ms (`a`) and 57 to 80 ms (`perf-1`, `b`, `c`) on a standard world, 5 ms on a tiny one, and adds 0.8 to 1.1 MB (about 1 150 to 1 580 buffers, one per chain) to the `done` payload, under 3 % of its 35 MB. The tint colouring found no conflict on any of those seeds.

The e2e test "overlay tile budget" runs the same measurement on every PR (standard `palimpsest`, Playwright's default 1280 x 720 window at dpr 1, fit level 3, 48 tiles, the first draw of each, tile read back): it asserts a median of at most 16 ms and a maximum of at most 48 ms (generous for slower CI runners). Three local runs: median 0.2 ms (many tiles are open sea), p95 3.8 to 4.0 ms, max 5.9 to 6.4 ms. The slow-suite test that draws the same tiles against a recording context only guards the path-building work, and says so.

## Labels (0.2.0)

Seed `palimpsest`, standard (5 000 x 3 200 km, 81 918 cells), the present (year 1 500: 20 realms, 1 447 settlements alive) and year 500 (6 realms). The target is label placement in 30 ms per (level, year). Measured in Node on the machine above: `labelCandidates` (which builds the year's own places and picks the symbols) plus `placeLabels` (greedy placement over the grid), each from a freshly built `YearState`, the median of nine runs after a warm-up. A level is placed once per (year, level, dpr, scale step), the scale being rounded down to a quarter octave, and then kept (the last 48).

| Year | Level | Candidates | Placed | Candidates, ms | Placement, ms | Total, ms | Worst of nine, ms |
| ---- | ----- | ---------- | ------ | -------------- | ------------- | --------- | ----------------- |
| 1500 | 0     | 46         | 5      | 1.8            | 0.1           | 1.9       | 2.2               |
| 1500 | 1     | 94         | 11     | 1.8            | 0.2           | 2.0       | 2.3               |
| 1500 | 2     | 207        | 28     | 2.2            | 0.3           | 2.5       | 2.8               |
| 1500 | 3     | 757        | 87     | 2.5            | 0.8           | 3.3       | 3.8               |
| 1500 | 4     | 1 234      | 276    | 3.4            | 1.7           | 5.2       | 5.9               |
| 1500 | 5     | 1 962      | 845    | 4.3            | 3.4           | 7.6       | 8.8               |
| 1500 | 6     | 1 988      | 1 652  | 4.4            | 3.6           | 8.0       | 9.3               |
| 1500 | 7     | 2 020      | 1 837  | 4.3            | 3.4           | 7.8       | 8.3               |
| 1500 | 8     | 2 032      | 1 892  | 4.6            | 3.3           | 7.9       | 8.3               |
| 1500 | 9     | 2 040      | 1 904  | 4.8            | 3.3           | 8.1       | 10.4              |
| 1500 | 10    | 2 046      | 1 910  | 5.1            | 3.4           | 8.8       | 9.5               |
| 500  | 0     | 16         | 3      | 0.9            | 0.0           | 0.9       | 1.0               |
| 500  | 2     | 39         | 17     | 1.0            | 0.1           | 1.0       | 1.2               |
| 500  | 4     | 251        | 87     | 1.2            | 0.3           | 1.6       | 2.4               |
| 500  | 6     | 385        | 328    | 1.3            | 0.6           | 2.0       | 2.3               |
| 500  | 10    | 394        | 371    | 1.2            | 0.6           | 1.8       | 2.3               |

The busiest levels take 8 to 9 ms, a third of the budget (these rows were measured before the names were sized in CSS px for the dpr and placed on a finer scale grid; the work is the same, and the cold and warm figures below are from the final code).

**Cold and warm.** The places that do not depend on the year (the farthest-from-the-edge cell of every landmass, province, lake and sea, by breadth-first search over the cells) are built in the worker with the overlay scene (`buildLabelSites`: 10 to 16 ms on standard, inside the scene's 66 ms) and travel in `done` as 13 typed arrays, so the first placement on the main thread no longer pays for them (it used to take 35 ms). A realm's interior point depends on the year and is built for each year (about 1.5 to 2 ms). Placing the names for the fit level of a 1280 x 800 window from a fresh `YearState`: in Node, 9.0 ms for the very first call of the process (cold code), then 3.8 to 5.2 ms. In Chromium with the real text widths (the e2e test "label placement budget", `timeLabelPlacement` in the test hook: a fresh year state, candidates and placement, no cache; cold also measures every word afresh): cold 9.8 to 12.9 ms (69 names placed), warm 5.4 to 6.7 ms when run alone. In the full parallel Playwright run, with four browsers loading the machine, the best of three cold runs was 15.5 to 26.4 ms and the median of five warm runs 10.0 to 13.4 ms, and a single cold run reached 42.1 ms, which is why the test takes the best of three cold runs and the median of five warm ones, with 90 ms as a ceiling for any one run (the margin under load is real: 26.4 ms against the 30 ms budget). The words' widths are measured once per text in the browser (`canvasMeasure`) and cached. Drawing a frame's labels (about 90 at fit, up to a few hundred in view when zoomed in) costs a few milliseconds of canvas text on top.

The slow suite (`HISTORY_SLOW=1`) times the first placement on a fresh world and year (with `stateAt` inside the timer) against 30 ms; the e2e test asserts both cold and warm in the browser on every run. On CI, whose machines are slower and vary more, the browser test allows 45 ms (and 135 ms for the slowest run) instead of 30 ms (and 90 ms).

## The timeline and `stateAt` (0.2.0)

Seed `palimpsest`, standard (1 500 years, 4 489 events, 31 snapshots), on the machine above. The target is `stateAt` in 5 ms.

**`stateAt`.** Measured in Node 26 (a warm-up call, then every year from 0 to 1 500, three runs): median 0.01 ms, p95 0.04 to 0.05 ms, maximum 0.12 to 3.14 ms (the 3 ms was one call in one run, a garbage collection; no year was slow twice). A state is the copy of a snapshot's eleven typed arrays, the interpolation of two populations and the replay of at most 49 years of events, so its cost is flat over the whole history and three orders of magnitude under the target. The slow suite (`HISTORY_SLOW=1`, `packages/explorer/test/year-state.test.ts`) asserts a median of at most 5 ms and a worst of at most 25 ms over every tenth year, so a slow CI runner does not fail it.

**The memo during a drag.** `createYearStates` keeps the 8 latest years. In the browser (Chromium, 1280 x 800, a mouse drag of the slider from the present to year 0 and back in 302 pointer moves, read from the memo's `stats` through the test hook): 294 lookups, 7 hits and 294 states built, one per applied year, and never more than 8 held. A monotone drag never asks for the same year twice, so the memo does not help it (it is not why a drag is cheap: `stateAt` is); it pays for the stepping and scrubbing that does come back to a year, such as the -1 and +1 buttons or a slow wobble of the slider (in the unit test, a full descent a year at a time and the 8 years back up are 8 hits for 8 lookups), and it gives the overlay's symbol cache and the labels' realm-site cache the same `YearState` object to key by. Year changes reach the map at most once per animation frame, so a drag makes at most one state, one set of overlay tiles and one label placement per frame. Neither cache floods: the label placements are capped at 48 (the oldest dropped first) and the overlay keeps only the previous year's tiles as stand-ins until the new year's are drawn.

**The page.** In the same drag the map stayed drawn (the e2e test checks every frame of a tiny world's drag for paper, sea and ink pixels); the slowest frame was 89 ms and 12 of 853 frames took over 50 ms, with another browser rendering screenshots on the same machine at the time, so these are an upper bound.

## Search (0.2.0)

Seed `palimpsest`, standard (1 500 years, 2 091 name records), on the machine above, in Node 26: `search` (`ui/search-index.ts`) for each of 25 runs of a query at the present, at year 500 and at year 0. The target is a fraction of a frame, since it runs on every keystroke.

| Query                          | Hits | Median       | Slowest of 25 |
| ------------------------------ | ---- | ------------ | ------------- |
| "a" (most names hold it)       | 12   | 0.5-0.8 ms   | 0.7-2.9 ms    |
| "ab"                           | 12   | 0.1 ms       | 0.1-0.3 ms    |
| "sh"                           | 12   | 0.2 ms       | 0.2-0.4 ms    |
| "ahi", "zz", "xyzq" (no match) | 0    | 0.03-0.05 ms | 0.04-0.08 ms  |

The cost is one pass over the folded names, one `lifeOf` and one `displayName` per match, a sort of the matches and the labels of the twelve hits; the `YearState` it needs for populations and roles comes from one `stateAt` (about 0.01 ms, see above) built once per search that has a hit. The slowest runs are the first of each query (cold code). The listbox renders at most twelve rows.

**With the characters and the other new kinds (0.3.0).** The search also walks the index's `others` (5 617 entries on `palimpsest`: its 5 541 characters by given name, the houses named after their seat, the innovations) and lists rulers, houses, faiths, landmarks, routes, epidemics, ranges and innovations by kind word. Over 101 runs of each query at the present: "a" median 1.7 ms (p95 2.4 ms), "ar" and "el" 0.3 ms, "house of a" 1.1 ms (p95 1.9 ms), "route" 0.8 ms (p95 1.2 ms), the other new kind words ("king", "ruler", "house", "faith", "temple", "plague", "range") 0.1 to 0.2 ms, "aldric ii" 0.07 ms. A character's full name (its epithet and regnal number) is built only for the hits shown, ranked until then by its given name, and only the hits shown are told apart from the places that share their name (`placeQualifier` replays the year). Without those two, "a" took 5.7 ms.

**The index with the new kinds (0.3.0).** `buildWorldIndex` now also fills the rows of the events by character, house, faith, landmark, route, epidemic and innovation (one walk of the events' subjects for all seven) and the `others` table: median 8.1 ms on `palimpsest` (10 061 events) and 16.1 ms on `a` (19 151 events, 11 428 characters), against 5.3 and 11.0 ms before, once per world in the worker.

## The determinism check with history (0.2.0)

`e2e/determinism.spec.ts` compares the digest of a tiny world (`e2e-det`, 400 years) and of a standard world with 600 years of history (`det-0`), each generated in a worker of Chromium, Firefox and WebKit, with Node's (`worldDigest` covers the whole society and history). Playwright's time per test on the machine above, the three engines alone and then in the full parallel run (10 workers, so the second is an upper bound):

| Engine   | tiny alone | standard alone | tiny, full run | standard, full run |
| -------- | ---------- | -------------- | -------------- | ------------------ |
| Chromium | 0.4 s      | 1.6 s          | 7.5 s          | 4.1 s              |
| Firefox  | 3.0 s      | 4.1 s          | 4.6 s          | 7.1 s              |
| WebKit   | 0.7 s      | 2.0 s          | 1.3 s          | 4.6 s              |

The first test of a run also pays for the page load and the worker's start. Nothing came near the project's 60 s timeout, so no test sets its own. The exception is the WebKit run of `tiles.spec.ts`, which generates two tiny worlds and draws eight tiles. On the Linux CI runner it took 41 s before the deeper history of 0.3.0 and more than 60 s after it (2.4 s on the desktop), so it is marked slow in WebKit, which triples its timeout.

## The stories and the tour (0.4.0)

The first sentence of a world files its log for the facts a sentence can add, on the main thread: 7 to 13 ms on standard worlds and 17 ms on a deep one. After that a sentence takes about 0.04 ms.

`findStories` runs in the worker after the history. It takes 23 to 85 ms on ten standard worlds (34 ms in the middle) and 14 to 90 ms on five deep ones, each world's first run, so it is not a part of the wait anyone would notice.

The production build in Chromium (headless, 1280 x 800, the machine above) shows a new standard world 3.6 s after the click on "New world", and its tour opens 1.4 s later. A stop takes 4.4 s: 1.2 s of flight, 3 s of years, and the drawing in between. On that machine 18 to 27 of the 30 steps of a story's years are shown.

## Saving a world (0.4.1)

`encodeWorld` and `decodeWorld` in Node, best of three in one process, seed `palimpsest`; the size with gzip is that of a file. Every value and the digest came back the same in each.

| World                 | As bytes | With gzip | Encode | Decode |
| --------------------- | -------- | --------- | ------ | ------ |
| standard, 1 500 years | 26.3 MB  | 8.8 MB    | 89 ms  | 138 ms |
| standard, 3 000 years | 50.0 MB  | 11.7 MB   | 301 ms | 361 ms |
| deep, 1 500 years     | 84.0 MB  | 33.2 MB   | 149 ms | 194 ms |

The terrain is most of it: the history of a standard world is about 0.9 MB of its file. Grouping the bytes of the arrays before packing made the file larger.

With the events and the characters as numbers (1.6.0, beside 1.5.0, the same seed) less of it is text, which is what took the time:

| World                 | As bytes, 1.5.0 and 1.6.0 | With gzip        | Encode        | Decode        |
| --------------------- | ------------------------- | ---------------- | ------------- | ------------- |
| standard, 1 500 years | 22.9 and 20.6 MB          | 8.5 and 8.4 MB   | 28 and 18 ms  | 32 and 9 ms   |
| standard, 3 000 years | 49.8 and 34.8 MB          | 11.8 and 11.3 MB | 152 and 45 ms | 198 and 35 ms |
| deep, 1 500 years     | 82.6 and 76.9 MB          | 32.9 and 32.7 MB | 72 and 52 ms  | 87 and 27 ms  |

In the browser (Chromium, a production build, seed `palimpsest`, 1 500 years; the best of three runs, or of two for deep), from the click or the reload to the map:

| World    | New world | The same in 0.4.0 | Stored after the map | Reload |
| -------- | --------- | ----------------- | -------------------- | ------ |
| standard | 3.4 s     | 3.6 s             | 0.5 s                | 2.0 s  |
| deep     | 14.4 s    | 15.4 s            | 1.9 s                | 5.6 s  |

Most of a reload is what a new world also needs once its history is done: the scenes the map draws, the index and the stories.

## Settlements up close (0.5.0)

`createDetails` (the plan, the families and the legends of a settlement) in Node, seed `palimpsest`, 1 500 years: 20 settlements of each kind, the better of two runs of each, and what the details weigh with gzip.

| Settlement                       | Median | Slowest | With gzip, median | Houses in all its years, median |
| -------------------------------- | ------ | ------- | ----------------- | ------------------------------- |
| village                          | 30 ms  | 67 ms   | 59 KB             | 255                             |
| town                             | 58 ms  | 219 ms  | 99 KB             | 1 354                           |
| city                             | 226 ms | 539 ms  | 186 KB            | 6 459                           |
| the largest city, 124 000 people | 2.3 s  | 2.3 s   | 790 KB            | 70 616                          |

Two to four times as long before the release: a town that is laid out anew, for a quarter or a wall, gives up plots, and these stayed in the lookup for ever.

In the browser (Chromium, a production build, 1280 x 720, a page of its own for each, so that the plan worker starts and copies the world as well). The way from the click to the whole plan is a flight of about 2 s, during which the plan is drawn.

| Settlement       | People  | Plan on its page | Slowest frame then | From the click to the whole plan | 95 % of the frames | Slowest frame |
| ---------------- | ------- | ---------------- | ------------------ | -------------------------------- | ------------------ | ------------- |
| a village        | 940     | 0.3 s            | 50 ms              | 2.3 s                            | 23 ms              | 44 ms         |
| a town           | 4 300   | 0.7 s            | 94 ms              | 2.3 s                            | 51 ms              | 70 ms         |
| a city           | 15 700  | 1.3 s            | 60 ms              | 2.4 s                            | 54 ms              | 65 ms         |
| the largest city | 124 000 | 4.4 s            | 49 ms              | 2.5 s                            | 45 ms              | 61 ms         |

On an open plan no frame of a drag took more than 23 ms, nor of a run through 1 400 years in 100 steps more than 24 ms, whatever the settlement: the worker draws, and the page moves the last picture meanwhile.

A new standard world takes 4.4 s in Node (seed `perf-1`), of which the history is 3.3 s.

**The towns drawn anew (1.4.0).** The same way, with 1.3.0 beside it on the same day: a standard world of the seed `palimpsest`, each settlement opened for the first time in a browser that has kept nothing, the middle of three runs, 1.3.0 / 1.4.0.

| Settlement                          | People | Plan on its page | From the click to the whole plan | 95 % of the frames | Slowest frame of a drag |
| ----------------------------------- | ------ | ---------------- | -------------------------------- | ------------------ | ----------------------- |
| a village on an island, shown whole | 80     | 0.35 / 0.57 s    | 2.3 / 2.3 s                      | 28 / 43 ms         | 20 / 26 ms              |
| a town                              | 8 600  | 0.80 / 0.95 s    | 2.4 / 2.4 s                      | 41 / 53 ms         | 20 / 21 ms              |
| a city by the sea                   | 39 000 | 1.17 / 1.31 s    | 2.4 / 2.4 s                      | 34 / 49 ms         | 18 / 20 ms              |
| a city that once had 70 000         | 27 100 | 2.09 / 2.30 s    | 2.4 / 2.4 s                      | 40 / 52 ms         | 19 / 20 ms              |

So the first look at a town comes 0.1 to 0.2 s later than before, and the flight is as long. With less motion the first town of a tiny world is there 0.20 s after the click (0.17 s in 1.3.0): what is in view is drawn first, and the map under it waits until the plan is there. The browser test of this allows 1 s, for a machine with two cores that runs another test beside it. On the four slow cores of the processor above, with the test of the tour beside it, it takes 0.5 to 1.1 s, 0.7 s in the middle, as in 1.3.0. The paper's texture used to take half a second to make (in Node). With its noise read from tables, and what changes slowly worked out at every fourth pixel, it takes 0.015 s and looks the same, and the map has it sooner as well.

## Settings (0.6.0, measured again at 1.2.0)

How long a world takes at the ends of every setting, in Node on the machine above, one world at a time: the generator, then the scenes, the index and the stories. Seeds `a` and `palimpsest` for standard worlds, `a` for deep ones. `pace.ts` estimates these times for the drawer.

| Settings                                              | standard      | events              | deep   | events  |
| ----------------------------------------------------- | ------------- | ------------------- | ------ | ------- |
| as usual, 1 500 years                                 | 4.2 and 2.9 s | 20 362 and 6 777    | 9.8 s  | 28 015  |
| 300 years                                             | 1.4 and 1.3 s | 695 and 163         | 4.8 s  | 690     |
| 3 000 years                                           | 9.1 and 7.4 s | 44 383 and 30 630   | 19.4 s | 66 746  |
| least land (6 % of the map)                           | 2.8 and 2.2 s | 11 702 and 6 172    | 7.0 s  | 18 896  |
| most land (42 % of the map)                           | 7.1 and 3.6 s | 35 839 and 11 776   | 15.0 s | 44 727  |
| on the equator                                        | 4.2 and 3.1 s | 17 896 and 9 995    | 13.1 s | 36 600  |
| 60° north                                             | 3.8 and 2.8 s | 18 246 and 6 626    | 8.6 s  | 24 397  |
| least rain (0.2)                                      | 2.9 and 2.6 s | 14 882 and 5 255    | 7.4 s  | 21 408  |
| most rain (1.2)                                       | 4.4 and 3.6 s | 21 394 and 13 049   | 11.1 s | 32 805  |
| 1 founding people                                     | 2.0 and 1.5 s | 3 455 and 1 796     | 6.6 s  | 4 486   |
| 16 founding peoples                                   | 4.7 and 5.6 s | 27 708 and 24 976   | 11.1 s | 41 700  |
| calmest                                               | 3.3 and 2.6 s | 12 256 and 7 303    | 8.5 s  | 15 958  |
| wildest                                               | 4.0 and 2.8 s | 25 111 and 12 984   | 9.4 s  | 32 351  |
| 3 000 years and most land                             | 33 and 13 s   | 123 423 and 53 705  | 60 s   | 169 865 |
| the same on the equator, 16 peoples, wildest, wettest | 59 and 65 s   | 221 461 and 227 513 | 118 s  | 309 990 |

**Version 1.3.0** was timed beside 1.2.0 on the slower machine of "Deep worlds" above, the generator alone, so the table keeps the times of 1.2.0 and these say how they changed. As usual a standard world takes 1.13 times as long, on average over 40 of them (`sameness-0` to `sameness-39`; 0.86 to 1.47 for one world, whose history is another one now). They have 1.10 times as many events. At the ends of the settings, with seed `a`, a standard world of 3 000 years takes 1.10 times as long, one with the most land 1.13, both together 0.93, and the dearest of all 0.99.

**Before 1.5.0** two places that asked the same question over and over were made cheaper, without a change to any world (41 worlds compared by their digests): who a ruler is married to is looked up and no longer searched for in all marriages, and two forms of a root are compared sound by sound, not as text. A standard world takes 0.957 times as long, on average over the same 40, each made in a process of its own beside 1.4.0 (`npm run figures -- --time --of <a checkout of the other version>`).

**Version 1.5.0**, with its rulers, treasures and faiths, was timed in the same way beside 1.4.0, on the same day: a standard world takes 1.04 times as long, on average over the 40 (0.92 to 1.21 for one world, whose history is another one now), and 0.99 times the memory at the most. The layers of the map that change with the year (`buildOverlayScene`, once per world in the worker) take 0.34 s for the deep world `palimpsest` and 0.18 s for the standard one, where they took 0.31 and 0.15 s; the index and the stories take as long as before. The payload is 139.0 MB deep (society 11.5 MB, 16 741 events) and 42.5 MB standard.

**Version 1.6.0** makes the same worlds in the same time: 1.01 times as long on average over the 40, timed in the same way beside 1.5.0 (0.99 to 1.03 for one world), and 0.98 times for a deep world of 3 000 years. The stories take 0.2 s in a standard world and 1.4 s in that deep one, as in 1.5.0.

The land takes the same time whatever the settings, about 1 s in a standard world and 4 s in a deep one. The history grows with the years (to the power 1.65), the land (0.7), the founding peoples (0.5), the warmth of the climate, and a little with the rain and the turbulence.

Tried before the drawer was drawn: 480 tiny worlds with settings at random, 54 standard ones with one setting at an end and one for each of the 64 combinations of ends. None failed, and no standard world broke an invariant.
