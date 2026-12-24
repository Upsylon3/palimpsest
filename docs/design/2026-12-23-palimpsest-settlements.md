# Palimpsest: settlements up close

The owner approved this design on 2026-12-23. It fills in §5.6, §7.3 and the town plans of §7.5 of the main design (`2026-12-05-palimpsest-design.md`) and is released as v0.5.0 (milestone 5).

## 1. Intent

Every settlement of a world can be opened. Its page and its plan show how it became what it is: where the first farms stood, why there is a quarter across the river, which fire the straight streets come from. Its legends tell the same past, bent by time.

What matters most: **two towns never look like copies of each other.**

## 2. Goals, non-goals, anti-goals

### Goals

- **A plan for every settlement**, from a hamlet to a capital, in the atlas's ink.
- **Every feature has a reason** in the record, and a click tells it.
- **The plan follows the timeline**, from open land to the present, or to ruins.
- **Legends** made from real events, next to what really happened.

### Non-goals

- The country between settlements is not drawn at this scale.
- No interiors, no people in the streets, nothing in three dimensions.
- No change to how wars, realms or faiths behave.

### Anti-goals (failure even if everything works)

- **Copies.** Two plans that could be swapped without anyone noticing.
- **Decoration.** A wall, a gate or a burnt street that nothing in the record explains.
- **A form filled in.** Legends that are one tale with other names.
- **A slower map.** Plans cost nothing until one is opened.

## 3. What the trials showed

Measured with throwaway scripts on the six standard worlds of the roadmap.

- **Today's events are too few.** Counting only which kinds of events a settlement has seen, the three commonest histories cover 78 to 89 % of all settlements. With the events of §4.1 they cover 14 to 27 %.
- **They are cheap.** 5,800 to 14,900 more events in a world that has 7,500 to 17,400, made in about 0.1 s. A saved world grows by 0.1 to 0.3 MB, from about 9 MB.
- **The outline is what makes plans look alike**, much more than the streets inside. Towns grown from one centre all came out as much the same star. Towns made of several quarters, each with a place, a year and a reason of its own, did not.
- **The rest comes from the land.** Settlements have few events but rich surroundings: six to eight neighbours within 60 km, a river at half of them, a coast at a quarter.
- **Plans are quick and light:** under 0.1 s each, and 9 to 84 KB kept, from a hamlet to a city of 18,000.

## 4. The choices

### 4.1 Which local events are added

- **Eight kinds, each with a cause and an effect.** _Chosen._

  | Event               | When                                                                                                          | What it changes                                   |
  | ------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
  | A quarter is added  | Newcomers settle, a court moves in, a harbour opens, the town crosses its river, a craft grows with its trade | The plan                                          |
  | A market is granted | By the ruler of the day, to a town on a trade route                                                           | A square, and faster growth                       |
  | Walls are raised    | After a war near by, or with wealth: palisade, then stone, then a wider ring                                  | Sieges and the plan                               |
  | A siege             | A war reaches the town. It holds or falls                                                                     | The walls, and what follows                       |
  | A sack              | After a fall, or in a raid                                                                                    | Houses, landmarks; people leave for towns near by |
  | A great fire        | Crowded and dry towns above all                                                                               | Houses, landmarks                                 |
  | A flood             | On rivers and coasts, several places at once                                                                  | Houses by the water                               |
  | An earthquake       | Near the edges of plates, several places at once                                                              | Houses, walls, landmarks                          |

- Only sieges, fires and sacks. Most towns never saw a war, so most plans would stay bare.
- An event for every growth of a town as well. A fifth more events, and the population already tells it.

Sieges follow the wars and don't decide them. The great walls of a few cities stay landmarks, as today.

Each settlement also gets **ups and downs of its own**. Today all the towns of a province grow and shrink together and the oldest is always the largest; from now on a sack sets a town back for decades, a market helps it, and one town can overtake another. The province's total stays the same.

**A loss falls in its own year.** Populations are recorded every 50 years, and the years between them lie on a straight line. Each event that costs a town people therefore records how many lived there before and after it, or the town would start to shrink years before its sack.

**The great events stay in front.** All of these events stand on the pages of their settlement and province. Only the great ones, where a city or a realm's seat is struck hard or an earthquake reaches a town, are marked as notable and stand among a realm's events, so that fires in small places never push its wars off its page. (Floods of several places at once were to be notable too; at some 500 a world they are not rare enough.)

Worlds kept from earlier versions open as they are. They have none of these events, so their plans are plainer, with no walls or fires that were never recorded.

### 4.2 What a plan is drawn from

- **Events, and the recorded facts around them.** _Chosen._
  - _The ground:_ hills, the river at its true size, the shore, marsh and woods.
  - _Roads_ to the real neighbours, each from the year both ends stood. Trade routes are wider.
  - _Building habits,_ about twenty for each people: long or square blocks, gable or eaves to the street, greens or crossroads, ringed or open. A daughter people inherits its parent's with changes, so a region looks related and two regions do not.
  - _The population,_ year by year, as houses.
  - _Faith, products and trade, inventions, epidemics,_ as temples, craft streets, mills, quays and burial grounds.
- Only events. Honest, but bare.
- A set of templates (ford town, hill town, port). Quick to draw and quick to recognise, which is the fault to avoid.

Gates, roads and quarters take their names from where they lead or why they are there: the Itsvugeab Gate, the Weavers' quarter.

### 4.3 How a plan follows time

- **One plan for all years.** _Chosen._ Every street, house and wall has the years it stood and the reason; the timeline only filters. It is built by going through the town's record once: founding farms, quarters, losses, rebuilding in the manner of that time. Old walls live on as ring streets.
- One plan for each year. Streets would jump as the year changes.
- A simulation of every household. Slow, and no better to look at.

### 4.4 The way in and out

- **One zoom, with a stretch that is flown.** _Chosen._ At the map's closest zoom, zooming in once more on a settlement flies into its plan, which appears at its true place and size. Zooming out from the whole plan flies back to the same spot on the map. A button on the page and one on the plan do the same. A link holds the open plan, so a reload comes back to it.
- One zoom without a jump. The plan needs a scale some 30 times deeper than the map's, and the stretch between would be empty paper.
- A separate window. Zooming in would stop at a dot, and the reader would lose the place.

The map draws a harbour town 5 to 9 km inland, at the centre of its cell. Its symbol moves to the shore, so that map and plan agree.

### 4.5 How plans and legends are kept

- **Kept the first time a settlement is opened**, with its families and legends, in a store of their own beside the worlds. _Chosen._ An update never changes a town you have seen. Fifty opened settlements take about 2 MB. They go when their world is deleted, and a downloaded file takes them along.
- Made again on each visit. Nothing to keep, but every update would move the streets.
- Made with the world. Over a thousand plans, a minute or more to wait, and most never looked at.

Legends are kept as facts (which event, who tells it, what was changed), and the current code words them, as on all pages.

### 4.6 How a legend is made

- **From a real event, by rules.** _Chosen._ Numbers grow, two events become one, the deed goes to a better known ruler, an accident gets a culprit, a defeat becomes a betrayal or never happened, luck becomes the work of a god, a name gets a story. The older the event, the more has changed. The parts come from the place itself: a trade it has, a gate or a well that is on its plan.
- Whole tales with names filled in. They read well the first time only.

From a trial, on a real battle of 921 in the seed `hello` (the siege was added by the trial, since worlds have none yet):

> _They tell:_ Tsazho the Old lay before the walls for seven winters and could not take them. In the eighth a miller, whose daughter was held in the camp, left the water gate unbarred. No one in Itsvugeab grinds corn on that day.
>
> _What happened:_ The town was besieged for five months and fell when its food ran out. Tsazho the Old had come to the throne fifteen years earlier.

Not every place has a legend. The tone stays sober, and no legend blames a people for a sickness.

### 4.7 How the sameness check compares plans

- **As pictures.** _Chosen._ Houses and water on a coarse grid (in the end rings and directions round the middle, where a turn is a shift), compared in every turn and mirrored, with every other plan of similar size. For each plan the closest twin counts. The yardstick is a town and itself 60 years earlier, which score 0.94 to 0.96. In the trial the closest pair among 120 plans of a size scored 0.91, and half the plans had no twin above 0.80 (villages), 0.65 (towns) and 0.75 (cities).
- By a list of features (number of streets, of gates, share of water). Two plans with the same counts can look nothing alike, and the other way round.

The check fails when two plans come as close as 0.93, or when the usual closest twin comes closer than its limit. Limits only tighten. It takes one village, one town and one city from each world, on every pull request in tiny worlds and by hand in standard ones. The sentences of legends join the check that already compares sentences.

## 5. What the reader sees

- **The settlement's page** starts with its plan, small; a click opens it whole. Below come what it makes and trades, its families (the founders, those who came with a quarter, held the mill or built the chapel), its people over time, and its legends, each with what really happened.
- **The plan** fills the map's place, with its name, a scale and a north arrow. The timeline stays under it. Before the founding there is open land and the year to come; after the end, ruins.
- **A click** on a landmark, wall, gate, road or quarter tells when and why, and leads to the event.
- **On a phone** the same, with a pinch and the page's button.

## 6. Constraints

- The core makes plans and legends without a browser, the same on every machine. The explorer draws them in a worker.
- A usual plan opens within 1 s, the largest capital within a few seconds. Dragging the timeline stays smooth.
- Making a world takes at most a tenth longer.
- No new dependencies, and as little text written by hand as possible.

## 7. Order of work

1. **Events:** generator 0.5.0, a migration for the new kinds, the table of 500 worlds measured again.
2. **Plans, then legends and families,** in the core only. Pictures and eight legends go to the owner before anything else is built.
3. **The plan in the app:** in and out, the timeline, clicks, phone.
4. **The page and the sameness check,** then v0.5.0.

## 8. Left to the builder

The rates of the events, the habits and their ranges, how streets grow, the layout of the store, the wording of labels, and the exact limits of the check once the real plans are measured.
