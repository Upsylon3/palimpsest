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
- **Population.** 20 000 people in each cradle province at year 0, 0 elsewhere.

## History: demography, expansion and settlements

The rules of `packages/core/src/history/demography.ts` and `settlements.ts`. The values are the brief's starting values; none was moved in tuning (see the results).

| Constant                                     | Value                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Growth rate `r` (farming, herding, fishing)  | 0.008, 0.006, 0.007 per year, logistic                                                                |
| Capacity where the way of life does not suit | x 0.6                                                                                                 |
| Bad harvest                                  | 2 % a year per landmass with people, 300 km, above 0.6 K, loss 10 to 25 %, notable from 20 000 deaths |
| Expansion                                    | from P >= 0.5 K (and 1 000 people), 10 % a year                                                       |
| Colonists                                    | max(500, 15 % of the source), at most half the target's K; target K >= 1 000                          |
| Sea crossing                                 | seafaring >= 0.4, link <= 150 x (1 + 2 x seafaring) km, extra draw of the seafaring                   |
| People per settlement                        | tiny 20 000, standard 15 000, deep 6 000                                                              |
| Free site                                    | site quality >= 0.3, no living settlement within 2 cells, no ruin under 100 years old                 |
| Abandoning                                   | P < (count - 1) x per-settlement x 0.6; never the seat or a capital                                   |
| Urban share                                  | 0.12, +0.08 realm capital, +0.04 coastal and mercantile >= 0.6                                        |
| Roles                                        | town from 2 000, city from 10 000; back down below 90 % of the threshold                              |

### Targets and what the runs reach

Standard worlds at 1 500 years (the opt-in suite, `HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`), and deep `palimpsest` and `perf-1` at their default length:

| Target                                       | Wanted            | `palimpsest`   | `a`            | `perf-1`       | `det-0`        |
| -------------------------------------------- | ----------------- | -------------- | -------------- | -------------- | -------------- |
| Present-day settlements, standard            | 2 000 to 6 000    | 278            | 485            | 398            | 323            |
| Largest settlement, standard                 | 30 000 to 400 000 | 67 648         | 77 645         | 46 358         | 44 998         |
| Continent provinces settled, standard        | at least 80 %     | 29 % (132/451) | 76 % (270/355) | 33 % (164/504) | 24 % (116/479) |
| Founding peoples                             |                   | 3              | 7              | 6              | 3              |
| Present-day settlements, deep (`palimpsest`) | 8 000 to 30 000   | 503            |                |                |                |

The largest settlement is on target. The other two are not, and no value of `PEOPLE_PER_SETTLEMENT` changes that (3 000 instead of 15 000 on a standard world gives 288 and 500 settlements instead of 278 and 485). Both come from the brief's fixed rules, not from a constant that was left untuned:

- **Settlements are limited by sites, not by people.** A standard province holds about 39 cells of 195 km² and about 12 with a site quality of at least 0.3. With no living settlement within 2 cells, packing the best sites greedily fits at most 1 044 settlements into the whole standard `palimpsest` world with every province full (1 968 with 1 cell, 5 860 with none), so 2 000 is out of reach even if every province were settled. A province of 200 000 people wants 14 settlements and holds two or three.
- **Expansion is slow.** A target gets about 15 % of a source that is half full, then needs roughly 300 years of growth at r = 0.008 to be half full itself, so the settled area spreads about one province every 300 years and a continent with one or two cradles is a third settled after 1 500 years. A world with seven founding peoples (`a`) reaches 76 %.

What would meet the targets: a growth rate or colonist share above the brief's (the rate of 0.008 and the 15 % are fixed by the brief and by ruling R12), and a free-site rule of at most one cell (or a lower minimum site quality) for the count.
