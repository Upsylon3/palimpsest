# Plans of settlements

How a settlement seen from above is drawn from its history. The design and the choices behind it are in [Settlements up close](../design/2026-12-23-palimpsest-settlements.md).

A plan is no part of the world: it is made from a world and a settlement's number when somebody opens it. `createPlan(world, settlement)` gives one `Plan` for all years: every house, wall and quarter has the years it stood and the event it came or went with, and whoever draws it filters by the year. The same world gives the same plan in every browser: a plan has random streams of its own (`<seed>/plan/<settlement>`), and the code in `packages/core/src/plan` keeps to the same rules for its sums as the rest of the core.

## From the world to a plan

| Step | File         | What it does                                                                                                                                                                                                            |
| ---- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `record.ts`  | Gathers what the history says of the place: its people in every year, its quarters, markets, walls, losses, landmarks, faiths and epidemics as `Act`s in order, and the neighbours its roads lead to, with years        |
| 2    | `habits.ts`  | How a people builds: some thirty numbers (block and plot sizes, how straight streets are, open places, yards, roofs, fields), inherited from the parent people with changes. Each settlement leans a little its own way |
| 3    | `ground.ts`  | The land in metres: slopes from the terrain around, the coast on the side the map has it, rivers at their real width with bends and islands, brooks, and a good spot to begin                                           |
| 4    | `roads.ts`   | The roads to the neighbours, by the easiest way over that land                                                                                                                                                          |
| 5    | `town.ts`    | Streets and plots, in stages (below)                                                                                                                                                                                    |
| 6    | `life.ts`    | Goes through the years once and says when each house was built, and when and why it went                                                                                                                                |
| 7    | `country.ts` | Fields and trees, with the year the place grew over them                                                                                                                                                                |
| 8    | `quays.ts`   | The quay and the piers of a harbour                                                                                                                                                                                     |
| 9    | `plan.ts`    | Puts it together, and tells how far each street was in use in a year (`streetsIn`) and how far out the land was worked (`farmedIn`)                                                                                     |

## Streets and plots

Everywhere in a town there is a way that streets run there: along the roads, along the slope or the shore, or round the middle, mixed by the habits of the people who live there. Streets grow from the roads along that way or square to it, the cheapest spot first (near the middle, on a road, or near a gate once there are walls), until they meet another street, water or a wall. Plots are laid along both sides wherever they fit.

A plan grows in the order its history went. For every quarter, market, wall or landmark, the town is first grown to the largest size it had until that year; then the event takes its place, and whatever was not yet built on is given up and grown again around it. So a wall goes round the houses that stood then, streets beyond it start at its gates, an old wall leaves a ring street behind, and a quarter has the habits of the people who founded it. A town is grown to the largest size it ever had, whatever it has today.

## The years

`housesFor(people)` gives the houses a number of people live in, 4.6 to 8 to a house, the more the larger the place. In every year the cheapest free plots are built on until there are enough, or the dearest are left. A loss takes the houses in its way: a fire spreads from one house before the wind, a flood takes those nearest the water, a sack burns several parts, an earthquake strikes here and there. Within some ten years the lost houses are built again, as far as there are people for them.

## What tests promise

`packages/core/test/plan/plan.test.ts`: a plan is the same whenever it is drawn; it has the coast and rivers of its place, and its roads lead out of it; no house stands in water or on another; there are as many houses as the people need in every year (within a twentieth, except while a loss is being made good); a disaster takes the share of houses its event says, and before the founding there is nothing.
