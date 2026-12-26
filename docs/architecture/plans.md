# Plans of settlements

How a settlement seen from above is drawn from its history. The design and the choices behind it are in [Settlements up close](../design/2026-12-23-palimpsest-settlements.md).

A plan is no part of the world: it is made from a world and a settlement's number when somebody opens it. `createPlan(world, settlement, waters)` gives one `Plan` for all years: every house, wall and quarter has the years it stood and the event it came or went with, and whoever draws it filters by the year. The same world gives the same plan in every browser: a plan has random streams of its own (`<seed>/plan/<settlement>`), and the code in `packages/core/src/plan` keeps to the same rules for its sums as the rest of the core.

## From the world to a plan

| Step | File         | What it does                                                                                                                                                                                                                                                   |
| ---- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `record.ts`  | Gathers what the history says of the place: its people in every year, its quarters, markets, walls, losses, landmarks, crafts, faiths and epidemics as `Act`s in order, and the neighbours its roads lead to, with years                                       |
| 2    | `habits.ts`  | How a people builds: some thirty numbers (block and plot sizes, how straight streets are, open places, yards, roofs, fields), inherited from the parent people with changes, and bent by what it lives by (`BENT`). Each settlement leans a little its own way |
| 3    | `ground.ts`  | The land in metres, where the map has it: slopes from the terrain around, the shores and rivers of the map (below), brooks where it has none, heights, and a good spot to begin                                                                                |
| 4    | `roads.ts`   | The roads to the neighbours, each towards the neighbour's place on the map, by the easiest way over that land                                                                                                                                                  |
| 5    | `town.ts`    | Streets and plots, in stages (below)                                                                                                                                                                                                                           |
| 6    | `life.ts`    | Goes through the years once and says when each house was built, and when and why it went                                                                                                                                                                       |
| 7    | `country.ts` | Fields as far out as the most people the place ever had could work them, and trees, with the year the place grew over them                                                                                                                                     |
| 8    | `crops.ts`   | What the land bears besides food, for others to buy, with the years, and which fields bear it                                                                                                                                                                  |
| 9    | `quays.ts`   | The quay and the piers of a harbour                                                                                                                                                                                                                            |
| 10   | `plan.ts`    | Puts it together, and tells how far each street was in use in a year (`streetsIn`) and how far out the land was worked (`farmedIn`)                                                                                                                            |
| 11   | `rounded.ts` | Cuts its numbers to what can be seen (10 cm, a quarter of a metre for the ground), so that a plan takes 40 to 60 KB for a village and some 300 KB for a city of 25,000 once packed                                                                             |

`createDetails(world, settlement, waters)` in `details.ts` gives the plan together with the families and the legends below. That is what the app keeps of a settlement from the day it is first opened, beside its world ([Saved worlds](saved-worlds.md)): a later version draws the plans it finds, and makes only those that nobody has opened.

## The land of the map

A plan shows a piece of the map, enlarged some twenty times or more. `watersOf(geography)` (`lines/waters.ts`) gives the finished shores and rivers, the very lines the map draws, and `placeSpots` (`lines/spots.ts`) the spot of each settlement: by the sea or a lake on the drawn shore, at the mouth of its river where it has one, else on the bank of its river. The map puts the sign there, the plan is laid round it, and `Plan.at` says where on the map its middle lies.

- **The shore** (`shore.ts`). `seaRound` measures at every corner of the plan's grid how far it is to the shore of the map, 900 m at most, and which side is water. Coves and points that a map has no room for are added by noise, some 90 m at most, and a bay or a cape at the place itself. An island up to 13 km across is shown whole (`islandOf`), so that it has the shape and the size it has on the map; any other plan by the water reaches at least 1.5 km from its spot.
- **The rivers** (`rivers.ts`). Every river of the map that crosses the plan is there, with the bends that a map leaves out. One noise bends them all, and the less the nearer to the place, so that they still meet where they meet on the map and the river runs by the town. Each has a width at its beginning (`head`) and one at its end (`width`), from its discharge; `widthAt` is the width in between. A side river ends at the bank of the one it joins, a mouth runs out into the sea, a river that begins on the plan comes from a thinning brook, and a wide one may part round an island.
- **The height of the land** falls towards the water and is even along it. A people that builds on heights gets one, set back from the bank.

## Streets and plots

Everywhere in a town there is a way that streets run there: along the roads, along the slope or the shore, or round the middle, mixed by the habits of the people who live there. Streets grow from the roads along that way or square to it, the cheapest spot first (near the middle, on a road, or near a gate once there are walls), until they meet another street, water or a wall. Plots are laid along both sides wherever they fit.

What a people lives by shows at a glance. Herders pitch rings of tents about a wide green and hardly work a field; hill people build close together on a height, which `groundOf` puts under their places, over small walled fields; the peoples of the forest build long houses far apart and clear little; seafarers string out along the shore. `Manner.way` says it for each quarter, so that `explorer/src/plan/draw/houses.ts` draws a camp with its fold, a tower house, a log house with its store, or a boat in the yard, and `Plan.acre` how much land each of its people needs. Towns look more alike than villages do: a herders' town has houses, with its herds outside.

A plan grows in the order its history went. For every quarter, market, wall or landmark, the town is first grown to the largest size it had until that year; then the event takes its place, and whatever was not yet built on is given up and grown again around it. So a wall goes round the houses that stood then, streets beyond it start at its gates, an old wall leaves a ring street behind, a wall bends round a building or a square that it would cut through, and a quarter has the habits of the people who founded it. A town is grown to the largest size it ever had, whatever it has today.

What a place sells is on its land and in its streets. Vines and olives grow where `suitedLands` gives them warmth and dry summers, from the founding on; tea and dyes while the province is a source of them; cane, mulberries and flax as long as some town of the province boils sugar, weaves silk or weaves cloth. `cropsOf` gives each kind with its years and its share of the land, 14 to 30 % at most, and `cropsIn` picks its fields by an even noise and the slope, so that a vineyard lies on the hillside and a cane field on the level, each in a few stretches. No random number is drawn for it: the rest of the plan stays as it would be without. When a town takes up a craft (`craft-begun`), its workshop takes a place as a landmark does: a hall for cloth or silk near the market, a glasshouse, kilns or a forge at the edge, a paper mill or a sugar house on the bank of the river. It is gone when the craft is. A click on such a field or workshop says what it is (`cropAt` and `placesOn` in `text/plan.ts`).

## The years

`housesFor(people)` gives the houses a number of people live in, 4.6 to 8 to a house, the more the larger the place. In every year the cheapest free plots are built on until there are enough, or the dearest are left. A loss takes the houses in its way: a fire spreads from one house before the wind, a flood takes those nearest the water, a sack burns several parts, an earthquake strikes here and there. Within some ten years the lost houses are built again, as far as there are people for them.

## Families

`familiesOf(world, plan, streams)` in `plan/families.ts` gives the few families a place remembers: one or two founders, one that came with each quarter of newcomers, and those who held the mill or the gate or built the temple. Each lives in a house of the plan and shares its fate: it burns out when the house does, dies in an epidemic, or leaves when the plot stays empty. What it is known for is a list of deeds, each with its year and, where there is one, the event it belongs to.

## Legends

A legend is a fact first and words later.

`legendsOf(world, plan, families, streams)` in `plan/legends.ts` picks the events of a place that people would still tell of, at least 50 years old, and says for each what its tellers made of it: a list of `Change`s. The first is what the story turns on (a fall by hunger became the work of a traitor, a flood became a debt, the name of the place got a story). Others may follow: months became years, the deed went to a better known ruler, two disasters became one night. A raid turns on a trick, a warning or somebody who had counted the cows aloud; an eruption mostly on what the mountain was owed. Then who tells it, whom it is about, and a number that chooses among the ways to word it. That is all that is ever kept of a legend.

`tellLegends(world, plan, families, legends)` in `text/legends.ts` puts them into words with the lines of `text/tales.ts`, and says next to each what the record has and what was changed. A legend is an opening, a turn and often an ending, each a line with gaps:

- A gap in braces is filled from the place: its gates, waters, neighbours, trades and families, the building that stands nearest, the quarter that was hit worst, what its name means. A line that needs something the place has not got is never told there (`{?walls}`, `{?river}`).
- The turn hands a thing on to the ending: the lamp, the bell, the bad wine. It is somebody's ("Slec's lamp") only when the turn itself names them. A custom, a saying, a street name or a keepsake grows out of that thing, so an ending never belongs to another story.
- An opening is often about what the place still talked of then: the last fire, the new wall, the coins with the wrong face on them.
- Lines are dealt out in turn: two places with the same turn get another opening, and those with the same two another ending, for as many places as there are ways to combine them. No place uses a line twice. The places of one province come one after the other in this order, so that somebody who opens neighbours does not read the same line twice.

A new line needs no code. A new gap does: `SLOTS` or `CONDITIONS` in `text/legends.ts`, and the case that fills it.

## On the screen

`packages/explorer/src/plan` shows a plan and `src/ui/plan` puts it over the map.

- **The plan worker** (`plan.worker.ts`, `plan-client.ts`) starts with the first page or plan of a settlement and ends with the map. It holds a copy of the world and of the map's shores and rivers, which take a tenth of a second or two to make anew and a few milliseconds to copy. It makes a settlement's details or reads the kept ones (`saves/details.ts`), and draws the pictures the page asks for (`draw/draw-plan.ts`). It holds the last six settlements it was asked for (`LastUsed`). It stores new details once the world itself is in the store. A browser without `OffscreenCanvas` draws on the page.
- **The stage** (`stage.ts`) is the canvas. It asks for one picture at a time, of what the camera shows and a margin of 80 px. Until that arrives it moves and scales the last one along with the camera, over a coarse picture of the whole plan, so a drag and the timeline stay smooth however long a city takes to draw.
- **The camera** (`camera.ts`) is the map's, in metres. The least zoom shows the whole sheet, and a plan opens on all that is built in the year shown.
- **The way there** (`use-plan.ts`): the map calls `onZoomPast` when it is asked to zoom in where it cannot, and the nearest settlement within reach opens. The wheel and two fingers must begin anew at the end of the zoom, or go on for long, so nobody falls in by accident (`PastTheEnd` in `map/gestures.ts`). The map first flies to its closest zoom if it is not there. Then the plan grows out of the very spot its middle has on the map (`spotOf`), from its true size of 12 px a km, while the map under it is enlarged by the same factor. Shores and rivers of both lie on each other, so the map stays until the plan covers it, and fades only then (`MapMoved.covered`). The names go at once. Under an open plan the map draws nothing and keeps its camera, so leaving ends at the same spot.
- **Names and clicks.** The core lists all that a plan can be asked about (`placesOn` in `text/plan.ts`): each place has a name, the years it was there, the events that made it, a sentence where the events do not say enough, and a rank. `ui/plan/PlanNames.tsx` lays the names out as buttons, by rank and without overlap, each rank from its own scale on, and moves them with the camera. The pointer goes through them, so that a plan can be dragged by its names; `plan/pick.ts` finds what a click means, the nearest thing with a spot first, then a wall or a road, then the plot under it (`plotAt`), then the market or the quarter. The card tells it.

## What tests promise

`packages/core/test/plan/plan.test.ts`: a plan is the same whenever it is drawn; its shore lies where the map's does, its rivers end in the sea or in one another, and its roads lead out of it; a small island is there whole and at its true size; no house stands in water or on another; walls go round buildings; there are as many houses as the people need in every year (within a twentieth, except while a loss is being made good); a disaster takes the share of houses its event says, and before the founding there is nothing.

`packages/core/test/plan/legends.test.ts`: a family did what it is known for while it lived there; a legend bends a real event that is at least 50 years old and shows what it made of it; no two places of a world tell the same story, and no two share more than half of their lines; every gap in the lines is one that can be filled; and all that a plan can be asked about has a name and a reason.
