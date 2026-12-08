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
