# Architecture

Palimpsest is an npm workspaces monorepo.

| Workspace           | Purpose                                                                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`     | The world generator. Pure TypeScript with no DOM access, so it runs in a Web Worker in the browser and in Node for tests and tools. Deterministic: see the rules in [CONTRIBUTING.md](../CONTRIBUTING.md). |
| `packages/explorer` | The web app (Vite, React, TypeScript), deployed to GitHub Pages under `/palimpsest/`.                                                                                                                      |
| `tools`             | Node scripts for generating worlds headlessly (`npm run gen`).                                                                                                                                             |

The design is in [design/2026-12-05-palimpsest-design.md](design/2026-12-05-palimpsest-design.md). The look of the map is defined by [design/atlas-style-reference.html](design/atlas-style-reference.html).

## Tooling

- Strict TypeScript with project references (`npm run typecheck` runs `tsc -b`).
- ESLint with the determinism restrictions for `packages/core/src`; Prettier for formatting.
- Vitest with one project per workspace.
- GitHub Actions: `ci.yml` (lint, typecheck, test, build), `conventions.yml` (commit, branch and PR title rules, release metadata) and `release.yml` (tagged releases, deployment to Pages).

## Core building blocks

These live in `packages/core/src` and are the base every generation step builds on.

- **Deterministic math** (`math/dmath.ts`). `Math.sin`, `cos`, `atan2`, `exp`, `log`, `pow` and friends may differ in the last bit between JavaScript engines, which would give a different world for the same seed. `dsin`, `dcos`, `datan2`, `dexp`, `dlog` and `dpow` use only `+ - * /` and `Math.sqrt`, so they are bit-identical everywhere. ESLint bans the platform versions, `**`, clocks and `crypto` in `packages/core/src`.
- **Random streams and hashing** (`rng/`, `hash.ts`). `createStreams(seed)` returns named, independent seeded streams (`streams("mesh")`), so adding a draw to one step never shifts another. `Hasher` produces the stable digests used to compare worlds.
- **Gradient noise** (`noise/`). Seeded 2D gradient noise with fractal (`fbm`) and ridged sums.
- **Cell mesh** (`geometry/`). `createFlatMesh` builds irregular cells: a jittered hex lattice, a Delaunay triangulation, and Voronoi polygons clipped to the map rectangle. Ghost points one spacing outside the map keep the edge cells bounded and are not cells. Everything is stored in typed arrays: adjacency in CSR form (`neighborStart`, `neighborList`), polygons in CSR form (`polygonStart`, `polygonX`, `polygonY`, counter-clockwise), plus `area` and `isMapEdge`. `cellAt(x, y)` returns the exact nearest cell through a bucket grid, or -1 outside the map. For a worker transfer, `meshToData` yields a plain object of arrays and `meshFromData` rebuilds the methods and the spatial index around the same arrays. Later steps use only the `Mesh` interface and never assume a rectangle, so a spherical mesh can replace the flat one later.
- **Vendored Delaunator** (`vendor/delaunator.ts`). The npm package calls `Math.pow` (to write 2^-52), which the determinism rule bans, so the triangulation code is vendored as TypeScript with that constant written out. It keeps its ISC licence notice. The exact-arithmetic predicates still come from the `robust-predicates` package, which uses none of the banned functions.

## Geography pipeline

`generateWorld(settings, onProgress?)` (`world/generate.ts`) runs the stages below in order and returns a `World`: the generator version, the resolved settings and a `Geography` of plain typed arrays and records, so it survives `structuredClone` and can be sent from a worker. `onProgress` is called once after each stage; the elevation stage and the erosion stage also carry the elevation so far as a preview, and the mesh stage carries the mesh (`ProgressEvent.mesh`, the same object that ends up in `world.geography.mesh`), so a viewer can place the preview's per-cell values before the world exists. The mesh is stored as `MeshData`; `meshFromData` rebuilds the methods.

| Stage     | What it does                                                                                       | Random stream                              |
| --------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| settings  | Fills every unset setting (land fraction, latitude, plate count, relief) from the seed.            | `settings`                                 |
| mesh      | Irregular Voronoi cells over the map rectangle.                                                    | `mesh`                                     |
| plates    | Tectonic plates and which are continental.                                                         | `plates`                                   |
| elevation | Continents, mountain ranges, coasts and the sea floor.                                             | `elevation` (and `known-world`, see below) |
| erosion   | Smooths the raw terrain.                                                                           | none                                       |
| climate   | Latitude, temperature (latitude and height) and precipitation (moist wind, rain shadows).          | `climate.precipitation`                    |
| hydrology | Drainage, lakes (open and endorheic), dry basins and rivers, from precipitation minus evaporation. | none                                       |
| biomes    | Ocean, lake, or a land biome from temperature, precipitation, height and wetness.                  | none                                       |
| regions   | Landmasses (continent, island, islet) and water bodies (ocean, sea, lake).                         | none                                       |

Sea is every cell below 0 m. `isLand` is dry land: at or above 0 m and not a lake.

**The known world and continents.** The map has an open-ocean frame along its edges. The part inside it is the known world (`terrain/known-world.ts`, drawn from its own `known-world` stream). `landFraction` is a share of the known world's area, not of the whole map. Plates choose their continental crust inside it: the number of continents (1 to 4, weighted towards 2 and 3) is drawn first, and the crust each plate carries is sized so that the land it makes, after elevation has flooded part of it as shelf sea, matches `landFraction`.

**Determinism.** The same settings give the same world, bit for bit, in every engine. `packages/core/src` bans the platform math functions, `**`, clocks and `crypto` (ESLint), and uses `math/dmath.ts` and the seeded streams instead. Every stage that draws numbers has its own named stream, so changing one stage never moves another's numbers. `worldDigest` hashes the version, the settings and every array and list of the world in a documented order; a test pins the digest of one tiny world, and changing it needs a `GENERATOR_VERSION` bump (see CONTRIBUTING.md).

**Invariants.** `checkGeographyInvariants(world)` returns the violations of the properties every world must have: `nan`, `edge-not-water` (map-edge cells are sea), `land-fraction` (land share of the known world within 0.015 of the setting), `drainage-cycle` (following downhill always ends), `not-downhill` (a cell drains to a neighbour at most 5 m higher, the depth of the depressions filled without making a lake), `river-broken` and `river-mouth` (rivers follow the drainage and end where they say), `lake-surface` (lake cells lie at or below the surface; an open lake's outlet touches it), `temperature-range` (-45 to 32 °C), `precipitation-range` (0 to 4500 mm) and `biome-mismatch`. Tests run them on many seeds and at the edges of the settings ranges; the CLI runs them on every world and exits with status 1 if one fails.

**CLI and speed.** `npm run gen -- --seed <seed> [--size tiny|standard|deep] [--digest] [--stats] [--time]` generates a world headlessly. Timings are in [PERFORMANCE.md](PERFORMANCE.md).

## Explorer: generating in a worker

`packages/explorer/src/worker/` runs generation off the main thread.

- **Protocol** (`protocol.ts`). The page posts `{ type: "generate", runId, input }`. The worker answers with `progress` messages (`event: StageProgress`, which is the core event without `mesh` and `preview`, plus an optional `preview: PreviewRaster`), then one `done` (`world`, `scene`) or `error` (`message`). Every message carries the `runId` of its run.
- **Client** (`client.ts`). `startGeneration(input, onProgress, workerFactory?)` starts a fresh worker for every run and returns `{ cancel, done }`. `cancel()` terminates the worker and rejects `done` with `GenerationCancelled`. Messages from a finished or cancelled run are ignored (by handler and by `runId`), so a run started right after a cancel never sees the old one's messages. A worker that fails to load or whose message cannot be read rejects `done` with a readable message and is terminated. Settings are checked on the main thread with `resolveSettings` before a worker starts, so the start screen can show a `SettingsError` next to the seed field; the worker's `error` message is for unexpected failures.
- **Preview path** (`preview.ts`, `handler.ts`). A progress event's elevation array is indexed by cell, and a cell's position needs the mesh. On the `mesh` event the worker builds a lookup once (`buildPreviewLookup`: for each pixel centre of a 480-pixel-wide raster with the map's aspect ratio, the cell under it, via `cellAt`). On each elevation preview it samples the values into a fresh `PreviewRaster` (`samplePreview`) and posts that, so a deep world's arrays never cross `postMessage` during generation. The main thread only paints the raster onto a canvas (`ui/preview-paint.ts`).
- **Transfers** (`transfer.ts`). Only the `done` message transfers its buffers (`transferablesOf` lists every distinct `ArrayBuffer` reachable from the world, each once). Progress messages never list the pipeline's arrays, which are still in use and would be detached; the preview raster is a fresh array and may be transferred. The message handler is separate from the worker global (`createHandler`) so tests can drive it with a fake `postMessage`.
- **Screens** (`ui/`). `StartScreen` (size, optional seed, `newSeed()` when empty) and `GenerationScreen` (step list, live preview, Cancel). The list has the eight core stages and a ninth, explorer-side step, "Drawing the map" (`GENERATION_STEPS`), which is current while the worker builds the atlas scene after the last stage; it is not in core's `STAGES`. The hidden URL parameter `?size=tiny` makes the start screen request a tiny world, for tests.

## Explorer: the map view

`packages/explorer/src/map/` shows the generated world.

- **Camera** (`camera.ts`). A `Camera` is a centre in km and a `scale` in CSS px per km; the `Viewport` holds the size in CSS px and the `dpr`. `fitCamera` shows the whole map, `zoomLimits` allows 0.9 x the fit scale up to 12 px/km, `zoomAt` keeps the world point under the cursor fixed, and `panBy` moves the content like a drag and clamps the centre to the map.
- **Tile pyramid** (`tiles.ts`). Tiles are 256 device px. `baseScale` is 256 / max(width, height) device px per km, the scale of the single z = 0 tile; level z has 2^z x 2^z tiles at `baseScale` x 2^z. `tileLevel` picks ceil(log2(scale x dpr / baseScale)), at most `maxTileLevel` (12 px/km at a dpr of 4). `visibleTiles` lists only tiles that meet both the viewport and the map rectangle. `TileCache` is an LRU of 192 offscreen canvases (about 48 MB).
- **MapView** (`MapView.tsx`). A canvas sized in CSS px x dpr, re-measured by a `ResizeObserver` and by dpr changes. It handles pointer drag, the wheel (zoom at the cursor), double-click, and the keys `+`, `-` and arrows. Missing tiles are rendered nearest the centre first, within 8 ms per animation frame; until a tile is ready the nearest cached coarser tile is drawn scaled up. It draws only when something changed, so an idle map runs no frame loop.

## Explorer: the atlas renderer

`packages/explorer/src/map/atlas/` draws the map as ink linework on parchment, after `docs/design/atlas-style-reference.html` (palette and line widths are in `palette.ts`).

- **Scene** (`scene.ts`). `buildAtlasScene(world)` is DOM-free and runs in the worker right after `generateWorld`; `done` carries `{ world, scene }`. It holds coastlines, lake shores, rivers (and glyphs, still empty), in km. Coastlines come from the outline of the not-sea cells (lakes count as land) and lake shores from the lake cells, both smoothed with two Chaikin iterations (`smooth.ts`). Each river follows its cells, smoothed, with a width per vertex (square root of discharge over the world's largest, growing downstream). A river that reaches the sea or a lake is cut where it crosses the smoothed coast or shore (a grid of segments finds the crossing); a tributary ends on the finished line of the river it joins.
- **Coastline extraction** (`coast.ts`). `extractCoastlines(mesh, inSet)` takes the Voronoi edges shared by a cell in the set and a neighbour outside it, matches polygon vertices by coordinates quantised to 1e-6 km (the mesh stores polygons, not vertex ids) and chains the edges into loops. Each edge is taken in its own cell's counter-clockwise direction, so every loop has the set on its left: outer coasts run counter-clockwise, lakes and inner seas clockwise, and a nonzero fill of all loops paints the set.
- **Tile renderer** (`render-tile.ts`, `level-view.ts`, `clip.ts`, `paper.ts`). Each tile is drawn in device px: sea, water-lines, land, lakes, rivers, inked coast, over a seamless 512 px paper texture whose offset comes from the tile's position, so tiles join. Per tile level the scene is simplified once (vertices closer than 0.5 px are dropped; the water-lines are offset from a coarser copy) and cached with bounding boxes. A tile draws the loops that meet it expanded by about 26 px (the farthest water-line), clipped to that rectangle (Sutherland-Hodgman, `clip.ts`). Water-lines are thin rings made by stroking at distance + 0.75 px and cutting at distance - 0.75 px in a scratch layer, then painting the land over them. `paper.ts` makes the texture from a fixed-seed lattice noise, not `Math.random`.
- **River level of detail** (`river-lod.ts`). The atlas thins dense combs of short rivers at render time. Each river has a first level at which it is drawn and stays drawn at every finer one: the strongest share of rivers by discharge (all of them at the finest level, then 0.55 falling by a factor of 0.72 per level), short coastal rivers (under three cells, ending in the sea) only at the two finest levels, and a tributary never before the river it joins.
