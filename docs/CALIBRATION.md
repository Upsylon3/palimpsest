# Calibration

The numbers behind the land stage (`packages/core/src/land/`). They are tuned so a standard world feeds a pre-modern population of the right order of magnitude, not to model any one region. An entry marked "estimate" has no published source: it is a judgement that sits between the sources that do exist.

## Density by biome

People per km² at full pre-modern use (farming, herding, fishing, before the modifiers). `fertility` is the final density divided by 40, capped at 1; `capacity` is the final density times the cell's area.

| Biome              | Density | Basis                                                                     |
| ------------------ | ------- | ------------------------------------------------------------------------- |
| TemperateForest    | 30      | Estimate.                                                                 |
| TemperateGrassland | 25      | Estimate. Grain plains, slightly below forest land that has been cleared. |
| Shrubland          | 20      | Estimate. Mediterranean-type dry farming and herding.                     |
| TropicalForest     | 15      | Estimate. Shifting cultivation supports less than temperate ploughland.   |
| Savanna            | 12      | Estimate. Herding and dry-season farming.                                 |
| Wetland            | 8       | Estimate. Fishing and fowling, little tillage until drained.              |
| Taiga              | 3       | Estimate. Hunting, fishing and a short growing season.                    |
| Alpine             | 2       | Estimate. Herding and high pasture.                                       |
| Tundra             | 0.5     | Estimate. Reindeer herding and hunting.                                   |
| Desert             | 0.5     | Estimate. Oases excepted (see the floodplain rule).                       |
| Ice, Lake, Ocean   | 0       | Nobody lives on them as land.                                             |

The calibration target is a standard world of about 20 to 200 million people at a mean land density of 5 to 40 per km², the scale of the pre-modern world's total (about 265 million people in 1000 CE and about 425 million in 1500 CE, McEvedy and Jones, _Atlas of World Population History_, 1978) on a smaller map. The standard `palimpsest` seed gives about 97 million at about 26 per km².

## Modifiers

Applied in this order, to land cells whose biome has a non-zero base density only: Ice (and the water biomes) stay at exactly 0 capacity, even on a coast.

1. **Floodplain.** A land cell with discharge of at least 30 m³/s on itself or on a land neighbour, below 500 m, doubles its density. A Desert floodplain gets 40 instead (irrigated river valleys such as the Nile or Mesopotamia were among the densest regions of the pre-modern world; the value 40 is an estimate).
2. **Fish.** A land cell next to the sea or a lake gets +3 (estimate).
3. **Altitude.** Above 1,500 m the density is halved (estimate; shorter seasons and steep ground).
4. **Cold.** Below a 0 °C annual mean the density is multiplied by 0.3 (estimate).

## Resources

Drawn from the `"land"` stream, three numbers per land cell (ore, salt, stone) so a rule change never moves another cell's draws. All the probabilities and bands are estimates.

| Resource   | Rule                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| Ore        | 500 to 2,500 m: probability 0.08 within two neighbour rings of a different plate, else 0.02.                  |
| Timber     | Every forest cell: TemperateForest, TropicalForest and Taiga.                                                 |
| Salt       | Probability 0.3 on coastal Desert, Shrubland and Savanna cells; every cell on the shore of an endorheic lake. |
| Stone      | Probability 0.15 at 200 to 1,500 m.                                                                           |
| Fish       | Every coastal or lake-shore cell.                                                                             |
| Floodplain | The floodplain rule above.                                                                                    |

## Site quality

Clamped to [0, 1]: 0.35 x fertility; +0.2 with a river through the cell (discharge of at least 30 m³/s), else +0.1 on a lake shore; +0.15 on a sheltered coast (coastal with at least three land neighbours); +0.15 at a river mouth; +0.1 at a confluence (at least two upstream neighbours with discharge of at least 30); +0.05 on a defensible hill (50 to 300 m above the mean of its land neighbours; sea and lake cells are left out, so a coast is not a hill over the seabed); -0.2 in Wetland and -0.3 in Alpine. All weights are estimates.

## Founding peoples

The rules of `packages/core/src/peoples/`. All thresholds are estimates.

- **Cradle landmasses.** A landmass with an area of at least min(500 000 km², half the largest landmass) can have a cradle. They stand for the continents everywhere in the founding code (coverage, count, "islands never get a cradle"), so a tiny world, which has no landmass of 500 000 km², still gets cradles on its largest ones. A cradle landmass with no province at or above the 60th density percentile gets no cradle. The count is max(`foundingPeoples`, cradle landmasses that have a candidate). If the candidates number fewer than the count, the pool widens with the next-densest provinces on the cradle landmasses, in descending density, skipping any whose capacity is below 1 000 people, until the count is met or none remains (tiny `inv-0` has one candidate and widens). Coverage is unchanged: each cradle landmass with a candidate gets its first cradle at its best candidate, and islands never get one.
- **Candidates.** Provinces whose capacity density (capacity over area) is at or above the 60th percentile, nearest rank, of all land provinces, on a cradle landmass.
- **Subsistence**, in order: density of 15 or more is farming; else a homeland biome of TemperateGrassland, Shrubland or Savanna is herding; else a coastal homeland is fishing; else farming. The homeland biome is the one covering most of the province's area (ties: lower `Biome` value). A province is coastal when one of its cells borders a sea or ocean cell (lake shores do not count).
- **Seafaring** is the coastal share of the provinces within 3 steps (land borders and sea links, the province itself included) times U(0.6, 1.2), clamped to [0, 1], and at most 0.5 when the homeland is not coastal. **Martial** and **mercantile** are each the mean of three uniforms; martial gets +0.2 for a TemperateGrassland, Savanna or Shrubland homeland, mercantile +0.2 for a coastal one; both are clamped to [0, 1].
- **Population.** min(20 000, the cradle's effective capacity for its people) in each cradle province at year 0 (a widened-pool cradle that feeds fewer than 20 000 starts at its capacity, so the population never exceeds 1.05 times the capacity), 0 elsewhere.

## History: demography, expansion and settlements

The rules of `packages/core/src/history/demography.ts` and `settlements.ts`. Constants changed in the tuning pass are shown old to new.

| Constant                                     | Value                                                                                                                                                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Growth rate `r` (farming, herding, fishing)  | 0.008, 0.006, 0.007 to 0.016, 0.012, 0.014 per year, logistic (the 8 : 6 : 7 ratios kept)                                                                                                                                                         |
| Capacity where the way of life does not suit | x 0.6                                                                                                                                                                                                                                             |
| Bad harvest                                  | 2 % a year per landmass with people, 300 km, above 0.6 K, loss 10 to 25 %, notable from 20 000 deaths                                                                                                                                             |
| Expansion threshold                          | P >= 0.5 K to P >= 0.4 K (and 1 000 people), 10 % a year (unchanged)                                                                                                                                                                              |
| Colonists                                    | max(500, 15 % of the source) (unchanged), at most half the target's K; target K >= 1 000; the source keeps at least 500                                                                                                                           |
| Sea crossing                                 | seafaring >= 0.4, link <= 150 x (1 + 2 x seafaring) km, extra draw of the seafaring                                                                                                                                                               |
| People per settlement                        | tiny 20 000, standard 15 000, deep 6 000 (unchanged)                                                                                                                                                                                              |
| Free site                                    | quality >= 0.3 (the seat: any quality, see below), no living settlement within 2 cells to none on or next to it (1 cell), no ruin under 100 years old                                                                                             |
| Seat                                         | the first settlement of a province takes the best free site of quality >= 0.3, else the best free cell of any quality, else the best cell with no living settlement; a settled province always has one once the settlements system has run for it |
| Abandoning                                   | P < (count - 1) x per-settlement x 0.6; never the seat or a capital                                                                                                                                                                               |
| Urban share                                  | 0.12, +0.08 realm capital, +0.04 coastal and mercantile >= 0.6                                                                                                                                                                                    |
| Roles                                        | town from 2 000, city from 10 000; a settlement drops a role only below 90 % of the threshold (hysteresis, so roles do not flicker between 5-year refreshes)                                                                                      |

### Targets and what the runs reach

Standard worlds at 1 500 years (the opt-in suite, `HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`). The settlement count was rescaled from 2 000 to 6 000 to 700 to 2 500: with about 39 cells and 12 good sites per province, the mesh cannot hold more.

| Target                                     | Wanted            | `palimpsest`                          | `a`             |
| ------------------------------------------ | ----------------- | ------------------------------------- | --------------- |
| Present-day settlements, standard          | 700 to 2 500      | 1 446                                 | 1 266           |
| Largest settlement, standard               | 30 000 to 400 000 | 65 122                                | 62 836          |
| Continent provinces settled, standard      | at least 80 %     | 81 % (365/451)                        | 100 % (354/355) |
| Present-day settlements, deep `palimpsest` | no assertion      | 3 277 (largest 141 695, 93 % settled) |                 |

Other standard seeds at their default length: `perf-1` 1 610 settlements, 81 % settled; `det-0` 1 582, 72 % (three founding peoples on a large continent; the target is checked on the two slow seeds only).

Before the pass the spacing rule (2 cells) capped the whole `palimpsest` world at 1 044 settlements, and the front moved about one province per 300 years (29 % and 76 % settled). Steps tried: growth 0.012 with the old thresholds gave 49 % and 94 %; growth 0.016 with the threshold at 0.5 K gave 72 % and 99 %; 0.016 with 0.4 K gave 82 % and 100 % and was kept (the colonist share stayed at 15 %). The margin on `palimpsest` is thin (81 %).

## History: people splits

The rules of `packages/core/src/history/splits.ts`. All thresholds are estimates, taken from the plan and not tuned.

| Constant                             | Value                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Run every                            | 25 years                                                                                                            |
| Cut off (cause `separated-by-sea`)   | a connected group (land borders, sea links of at most 400 km) cut off from the origin for 100 years                 |
| Far away (cause `distance-from-kin`) | at least 5 provinces, all farther than `SPLIT_KM` in travel cost from the origin; the people at least 300 years old |
| `SPLIT_KM`                           | tiny 500, standard 1 200, deep 1 400                                                                                |
| Daughter language                    | `deriveLanguage`, mean root distance to the parent in [0.1, 0.5]                                                    |
| Culture drift                        | seafaring, martial and mercantile each by U(-0.15, 0.15), clamped to [0, 1]; subsistence kept                       |

What the runs reach, at the default distances (standard worlds at 1 500 years): the Task 7 targets are unchanged by splits (`palimpsest` 1 446 settlements, largest 65 122, 81 % settled, 3 peoples; `a` 1 266, 62 836, 100 %, 7 peoples). Splits are rare on a standard world, because a continent is about 1 200 km across: the farthest a people reaches from its origin is 1 186 km on `palimpsest` and 1 262 km on `a`, so neither splits. Of 15 standard seeds tried, `det-0` splits once (year 1 375) and `hello` twice (years 825 and 1 025), all by distance. A cut-off group is rarer still: a sea link of 400 to 450 km is the only way to cross the sea without being joined, or a gap of land held by another people. On the five tiny test seeds at 900 years with 150 km, four split (one to three times each, one of them by a cut-off group) and `a` does not. The growth rate was not changed.
