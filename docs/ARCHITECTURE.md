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

`generateWorld(settings, onProgress?)` (`world/generate.ts`) runs the stages below in order and returns a `World`: the generator version, the resolved settings and a `Geography` of plain typed arrays and records, so it survives `structuredClone` and can be sent from a worker. `onProgress` is called once after each stage; the elevation stage and the erosion stage also carry the elevation so far as a preview. The mesh is stored as `MeshData`; `meshFromData` rebuilds the methods.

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
