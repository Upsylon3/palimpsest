# Geography

From the settings to the provinces: the stages of `generateWorld` and what each one leaves in the `World`. The last two stages, the peoples and their history, are in [history.md](history.md).

## The pipeline

`generateWorld(settings, onProgress?)` (`world/generate.ts`) runs the stages below in order and returns a `World`: the generator version, the resolved settings and a `Geography` of plain typed arrays and records, so it survives `structuredClone` and can be sent from a worker. `onProgress` is called once after each stage; the elevation stage and the erosion stage also carry the elevation so far as a preview, and the mesh stage carries the mesh (`ProgressEvent.mesh`, the same object that ends up in `world.geography.mesh`), so a viewer can place the preview's per-cell values before the world exists. From the regions stage on every event has the world so far (`ProgressEvent.soFar`: the generator's own objects, to be read before the handler returns and never changed). The mesh is stored as `MeshData`; `meshFromData` rebuilds the methods.

| Stage     | What it does                                                                                                                      | Random stream                              |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| settings  | Fills every unset setting (land fraction, latitude, rain, plate count, relief, peoples, turbulence).                              | `settings`                                 |
| mesh      | Irregular Voronoi cells over the map rectangle.                                                                                   | `mesh`                                     |
| plates    | Tectonic plates and which are continental.                                                                                        | `plates`                                   |
| elevation | Continents, mountain ranges, coasts and the sea floor.                                                                            | `elevation` (and `known-world`, see below) |
| erosion   | Smooths the raw terrain.                                                                                                          | none                                       |
| climate   | Latitude, temperature (latitude and height) and precipitation (moist wind, rain shadows, and `rain`, the share of it that falls). | `climate.precipitation`                    |
| hydrology | Drainage, lakes (open and endorheic), dry basins and rivers, from precipitation minus evaporation.                                | none                                       |
| biomes    | Ocean, lake, or a land biome from temperature, precipitation, height and wetness.                                                 | none                                       |
| regions   | Landmasses (continent, island, islet) and water bodies (ocean, sea, lake); the volcanoes.                                         | none                                       |
| land      | Fertility, carrying capacity, resources and site quality of every cell (see below).                                               | `land`                                     |
| provinces | The land divided into provinces, with their land borders and sea links (see below).                                               | `provinces`                                |
| peoples   | Founds the first peoples at year 0: cradles, cultures, languages and names (see History).                                         | `peoples`, `language`, `naming`            |
| history   | Runs the year loop over the history systems and records the event log and snapshots (see History).                                | `history.<system>`, one per system         |

Sea is every cell below 0 m. `isLand` is dry land: at or above 0 m and not a lake.

The elevation stage is spread over files by step: `terrain/boundary-stress.ts` (boundary types and convergence), `spread.ts` (how far each boundary reaches into its plates), `relief.ts` (the belts, trenches, rifts, ridges and arcs that makes), `blur.ts`, `coastline.ts` (continents, straits, sea level, small seas) and `elevation.ts`, which runs them in order and maps the heights. In hydrology, `resolveLakes` (`hydrology/lakes.ts`) loops over three helpers: detecting open lakes, accumulating flow through them, and resizing a dry sink's water. A lake that shrinks can leave another closed basin in its own depression; when it grows over the floor of that basin again, the two are one lake.

## Known world, land, provinces and travel

**The known world and continents.** The map has an open-ocean frame along its edges. The part inside it is the known world (`terrain/known-world.ts`, drawn from its own `known-world` stream). `landFraction` is a share of the known world's area, not of the whole map. Plates choose their continental crust inside it: the number of continents (1 to 4, weighted towards 2 and 3) is drawn first, and the crust each plate carries is sized so that the land it makes, after elevation has flooded part of it as shelf sea, matches `landFraction`.

**Land.** `computeLand(mesh, geography, rng)` (`land/land.ts`) runs after the regions stage and fills `World.land`: `fertility` (0 to 1, density over 40 people per km²), `capacity` (people the cell feeds, density times area), `resources` (a `Resource` bitmask) and `siteQuality` (`land/site.ts`, 0 to 1). It reads the geography and never changes it; its only random stream is `land`. The density table, modifiers and sources are in [CALIBRATION.md](../CALIBRATION.md).

**Volcanoes.** `findVolcanoes(mesh, plates, elevation, isLand)` (`terrain/volcanoes.ts`) gives the cells of `Geography.volcanoes`: the highest land within 180 km of an edge where a sea plate goes under a continent or another sea plate, where the plates close in fast (`VOLCANO_RULES`), from 500 m up and 400 km from each other. A standard world has 1 to 8, a tiny one 0 to 4. They draw nothing at random. Nothing is founded or built on such a cell: its site quality is 0, and a hillfort or monastery takes the next highest ground.

**Provinces.** `computeProvinces(mesh, geography, land, settings, rng)` (`provinces/provinces.ts`) runs after the land stage and fills `World.provinces`, the unit the history runs on. It draws no random numbers (the `provinces` stream is reserved). Each land component (cells joined through land, never through lake cells, so a landmass that lakes split gets seeds for every piece) gets `max(1, round(area / target))` seeds (target 20 000 km² tiny, 8 000 standard, 6 000 deep), chosen by site quality (ties by cell index) and at least `0.8 x sqrt(target)` of travel cost apart; every land cell joins the seed it is cheapest to reach, by multi-source Dijkstra over land.

Provinces below a quarter of the target merge into the neighbour with the longest shared border (ties: lower id) unless their component is itself that small. Greedy seeding by site quality leaves poor land (deserts, poor interiors) in larger provinces, and there is no maximum size: on standard seeds 6 to 8 % of provinces are above 2 x target and the largest is up to about 15 x target (15.1 x on `perf-1`).

Ids are dense, ordered by seat cell. `provinceOf` is -1 on water, lakes included; `coastal` means a cell borders a sea or ocean cell. Land borders (`adjacency`, `borderKm`, CSR, neighbours ascending) sum the Voronoi edge lengths between cells. Sea links (`seaLinks`, `seaKm`) come from a Dijkstra over sea and ocean cells (never lakes) started from every coastal land cell; where two provinces' fronts meet the route is `d1 + d2 + edge`, the shortest per pair is kept if it is at most 600 km (tiny) or 400 km (standard, deep), and both directions are stored.

**Travel cost.** A step between neighbouring cells costs `km x (t(from) + t(to)) / 2`, where `t = (1 + elevation / 1000 [elevation >= 0] + 3 [Alpine] + 1 [Wetland]) x 0.7 [river cell, discharge >= 30]`: the additions come first and the river factor multiplies their sum. `km` is the distance between cell centres.

## Invariants

`checkGeographyInvariants(world)` returns the violations of the properties every world must have: `nan`, `edge-not-water` (map-edge cells are sea), `land-fraction` (land share of the known world within 0.015 of the setting), `drainage-cycle` (following downhill always ends), `not-downhill` (a cell drains to a neighbour at most 5 m higher, the depth of the depressions filled without making a lake), `river-broken` and `river-mouth` (rivers follow the drainage and end where they say), `lake-surface` (lake cells lie at or below the surface; an open lake's outlet touches it), `temperature-range` (-45 to 32 °C), `precipitation-range` (0 to 4500 mm) and `biome-mismatch`. The tests run them on 30 tiny seeds, on four tiny seeds at each of the edges of the settings ranges (both land fractions and two latitude bands), and on two standard-size seeds (`det-0`, `det-2`); the CLI runs them on every world and exits with status 1 if one fails.
