# Architecture

Palimpsest is an npm workspaces monorepo.

| Workspace           | Purpose                                                                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`     | The world generator. Pure TypeScript with no DOM access, so it runs in a Web Worker in the browser and in Node for tests and tools. Deterministic: see the rules in [CONTRIBUTING.md](../CONTRIBUTING.md). |
| `packages/explorer` | The web app (Vite, React, TypeScript), deployed to GitHub Pages under `/palimpsest/`.                                                                                                                      |
| `tools`             | Node scripts for generating worlds headlessly (`npm run gen`) for the table the stories are weighed against (`npm run baseline`) and for checking that worlds stay different (`npm run sameness`).         |

The design is in [design/2026-12-05-palimpsest-design.md](design/2026-12-05-palimpsest-design.md). The look of the map is defined by [design/atlas-style-reference.html](design/atlas-style-reference.html).

## Where to read

This page holds what every change needs. Read it, then the guide of the area you touch.

| Area                                                     | What it covers                                                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Geography](architecture/geography.md)                   | The pipeline from the settings to the provinces, and the rules every map keeps                                                       |
| [History](architecture/history.md)                       | The event log, causes and effects, the year loop, `stateAt`, the digests, the rules every history keeps, the command line            |
| [History systems](architecture/history-systems.md)       | What each system does in a year: peoples, realms, rulers, wars, trade, diplomacy, faiths, epidemics, culture, innovations, landmarks |
| [Languages and text](architecture/languages-and-text.md) | How languages and names are made, and how events and causes are put into words                                                       |
| [Stories](architecture/stories.md)                       | How the unusual things of a history are found, weighed against 500 other worlds and told                                             |
| [Plans](architecture/plans.md)                           | How a settlement seen from above is drawn from its history: its ground, streets, houses, walls and fields, for all years at once     |
| [Worker and tiles](architecture/worker-and-tiles.md)     | Generation off the main thread, the world index, the camera and the tile pyramid                                                     |
| [The globe](architecture/globe.md)                       | How a planet is drawn as a ball, with a graphics card and without, and how the maps of its lands open over it                        |
| [Map drawing](architecture/map-drawing.md)               | The atlas, the political overlay and its views, the labels, the highlight                                                            |
| [Pages and search](architecture/pages-and-search.md)     | The timeline, shared links, the page panel, charts, family trees, search                                                             |
| [Saved worlds](architecture/saved-worlds.md)             | How a world is written as bytes and as a file, kept in the browser, and what becomes of older ones                                   |
| [End-to-end tests](architecture/tests.md)                | What each browser test file covers                                                                                                   |

What the numbers are tuned to is in [CALIBRATION.md](CALIBRATION.md), and how long things take in [PERFORMANCE.md](PERFORMANCE.md).

## Tooling

- Strict TypeScript with project references (`npm run typecheck` runs `tsc -b`).
- ESLint with the determinism restrictions for `packages/core/src`; Prettier for formatting.
- Vitest with one project per workspace.
- Playwright for the end-to-end tests (`npm run e2e`, see [End-to-end tests](architecture/tests.md)).
- GitHub Actions: `ci.yml` (lint, typecheck, test, build, and the end-to-end tests as a second job), `conventions.yml` (commit, branch and PR title rules, release metadata) and `release.yml` (tagged releases, deployment to Pages).

## Core building blocks

These live in `packages/core/src` and are the base every generation step builds on.

- **Deterministic math** (`math/dmath.ts`). `Math.sin`, `cos`, `atan2`, `exp`, `log`, `pow` and friends may differ in the last bit between JavaScript engines, which would give a different world for the same seed. `dsin`, `dcos`, `dasin`, `datan2`, `dexp`, `dlog` and `dpow` use only `+ - * /` and `Math.sqrt`, so they are bit-identical everywhere. ESLint bans the platform versions, `**`, clocks and `crypto` in `packages/core/src`.
- **Random streams and hashing** (`rng/`, `hash.ts`). `createStreams(seed)` returns named, independent seeded streams (`streams("mesh")`), so adding a draw to one step never shifts another. `Hasher` produces the stable digests used to compare worlds.
- **Gradient noise** (`noise/`). Seeded gradient noise in the plane and in space, with fractal (`fbm`, `fbm3`) and ridged sums. The one in space is for a planet, which reads it where its ground lies, so that it has no seam and no pole.
- **Cell mesh** (`geometry/`). `createFlatMesh` builds irregular cells: a jittered hex lattice, a Delaunay triangulation, and Voronoi polygons clipped to the map rectangle. Ghost points one spacing outside the map keep the edge cells bounded and are not cells. Everything is stored in typed arrays: adjacency in CSR form (`neighborStart`, `neighborList`), polygons in CSR form (`polygonStart`, `polygonX`, `polygonY`, counter-clockwise), plus `area` and `isMapEdge`. `cellAt(x, y)` returns the exact nearest cell through a bucket grid, or -1 outside the map. For a worker transfer, `meshToData` yields a plain object of arrays and `meshFromData` rebuilds the methods and the spatial index around the same arrays. `MeshData` is of two kinds: a flat map (`FlatMeshData`) or a round planet (`RoundMeshData`). The round kind has no `x`, `y`, width or edge, so the type checker finds whoever takes the world for a rectangle.
- **Round mesh** (`geometry/round-mesh.ts`). `createRoundMesh` covers a sphere with cells: the points of a spiral from pole to pole, each shaken by a third of a cell. `createGradedMesh` makes them as wide as each place asks for, so that a planet has fine land and coarse sea. Seen from the last cell on a plane, circles on a sphere stay circles, so the same Delaunator joins them, and what lies open around them closes over that last cell. A cell keeps its neighbours counter-clockwise and the corner between each two (`corner`, `cornerX/Y/Z`). `cellAt` walks from a cell near the place (or from a hint) to ever nearer neighbours. All of it follows from the sites alone (`roundMeshOf`). 3 million cells take about 6 s and 312 MB. The sizes `planet` and `tiny-planet` are round (see [Geography](architecture/geography.md#a-planet)).
- **Asking the map** (`geometry/place.ts`). Whoever wants to know where a cell lies, how far apart two are, which way one lies from the other, what lies between them or which sea is the open ocean asks here, whatever kind of map it is. Noise over a map comes from `geometry/map-noise.ts`, and `geometry/nearby.ts` finds what lies near a cell without a look at all the rest. The drawn lines, the town plans and the app's map only work on a rectangle: they take a `FlatWorld` (`asFlat`).
- **The sheets of a planet** (`sheet/`). Up close every land of a planet is a flat world of its own, so whatever draws a flat map works on it as it is. Figures, ranks and words come from the planet. `planAtlas(world)` says which lands go together, `cutSheet(world, atlas, plan)` cuts one of these sheets out, and `onSheet` and `offSheet` lead from a place on the planet to its place on a sheet and back (see [Geography](architecture/geography.md#the-sheets-of-a-planet)).
- **Vendored Delaunator** (`vendor/delaunator.ts`). The npm package calls `Math.pow` (to write 2^-52), which the determinism rule bans, so the triangulation code is vendored as TypeScript with that constant written out. It keeps its ISC licence notice. The exact-arithmetic predicates still come from the `robust-predicates` package, which uses none of the banned functions.

**Determinism.** The same settings give the same world, bit for bit, in every engine. `packages/core/src` bans the platform math functions, `**`, clocks and `crypto` (ESLint), and uses `math/dmath.ts` and the seeded streams instead. Every stage that draws numbers has its own named stream, so changing one stage never moves another's numbers. `worldDigest` hashes the version, the settings and every array and list of the world in a documented order; a test pins the digest of one tiny world, and changing it needs a `GENERATOR_VERSION` bump (see CONTRIBUTING.md).
