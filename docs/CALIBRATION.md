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
- **Ways of life** (since 1.1.0). What suits a province: hills where 45 % of it is alpine or above 1 300 m; herding where half of it is grassland, scrub, savanna or desert; the forest where 60 % of it is taiga, tundra or ice; fishing on the coast of a landmass under min(250 000 km², 15 % of the largest); else farming. The people of a cradle live as its land asks. What a people of a way (across) gets out of a land (down), against its capacity:

  | Land          | Farmers | Herders | Seafarers | Hill people | Forest people |
  | ------------- | ------- | ------- | --------- | ----------- | ------------- |
  | Farmland      | 1       | 0.4     | 0.6       | 0.6         | 0.5           |
  | Open land     | 0.3     | 0.35    | 0.3       | 0.3         | 0.3           |
  | Small islands | 0.8     | 0.2     | 1.2       | 0.6         | 0.6           |
  | Hills         | 0.6     | 0.4     | 0.4       | 1           | 0.6           |
  | The cold      | 0.5     | 0.4     | 0.5       | 0.6         | 1.5           |

  Farmers with the heavy plough get 0.8 out of open land where a year's rain exceeds 250 mm and 20 mm more per °C.

- **Candidates.** For each way of life apart, the provinces at or above the 60th percentile of what the provinces of that way feed for their size, feeding at least 10 000, on a cradle landmass (a fishing people's may be a small island). In eight worlds of every climate (`alike-0` to `alike-7`) the 3 to 8 founding peoples of a world live in 1 to 4 of the ways; while density alone decided, every one of them farmed.
- **Seafaring** is the coastal share of the provinces within 3 steps (land borders and sea links, the province itself included) times U(0.6, 1.2), clamped to [0, 1], and at most 0.5 when the homeland is not coastal. **Martial** and **mercantile** are each the mean of three uniforms; martial gets +0.2 for hill people and for a homeland of TemperateGrassland, Savanna or Shrubland, mercantile +0.2 for a coastal homeland; both are clamped to [0, 1].
- **Population.** min(20 000, the cradle's effective capacity for its people) in each cradle province at year 0 (a widened-pool cradle that feeds fewer than 20 000 starts at its capacity, so the population never exceeds 1.05 times the capacity), 0 elsewhere.

## History: demography, expansion and settlements

The rules of `packages/core/src/history/demography.ts` and `settlements.ts`. Constants changed in the tuning pass are shown old to new.

| Constant                                     | Value                                                                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Growth rate `r` (farming, herding, fishing)  | 0.008, 0.006, 0.007 to 0.016, 0.012, 0.014 per year, logistic (the 8 : 6 : 7 ratios kept); hills 0.013, forest 0.012                                                                                                                               |
| Capacity where the way of life does not suit | by the table of the ways of life above (x 0.6 until 1.1.0)                                                                                                                                                                                         |
| Bad harvest                                  | 2 % a year per landmass with people, 300 km, above 0.6 K, loss 10 to 25 %, notable from 20 000 deaths                                                                                                                                              |
| Expansion threshold                          | P >= 0.5 K to P >= 0.4 K (and 1 000 people), 10 % a year (unchanged)                                                                                                                                                                               |
| Colonists                                    | max(500, 15 % of the source) (unchanged), at most half the target's K; target K >= 1 000; the source keeps at least 500                                                                                                                            |
| Sea crossing                                 | seafaring >= 0.4, link <= 150 x (1 + 2 x seafaring) km, extra draw of the seafaring                                                                                                                                                                |
| People per settlement                        | tiny 20 000, standard 15 000, deep 6 000 (unchanged)                                                                                                                                                                                               |
| Free site                                    | quality >= 0.08, the best first (the seat: any quality, see below), no living settlement on or next to it (1 cell), no ruin under 100 years old. Until 1.6 at least 0.3, which left a full province without a site for the towns it wanted         |
| Seat                                         | the first settlement of a province takes the best free site of quality >= 0.08, else the best free cell of any quality, else the best cell with no living settlement; a settled province always has one once the settlements system has run for it |
| Abandoning                                   | P < (count - 1) x per-settlement x 0.6; never the seat or a capital                                                                                                                                                                                |
| Urban share                                  | 0.12, +0.08 realm capital, +0.04 coastal and mercantile >= 0.6                                                                                                                                                                                     |
| Roles                                        | town from 2 000, city from 10 000; a settlement drops a role only below 90 % of the threshold (hysteresis, so roles do not flicker between 5-year refreshes)                                                                                       |

### Targets and what the runs reach

Standard worlds at 1 500 years (the opt-in suite, `HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`). The settlement count was rescaled from 2 000 to 6 000 to 700 to 2 500: with about 39 cells and 12 good sites per province, the mesh cannot hold more.

| Target                                     | Wanted            | `palimpsest`                          | `a`             |
| ------------------------------------------ | ----------------- | ------------------------------------- | --------------- |
| Present-day settlements, standard          | 700 to 2 500      | 1 450                                 | 1 261           |
| Largest settlement, standard               | 30 000 to 400 000 | 99 296                                | 62 845          |
| Continent provinces settled, standard      | at least 80 %     | 81 % (365/451)                        | 100 % (354/355) |
| Present-day settlements, deep `palimpsest` | no assertion      | 3 277 (largest 141 695, 93 % settled) |                 |

Other standard seeds at their default length: `perf-1` 1 628 settlements, 82 % settled; `det-0` 1 603, 73 % (five founding peoples; the target is checked on the two slow seeds only). The figures of this table were re-measured after the river-mouth fix below, which moved some random draws.

Before the pass the spacing rule (2 cells) capped the whole `palimpsest` world at 1 044 settlements, and the front moved about one province per 300 years (29 % and 76 % settled). Steps tried: growth 0.012 with the old thresholds gave 49 % and 94 %; growth 0.016 with the threshold at 0.5 K gave 72 % and 99 %; 0.016 with 0.4 K gave 82 % and 100 % and was kept (the colonist share stayed at 15 %). The margin on `palimpsest` is thin (81 %).

### Settlement names

The head of a settlement name is the concept it ends with in English order ("green _river_"). Language word order often puts the head first, so a head used too often showed on the map as a row of names with the same first syllable. Before, each kind of site offered two or three heads (river: ford, bridge, river; coast: harbour, bay) and the head was drawn at random from the features of the site. Now the site allows the heads of every feature, a people takes the one it has used least, and "new" needs every head used and a 0.1 chance (see ARCHITECTURE.md). Measured on standard worlds at 1 500 years, over each people's own settlement names (`packages/core/test/history/slow.test.ts`, `HISTORY_SLOW=1`), with the share of a people's names starting with the same first three letters as the symptom:

| Figure                                                                 | Wanted  | `palimpsest` before | after      | `a` before     | after      |
| ---------------------------------------------------------------------- | ------- | ------------------- | ---------- | -------------- | ---------- |
| Settlement names                                                       |         | 1 454               | 1 457      | 1 266          | 1 269      |
| Peoples with at least 20 settlements                                   |         | 7                   | 6          | 8              | 8          |
| Largest share of one head in a people's names (those peoples)          | <= 30 % | 35.0 % (field)      | 8.8 %      | 44.7 % (field) | 8.7 %      |
| Names with "new" as the modifier                                       | <= 8 %  | 11.1 % (162)        | 5.7 % (83) | 14.8 % (187)   | 7.1 % (90) |
| Largest share of one first syllable in a people's names (same peoples) |         | 46.7 %              | 22.8 %     | 31.6 %         | 17.4 %     |
| Mean share of that first syllable, weighted by settlements             |         | 18.0 %              | 8.8 %      | 17.3 %         | 10.2 %     |

The head target holds on both seeds and the first syllable repeats about half as often. With "new" at 0.25 the share stayed at 10.7 % and 14.4 %: least-used picking uses up every head of a site within the first few dozen names of a people, so 40 to 70 % of later sites qualify, and 0.25 of those still gave "new". At 0.1 it falls to 5.7 % and 7.1 %, so the target was set to 8 % (a ruling, not the 6 % of the first brief). On the 11 tiny seeds checked, "new" is 0.9 % of the names (at most 3.8 % for one world); the default-suite guard is 5 %. The variety test (names found in more than one world) is unchanged and passes. The settlement count moved by a few names because names draw from the settlements stream; the generator stays 0.2.0 (unreleased) and its golden digest was re-pinned.

### River mouths and site adjectives

Two rules of the naming need their numbers on record. A site's own adjective (`SITE_ADJECTIVE_CHANCE`, 0.2: "high" on a hill, "green" on fertile land) is the first modifier a fifth of the time, and a colour or quality adjective otherwise. It was chosen at 0.2 because 0.5 made "green" 15 to 22 % of the names; at 0.2 the first word "green" rose from 103 to 143 names on `palimpsest` and from 135 to 155 on `a` (and 158 and 160 names after the river-mouth fix below, the most common first word on both).

A settlement at a river's mouth was called "falls" when the sea floor beside it lay 300 m or more below the cell, although the river only drops to the water's edge there. The drop is now measured to `max(elevation, 0)` of the cell the river drains into, so a mouth is no longer "falls" and the head is a ford, a harbour or another head of the site. The change moves the random draws of the settlements stream, so every standard world differs from before and the golden digest of tiny `palimpsest-golden` at 0.2.0 was re-pinned (the generator stays 0.2.0, unreleased; the 0.1.0 and geography digests are unchanged). Measured afterwards on standard worlds of 1 500 years (the same figures as the table above, over each people's own settlement names):

| Figure                                                                 | Wanted  | `palimpsest` | `a`         |
| ---------------------------------------------------------------------- | ------- | ------------ | ----------- |
| Settlement names                                                       |         | 1 453        | 1 264       |
| Peoples with at least 20 settlements                                   |         | 7            | 7           |
| Largest share of one head in a people's names (those peoples)          | <= 30 % | 9.1 %        | 6.6 %       |
| Names with "new" as the modifier                                       | <= 8 %  | 6.2 % (90)   | 7.9 % (100) |
| Largest share of one first syllable in a people's names (same peoples) |         | 19.7 %       | 13.0 %      |
| Mean share of that first syllable, weighted by settlements             |         | 8.6 %        | 9.6 %       |
| Names whose head is "falls"                                            |         | 18           | 26          |
| First word "green"                                                     |         | 158          | 160         |

"New" on `a` (7.9 %) is 0.1 point under the 8 % target, so the margin there is thin. The realms of these worlds also changed: see the table under "the whole at 0.2.0", where the median realm lifespan on both slow-suite seeds is now 73 and 76, inside the bound of 60 to 500 (the bound was lowered from 80, as explained under "Standard worlds at 1 500 years" there).

## History: people splits

The rules of `packages/core/src/history/splits.ts`. The thresholds are estimates from the plan; only `SPLIT_KM` was tuned (below).

| Constant                                        | Value                                                                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run every                                       | 25 years                                                                                                                                             |
| Cut off (cause `separated-by-sea`)              | a connected group (land borders, sea links of at most 400 km) cut off from the origin for 100 years                                                  |
| Far away (cause `distance-from-kin`)            | at least 5 provinces, all farther than `SPLIT_KM` in travel cost from the origin; the people at least 300 years old                                  |
| `SPLIT_KM`                                      | tiny 300, standard 750, deep 900 (was 500, 1 200, 1 400)                                                                                             |
| Daughter language                               | `deriveLanguage`, mean root distance to the parent in [0.1, 0.5]                                                                                     |
| Culture drift                                   | seafaring, martial and mercantile each by U(-0.15, 0.15), clamped to [0, 1]                                                                          |
| Another way of life (cause `other-way-of-life`) | at least 2 provinces, together as large as 3 (tiny), 5 or 9 (deep) mean ones, that have called for another way for 150 years since they were settled |

### Calibrating `SPLIT_KM`

The first values (tiny 500, standard 1 200, deep 1 400) left standard worlds almost without splits: the farthest a people reaches from its origin, in travel cost, was 1 186 km on `palimpsest`, 1 262 on `a`, 1 460 on `det-0`, 1 198 on `perf-1`, 1 193 on `x1` and 938 on `det-2`, and only `hello` (2 splits) and `det-0` (1) split among 15 seeds. The wanted behaviour: at least 12 of 15 standard seeds split at least once at 1 500 years, and none ends with more than 4 times its founding peoples alive. Tiny and deep keep the ratios of the first values to the standard one, rounded to 50 km.

Sweep over the 15 seeds (`palimpsest`, `a`, `det-0`, `perf-1`, `det-2`, `x1`, `b`, `c`, `d`, `e`, `seed-1`, `seed-2`, `atlas`, `world`, `hello`), one run each; the worst ratio is the most peoples alive over founders:

| Standard km | Seeds that split | Worst alive / founders |
| ----------- | ---------------- | ---------------------- |
| 400         | 15               | 7.67                   |
| 500         | 15               | 5.33                   |
| 600         | 15               | 4.67                   |
| 700         | 15               | 4.33                   |
| 725         | 14               | 4.00                   |
| 750         | 13               | 3.33                   |
| 775         | 12               | 3.67                   |
| 800         | 11               | 3.33                   |
| 900         | 8                | 2.00                   |
| 1 000       | 6                | 1.67                   |

750 km is kept (13 of 15 split, worst ratio 3.33, with room on both bounds); tiny becomes 300 (312.5 rounded) and deep 900 (875 rounded up). At 750 km, splits and peoples alive at the end, per seed (splits / alive, founders): `palimpsest` 7 / 10 (3), `a` 2 / 9 (7), `det-0` 2 / 5 (3), `perf-1` 2 / 8 (6), `det-2` 1 / 7 (6), `x1` 4 / 10 (6), `b` 2 / 7 (5), `c` 2 / 10 (8), `d` 1 / 8 (7), `e` 0 / 6 (6), `seed-1` 0 / 7 (7), `seed-2` 1 / 6 (5), `atlas` 2 / 6 (4), `world` 3 / 8 (5), `hello` 4 / 8 (4).

Cut-off splits (a) are rare: a sea link of 400 to 450 km is the only way to cross the sea without being joined, or a gap of land held by another people. On the five tiny test seeds at 900 years with a lowered distance of 150 km, four split (one of them by a cut-off group) and `a` does not. The settlement targets still hold with splits on (settlement names and sites follow the people of a province, so the numbers move slightly): `palimpsest` 1 447 settlements, largest 66 208, 81 % settled (365/451); `a` 1 262, 61 003, 100 % (354/355). The growth rate was not changed.

## History: realms and unrest

The rules of `packages/core/src/history/realms.ts` (realms) and `packages/core/src/history/unrest.ts` (unrest and revolts). The values are the plan's, except three: the unrest rise for a foreign people (0.01, plan 0.02), the unrest fall (0.01, plan 0.005) and the turbulence term of unrest (0.011, plan 0.01), tuned below. The founding, joining and far-from-capital rises are at the plan's values.

| Constant                | Value                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Founding                | an unowned settled province with P >= 40 000 and a town or bigger as its largest settlement, 0.01 x (1 + turbulence) a year (unchanged)                                                 |
| Joining                 | an unowned settled land neighbour of the same people as the bordering province, 0.03 a year (unchanged)                                                                                 |
| Levy (`strengthOf`)     | 2 % of the people in the provinces owned                                                                                                                                                |
| Government              | kingdom at 4 provinces or 300 000 people; empire at 25 provinces and 2 peoples, back to kingdom below 15; city-state: at most 2 provinces, a coastal city as capital, mercantile >= 0.6 |
| Unrest rises (per year) | 0.01 foreign people (was 0.02), 0.01 more than 8 province steps from the capital, 0.011 x turbulence (plan 0.01)                                                                        |
| Unrest falls            | 0.01 a year, never below 0 (was 0.005)                                                                                                                                                  |
| Revolt                  | from unrest 1, 10 % a year (unchanged); the province and its same-people neighbours in the realm found a new realm                                                                      |

### Targets and what the runs reach

Standard worlds at 1 500 years (`HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`). The table shows the realm targets as the finished 0.2.0 history reaches them (`npm run gen -- --seed <seed> --size standard --history-years 1500 --stats`; the first realm's year is read from `--events`), after wars were added and the tuning passes below (the first pass, before wars, is further down). The median lifespan counts the realms still standing up to the present (censored at 1 500 years).

| Target                       | Wanted     | `palimpsest` | `a` |
| ---------------------------- | ---------- | ------------ | --- |
| Realms ever, standard        | 10 to 150  | 34           | 90  |
| Realms alive at the present  | at least 3 | 20           | 15  |
| Median realm lifespan, years | 60 to 500  | 73           | 76  |
| First realm founded (year)   | by 300     | 111          | 62  |

### Tuning pass before wars

One pass, within the plan's x0.5 to x2 range: only the turbulence term of unrest was changed, **0.01 to 0.011** (x1.1). With the plan's 0.01, `palimpsest` (turbulence 0.24) had 39 realms and a median of 243, and `a` (turbulence 0.56) 35 realms, none ended, a median of 1 036: with `0.01 x 0.56 - 0.005` the net rise is about zero, so nothing revolts. Rises of x1.5 and x2 on all three terms, with the fall at 0.005, 0.0035 or 0.0025, sent `a` to 190 to 1 341 realms ever. The result is steep in the turbulence term (`a`: 0.011 gives 108 realms and median 322, 0.012 gives 147 and 458, 0.013 gives 177 and 543, 0.014 gives 179 and 623). Founding x0.5 and x2, joining x0.5 and the foreign and far rises x2 were tried alone and left `a` at a median of 944 to 1 037.

A rule not in the plan keeps the runaway out: a revolt never takes all of a realm whose people is the revolting province's own. Without it a one-province realm in a turbulent world revolted from itself, fell, and was replaced by a same-land realm with a new name every 100 years or so (1 341 realms ever on `a` at x2). With it, a realm ends only when its ruling people is foreign in all its provinces.

Other standard seeds before wars existed, for reference only (not targets), realms ever / median lifespan: `det-0` (turbulence 0.65) 95 / 461, `perf-1` (0.34) 29 / 748, `x1` (0.79) 247 / 558, `b` (0.49) 27 / 756, `hello` (0.76) 191 / 521, `seed-1` (0.21) 38 / 947. Without wars the count and the lifespans depended on the world's turbulence: below about 0.5 almost no realm ever ended or split, above 0.75 revolts split realms into many. These numbers are out of date: wars end realms in the quiet worlds too, and the retuned constants give the spread of the table under "History: wars" (`det-0` 42 realms and a median of 75 years, `perf-1` 35 and 77, `x1` 116 and 63, `b` 32 and 108, `hello` 70 and 70, `seed-1` 54 and 121).

### Tuning passes after wars

With wars (the plan's declaration chance 0.02 and the realm rates above) the realm targets broke: conquest ended most realms (all 64 deaths on `palimpsest`, 203 of 205 on `a`), and the provinces conquered from another people revolted into small realms that the next war took again. `palimpsest` had 85 realms ever and a median lifespan of 32 years, `a` 225 realms and 27 years.

First pass, every constant at the edge of x0.5 to x2: the declaration chance 0.02 to 0.01, founding 0.01 to 0.005, joining 0.03 to 0.06, the unrest rises for a foreign people 0.02 to 0.01 and far from the capital 0.01 to 0.005, the fall 0.005 to 0.01. `palimpsest` reached a median of 89, but `a` still missed (59 against 80 to 500).

Second pass: a realm founded less than 30 years ago (`YOUNG_REALM_YEARS`, any founding, revolts included) cannot be the target of a declaration, the same kind of rule as the 20-year wait after a peace. With it, and the constants moved back from the edges where the targets still held, both seeds meet every realm and war target. Tried alongside it (palimpsest / a: realms ever, median lifespan): the first-pass constants unchanged, 21 / 59 realms and 64 / 71; plan values for founding, joining and the unrest rates, with the declaration chance 0.02, 54-76 realms and medians of 57 to 76; founding and joining at the plan with the first-pass unrest rates, 40 / 72 realms and 85 / 93; the unrest rise for a foreign people 0.015 to 0.02 with the fall 0.0075 to 0.01, 58 to 63 / 123 to 132 realms and 97 / 70 to 76; the far rise left at 0.01 with the foreign rise 0.01 and the fall 0.01, 40 / 77 and 85 / 82 (kept). Kept: the declaration chance **0.01** (plan 0.02), the foreign rise **0.01** (plan 0.02) and the fall **0.01** (plan 0.005); founding 0.01, joining 0.03 and the far rise 0.01 are back at the plan's values. The median lifespan on `a` is close to its bound (82 against 80): it moved between 57 and 93 over these settings, so the margin is thin. The lifespan bound in the slow suite stays at 80.

## History: wars

The rules of `packages/core/src/history/war.ts`. Every value is the plan's except the declaration chance, tuned above, and the young-realm rule below.

| Constant           | Value                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Declaration chance | 0.01 (plan 0.02) x (0.2 + 1.9 x turbulence²) x (0.3 + 1.4 x martial) x sum of the motive weights / 3, per neighbour and year; before 1.1.0 (0.5 + turbulence) x (0.5 + martial)                     |
| Motive weights     | claim-on-kin 3, grievance 2, strength-advantage 2 (levy ratio at least 1.5), border-dispute 1                                                                                                       |
| Neighbours         | a land border, or a sea link when the attacker's people has seafaring of at least 0.4                                                                                                               |
| Waits              | no war on a realm at peace with it for under 20 years, and none on a realm founded less than 30 years ago; grievance counts a defeat of the last 100 years                                          |
| Goal               | the claimed provinces (the target holds a province of the attacker's people), else up to 3 of the target's provinces next to the attacker                                                           |
| Battles a year     | 1, or 2 when both levies exceed 50 000                                                                                                                                                              |
| Odds               | a^1.2 / (a^1.2 + d^1.2 x t) with the levies a and d; t is 1.5 above 1 500 m or in the Alpine biome, else 1.2 above 800 m, else 1.1 in forest, and times 1.2 where a river of at least 100 m³/s runs |
| Losses             | the loser 2 % of its levy, the winner 1 %, as people of the battle province (at most half of it)                                                                                                    |
| Score              | +0.25 an attacker win, -0.25 a defender win; exhaustion +0.1 a year plus the losses as a share of both levies                                                                                       |
| Ends               | attacker: every goal province it can still take is occupied, or score 1; defender: score -1; white peace: after 15 years or at exhaustion 1                                                         |

A realm is in at most one war at a time (the plan does not say; it keeps occupation a single value per province). A realm that dies mid-war (a revolt took its last province) ends its war that year in a white peace caused by its fall.

### Targets and what the runs reach

Standard worlds at 1 500 years (`HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`).

| Target                        | Wanted        | `palimpsest` | `a`   |
| ----------------------------- | ------------- | ------------ | ----- |
| Wars per realm per century    | 0.3 to 4      | 0.91         | 1.61  |
| Median war length, years      | 1 to 8        | 4            | 3     |
| Wars with at least one battle | at least 90 % | 100 %        | 100 % |

### Spread over standard seeds

One run each at 1 500 years (`npm run gen -- --seed <seed> --stats`). Realms ended is realms ever minus alive; lifespans count a realm still standing up to the present.

| Seed         | Realms ever | Alive | Ended | Median lifespan | Wars | Median war length |
| ------------ | ----------- | ----- | ----- | --------------- | ---- | ----------------- |
| `palimpsest` | 40          | 20    | 20    | 85              | 84   | 4                 |
| `a`          | 77          | 15    | 62    | 82              | 262  | 3                 |
| `b`          | 32          | 8     | 24    | 108             | 69   | 4                 |
| `x1`         | 116         | 21    | 95    | 63              | 309  | 4                 |
| `perf-1`     | 35          | 8     | 27    | 77              | 83   | 4                 |
| `seed-1`     | 54          | 10    | 44    | 121             | 158  | 3                 |
| `det-0`      | 42          | 8     | 34    | 75              | 112  | 4                 |
| `hello`      | 70          | 15    | 55    | 70              | 231  | 4                 |

The war targets hold on every seed (0.69 to 2.01 wars per realm per century, medians of 3 to 4 years). As of this pass the median realm lifespan was 80 or more on `palimpsest`, `a`, `b` and `seed-1` and 63 to 77 on `x1`, `hello`, `det-0` and `perf-1`, which are not the slow-suite seeds; the figures at 0.2.0, below, are lower (73 and 76 on the slow-suite seeds) and the bound is now 60. Realms ended is realms ever minus alive.

## History: the whole at 0.2.0

The generator version is 0.2.0 and the history core is closed: every system is in. Nothing was retuned for the release; these are the figures the finished core gives. The invariants of `checkHistoryInvariants` pass on every world quoted here.

### Standard worlds at 1 500 years

One run each (`npm run gen -- --seed <seed> --stats`; the figures changed a little from the tables above because the naming and sentence tasks that followed them moved some random draws). Realms ended is realms ever minus alive; settlements are those standing at the present; settled is the share of the continents' provinces whose people live there at the present.

| Seed         | Realms ever | Alive | Median lifespan | Wars | Wars per realm per century | Median war length | Settlements | Largest city | Settled | Peoples (alive / in all) |
| ------------ | ----------- | ----- | --------------- | ---- | -------------------------- | ----------------- | ----------- | ------------ | ------- | ------------------------ |
| `palimpsest` | 34          | 20    | 73              | 43   | 0.62                       | 4                 | 1 450       | 99 296       | 80.9 %  | 11 / 11                  |
| `a`          | 90          | 15    | 76              | 314  | 1.79                       | 3                 | 1 261       | 62 845       | 99.7 %  | 10 / 10                  |
| `b`          | 51          | 9     | 77              | 110  | 1.01                       | 3                 | 2 179       | 78 801       | 100.0 % | 7 / 7                    |
| `x1`         | 108         | 21    | 57              | 269  | 1.98                       | 3                 | 2 442       | 93 278       | 93.2 %  | 10 / 10                  |
| `perf-1`     | 30          | 10    | 64              | 55   | 0.73                       | 4                 | 1 628       | 63 984       | 81.9 %  | 8 / 8                    |
| `seed-1`     | 39          | 10    | 126             | 146  | 0.93                       | 4                 | 1 742       | 71 818       | 100.0 % | 7 / 7                    |
| `det-0`      | 39          | 13    | 57              | 84   | 1.11                       | 4                 | 1 603       | 52 558       | 72.7 %  | 5 / 5                    |
| `hello`      | 63          | 16    | 71              | 244  | 2.13                       | 4                 | 1 610       | 70 962       | 99.4 %  | 7 / 7                    |

Every target of the sections above holds on `palimpsest` and `a`, the slow-suite seeds (`HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`). The median realm lifespan there is 73 and 76: on `palimpsest` it was 94 before the river-mouth fix of "Settlement names", which moved the draws while nothing in the realm rules changed. Across the eight seeds of this table it runs from 57 to 126, so the plan's lower bound of 80 measured the spread between seeds more than the realm rules, and the bound is now **60** (the upper bound stays 500). A later pass on realm endings, with dynasties, may raise it. On the other seeds the wars per realm per century (0.62 to 2.13) and the median war lengths (3 to 4) are inside their ranges, and so are the settlements (1 261 to 2 442) and the largest cities (52 558 to 99 296). Of the continents' provinces, 72.7 % to 100 % end up settled. No people ever dies out on these seeds or on 40 tiny worlds (peoples alive equals peoples in all), and settlements are abandoned only rarely (3 on `palimpsest`, none on 40 tiny worlds), so a people that ends is covered by the tests on constructed worlds only.

### Variety across tiny worlds

`packages/core/test/world/sweep.test.ts` generates 30 tiny worlds (`inv-0` to `inv-29`, the default 400 years) and measures the spread of their histories as the coefficient of variation (the standard deviation over the mean, population form).

| What                                          | Wanted       | Measured   |
| --------------------------------------------- | ------------ | ---------- |
| Realms ever (cv)                              | at least 0.2 | 0.26       |
| Wars (cv)                                     | at least 0.2 | 0.67       |
| Peoples (cv)                                  | at least 0.2 | 0.22       |
| Settlement names found in more than one world | at most 2 %  | 1 of 1 401 |

The peoples count is at the limit: a tiny world draws 2 or 3 founding peoples and 400 years is too short for most to split, so it is 2 or 3 in nearly every world. It passes, but it is the figure to watch if the settings or the splits change.

## Names at 0.3.0

Names were too long for a pre-modern Earth: three roots and a suffix made names of five syllables and 14 letters. Measured on the eight standard seeds of the table above (default history; `packages/core/test/history/slow.test.ts`, `HISTORY_SLOW=1`):

| Kind       | Names  | At most 3 syllables | 4 syllables      | Mean syllables |
| ---------- | ------ | ------------------- | ---------------- | -------------- |
| people     | 66     | 100 %               | none (at most 3) | 2.18           |
| language   | 66     | 100 %               | none (at most 3) | 2.62           |
| province   | 3 352  | 93.3 %              | 6.7 %            | 2.78           |
| landmass   | 103    | 99.0 %              | 1.0 %            | 2.64           |
| sea        | 8      | 100 %               | none             | 2.63           |
| river      | 1 558  | 95.3 %              | 4.7 %            | 2.69           |
| lake       | 97     | 92.8 %              | 7.2 %            | 2.73           |
| settlement | 13 917 | 92.4 %              | 7.6 %            | 2.77           |
| realm      | 473    | 95.6 %              | 4.4 %            | 2.55           |
| given      | 2 928  | 100 %               | none (at most 3) | 1.98           |

The plan's targets were at least 90 % of each kind at 3 syllables or fewer, 2 to 10 % at 4, a mean of 1.8 to 2.8 and at most 8 % of place names shared with another place: 7.3 % are. Three knobs did the work, each measured on its own:

- **The keep chance.** 0.3 kept 4 syllables on 12.7 % of settlements, because the chance was drawn again on every shorter retry; drawn once per name it gave 7.9 %, and 0.15 brought every kind under 10 %.
- **Peoples.** Language names are their people's adjective, one syllable longer when the people's name ends in a consonant, and with 3-syllable peoples kept as often as any other length they averaged 2.81. People names now keep their longest length (3) with the same chance as other kinds keep 4: peoples average 2.18 and languages 2.62.
- **Settlements and provinces.** Two roots already average about 2.9 syllables. Retrying a long name as its head alone with each ending, and trying every second name with no suffix ("Oxford"), brought them to 2.77 and 2.78. A shortened name keeps its head, never only its modifier: a town named "the great" or "yellow" read oddly.

The 2 % floor on 4-syllable names applies only to the kinds with at least 500 names (settlements, provinces, rivers): a landmass is named from two roots with no suffix, so 1 of 103 has four, and the seas are too few to measure. Realms have no suffix and are named from their capital's and people's concepts, so they reach four syllables less often (4.4 %). Given names (added with the rulers) are coined from one concept half the time and capped at 3 syllables without the keep chance: retried shorter like a people's, they averaged 1.6.

M2's settlement-name targets hold and keep their bounds: the largest share of one head in a people's names (peoples with at least 20 settlements) is 8.7 % on `palimpsest` and 8.0 % on `a` (at most 30 %), and "new" is the modifier of 5.8 % and 3.6 % of the names (at most 8 %). The shared first three letters fell to 10.6 % and 12.1 % at most (from 19.7 % and 13.0 %). The standard history takes 0.76 s on `palimpsest` (0.8 s before; the first draft without caching took 1.7 s).

## History: trade

**Since version 1.3** trade runs in 28 goods between great markets ([the design](design/2026-12-25-palimpsest-trade-of-many-goods.md) has the goals). Medians of 20 standard worlds (`sameness-0` to `sameness-19`, 1 500 years; the range over the worlds in brackets):

| Year | Open routes   | Kinds of goods on them | Routes with food alone | Goods a route | By sea / river / land |
| ---- | ------------- | ---------------------- | ---------------------- | ------------- | --------------------- |
| 400  | 4 (1 to 12)   | 5.5 (1 to 12)          | 3 %                    | 3.1           | 14 / 63 / 23 %        |
| 700  | 19 (6 to 40)  | 12.5 (7 to 16)         | 4 %                    | 4.2           | 18 / 60 / 22 %        |
| 1100 | 39 (18 to 58) | 17 (12 to 21)          | 3 %                    | 5.3           | 26 / 52 / 22 %        |
| 1500 | 58 (25 to 76) | 18 (15 to 22)          | 3 %                    | 5.8           | 43 / 43 / 14 %        |

In version 1.2 the middle world had 20 routes open at the present, three in four of them with food alone. Now the good that leads most routes at the present is grain with 14 %, before salt (13), tea and wine (8 each), cloth and dyes (7), and 12 goods lead one or more in the middle world. Of 100 routes that close, 50 lie across a front, 24 had a market outgrown by a neighbour, 14 lost their trade to a way through another market and 9 had too little left to carry. Half the routes last 40 years or longer, a quarter 100 (1.2: 37 and 95), and 84 in a world turn to another main good. A world finds 7 sources of 4 rare goods, 2 or 3 of them silver mines, which are nearly all dug out by the present.

**What towns make.** At the present 64 of 683 towns live from a craft (21 to 98): 16 from cloth, 11 paper, 10 glass, 9 sugar, 7 arms, 6 silk and 4 porcelain. In the year 900 there are 25, in 500 four. A first try, with no more than 150 km between two towns of the same craft, gave one to every third town and put cloth on 83 % of the roads. Of 100 crafts, 65 came with masters from another town, 23 more because a ruler called them, 6 from the invention itself and 5 with masters whose town had been sacked. Of 100 that ended, 41 had burned the woods, 41 were undersold and 17 sacked. Half of them last 240 years or longer. Silk weaving appears between 221 and 1400 and stays a secret for 311 years (66 to 766; in 3 of the 20 worlds it still is one), porcelain between 551 and 1483 (still a secret in 8). Sugar is never refined in 3 of the worlds, and 8 never print.

**Great roads**, on 18 worlds: 14 ever in the middle world (7 to 26), one living in the year 700, 2 in 900 and 4 at the present (2 to 7). Half of them last 140 years or longer, a quarter 280. They rise at 2 900 km over 5 routes at the median, the longest at 8 600 km, and have four courses on average. Of 275 roads 49 are salt roads, 29 silk, 26 each dyes and sugar, 19 each tea and silver, 17 gems. A first try that let every dear good have one, from 1 000 km and at once, gave 36 a world that lasted 90 years.

What the main knobs do, as tried without the crafts on the same worlds:

- **`routeMin`** is a share of the world's people (0.018 %) and not one figure for each size of world, so that a young or a small world has routes of its own size.
- **A great market stays one** until a town within 240 km has 3.5 times its people. At 1.5 markets move so often that half of all routes close within 30 years, 46 of 100 for that reason, and a world has 362 routes ever instead of 308.
- **The way of an open route counts for 0.65 of its cost.** At its full cost roads swing between ways of nearly the same length: half of them last 32 years, not 40, and fewer turn to another good (42 a world, not 61).
- **0.4 of the food left over or lacking is sold.** With all of it, food alone fills 12 % of the routes at the present and not 5 %, and grain leads 24 % of them.

Trade feeds other systems, whose own knobs were set again so that worlds stay as they were otherwise (21 worlds against version 1.2): the trade that makes a people one of traders (14 x `routeMin`: 26 to 37 % of the peoples have as much, 30 to 37 % did), the trade that makes two realms friends (2.5 x), and the trade that calls for a bridge (8 x; the eight seeds of the slow suite have 222 bridges so, 545 without a floor, and had 225 in 1.2).

Realm wealth adds up to 30 % to a realm's strength once it reaches 0.5 per person, which a realm at peace earns in 25 years, so most old realms fight at the full bonus and young ones (after a revolt or a partition) without it. On standard `palimpsest` the richest living realm has 22.7 times the median one's wealth per person.

## History: diplomacy

**Realm lifespan.** The target is a median realm lifespan of at least 80 years (at most 500) on each of the eight standard seeds; the slow suite checks `palimpsest` and `a` at 1 500 years. The plan allows four knobs: the chance that a beaten defender becomes a vassal instead of losing land (0.3 to 0.7), `DECLARE_CHANCE` (0.006 to 0.012), `REVOLT_CHANCE` (0.06 to 0.12) and the alliance chance (0.02 to 0.1). Each trial is one run of the eight seeds (`palimpsest`, `a`, `b`, `x1`, `perf-1`, `seed-1`, `det-0`, `hello`, 1 500 years), with the alliance chance at 0.05:

| Vassal instead | `DECLARE_CHANCE` | `REVOLT_CHANCE` | Median lifespans, in seed order | Lowest | Realms ever on `a` |
| -------------- | ---------------- | --------------- | ------------------------------- | ------ | ------------------ |
| 0.5            | 0.01             | 0.1             | 101 106 115 108 91 122 73 95    | 73     | 184                |
| 0.6            | 0.01             | 0.1             | 160 132 150 143 137 130 113 113 | 113    | 166                |
| 0.55           | 0.01             | 0.1             | 122 113 119 110 132 156 99 105  | 99     | 173                |
| 0.55           | 0.01             | 0.08            | 73 131 128 107 145 135 126 112  | 73     | 147                |
| 0.55           | 0.008            | 0.08            | 107 127 126 117 132 140 115 129 | 107    | 217                |
| 0.55           | 0.008            | 0.06            | 114 130 123 109 116 149 136 123 | 109    | 177                |

Kept: the vassal chance **0.55**, the only knob moved; the others stay at 0.01, 0.1 and 0.05. Every change reshuffles the draws, so one seed moves by up to 40 % between trials; 0.6 kept more realms alive longer but left as few as 18 standing at the present on `palimpsest`, and 0.55 is the smallest move that met the target on every seed. After the last fixes of the task (the wait after a peace applied to independence wars, sales from a realm's second year, and trade ties read from the last interval in a trade year) the kept values give:

| Seed         | Realms ever | Alive | Median lifespan | Wars per realm per century | Alliances | Vassalages | Tributes | Marriages at a peace | Succession wars |
| ------------ | ----------- | ----- | --------------- | -------------------------- | --------- | ---------- | -------- | -------------------- | --------------- |
| `palimpsest` | 64          | 23    | 145             | 1.04                       | 13        | 34         | 75       | 10                   | 22 of 153       |
| `a`          | 151         | 31    | 134             | 1.46                       | 34        | 89         | 217      | 15                   | 60 of 464       |
| `b`          | 114         | 35    | 129             | 1.35                       | 17        | 66         | 128      | 6                    | 45 of 284       |
| `x1`         | 155         | 30    | 108             | 1.85                       | 32        | 94         | 253      | 22                   | 81 of 556       |
| `perf-1`     | 95          | 15    | 139             | 1.50                       | 24        | 60         | 151      | 3                    | 40 of 308       |
| `seed-1`     | 152         | 35    | 119             | 1.23                       | 45        | 77         | 170      | 8                    | 71 of 376       |
| `det-0`      | 82          | 17    | 118             | 1.55                       | 12        | 42         | 114      | 6                    | 40 of 232       |
| `hello`      | 122         | 31    | 118             | 1.77                       | 27        | 81         | 217      | 13                   | 59 of 423       |

**Realms ever.** The slow suite's bound on realms ever goes from 150 to **250**. Revolts found most realms (187 of 217 on `a` in one trial) and unions of crowns now end many (74 of the 175 falls in that trial, against 100 conquests): a crown that inherits a foreign realm holds provinces whose people revolt. No setting of the four knobs kept `a` under 150 from one trial to the next (147 to 217), and four of the eight seeds have more than 150. A bound of 250 still catches a runaway like the 1 341 of the first passes.

**Succession claims.** A war is a succession war when the attacker's ruler is within 4 steps of the target's through parents and children (`CLAIM_STEPS`: siblings, children and grandchildren, nephews, uncles and first cousins), not the 8 steps the heir search reaches: royal marriages tie most ruling houses together, and at 8 steps 81 of 142 wars on `palimpsest` were succession wars. At 4 they are 12 to 17 % of the wars.

**Allies.** Most realms that join a war are vassals and overlords (244 to 925 joins a world); alliance partners join 4 to 17 wars a world.

**Sales.** No sale happens on the eight standard seeds. Wealth has two sinks, wars (a year of one costs 0.001 per person against 0.02 of income) and landmarks, but a realm only begins a work it can pay for, so no treasury is ever empty after its first year. The diplomacy tests empty half the realms' treasuries every year to see the rule work.

## History: epidemics

The targets, over the great epidemics of the eight standard seeds (`palimpsest`, `a`, `b`, `x1`, `perf-1`, `seed-1`, `det-0`, `hello`, 1 500 years), checked by the slow suite: a median of 150 to 400 years between one outbreak and the next on a seed; a median world mortality (deaths over the known world's people at the outbreak) of 0.15 to 0.40; and in at least 60 % of them, the world back to its people at the outbreak within 200 years. The plan's knobs are the emergence rates (x0.5 to x2), the spread chances (±0.1) and the mortality bounds (±0.05). Each trial is one run of the eight seeds; recovery is measured on the yearly world population from the end of the epidemic:

| Great chance | Gap between great ones | Great epidemics | Median interval | Median mortality | Mortality range | Recovered |
| ------------ | ---------------------- | --------------- | --------------- | ---------------- | --------------- | --------- |
| 0.003        | none                   | 22              | 130             | 19.3 %           | 1 to 41 %       | 18 of 22  |
| 0.002        | one at a time          | 11              | 151             | 14.9 %           | 2 to 40 %       | 9 of 11   |
| 0.003        | one at a time          | 21              | 130             | 17.7 %           | 1 to 41 %       | 17 of 21  |
| 0.003        | 100 years              | 18              | 242             | 19.3 %           | 2 to 40 %       | 12 of 15  |

Kept: the plan's chances and bounds, with no great epidemic while another rages or within **100 years** of the last one's outbreak (a ruling). At 0.003 a year the outbreaks of a seed came as they would by chance, often within a few decades of each other (18, 37 and 43 years apart on `palimpsest`, two of them overlapping), so the median interval stayed near 130 years; lowering the chance to 0.002 met the interval only by halving the number of great epidemics (three seeds with one, two with none) and dropped the mortality under 15 %. The gap keeps the chance and spaces the outbreaks. `det-0` and `hello` have no great epidemic in any trial: the plague system expects 1.0 and 2.0 on them (the crowding and trade factors summed over the years), and the draws that would start one never came. Lesser epidemics, 20 to 39 a seed, infect 5 to 23 provinces each on average.

**Since version 1.3** there are twice as many trade routes, and with the chances above great epidemics would kill half the world. An epidemic now needs 160 x `routeMin` of trade in the world for its full chance, crosses a route with chance 0.15 at most, and kills 15 to 30 % of a sick province a year. On 21 worlds that gives 41 great epidemics (35 in 1.2) that kill 29 % of the world's people at the median (32 % in 1.2). With 80 and 0.3, before the wares of towns made the roads busier still, there were 61, and they killed 44 %.

Epidemics also unsettle the realms: with them, `palimpsest` has 102 realms ever (72 without) and a median lifespan of 84 years (132), while `a` has 136 (168) and `x1` 189 (136). Every seed still meets the realm targets above.

## History: culture

The knobs are in `CULTURE` (`packages/core/src/history/culture.ts`): drift σ 0.02 and pull 0.05 every 10 years (since 1.1.0 for 0.6 toward the people's own nature), band edges 0.33 and 0.67 with a hysteresis of 0.05, assimilation 0.004 a year (x2 sharing the realm's faith) after 50 years, renaming 0.005 a year after 100 years. The unit test checks the drift: from 0.1 toward a target of 0.9, 100 drifts end above 0.6 on average over 50 seeds.

The plan's assimilation rule (the realm's people takes a province held 50 years) set off a cycle on standard worlds. A realm's people took in conquered provinces far from its origin or across the sea; those provinces then split off as a new people (`splits.ts`: more than `SPLIT_KM` from the origin, or cut off by the sea for 100 years); and the new people was taken in again at once, since the realm had held its provinces for long. On `palimpsest` that gave 53 splits, 56 peoples and 19 peoples assimilated away (8 splits and 11 peoples without the culture system); on `a`, 25 splits. Three conditions were added: the 50 years also count from the year the province's people came; the province must share a land border with a province of the realm's people; and it must lie within `SPLIT_KM` of that people's origin. With them, at 1 500 years:

| Seed         | Founding peoples | Splits | Peoples alive at the end | Provinces assimilated | Peoples absorbed | Settlements renamed | Culture shifts |
| ------------ | ---------------- | ------ | ------------------------ | --------------------- | ---------------- | ------------------- | -------------- |
| `palimpsest` | 3                | 9      | 12                       | 1                     | 0                | 44                  | 43             |
| `a`          | 7                | 4      | 10                       | 37                    | 1                | 53                  | 66             |
| `b`          | 5                | 2      | 7                        | 14                    | 0                | 27                  | 51             |
| `x1`         | 6                | 3      | 9                        | 15                    | 0                | 39                  | 46             |

`palimpsest` ends with exactly 4 times its founding peoples alive, the bound of the splits calibration above, because drift moves the seafaring that expansion reads and so where peoples settle. Realms keep to their targets: 83 ever and a median lifespan of 124 years on `palimpsest`, 165 and 114 on `a`. A shift against the target (noise alone) changes band without an event, so every shift the chronicle tells agrees with its cause. Of the notable events, culture adds 25 of 1 872 on `palimpsest` and 58 of 3 385 on `a`.

## History: innovations

The knobs are in `INNOVATION_RULES` (`packages/core/src/history/innovations.ts`): appearance 0.004 a year per realm that meets an innovation's conditions, spread 0.02 per neighbour that knows it (at most 3) + 0.03 x the share of trade with knowers + 0.01 through an overlord or vassal. The plan's targets, over the eight standard seeds (1 500 years), checked by the slow suite: the carrack known by a living realm at the present on at least 6 of 8 seeds and never before era 1 300, and the first heavy plough at a median era of 250 to 700; and on tiny worlds (unit tests): no compass in 400 years, and the carrack after year 2 600 of a 3 000-year history.

| Seed         | Innovations appeared | Heavy plough | Compass | Gunpowder | Carrack (realms knowing it / alive) | Realms ever | Median lifespan | Routes open |
| ------------ | -------------------- | ------------ | ------- | --------- | ----------------------------------- | ----------- | --------------- | ----------- |
| `palimpsest` | 13                   | 301          | 1 238   | 1 304     | none                                | 74          | 128             | 58          |
| `a`          | 14                   | 256          | 1 101   | 1 331     | 1 428 (27 / 36)                     | 175         | 125             | 73          |
| `b`          | 14                   | 277          | 1 100   | 1 300     | 1 400 (14 / 15)                     | 115         | 114             | 76          |
| `x1`         | 14                   | 285          | 1 139   | 1 315     | 1 432 (30 / 34)                     | 151         | 104             | 67          |
| `perf-1`     | 14                   | 373          | 1 100   | 1 319     | 1 410 (7 / 13)                      | 95          | 138             | 71          |
| `seed-1`     | 14                   | 289          | 1 108   | 1 313     | 1 444 (22 / 31)                     | 154         | 152             | 70          |
| `det-0`      | 13                   | 271          | 1 104   | 1 300     | none                                | 46          | 118             | 34          |
| `hello`      | 14                   | 259          | 1 118   | 1 305     | 1 429 (44 / 45)                     | 166         | 109             | 44          |

The carrack is known on 6 of 8 seeds, the least the target allows, and the median first heavy plough falls at 285. On tiny worlds of 400 years only the heavy plough appears (seeds `a`, `b`, `inv-2`); at 3 000 years the carrack comes in 2 902 on `a` (era 1 451). Read as a chance per world, 0.004 a year would wait 250 years on average, so the carrack (era 1 400) would appear by year 1 500 on about a third of the seeds; read per realm, with 15 to 45 realms alive, each innovation appears within a few decades of its era, and the seeds differ in where rather than when. The variety target (the first heavy plough spanning at least 200 era years across the seeds; 117 here) is out of reach together with the carrack target under one appearance chance; see "History: reigns, variety and the whole history" below.

As the plan words it, mounted warfare needs a herding people, and no founding people herds on any of the eight seeds (cradles are the densest land, so every people farms and its daughters keep that), so it never appeared. Horse country (`horseLand`) is now a herding people's province or one at least half grassland, shrubland or savanna: mounted warfare appears on all eight seeds (palimpsest 1 031), and the battle edge goes to a realm that knows it and rules from such a province.

A province that changes hands passes on everything its owner knew. Learning only the innovations that raise capacity would have kept `province-overfed` satisfied (a province must not lose capacity under its people), but what a fallen realm knew would have been lost with it: on `palimpsest`, gunpowder appeared in 1 303 and no living realm knew it at the present. Of the notable events, innovations add 52 to 56 per seed (each first appearance and its first 3 adopters). Open-sea legs add 432 legs to the 410 provinces of `a` (402 to 2 776 km, median 831), and the routes opened per 250 years on `a` are 50 (years 500 to 749), 126, 231 and 188 (1 250 to 1 499), against a route count at the present (73) within the trade target.

## History: landmarks

The knobs are in `LANDMARK_RULES` (`packages/core/src/history/landmarks.ts`): a realm begins a work with chance 0.008 a year (the plan's 0.05 built 334 to 781 per seed), a battle damages a standing work with chance 0.3 (0.5 for castles and walls), an unkept work falls into disrepair with chance 0.002 a year, a damaged one is rebuilt with chance 0.05 when its owner cares for it, and one damaged for 100 years is ruined. The plan's targets, over the eight standard seeds (1 500 years), checked by the slow suite: 30 to 300 landmarks on each seed, 10 to 40 % of them in ruins at the present over all seeds, and every kind on at least 4 seeds.

| Seed         | Landmarks | In ruins  | Damaged | Kinds | Ranges named |
| ------------ | --------- | --------- | ------- | ----- | ------------ |
| `palimpsest` | 87        | 5 (6 %)   | 11      | 9     | 7 of 7       |
| `a`          | 246       | 36 (15 %) | 15      | 9     | 4 of 4       |
| `b`          | 213       | 36 (17 %) | 9       | 11    | 5 of 5       |
| `x1`         | 198       | 35 (18 %) | 8       | 11    | 5 of 5       |
| `perf-1`     | 119       | 8 (7 %)   | 5       | 11    | 5 of 5       |
| `seed-1`     | 270       | 55 (20 %) | 18      | 11    | 3 of 3       |
| `det-0`      | 100       | 12 (12 %) | 3       | 10    | 4 of 4       |
| `hello`      | 233       | 37 (16 %) | 9       | 11    | 6 of 6       |

Of the 1 466 landmarks, 224 (15 %) are in ruins at the present. Shrines (475), bridges (317) and walls (163) are the most common; temples (8, on 5 seeds) and monasteries (41, on 6 seeds) the rarest, since only a prophet's or a schism's organised faith has temples and a monastery needs rugged land of its faith. Shrines (104), palaces (37) and tombs (28) make most of the ruins; no castle, walls or lighthouse is in ruins, since any owner mends them. Rebuilding for any owner left almost nothing in ruins, so a faith work is mended only under its religion, a palace or a tomb only by its builders, a hillfort only by a realm without stone castles and a bridge only while trade still crosses. The ruins are fewest where the builders still live (`perf-1`, `palimpsest`).

## History: reigns, variety and the whole history

The last pass before 0.3.0 checks the deeper history on the eight standard seeds (1 500 years, `HISTORY_SLOW=1`): the reigns, the realms' lifespans, the laws, the arms, the folk faiths and the targets of trade, religion, epidemics, culture, innovations and landmarks. The slow suite pools the reigns and the realms of the eight seeds, and checks laws, tinctures and arms per world.

| Seed         | Reigns | Median reign | 40 years or more | Begun as a minor | Usurped | Median realm life | Largest law | Partible realms | Largest field tincture | Continents settled |
| ------------ | ------ | ------------ | ---------------- | ---------------- | ------- | ----------------- | ----------- | --------------- | ---------------------- | ------------------ |
| `palimpsest` | 732    | 17           | 13.3 %           | 11.5 %           | 9.8 %   | 128               | 47 %        | 3               | 18 %                   | 78.0 %             |
| `a`          | 1 600  | 17           | 13.7 %           | 12.4 %           | 8.3 %   | 101               | 37 %        | 13              | 17 %                   | 99.7 %             |
| `b`          | 1 173  | 18           | 14.7 %           | 13.0 %           | 8.4 %   | 101               | 50 %        | 6               | 18 %                   | 99.8 %             |
| `x1`         | 1 259  | 18           | 12.5 %           | 14.0 %           | 7.6 %   | 116               | 34 %        | 10              | 19 %                   | 90.5 %             |
| `perf-1`     | 900    | 17           | 14.9 %           | 12.1 %           | 10.2 %  | 142               | 47 %        | 4               | 19 %                   | 81.7 %             |
| `seed-1`     | 1 975  | 18           | 12.7 %           | 10.6 %           | 9.7 %   | 153               | 41 %        | 10              | 17 %                   | 100.0 %            |
| `det-0`      | 676    | 17           | 14.8 %           | 12.4 %           | 9.3 %   | 126               | 45 %        | 0               | 26 %                   | 68.5 %             |
| `hello`      | 1 192  | 19           | 13.7 %           | 11.7 %           | 8.9 %   | 119               | 41 %        | 1               | 18 %                   | 96.1 %             |

Pooled, the reigns have a median of 18 years, 13.6 % last 40 years or more, 12.1 % begin under a regent and 9.0 % are usurpations (targets 12 to 25, 3 to 15 %, at most 20 % and 3 to 10 %). Per seed, `perf-1`'s usurpations (10.2 %) are just over the band, and before the last changes three seeds had 15.4 to 16.2 % of long reigns, which is why the suite pools them. No law holds more than 50 % of a world's realms (target 60 %), every law is seen on 7 or 8 seeds (target 4), no field tincture covers more than 26 % of a world's dynasties (target 35 %), and no two dynasties of a world bear the same arms.

- **The partible law** went with a herding people of 0.55 martial, and no calibration people herds, so it was never seen. It now also goes with a kingdom of such a people that rules from horse country (`horseLand`, the rule that lets mounted warfare appear): 47 partible realms over 7 seeds.
- **Folk faiths.** Of the 41 folk faiths, the most common leading pair of aspects (the two strongest) is forest and harvest, in 17 (41 %, target at most half). Counted as any two of a faith's two or three aspects, forest and harvest are in 26 (63 %): the cradles are the densest farmland, mostly forest.
- **Holy wars.** None on five standard seeds at 0.3.0, because a missionary faith hardly ever held a realm. See the next section for what changed.
- **The first heavy plough** spans 256 to 373 (117 era years, target 200). With 0.004 a year per realm that could make it, every innovation appears within a few decades of its era. Read as 0.004 a year per world, the span was 635 and the median 382, but the carrack was known at the present on 2 seeds (target 6), and on `seed-1` the plough waited until 894. The two targets cannot both be met under one chance, so the chance stays per realm.
- **Continents settled.** The provinces of the cradle continents with a people at the present averaged 91.0 % at the start of the milestone and 89.3 % now. Epidemics set the frontier back: an empty province is settled only from a neighbour 0.4 full, and the frontier's provinces sit at a median 0.2 to 0.3. On `palimpsest` it went 80.9, 81.8, 79.2, 80.7, 78.9, 77.4 and 78.0 % as the systems of 0.3.0 were added, with colonists still going out in year 1 495, so its slow-suite floor became 75 %. At 0.4.2 it is 72.9 %, one of 2 standard worlds in 140 under 75 %, and the floor is 65 %.
- **Name lengths.** Lakes took a colour only, and 12.4 % of their names had 4 syllables (target 10 %). They now take a colour or a quality, as rivers do: 6.3 %, and 93.8 % at 3 or fewer. Their mean, 2.80, is at the ceiling, but the 96 lake names take their head word from a few dozen languages, so the mean range now applies to the kinds of 500 names or more. The 4-syllable floor applies to those of 1 500 or more since 0.4.0: dynasties have about 1 000, and 2.0 % of theirs have 4 syllables, right on the floor.
- **At the extremes**, the invariants pass on tiny `palimpsest`, `a` and `c` with 100 and 3 000 years of history.
- **At 1.1.0** some limits of the slow suite were widened, for worlds differ more: the commonest law to 70 % of a world's realms (64 % on `palimpsest`, now a calm world whose peaceful chiefdoms elect), and the landmarks to 500 (up to 459 on the eight seeds). Dry land holds fewer towns and trades less: at least 500 settlements at the present, not 700 (635 on `palimpsest`), 55 % of the provinces settled, not 65 (64.9 %), and 3 to 120 open routes, not 10 to 80 (5 and 6; 3 to 113 in the 40 worlds below).
- **With leagues and temple states** (after 1.1.0) the same eight seeds have 8 % more realms ever (71 to 469, before 71 to 419; a league that parts leaves a city-state for each of its cities), 9 % more landmarks (up to 563, before 459) and 6 % more events. The limits are now 300 realms on `a` (263, before 244) and 600 landmarks.

## History: missionary faiths and holy wars at 0.4.0

A holy war needs a pious ruler of a missionary faith and a neighbour of another. At 0.3.0 such faiths almost never held a realm: a prophet's city wins one of its neighbours about once in 330 years (six of them, each with chance 0.003 x 1/6 a year), and goes back to its owner's faith within about a century. Now a pious ruler whose realm holds a province of a missionary faith takes that faith up with chance `courtChance` a year, unless the realm already follows one. The realm's provinces then follow their ruler, and the faith can travel with its conquests.

Forty standard worlds (`wide-0` to `wide-39`, 1 500 years) without the rule and with two chances:

| `courtChance` | Holy wars, of all wars | Worlds with one | Realms under a missionary faith (median, upper quarter) | Provinces no longer of a folk faith (median) | Largest faith (median) | Living faiths (least, median, most) |
| ------------- | ---------------------- | --------------- | ------------------------------------------------------- | -------------------------------------------- | ---------------------- | ----------------------------------- |
| none          | 0.1 %                  | 8               | 0 %, 0 %                                                | 5 %                                          | 47 %                   | 2, 7, 13                            |
| 0.02          | 1.4 %                  | 20              | 3 %, 16 %                                               | 25 %                                         | 54 %                   | 2, 8, 14                            |
| **0.05**      | 1.6 %                  | 26              | 6 %, 27 %                                               | 48 %                                         | 55 %                   | 2, 7, 13                            |

The higher chance is kept: more worlds have their holy wars, and as many faiths are still alive. On the eight standard seeds, holy wars are 67 of 2 929 wars (2.3 %, target 1 to 10 %) and miss only `a` (target 5 seeds of 8), where the two missionary faiths never hold more than two provinces. Every other target of the slow suite still holds.

At 0.4.2, where close kin no longer marry, 91 of 140 standard worlds have a holy war (65 %), and holy wars are 1.75 % of all wars. The same 140 seeds at 0.4.1 gave 106 (76 %) and 1.99 %. The difference is at the edge of chance (z = 1.96) and both are within the targets, so nothing was tuned. Eight worlds are too few to check them: drawn at random from the 140, they miss "5 seeds of 8 and 1 to 10 %" one time in three. The slow suite asks for 2 seeds of 8 and 0.5 to 10 %, which 2 draws in 100 miss.

## What befalls places, and what they become, at 0.5.0

The knobs are in `PLACE_RULES` (`history/places.ts`), `TOWN_RULES` (`history/towns.ts`), and `VIGOUR` and `DRAW` (`history/settlements.ts`). They were set so that a settlement gets a life of its own while the history around it stays what it was. Means over the same 139 standard worlds (`sample-0` to `sample-139`, 1 500 years) with 0.4.2 and with the new events; `z` is the difference in standard errors, and beyond 2 it is more than chance:

| Per world                         | 0.4.2         | 0.5.0         | z               |
| --------------------------------- | ------------- | ------------- | --------------- |
| Events                            | 16 247        | 23 602        | 12              |
| Notable events                    | 3 292         | 3 696         | 2.9             |
| People at the present             | 99.4 M        | 100.5 M       | 0.4             |
| Share of them in settlements      | 14.5 %        | 14.1 %        | -7.9            |
| Realms ever, alive at the present | 133, 29       | 129, 28       | -0.8            |
| Wars, battles                     | 395, 1 430    | 386, 1 409    | -0.5            |
| Provinces conquered               | 268           | 265           | -0.3            |
| Villages, towns, cities           | 640, 816, 416 | 728, 728, 412 | 3.7, -4.8, -0.4 |
| Largest city (people)             | 160 000       | 177 000       | 1.8             |
| Landmarks damaged, in ruins       | 129, 35       | 167, 35       | 5.5, -0.2       |

New in each world, on average: 2 944 fires, 1 247 floods, 200 sieges, 86 sacks and 7 earthquakes; 1 923 walls (wider rings and better ones included), 1 039 quarters and 175 markets. A younger settlement is larger than the oldest of its province in 8 % of the provinces with several, which never happened before. Making a world takes some 6 % longer.

What the variety comes to, over four seeds: the three commonest lives of a settlement (the kinds of its own events, in order) cover 19 to 25 % of the settlements, against 78 to 89 % at 0.4.2. A village has a median of 2 to 5 events of its own, a town 7 to 11, a city 15 to 24.

Three checks of the slow suite asked too much of eight worlds, as the check on holy wars once did. Drawn at random from the 139, eight worlds have the carrack on six seeds only one time in two, though 69 % of the worlds know it (71 % at 0.4.2), and the median interval between their great epidemics leaves the target of 150 to 400 years one time in six, though that of all 139 is 279 years (233 at 0.4.2). The suite now asks for the carrack on 3 seeds, and for a median of 140 to 600 years over at least 3 intervals. They fail by chance one time in 90 and one in 40. The targets themselves stay as they are.

## How alike plans, legends and tours are, at 0.5.0

What the sameness check ([Stories](architecture/stories.md#the-sameness-check)) measured when plans and legends joined it, and the limits set from it (`tools/data/sameness-limits.json`). A plan compared with itself counts 1.

| Measure                           | 24 tiny worlds | Limit | 100 standard worlds | Limit |
| --------------------------------- | -------------- | ----- | ------------------- | ----- |
| Two plans at the closest          | 0.87           | 0.93  | 0.88                | 0.93  |
| A village and its closest twin    | 0.65           | 0.7   | 0.72                | 0.78  |
| A town and its closest twin       | 0.71           | 0.76  | 0.70                | 0.76  |
| A city and its closest twin       | 0.79           | 0.84  | 0.74                | 0.8   |
| Lines of legends two places share | 0.8 %          | 2 %   | 1.6 %               | 3 %   |

For comparison, over 12 villages, 12 towns and 12 cities of two standard worlds: any two of a kind come to 0.55 to 0.63 in the middle, and a place and itself 60 years earlier to 0.98 or 0.99. The lowest of those, 0.58, are places that grew fast in the last 60 years.

The table of 500 worlds was measured again. Weighed against that of 0.4.2, two tours had 0.86 stops in common, past the limit of 0.715, for the new events make some old rarities common. With the new table they have 0.66.

## Worlds that differ, at 1.1.0

Measured in 40 standard worlds of 1 500 years, `sameness-0` to `sameness-39`, whose seeds draw their land, latitude, rain and restlessness from the whole range. None breaks an invariant.

| In a world                                    | Least      | Middle     | Most       |
| --------------------------------------------- | ---------- | ---------- | ---------- |
| Events                                        | 6 376      | 19 350     | 33 371     |
| Wars                                          | 52         | 521        | 1 458      |
| Realms ever                                   | 71         | 224        | 437        |
| Realms at the present                         | 24         | 51         | 116        |
| Peoples at the present                        | 10         | 27         | 49         |
| People at the present                         | 14 million | 45 million | 87 million |
| The largest city                              | 39 600     | 92 900     | 249 700    |
| Trade routes opened                           | 7          | 76         | 618        |
| Trade routes open at the present              | 3          | 20         | 113        |
| Raids                                         | 3          | 538        | 2 034      |
| Hordes                                        | 0          | 15         | 90         |
| Colonies                                      | 0          | 10         | 28         |
| Soldiers hired                                | 0          | 52         | 146        |
| Feuds                                         | 0          | 16         | 60         |
| Famines                                       | 28         | 77         | 148        |
| Droughts                                      | 2          | 15         | 45         |
| Great winters                                 | 0          | 7          | 19         |
| Eruptions told                                | 0          | 10         | 29         |
| Great fires                                   | 175        | 657        | 1 283      |
| Great floods                                  | 76         | 305        | 781        |
| Walls raised                                  | 385        | 921        | 1 756      |
| Weddings of rulers and heirs                  | 384        | 1 180      | 2 018      |
| Landmarks                                     | 81         | 261        | 456        |
| Realms that follow the commonest law (of all) | 29 %       | 43 %       | 65 %       |

### What makes them differ

The mix of events two worlds share (`tools/sameness`) fell from 0.839 to 0.814 over the 100 worlds of the check, the shapes of sentences they share from 0.443 to 0.427, and the spread of their numbers of wars rose from 0.467 to 0.679. The design asked for 0.75 in the mix. The founding of places, raising of walls and weddings that every history is made of keep it above that, and to make them rarer would leave less to read of each place.

- **Rain** (`settings.rain`): the share that falls of what the winds could bring. With all of it, as every world had it until now, the land got 1 838 mm a year on average, two and a half times what Earth's does, and farming suited nearly all of it: no world of the 40 had fewer than 54 % of its land under farmers. A seed now draws 0.4 to 1. The driest world has 346 mm, the middle one 945 and the wettest 2 402, and farmers hold 23 to 96 % of the land: under half in 11 worlds, over 85 % in 3. What people live from by the amount of rain, in twelve worlds:

  | Rain | mm a year | Farming | Herding | Fishing | Hills | People the land feeds |
  | ---- | --------- | ------- | ------- | ------- | ----- | --------------------- |
  | 1    | 1 838     | 65 %    | 10 %    | 6 %     | 18 %  | 71 million            |
  | 0.8  | 1 507     | 59 %    | 16 %    | 6 %     | 18 %  | 67 million            |
  | 0.65 | 1 241     | 48 %    | 28 %    | 5 %     | 18 %  | 63 million            |
  | 0.5  | 962       | 33 %    | 45 %    | 4 %     | 17 %  | 56 million            |
  | 0.4  | 772       | 22 %    | 58 %    | 2 %     | 17 %  | 50 million            |

- **Restlessness** (`warsIn`, `PLACES.any`): 0.05 to 0.95, where it was 0.2 to 0.8, and it weighs ten to one where it weighed less than two to one. In `alike-4` 0 gives 226 wars, 0.05 gives 134, 0.5 gives 623 and 1 gives 1 323. The seven calmest of the 40 worlds have 52 to 285 wars, the seven wildest 330 to 1 189.
- **Nature** (`CULTURE.nature`, `APART`): the traits of all peoples drifted to the same few values within some centuries, for all live by the coast, trade and fight. With 0.6 of the pull toward what a people was as it began, what the living peoples of four worlds were and what they are now go together by 0.63 to 0.93 (correlation, by trait).
- **Towns** follow how mercantile a people is, and fall back to a village only below 75 % of 2 000 people, so that places on the edge do not go back and forth.

### What was too much

- **Roads** opened and closed over and over. In `sameness-3` 2 853 were opened, now 713. The middle one of a world lasts 25 to 100 years; it lasted 10 to 30 in those looked at before. Merchants deal first with the partners they have, and wait out a war of less than 3 years.
- **Weddings**: the five commonest sentences of all worlds told of them. Those of a ruler's kin who neither rule nor stand to are not told any more, nor do they bind the realms.
- **Famines**: up to 714 a world, for the smallest island had as many as a continent.
- **Walls** are raised with half the chance a year.

### Hordes and raids

- **Raids**: 48 % burned or plundered a place, 16 % followed a famine, drought or great winter, up to 300 a world led to a tribute and up to 103 to a war. They come from up to 178 realms.
- **By sea**: in 18 worlds, up to 227, 54 % of which burned or plundered a place.
- **Hordes**: 683 in 32 worlds; before the rain was drawn they were 236 in 22. The middle one of a world lasts 19 to 76 years, the longest 229. The widest held 91 provinces; the middle one grows from 7 to 12, and 28 % never grow. With the first rules (3 provinces to gather, 6 to take in a war, 8 years between two) 412 grew from 5 to 8, and 42 % never did.
- **Held together by its law alone**, before the clans could part, a horde lasted centuries (up to 508 years): its rulers seldom leave two grown sons, so the partible law divides few of them. 37 of the 683 settled down as a kingdom.

### Colonies

- None in three worlds. The middle colony of a world lies 374 to 2 139 km from its mother town, the farthest of all 2 800 km. The first may come in the first centuries, from seafarers; the middle one of a world dates from 1064 to 1470, when the compass can be found.
- Up to 18 a world broke free, the middle one after 50 to 166 years. Without the end after 300 years, some still broke away "as a colony" after more than a thousand.
- **Empty land** at the present, as a share of what all land could feed: 0 to 43 %, 10 % in the middle.

### Hills and cold woods

- **Hills under strangers**: of the provinces where a hill people lives, 311 of 2 225 (14 %) belong to a realm of another people at the present. Before the hills had an edge in battle, twice the unrest and half the wars, it was 36 % (in `alike-0` to `alike-7`).
- **Soldiers for hire** fought in 9 % of all wars. The side that hired them won half of those, though it was the weaker one in all, and 21 % went unpaid and robbed their employer. When any side 1.2 times weaker could hire at any time, up to 46 % of the wars of a world had hired soldiers, and their side won one in seven.
- **Cold woods**: six of the 40 worlds have realms of peoples who live from them, up to 88. **Furs** are among the goods of 24 of the 1 062 routes open at the present, in 11 worlds.

### Disasters

- **Droughts**: the worst killed 1 069 000 people. **Great winters**: none in 6 worlds; the worst killed 754 000. In their wake came up to 135 raids a world.
- **Volcanoes**: 1 to 10 a world. 39 % of the eruptions that are told destroyed places, and up to 5 places a world were given up for good after one.
- **Fires and floods** are told only when they take a quarter of a place or more; all of them were told before (2 944 and 1 247 a world on average at 0.5.0). With one great fire in 1 600 years for a town, towns came to look more alike: over eight times 24 tiny worlds the closest twin of a town rose from 0.716 to 0.748. With one in 900 it is 0.726.

### Trade, still much the same everywhere

Of the 1 062 routes open at the present in the 40 worlds, 87 % carry fish and 40 % grain, 19 % ore, 16 % livestock, 7 % salt, 4 % stone, 2 % furs and 1 % timber. Three in four carry nothing but food.

## Powers and learning, at 1.2.0

Measured in the same 40 standard worlds, `sameness-0` to `sameness-39`. None breaks an invariant.

| In a world                                | Least      | Middle     | Most       |
| ----------------------------------------- | ---------- | ---------- | ---------- |
| Events                                    | 5 446      | 20 891     | 32 484     |
| Wars                                      | 29         | 569        | 1 381      |
| Realms ever                               | 43         | 247        | 439        |
| Realms at the present                     | 16         | 60         | 100        |
| People at the present                     | 20 million | 52 million | 92 million |
| The largest city                          | 53 500     | 117 600    | 248 600    |
| Trade routes open at the present          | 1          | 20         | 109        |
| Leagues of cities                         | 0          | 4          | 13         |
| Temple states                             | 0          | 0          | 2          |
| Raiders' havens                           | 0          | 0          | 8          |
| Schools                                   | 5          | 29         | 53         |
| Books written                             | 50         | 282        | 519        |
| Books of which nobody has a copy any more | 6          | 35         | 94         |
| Copies at the present                     | 40         | 880        | 1 867      |
| Places with books at the present          | 9          | 47         | 107        |
| The largest library                       | 15         | 53         | 136        |

- **Leagues**: 151 in 32 worlds, of 3 to 6 cities at first and 4 to 11 provinces at their widest. The middle one lasts 96 years, the longest so far 793. 72 parted in peace, in 10 the first city made itself master of the others, 5 were conquered, one took a king, and 63 stand at the present.
- **Temple states**: 22 in 16 worlds. The middle one lasts 321 years, the longest 878; 9 fell and 13 stand. Most stay as small as they began, with 1 to 3 provinces, and one grew to 14.
- **Havens**: 38 in 17 worlds. The middle one lives 41 years from plunder, the longest 302. 11 were burned out, 13 fell without that, in 4 no ship sailed out any more, and 10 raid on at the present. Merchants gave up only 8 routes because of them, for few routes go by sea.
- **Schools**: the first of a world opens between the years 300 and 671, and 94 % of them still stand. Of 537 first appearances of an invention 250 were at a school, and so were 3 859 of 20 511 times that a realm took one up.
- **Books**: 10 837, of which 16 % are lost for good. 30 % are chronicles, 29 % songs, 21 % lives, 9 % on crafts, 7 % travels and 5 % on a faith; rulers wrote 463. The most copied book of a world lies in 3 to 17 places at the present. Nobody wrote more than 4.
- **Learned from a book**: 30 times in 20 worlds. A craft reaches nearly every partner in trade within a century, so there is seldom a realm left that has a book on one and does not know it.
- **How alike** the 100 worlds of the check are: they share 0.812 of the mix of events (0.814 at 1.1.0), 0.427 of the shapes of sentences (0.427) and 0.418 of the stops of their tours (0.485); the same rule leads 8 % of the tours (7 %).

## Trade of many goods, at 1.3.0

Measured in the same 40 standard worlds, `sameness-0` to `sameness-39`, each made with both versions. None breaks an invariant.

| In a world                                  | Least      | Middle     | Most        | Middle at 1.2.0 |
| ------------------------------------------- | ---------- | ---------- | ----------- | --------------- |
| Events                                      | 8 552      | 23 221     | 33 726      | 20 891          |
| Wars                                        | 78         | 589        | 1 331       | 569             |
| Realms ever                                 | 103        | 246        | 452         | 247             |
| Realms at the present                       | 35         | 66         | 106         | 60              |
| People at the present                       | 19 million | 51 million | 104 million | 52 million      |
| The largest city                            | 65 600     | 122 200    | 293 700     | 117 600         |
| Trade routes opened                         | 112        | 357        | 747         | 91              |
| Trade routes open at the present            | 25         | 54         | 76          | 20              |
| Kinds of goods on them                      | 14         | 18         | 24          | 6               |
| Kinds of goods on the roads of the year 400 | 0          | 6          | 12          | 1               |
| Routes that turned to another good          | 43         | 79         | 151         | –               |
| Sources of rare goods found                 | 2          | 8          | 19          | –               |
| Towns that live from a craft at the present | 21         | 59         | 98          | –               |
| Great roads ever                            | 7          | 12         | 26          | –               |
| Great roads travelled at the present        | 2          | 4          | 8           | –               |
| The longest great road, in km               | 4 192      | 6 618      | 12 343      | –               |
| Leagues of cities                           | 0          | 5          | 13          | 4               |
| Schools                                     | 10         | 36         | 89          | 29              |
| Books written                               | 71         | 341        | 800         | 282             |
| Copies at the present                       | 245        | 2 297      | 10 681      | 880             |

- **Routes**: 2 078 are open at the present, where 1 099 were, and 205 in the year 400, where 37 were. 35 of the 40 worlds have more than before, and none has fewer than 25 (1). Half of them last 40 years or longer, as before, and a quarter 100 (111).
- **What they carry**: 2 % carry nothing but food, where three in four did. Of 100 routes salt leads 14, grain 12, wine 11, cloth and tea 7 each, dyes and oil 6 each. Each of the 28 goods leads one somewhere.
- **No two alike**: the good that leads the most routes at the present is wine in 8 worlds, salt in 8, grain in 6, cloth in 4, oil in 4, spices in 3, and five others in the rest. It has 25 % of them in the middle world, 13 at the least and 54 at the most.
- **More goods with time**: 35 worlds have at least twice as many kinds of goods on their roads at the present as in the year 400.
- **Crafts**: 2 391 of 26 114 towns live from one at the present: 667 from cloth, 422 paper, 389 glass, 270 arms, 266 sugar, 215 silk and 162 porcelain. Of the two secrets, silk and porcelain, both got out in 20 worlds, one in 19 and none in one.
- **Great roads**: 516, for 14 goods: 109 salt roads, 56 for dyes, 48 silk, 44 sugar, 39 gems, 37 silver, 35 tea, 33 porcelain and 31 ivory. Half of them last 140 years or longer, a quarter 290, the longest 1 270.
- **What came with it**: wars, realms, towns and people are within 5 % of what they were in all worlds together. Leagues are more (222 in 38 worlds, where 151 were in 32), and so are temple states (30 in 22, where 22 were in 16); why was not looked into. Books have more roads to travel and presses that copy them four times as often, so there are nearly four times as many copies, and 11 % of the books are lost for good, where 16 % were.
- **How alike** the 100 worlds of the check are: they share 0.827 of the mix of events (0.812 at 1.2.0; the target is 0.75), 0.434 of the shapes of sentences (0.427) and 0.403 of the stops of their tours (0.418); the same rule leads 7 % of the tours (8 %).

## Rulers, treasures and faiths, for 1.5.0

`npm run figures` makes the 40 standard worlds `sameness-0` to `sameness-39` and counts what is in them; with `--of <folder>` it does so with the generator of another checkout. Where 1.3.0 stood (1.4.0 made the same worlds):

| In a world                   | Least | Middle | Most   |
| ---------------------------- | ----- | ------ | ------ |
| Events                       | 8 552 | 23 221 | 33 726 |
| Notable events               | 2 026 | 5 860  | 9 250  |
| Reigns                       | 1 076 | 2 394  | 4 073  |
| Median reign, in years       | 14    | 16     | 18     |
| Reigns begun as a minor      | 8.3 % | 10.2 % | 11.7 % |
| Reigns begun by a usurpation | 6.0 % | 7.8 %  | 9.3 %  |
| Schisms                      | 2     | 6      | 15     |
| Faiths ever                  | 10    | 16     | 25     |
| Landmarks                    | 123   | 319    | 532    |
| Wars per realm and century   | 0.4   | 1.4    | 2.5    |

- **How reigns end**: of 88 266 that are over, 79.6 % ended with the ruler's death, 8.0 % with a usurpation, 4.8 % with the fall of the realm, 4.2 % with a union of crowns and 3.5 % with the choice of another head. Of the 75 577 of rulers with a house, in realms that lived on, 9.3 % did not end with the ruler's death. Nothing recorded who of the others died of a plague.
- **What wars are fought for**: of 24 858, claims 48.4 %, conquest 31.8 %, a throne 11.8 %, a revolt 6.1 %, a faith 1.1 % (in 17 of the 40 worlds) and independence 0.8 %.
- **The mix of events** two of these worlds share is 0.829 (0.827 over the 100 of the sameness check), and that of the notable ones alone 0.839.

What 1.5.0 is to reach, in the same worlds:

- **Reigns**: 25 to 35 % of the ended reigns of rulers with a house, in realms that lived on, did not end by a natural death, usurpations included, and no single kind is more than half of these. The limits of the slow suite hold.
- **Treasures**: 20 to 40 in the middle world, 5 or more in 36 of the 40, a median of 3 holders or more, and one lost and found again in half of the worlds.
- **Faiths**: every living faith of a prophet or a schism asks two or three things. Every schism names one of them in its causes and changes exactly that one.
- **Wars for goods**: 3 to 10 % of the wars of all 40 worlds, at least one in 30 of them. All wars together stay within 10 % of 1.3.0.
- **The mix of events** two worlds share does not rise, and that of the notable ones falls. Below 0.8 is a hope.
- **Time and memory**: at most 1.10 times 1.3.0 on average, and peaks at most 5 % above it.

### How reigns end, measured

The same 40 worlds with the ends of reigns, the wars and the captivities of 1.5.0:

- Of the 81 776 ended reigns of rulers with a house, in realms that lived on, 26.6 % did not end by a natural death (27.0 % in the middle world, 16.8 to 38.0 % over all): deposed 6.1 %, murdered 5.5 %, an accident 5.5 %, abdicated 4.1 %, fallen in battle 4.0 %, the plague 0.8 %, died a prisoner 0.6 %. No kind is a quarter of them.
- The median reign is 15 years in the middle world (16 in 1.3.0), 11.6 % of the reigns begin as a minor's (10.2 %) and 7.6 % with a usurpation (7.8 %).
- There are 5 % fewer wars than in 1.3.0, for the same reasons: a claim 49.1 %, conquest 32.4 %, a throne 11.2 %, a revolt 5.5 %, a faith 1.1 % (in 24 worlds) and independence 0.7 %.
- 69 rulers are taken in the middle world, one for every six or seven wars. Of 3 857, 41.6 % are ransomed, 31.0 % come home with the peace, 12.3 % die in prison, 6.2 % walk free when a realm falls, 5.7 % escape, 1.5 % lose their throne to another meanwhile and 1.3 % are given back for a province.
- Without habits of their own, two worlds shared 0.955 of the mix of ends and 0.834 of the mix of events, more than in 1.3.0; with them 0.891 and 0.822, and 0.831 of the notable ones.

### Treasures, measured

The same 40 worlds with treasures:

- 32 in the middle world, 7 to 71 over all; five or more in every world. 28 % are swords, 23 % crowns, 18 % robes and tapestries, 13 % vases and bowls, 9 % stones and 9 % staffs.
- The middle treasure of a world had 3 owners (2 to 6), the most travelled one 18. A third of the moves is by a bride or a find, 15 % each by a gift to the gods and a sale, a sixth by war.
- 8 were lost and found again in the middle world, at least one in each. 5 % are gone for good, and 7 % lie in the ground or with thieves at the present.
- The mix of events two worlds share is 0.820, that of the notable ones 0.824.

### Statues, arenas, observatories and inns, measured

The same 40 worlds with the four later works:

- The middle world has 395 landmarks (146 to 639), a quarter more than before. The older kinds are as many as they were: in 40 other worlds the middle one has 37 schools, 20 palaces, 20 walls and 2 temples, and the same seeds gave 36, 21, 18 and 2 in 1.3.0.
- Of the new kinds it has 18 statues (3 to 65), 14 arenas (none to 71), 11 observatories (1 to 38) and 20 inns (1 to 82).
- Three statues in four are raised out of vanity, one after a war. More than half of them are pulled down: 21 % by whoever took the town, 16 % in a revolt and 18 % by whoever took the throne.
- Two worlds share 0.752 of the mix of their landmarks, against 0.777 without the new kinds, 0.824 of the mix of events and 0.825 of the notable ones.

### What faiths ask, measured

The same 40 worlds with asks, councils and quarrels:

- The middle world has 19 faiths ever (9 to 32) and 9 schisms (3 to 20). It had 16 and 6 in 1.3.0: a schism is 12 times as likely in the 30 years after a council.
- Every faith of a prophet or a schism asks for two things (54 % of their years) or three. Each of the 333 schisms names the one thing it changed: wine 19 %, images 20 %, the journey 17 %, incense 15 %, the dead 13 %, reading 11 %, meat 6 %.
- Of the folk faiths, 43 % burn their dead, 29 % raise mounds over them and 28 % leave them to the birds. Every other one has a second custom.
- 92 councils met, in 25 of the 40 worlds, at most 11 in one. A third of them ended in a schism.
- The mixes stay where they were: 0.824 of the events, 0.826 of the notable ones. There are 5 % fewer wars than in 1.3.0.

### What the asks change, measured

The same 40 worlds, and 100 for the mixes, against the generator with asks that change nothing:

- **Wine**: 29 of the 40 worlds have land for vines at the present, and in 19 of them a faith forbids wine in some of it: in 596 of 2 562 such provinces, and in five worlds in more than half of them. Wine leads 7 % of the routes, where it led 11 % in 1.3.0.
- **Images**: 33 statues were pulled down for a faith, in 20 worlds. Fewer are raised: 477, where 772 were.
- **Reading**: 126 of the 1 554 schools were founded for it, in 15 worlds, 41 of them in one. There are 14 % more books.
- **Tombs**: 462, where 693 were, and none in one world, where nearly everybody leaves the dead to the birds.
- **The dead**: of 27 724 towns, 13 652 burn them at the present, 5 424 raise mounds, 5 074 leave them to the birds and 3 574 bury them. In the middle world four towns in ten changed their way at least once.
- **Holy cities**: in 22 worlds people have a journey to make at the present, to 33 cities. 11 of those are great markets.
- **How alike**: two of 100 worlds share 0.829 of the mix of events (0.830 without), 0.825 of the notable ones (0.828) and 0.747 of the landmarks (0.761). Wars, realms and towns stay within 2 % of what they were, and the middle world has 44 million people at the present, where it had 46.

### Wars for goods, measured

The same 40 worlds with wars for what a court lacks:

- 1 046 of 25 012 wars are for goods, 4.2 %, and there are some in all of the 40 worlds: 20 in the middle one, 2 to 77 over all. There are as many wars as in 1.3.0 (24 858).
- The attacker wins 64 % of them, as many as of the conquests (61 %) and more than of the claims (39 %).
- They are fought for cloth (20 %), arms (14 %), horses (13 %), glass (12 %), silk and gems (7 % each), wine and sugar (6 % each), porcelain (5 %) and, less often, incense, silver, pearls, ivory, spices and amber. In the middle world for seven different goods, the leading one in three wars of ten.
- Two worlds share 0.828 of the mix of events and 0.833 of the notable ones.
- With a weight of 2 for whoever has the good, however strong, they were 6.2 % of the wars, but small realms went against empires for a little glass, and only 31 % were won.

### Dikes and aqueducts, measured

The same 40 worlds with works for and against the water:

- The sea floods a place in 55 storms of the middle world, 15 to 132 over all. It has 20 dikes (3 to 108) and 14 aqueducts (2 to 66), and there are some of both in all of the 40 worlds.
- Of the 1 139 dikes 150 were broken by the sea, and of the 721 aqueducts 197 were cut in a siege or a sack. Nearly all were mended: 1 117 and 683 stand at the present.
- The largest city of the middle world has 129 000 people, as many as before (126 000): the aqueducts move people to a city and add none.
- Two worlds share 0.725 of the mix of their landmarks, against 0.755 without the two, 0.828 of the mix of events and 0.833 of the notable ones. There are 24 070 wars, 3 % fewer than in 1.3.0.

### Canals, measured

The same 40 worlds with canals:

- There are 117 of them in 31 worlds: 3 in the middle world, none in 9, and 13 in one. They need two waters that carry boats, low land between them and much trade, all in one realm.
- They are 2 to 16 cells long, 7 in the middle. 106 stand at the present, and 143 of the open routes go by one.
- Asking for less water let most of them end at brooks that the map does not show from afar, so a river has to carry 90 m³/s, three times the least on the map.
- Two worlds share 0.829 of the mix of events and 0.833 of the notable ones, as before, and 0.731 of that of their landmarks. There are 24 019 wars, and 26.2 % of the reigns in the middle world have no natural end.

The slow suite looks at few seeds. It now lets a standard world have up to 900 landmarks and 500 realms ever, since the 40 worlds of 1.3.0 had 103 to 452 realms, and asks of the wars of its eight seeds 0.1 to 10 % for a faith: they come in clusters, and eight worlds may have few.

### Two more habits, and the finished 1.5.0

How often a court begins a great work, and how small a town walls itself in, vary from world to world by up to 1.7 times (`works` and `walls` in `history/habits.ts`). These two are among the commonest events of any world, so they count for much in the mix. Over the 100 worlds of the sameness check two worlds then share 0.822 of the mix of events and 0.822 of the notable ones, where they shared 0.829 and 0.826 without, and 0.827 of the events in 1.3.0.

The 40 worlds `sameness-0` to `sameness-39`, against the goals above:

| Goal                                                   | 1.3.0  | 1.5.0                    |
| ------------------------------------------------------ | ------ | ------------------------ |
| Reigns with no natural end, middle world: 25 to 35 %   | -      | 26.7 % (17 to 40 %)      |
| No kind over half of these                             | -      | deposed, under a quarter |
| Treasures, middle world: 20 to 40                      | -      | 33 (10 to 68)            |
| Holders of the middle treasure: 3 or more              | -      | 3                        |
| One lost and found again in half of the worlds         | -      | in every world           |
| Wars for goods: 3 to 10 % of all, in 30 worlds or more | -      | 4.1 %, in 39 worlds      |
| All wars, within 10 %                                  | 24 858 | 24 681                   |
| The mix of events two worlds share: not more           | 0.829  | 0.827                    |
| That of the notable ones: less                         | 0.839  | 0.834                    |
| Time to make a world: at most 1.10 times               | 1      | 1.04                     |
| Memory at the most: at most 1.05 times                 | 1      | 0.99                     |

The hope of a mix below 0.8 was not reached: the commonest events are those every world needs, marriages, successions, new buildings and lost provinces.

### The slow suite's limits

Two limits measured the luck of a seed. Among 60 other standard worlds the wars per realm and century spread as before (0.35 to 2.55 in 1.4.0, 0.29 to 2.44 now, the middle 1.13 and 1.16), and one of them had fewer than 0.3; a single law of succession was that of more than 70 % of the realms in two worlds of 1.4.0 and in three now, 73 % at most. The suite now asks for 0.25 wars and lets a law have 75 %.

### The closest twin of a village

The test on 24 tiny worlds found the usual village and its closest twin to be 0.705 alike, past the limit of 0.7. That was the luck of these 24 and a slip of the check, for villages have not become more alike. Those by the sea have a twin of about 0.75 and those inland one of about 0.55, with little in between, and of an even number of values the check took the upper of the two in the middle, not the middle between them. Taken so, the 24 come to 0.664, and six such groups, these and five others, to 0.641 on average, against 0.630 in 1.4.0, each group up to 0.04 to either side. The limit stays where it was.

## The land of a planet, for 2.0.0

What a planet does differently from a map ([Geography](architecture/geography.md#a-planet)). The numbers were set by looking at twelve planets (`a` to `l`, with cells of 50, 60 and 90 km, 5 s each) beside the Earth. All of them are estimates.

| What                         | Value                                                                                                     | Where                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Land                         | 25 to 35 % of the planet                                                                                  | `PLACES` (`world/settings.ts`)                      |
| Highest peak                 | 6 000 to 8 500 m                                                                                          | `PLACES`                                            |
| Share of the rain that falls | 0.5 to 0.85                                                                                               | `PLACES`                                            |
| Plates                       | 34 to 46, turning 0.4 to 1.3 fast                                                                         | `ROUND_TABLE`, `terrain/plates.ts`                  |
| Continents                   | 3 to 7 (weights 5, 20, 30, 30, 15), none much below 5 % of the crust; 40 % may touch an earlier one       | `CONTINENTS` (`terrain/plates.ts`)                  |
| Coasts                       | bend by up to 1 700 km in waves of 3 000 km and less, with gulfs of up to 500 km                          | `COASTS` (`terrain/elevation.ts`)                   |
| Shelf                        | 200 m deep at the rim of the crust, then a slope of 90 km                                                 | `terrain/shelves.ts`                                |
| Chains of islands            | 4 to 8, of 5 to 9 islands (3 where cut short), 150 to 400 km apart, begun 600 km or more from land        | `CHAINS`                                            |
| Warmth at the sea            | 28 °C at the equator, 48 less at the poles, by the cube of the sine of the latitude                       | `POLES_COLDER` (`climate/temperature.ts`)           |
| Winds                        | the bands lie 9 and 3 degrees south and 3 and 9 north of their mean place, each for a quarter of the rain | `SEASONS` (`climate/planet-rain.ts`)                |
| Belts of rain                | +90 % at the equator, -60 % at 25 degrees, +300 % at 62                                                   | `BELTS`                                             |
| Cold seas                    | 0.4 °C cooler for each degree of the air below 10 °C                                                      | `SEA_COOLS`, `MILD`                                 |
| Rain inland                  | 0.00045 of the moisture a km; up to 75 % of it rises again                                                | `BASE_RATE`, `RECYCLING_MAX`                        |
| Slopes that the wind climbs  | those of the ground smoothed over 50 km                                                                   | `SLOPE_KM`                                          |
| Silt                         | fills hollows up to 70 m deep, all of it where 500 mm a year run off at 8 °C                              | `hydrology/silt.ts`                                 |
| Ice, tundra, northern forest | below -14, -7 and 4 °C, the forest from 200 mm of rain                                                    | `COLD` (`biomes/biomes.ts`)                         |
| Food                         | as on a map from 30 people per km² on; below, that times the density / 30, at least a quarter of it       | `PLANET_USE` (`land/land.ts`)                       |
| Provinces                    | 6 000 km² where the land feeds 6 people per km² or more, up to 60 000 where it feeds hardly any           | `WIDEST_KM2`, `WELL_FED` (`provinces/provinces.ts`) |
| A strait between two oceans  | at most 0.85 times as wide as the narrower of them                                                        | `STRAIT` (`world/oceans.ts`)                        |

### What came out

The land of all twelve by latitude, north and south together:

| Latitude | Warmth, °C | Rain, mm | Most of it                                                  |
| -------- | ---------- | -------- | ----------------------------------------------------------- |
| 0 to 10  | 24.3       | 1 513    | tropical forest 58 %, savanna 24 %, wetland 9 %             |
| 10 to 20 | 23.5       | 813      | savanna 62 %, tropical forest 19 %, desert 9 %              |
| 20 to 30 | 20.9       | 341      | desert 48 %, savanna 40 %                                   |
| 30 to 40 | 15.5       | 493      | shrubland 34 %, temperate forest 30 %, savanna 20 %         |
| 40 to 50 | 7.6        | 512      | grassland 38 %, temperate forest 30 %, northern forest 12 % |
| 50 to 60 | -1.6       | 521      | northern forest 74 %, tundra 11 %, lakes 7 %                |
| 60 to 70 | -10.5      | 420      | tundra 63 %, ice 14 %, northern forest 13 %, lakes 9 %      |
| 70 to 80 | -17.8      | 215      | ice 91 %                                                    |
| 80 to 90 | -22.0      | 72       | ice                                                         |

No two of the twelve look alike. Ten have three to six lands of over 3 million km², `a` and `b` have two. Lakes cover 2.1 to 4.8 % of the land, northern forest 5 to 14, desert 2 to 24, ice 1 to 10. Each has three to six oceans.

Cells as narrow as those of a full planet (9, 25 and 80 km) give the same climate: planets `d`, `e`, `g`, `h` and `k` then have 587, 1 019, 793, 586 and 770 mm of rain on land, and 581, 1 018, 777, 577 and 765 with wide ones.

What did not work:

- the coasts of a map: they bend by 450 km, and beside plates with sides thousands of km long whole lands looked cut with a ruler
- one wind all year: straight dry stripes round the planet at the equator, 30 and 60 degrees
- a fixed number of rounds for the rain: on the cells of a full planet 40 % of it was still under way
- the slopes of single cells in the wind: on narrow cells the same planet got 1.3 to 1.8 times the rain, so that wide ones could not stand for it
- a lake in every hollow: belts of lakes in the rainy lowlands
- the food of a map: 1 132 million people in 1500 on planet `d`, where the Earth had about 425
- half of that food everywhere: land that feeds 20 people per km² or more then fed 35 million people on `d`, where it feeds 632 million now, so there was little for cities to live on
- parting the ocean at a set distance between its middles: another cell width gave other oceans
- letting 60 % of the continents touch: three planets of twelve then had one or two great lands, `k` a single one

## The history of a planet, for 2.0.0

What goes another way on a planet than on a map ([Lands that have not met](architecture/history-systems.md#lands-that-have-not-met)). The numbers were set on planets `d`, `e`, `g` and `h`, 1 500 years each, held against eight standard maps by how often a thing happens to a province.

| What                                            | Value                                                                                          | Where                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------- |
| Founding peoples                                | 40 to 75                                                                                       | `HISTORY_TABLE` (`world/settings.ts`)  |
| One map's worth                                 | 530 provinces                                                                                  | `MAP_PROVINCES` (`history/scale.ts`)   |
| Famines, droughts and great winters             | the chance of a map for each 100 lands that they can strike                                    | `MAP_LANDS`                            |
| Great epidemics                                 | the chance of a map for each 1 600 provinces; none begins within 2 500 km of one for 100 years | `PLAGUE` (`history/plague.ts`)         |
| Rare goods                                      | drawn for each 2 700 provinces                                                                 | `SOURCE_RULES` (`history/sources.ts`)  |
| How far ships go over the open sea              | 500 km (900 for a people that lives by the sea) at a seafaring of 0.3, up to 2 000 at 1        | `VOYAGE_RULES` (`history/voyages.ts`)  |
| The same with compass, astrolabe, carrack       | 1 500, 3 000 and 6 500 km                                                                      | `openSeaKm`, `VOYAGE_RULES`            |
| How far they follow a coast to a narrower sea   | 3 000 km, and as far on the other side until they meet somebody                                | `VOYAGE_RULES`                         |
| The chance that they find a land                | 0.02 a year for each realm, less the wider the open sea, 0 at the end of their reach           | `VOYAGE_RULES`                         |
| What passes between two lands that have met     | goods and sicknesses at once, marriages after a century, the rest between                      | `AFTER_MEETING` (`history/circles.ts`) |
| Royal houses, masters and great cities heard of | up to 4 000 km away                                                                            | `HEARD_KM`                             |
| A place name comes back                         | from 500 km on (a map: 1 000), one that sounds like it from 150 (300)                          | `LOCAL_NAMES` (`language/names.ts`)    |

### What came of it

| Planet                            | `d`         | `e`               | `g`                  | `h`         |
| --------------------------------- | ----------- | ----------------- | -------------------- | ----------- |
| Provinces                         | 12 525      | 18 440            | 13 445               | 14 564      |
| of them lived in at the present   | 9 562       | 11 405            | 8 588                | 9 973       |
| People at the present             | 332 million | 888 million       | 571 million          | 298 million |
| Died of great epidemics           | 194 million | 553 million       | 450 million          | 196 million |
| Realms at the present             | 1 388       | 1 538             | 1 281                | 1 472       |
| Towns and villages at the present | 23 307      | 67 204            | 43 109               | 21 431      |
| of them with 10 000 people        | 356         | 2 238             | 1 358                | 190         |
| The largest city                  | 95 000      | 238 000           | 135 000              | 67 000      |
| Wars                              | 15 944      | 11 276            | 10 570               | 24 615      |
| Events                            | 468 742     | 520 526           | 422 722              | 535 548     |
| Lands met in the years            | 1361        | 99, 645, 698, 949 | 742, 937, 1222, 1413 | 1342        |

- They have 522 million people in the mean; the Earth had some 425 in 1500. All four keep every rule of the generator.
- On `d` and `h`, which have little good land, a province sees 1.5 and 2.3 times as many wars as on a map, on `e` and `g` about as many.
- What needs crowds is rarer than on a map: for each person a planet has 0.3 times as many books, 0.4 times as many leagues and 0.6 times as many crafts. A map is drawn round good land, a planet has steppes, taiga and ice as well.
- On `h` nobody ever learns to use the astrolabe, so its continents have no names in the present.

What did not work:

- a map's share of blows and sicknesses for a whole planet: three great epidemics in 1 500 years on 9 700 provinces
- a great epidemic for each map's worth of land: again and again half of a planet's people died of them
- letting an epidemic come back to a province: one raged on `d` from 1095 to the end and killed 237 million
- ships that sail straight out of their harbour, 500 km without a compass (900 for a people that lives by the sea): lands met between 1390 and 1495 or never. Until 1300 the harbours of `d` lay 2 700 km from the nearest people across the sea, though the shores of their lands come within 1 561 km of each other
- landing on empty shores: ships "met" nobody on ice and bare islands
