# Calibration

The numbers behind the land stage (`packages/core/src/land/`). They are tuned so a standard world feeds a pre-modern population of the right order of magnitude, not to model any one region. An entry marked "estimate" has no published source: it is a judgement that sits between the sources that do exist.

## Density by biome

People per km² at full pre-modern use (farming, herding, fishing, before the modifiers). `fertility` is the final density divided by 40, capped at 1; `capacity` is the final density times the cell's area.

| Biome              | Density | Basis                                                                                                                                                                                     |
| ------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TemperateForest    | 30      | Estimate. Cleared, farmed lowland Europe around 1300 CE reached this (McEvedy and Jones, _Atlas of World Population History_, 1978, gives about 20 to 30 per km² for the denser regions). |
| TemperateGrassland | 25      | Estimate. Grain plains, slightly below forest land that has been cleared.                                                                                                                 |
| Shrubland          | 20      | Estimate. Mediterranean-type dry farming and herding.                                                                                                                                     |
| TropicalForest     | 15      | Estimate. Shifting cultivation supports less than temperate ploughland.                                                                                                                   |
| Savanna            | 12      | Estimate. Herding and dry-season farming.                                                                                                                                                 |
| Wetland            | 8       | Estimate. Fishing and fowling, little tillage until drained.                                                                                                                              |
| Taiga              | 3       | Estimate. Hunting, fishing and a short growing season.                                                                                                                                    |
| Alpine             | 2       | Estimate. Herding and high pasture.                                                                                                                                                       |
| Tundra             | 0.5     | Estimate. Reindeer herding and hunting.                                                                                                                                                   |
| Desert             | 0.5     | Estimate. Oases excepted (see the floodplain rule).                                                                                                                                       |
| Ice, Lake, Ocean   | 0       | Nobody lives on them as land.                                                                                                                                                             |

The calibration target is a standard world of about 20 to 200 million people at a mean land density of 5 to 40 per km², the scale of the pre-modern world's total (about 265 million people in 1000 CE and about 425 million in 1500 CE, McEvedy and Jones, _Atlas of World Population History_, 1978) on a smaller map. The standard `palimpsest` seed gives about 97 million at about 26 per km².

## Modifiers

Applied in this order, to land cells only.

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

Clamped to [0, 1]: 0.35 x fertility; +0.2 with a river through the cell (discharge of at least 30 m³/s), else +0.1 on a lake shore; +0.15 on a sheltered coast (coastal with at least three land neighbours); +0.15 at a river mouth; +0.1 at a confluence (at least two upstream neighbours with discharge of at least 30); +0.05 on a defensible hill (50 to 300 m above the mean of its neighbours); -0.2 in Wetland and -0.3 in Alpine. All weights are estimates.
