# A whole planet

_Status: approved by the owner, 2026-12-29. Its first step, 1.6, is out. Of 2.0 the sphere, the land on it and its history are built; the app cannot show them yet._

The first version thinned the planet out to stay within 1.5 GB of memory. The owner then set the direction: the best first, whatever the wait and the hardware, and a lighter version for phones and slower computers afterwards. Today's worlds may change where that helps.

The numbers and pictures come from a throwaway prototype: the generator of version 1.5.0 with 44 files changed in 137 places, a new sphere, a new stage before history, and today's drawing code. It ran for real, in Node and in a worker of Chromium 161, on the usual computer (i7-12700F, 32 GB). Section 9 says where it cheats.

## 1. In short

**A browser can carry a planet the size of the Earth, as rich as the worlds of today.** Its land is as fine as in a deep world (9 km), its provinces are as small as in a standard world (8,000 km²), and its towns lie as close together. The test planet has 12,173 provinces, 1,500 years of history, 20,915 towns and villages and 275 million people in the end. The map is there after 4 minutes, everything else after 5. It needs 2.2 GB of memory for a moment and 1.2 GB afterwards.

Four changes make it possible:

- **The log is kept as plain numbers.** Today every event is an object, and a finished world is copied to the page. Even a planet with wide provinces needed 1.8 GB that way, and held 1.3 GB afterwards. As numbers it needs 1.5 and holds 0.7, and history stays the same to the last entry.
- **History stops going through everything.** Five loops look at every province for each realm, or list all capitals for each province. With lists that are kept until something changes, a dense history takes 42 per cent less time and comes out the same.
- **Towns take poorer sites once the good ones are gone.** Today a rich province stops growing towns when its good sites are taken. This one rule gives the picture planet 17,419 towns and villages instead of 7,319.
- **The graphics card draws the globe,** at full screen size.

It asks for a strong computer. A lighter planet for the others follows in release 2.3. It has been measured, too: 4½ minutes and 1.5 GB.

## 2. What it is for

The owner's words (main design, §12): the equivalent of an entire Earth, where peoples live at very different levels of culture, science and organisation at the same moment, some in contact and some isolated for millennia, and where contact between very unequal civilisations drives history.

- Whoever opens a planet finds lands that never heard of each other, and can see why one is ahead: what grew there, who its neighbours were, when people first came.
- Nothing of it is assigned. There is no list of advanced and backward lands and no script of discoveries.
- Today's three sizes stay. Their worlds may change where that makes the whole simpler or better.

Not wanted: real continents or real peoples, a planet that is the same everywhere, a globe that is only decoration, a ranking of peoples. An age says how people live and what they know, never what they are worth.

## 3. What was measured

**The land alone** (Earth's radius, 510 million km², in Node):

| Cells                                          | Number        | Time     | Peak       | Kept       |
| ---------------------------------------------- | ------------- | -------- | ---------- | ---------- |
| 60 km everywhere                               | 163,603       | 2 s      | 121 MB     | 27 MB      |
| 30 km everywhere                               | 654,413       | 17 s     | 309 MB     | 109 MB     |
| 20 km everywhere                               | 1,472,429     | 53 s     | 478 MB     | 245 MB     |
| 20 km on land, 40 near the coast, 80 at sea    | 585,746       | 16 s     | 300 MB     | 97 MB      |
| 15 km on land, 35 near the coast, 80 at sea    | 971,571       | 32 s     | 372 MB     | 161 MB     |
| 12 km on land, 30 near the coast, 80 at sea    | 1,505,122     | 41 s     | 501 MB     | 250 MB     |
| **9 km on land, 25 near the coast, 80 at sea** | **2,597,200** | **77 s** | **768 MB** | **432 MB** |

9 km everywhere would be 7.3 million cells, most of them open sea where nothing happens.

**1,500 years of history** (in Node, today's rules, every land starting at once):

| Provinces | Each, km² | Time in all | Peak     | Events      |
| --------- | --------- | ----------- | -------- | ----------- |
| 2,721     | 45,000    | 93 s        | 598 MB   | 182,797     |
| 5,239     | 20,000    | 149 s       | 711 MB   | not counted |
| 12,080    | 8,000     | 227 s       | 1,054 MB | 278,982     |

**The whole way in a real browser**, from the seed to the open map, with the log as numbers. All three planets come from the same seed.

|                               | Lighter            | Dense              | **Best**               |
| ----------------------------- | ------------------ | ------------------ | ---------------------- |
| Cells                         | 995,380 (15 km)    | 995,380 (15 km)    | **2,597,200 (9 km)**   |
| Provinces                     | 5,933 (20,000 km²) | 12,912 (8,000 km²) | **12,173 (8,000 km²)** |
| Events                        | 351,825            | 373,361            | **367,386**            |
| Towns and villages            | 11,858             | 10,637             | **20,915**             |
| Realms at the end             | 568                | 670                | **826**                |
| Planet and history made after | 3 min 39 s         | 3 min 57 s         | **3 min 54 s**         |
| Everything ready after        | 4 min 28 s         | 7 min 21 s         | **4 min 46 s**         |
| Peak memory                   | 1,546 MB           | 1,547 MB           | **2,173 MB**           |
| Memory afterwards             | 729 MB             | 783 MB             | **1,249 MB**           |
| Kept in the browser           | 136 MB             | 139 MB             | **314 MB**             |

Only the best planet has the closer towns and the mended loops. The times of the lighter one are from a run with the log as objects, alone on the computer; the others ran at low priority. In the dense run the pages took 169 s, because the prototype's stand-in list turned every entry back into an object again and again. In the best run the log was read once for the pages.

The memory of the best planet afterwards was read half a minute later, in a second run (peak 2,122 MB), because a stopped worker gives its memory back slowly. That second run took 5 min 48 s, with another planet being made beside it.

**How full a planet gets is luck.** An earlier planet with the same 12,912 provinces ended with 1,173 realms and 635,878 events, and took 13 minutes before the loops were mended. So a full planet may take about twice as long as the one in the table.

**How the log is kept**, on the lighter planet:

|                                                   | Peak         | At rest    |
| ------------------------------------------------- | ------------ | ---------- |
| As objects, copied to the page in pieces          | 1,841 MB     | 1,331 MB   |
| As objects, turned into numbers when history ends | 1,567 MB     | 1,027 MB   |
| The same, and a second worker draws               | 1,788 MB     | 977 MB     |
| **As numbers from the first line on**             | **1,546 MB** | **729 MB** |

Today's way was measured on a planet with half the cells and 257,302 events. There the hand-over alone peaks at 1,978 MB. The test page draws no tiles: for a deep world the real app needs about 70 MB more at the peak.

**The mended loops.** Over 700 years on 12,900 provinces, history took 88 s instead of 153, with the same 234,653 events. On a smaller planet every one of 130,654 events was compared: identical. Today's deep world with 3,000 years also stays the same to the last entry, and is made in 22.0 s instead of 23.6. The gain grows with the size of the world.

**Closer towns.** On the picture planet 1,342 provinces wanted another town, and 1,136 of them had no site left that the rule accepts. With poorer sites allowed, a million km² of settled land has 332 towns and villages instead of 135. Six standard worlds have 257 to 665, a deep one 336. It costs 5 per cent more events and a file 4 per cent larger.

**The log as numbers changes nothing in history.** The same planet was simulated both ways: 132,793 events, 92,443 characters, all identical. It is possible because the simulation writes its log in one place (`history/log.ts`) and never changes an entry afterwards. 251,730 events take 37 MB as numbers and are read back in 0.1 s.

**It helps today's largest world too.** In the same test, a deep world with 3,000 years peaks at 753 MB instead of 1,006 and holds 509 instead of 605. With 1,500 years it peaks at 654 instead of 842. There a second worker draws, once the first is gone.

**Turning the globe.** The graphics card (GeForce RTX 3060) draws it in 1 ms at 2,560 by 1,440 pixels and in 3.4 ms at 3,840 by 2,160, with nine samples for each pixel and another year in every frame. A plain canvas needs 10 ms for a globe 1,000 pixels wide and 18 ms for 1,600.

**Coming close.** A land of 6,000 by 4,500 km took 12 to 17 s to open, on the best planet 29 s. Most of that went into the borders of the whole planet. A deep world, with all its maps, pages and stories, takes 5 s, so a land that works out only itself will take less.

**A slower computer.** The one version 1.3.0 was measured on is 7 to 9 times slower. Even the lighter planet would take more than half an hour there.

## 4. Approaches

**How to afford it**

1. _One fine mesh everywhere._ Simple, but three times the cells, for empty sea.
2. _A coarse planet, and each land made as a world of its own when it is opened._ Cheapest. But a land's history could not know the others, and the meeting of lands is the point. The coarse and the fine land would also contradict each other.
3. **Chosen: one planet, fine on land and coarse at sea, one history on provinces as small as in a standard world, and full drawing only for the land that is open.** With provinces of 20,000 km² it was the first version of this design. That one lives on as the lighter planet.

**How to show it**

1. _Only a globe._ All drawing code (tiles, coasts, borders, names, signs: about 10,000 lines) would have to work on a sphere.
2. _Only a flat map of the world._ It tears the sea apart and blows up the poles, and it is not how one pictures a planet.
3. **Chosen: a globe from afar, and up close today's flat map of one land.** An atlas with a globe on its cover. It was tried: version 1.5.0 opened a land of the prototype's planet, with its legend, timeline, both looks and compass rose, and then the plan of one of its towns. Only one number had to change, the mean size of a cell.

**What comes first**

1. _Different ages first, on today's flat worlds._ Tried on eleven of them. In seven, no land ever got to iron and writing: too few people to find everything by themselves. So the ages need the planet.
2. _Everything at once._ A week without anything to look at.
3. **Chosen: first the planet with today's history, then the ages, then the meetings.**

## 5. The calls

### 5.1 The sphere

- The mesh becomes flat _or_ round. Round means cells on a sphere of 6,371 km: slightly shaken points of a spiral, joined by the triangulation code already in the repository, without an edge.
- A first pass covers the planet at 60 km and decides plates, continents and coasts. It is always the same, whatever comes after, because the shape of the plates depends on the cells they grow over (seen in the prototype). The second pass lays 9 km cells on land, 25 km near coasts and 80 km at sea.
- No code outside `geometry/` subtracts x and y any more. It asks: how far, in which direction, how far north, what is nearest, what does the noise say here, is this the open sea. While the code is turned over to these questions, flat worlds must come out the same to the last bit. That is a test, not a promise: the digests show that nothing broke. Afterwards they may change.
- Appendix A lists every place that has to change.

### 5.2 The land

- **Some continents touch, others lie alone.** Each continent after the first borders an earlier one with a chance of 0.4. That gives one or two great lands, as on Earth, and far worlds beside them.
- **Shallow shelves and island chains**, which today's sea floor does not have. In the ice age the shelves are dry and people walk over them. Island chains are the stepping stones across the sea.
- Three belts of wind in each half of the planet, seasons turned round south of the equator, ice at both poles. Rain follows the wind from cell to cell, because on a sphere the cells cannot be sorted along the wind.

**As built** (all numbers: [CALIBRATION.md](../CALIBRATION.md#the-land-of-a-planet-for-200)):

- 25 to 35 per cent of a planet is land, in 3 to 7 continents. Their coasts bend much wider than those of a map: at full size whole lands looked cut with a ruler. Shelves are at most 200 m deep. 4 to 8 chains of islands lie along the way their plate moves, a volcano on the youngest island of each.
- The bands of wind follow the sun through half a year. Without that, dry stripes ran straight round the planet.
- Rivers fill hollows with silt, so that the rainy lowlands are not one great lake district. Northern forest covers 5 to 14 per cent of the land.
- Good land feeds as many people as on a map, thinner land only a part of that, down to a quarter. Planet `d` has food for 1,107 million.
- Oceans are parted in their straits, where the way between two wide seas is narrower than the smaller of them.
- Rain follows the wind until the air is settled, once for each of four seasons. The slopes it climbs are smoothed, so that wide and narrow cells give the same climate.
- Planet `d` has 2.3 million cells and 12,525 provinces. Its land takes 68 seconds, with 1,500 years of history it is 2 minutes and 48 seconds, and 1.6 GB of memory at the most.

### 5.3 The long dawn

A new stage between provinces and peoples. It starts 50,000 years ago with one small people in a warm land and goes on in steps of a century. It takes 2 seconds. Nothing in it says which land will be ahead.

- **People walk on**, over land and dry shelves, and now and then drift over the sea.
- **Ten plants and seven beasts** can be tamed. Each likes a climate and grows wild in some regions only. Where people came late and fast, the great beasts die out before anyone tames them.
- **Farming begins** by chance where several plants grow and people are many. It spreads to lands with a like climate and stops where the plants no longer grow. Grassland goes to herders.
- **Sixteen arts**, from pottery to printing, are found by chance: the more people are in touch, the sooner. Metal needs ore, ships need a coast, writing needs crowds. Neighbours teach each other.
- **Year 0 is the century in which the first land has both iron and writing.** All others are wherever they are by then.

The dawn is why planets differ. Eight dawns on the same planet gave eight different worlds. On twelve planets, the share of land without anyone went from 3 to 46 per cent, that of herders from 1 to 37.

In 2 of 21 dawns no land ever got to year 0. Then the dawn is drawn again.

Today's flat worlds keep their calendar of inventions. A known world learned from elsewhere, and the calendar stands for that.

### 5.4 From year 0 on

Today's yearly history takes over, with four changes:

- **Towns as close as today.** Where people are many and the good sites are taken, poorer ones are settled, too. This holds for every size.
- **It starts in lands full of people.** A founding people already lives in many provinces. (Tried: 74 peoples, founded in 3 to 5 s.)
- **Foragers are a people too**, with a name, a language and a land, but no town and no realm. They cost next to nothing: one number a year for each province. Settlers push them out, mix with them, or teach them.
- **Knowledge belongs to those in touch.** Today an invention has its year in the calendar and appears once in the whole world. On a planet it appears once among all who are in touch, the sooner the more they are, and travels as it does today: by borders, trade, overlords, schools and conquest. Nine arts of the dawn join the list. It then fills 30 of the 32 places a realm's record has.

What a land can feed, how large a realm can grow, what is built and what towns look like follow from what its people know.

### 5.5 When lands meet

- All who can reach one another are one _circle_. The picture planet has 14 circles in year 0.
- **One question, asked everywhere: have these two met?** Trade, settlers, marriages, inheritance, wars, schools, faiths, plagues and treasures all ask it. The prototype showed why. Royal marriages did not ask, and in the year 432 a ruler inherited a realm on a continent nobody had ever sailed to. With the question asked everywhere, none of 258,251 events crossed between lands that had not met.
- Two circles become one when a ship reaches the other shore. The record says who, where and when.
- **A meeting starts thin.** In the prototype the first royal marriages crossed the ocean in the very year of the meeting, and 1,394 marriages followed in 300 years. So a contact has a strength that grows with every voyage: first goods and sickness, then trading places, later settlers and soldiers, marriages last.
- **What comes next is not a script.** Five things are let loose, in both directions: sicknesses the other side has never known, crops and beasts, knowledge, trade, and settlers and soldiers. Who gains depends on how many people and herds each side had, what each knows, and how far apart they are. A land may fall, close its harbours, or learn everything in a century.
- The tone stays sober: numbers and what followed, nothing graphic.

In the picture planet the two great lands meet in 1200: 213 million people on one side, 21 million on the other. In that year none of the 36 realms on the smaller land knows the heavy plough, the watermill or the printed book. In 1500, 48 of its 49 realms know the plough, and 30 have mills and print.

**As built in 2.0** (all numbers: [CALIBRATION.md](../CALIBRATION.md#the-history-of-a-planet-for-200)):

- Lands joined by a border or by at most 400 km of sea are one circle. Empty lands belong to no one, so nobody is met there: they join the circle of whoever settles them.
- Ships follow the coast, up to 3,000 km, to where the open sea is narrowest. How much of it they cross depends on how much their people is at home at sea: 500 to 2,000 km without a compass, 6,500 at most with the best ships.
- After a meeting goods and sicknesses pass at once, knowledge after 20 years, settlers after 40, faiths and wars after 60, marriages after 100.
- On four planets lands met one to four times, the first of them in the years 99, 742, 1342 and 1361.

### 5.6 The present

**One calendar and one present for the whole planet.** The present is 1,500 years after year 0, everywhere at once. What differs is a land's _age_, read off how its people live and what they know:

nobody, foragers, herders, farming villages, cities, realms and empires, ocean ships

It is never stored, and nobody decides it. A map view shows it, in one ordered row of colours (checked for colour-blind readers), and the page of a land or a people says it in a sentence.

### 5.7 Showing it

- **From afar, the globe.** Drag it, or turn it with the arrow keys. It shows the same views as the map (realms, faiths, peoples, wealth, population, trade, land, and the new one, ages), in the painted and in the classic look, with the legend and the timeline of today.
- It is drawn from six square pictures that hold, for each spot, whose province it is, what the ground is and how the light falls. A new year or another view only changes a table of colours. So the globe turns while the years go by. The graphics card does it. Each pixel works out how far the next coast and the next border are, so that both stay smooth on the largest screen. Where there is none, a plain canvas draws a smaller globe.
- **Up close, a sheet.** When the reader zooms past what the globe can show, the land under the eye opens as a flat map of 6,000 by 6,000 km. Every place keeps its distance and direction from the middle of the sheet. At 3,000 km from the middle shapes are stretched by 3.8 per cent, which nobody sees.
- From there on it is today's map. Tiles, coasts, borders, names, signs and town plans stay as they are. At the rim of a sheet the next one follows, and zooming out leads back to the globe.
- **Coming close does not wait.** While the reader turns the globe, the land under the eye and the next one are drawn ahead. A drawn land takes about 0.3 GB, so two are kept.
- The legend, the timeline's marks and the lists show only the land in sight. (In the trial the legend listed every realm of the planet.)
- "Show on the map" turns the globe to the place and opens its sheet. Search and pages work for the whole planet.
- The making of a planet is shown on the globe and gets a new chapter: people spreading over an empty Earth.

### 5.8 A further size

- **Planet stands beside tiny, standard and deep.** A link goes on working, since it holds the seed, but the world it gives may be a new one. Worlds kept by versions before 1.6 are not opened any more. The app offers to make them again from their seed.
- Asked for: the share of land, rain, and years (up to 2,000 at first, up to 3,000 once that has been measured). Not asked: latitude, since a planet has all of them, and the number of founding peoples.
- A link says `size=planet` and holds the seed, as today.
- The save format starts anew in 1.6, with the log as numbers. Seven older formats go, and with them the code that fills in what they lacked. 2.0 adds the round mesh and the dawn.
- A kept planet takes 314 MB as the prototype packs it; a deep world takes 33. About half of that are corners, neighbours, areas and latitudes of the cells, which can be worked out again on opening. Of planets nobody saved, the last two are kept instead of the last five.
- A planet is made for strong computers. The choice says how long it takes and how much memory it needs. Until the lighter planet is there, a link to a planet opened on a phone says that it needs a computer.
- Tests use a planet a tenth as wide with 40 km cells: 3,700 cells, made in under a second. A full planet is made by hand before each release, not on the build server.

### 5.9 Names

- **A continent has one short word of two or three syllables**, without a title. It may not look or sound like the name of any realm, people, capital or language of the planet. It is drawn again until it does not.
- Those who first mapped the whole land give the name, in their own language. Until then its dwellers know only their own country, and the globe shows no name. A land nobody has found stays without one. What its dwellers call it stands on its page.
- The names keep the wide, pale capitals that continents have on the map today.
- The one ocean is divided where the continents pinch it, into three to six, each named by the first to cross it.
- Place names may repeat far apart, as today. 49,499 names on one planet were no trouble.

## 6. Releases

Each makes sense alone.

**1.6 Lighter worlds.**
The log is written as plain numbers from its first line on, the characters when history ends, in memory and in the file. The five loops are mended. The older save formats go. The reader hardly notices: the largest worlds need a quarter less memory and are made a little sooner. A planet cannot do without it.
Done when: every world of today comes out unchanged (the proof that the new log is right), and a deep world with 3,000 years stays below 800 MB in the test above.

**2.0 The planet.**
At its best from the start: the round mesh and the land on it at 9 km, provinces as small as in a standard world, towns as close together. The fourth size. The globe, drawn by the graphics card, and every land as a sheet. Today's history on all continents, each with its founding peoples in year 0. The question "have these two met?" everywhere, with circles drawn from who can reach whom with the ships of the time. An invention still has its year in the calendar and appears once on the whole planet, so a far continent already lags behind until somebody reaches it. Names of continents and oceans.
Done when: the flat sizes keep every rule of the generator, a tiny planet passes every check of the generator, one browser test makes a tiny planet, turns it, opens a land and comes back, and the test planet stays under 6 minutes and 3 GB on this computer.

**2.1 Lands in different ages.**
The long dawn, foragers, knowledge by contact, the view of ages, the present in many ages.
Done when: 24 planets are compared (section 7).

**2.2 When lands meet.**
The first crossings and what they let loose, their stories, the page of a land, a chronicle for each land.

**2.3 A lighter planet.**
For slower computers: land at 15 km and provinces of 20,000 km², with the closer towns, and the globe on a plain canvas where there is no graphics card. For phones: opening a planet that another computer has made, from its file.
Done when: it stays under 5 minutes and 1.5 GB on this computer, and a phone can open and turn a planet.

## 7. What could go wrong

- **Memory.** The limit of 1.5 GB stays for all other sizes. For a planet it becomes 3 GB. The choice says so before it starts, and a world that cannot be made says why, as today.
- **A planet much fuller than the test planet.** It may take twice as long. History shows its years while they pass, so the reader sees how far it is.
- **All planets alike in another way.** After 2.1, 24 planets are compared, as standard worlds are today: the share of land in each age, the number of circles, the year of the first meeting. To reach: no two of the 24 alike in all three, at least a third with a meeting after year 0, at least a third where some lands still do not know each other in the present. The prototype has 5 and 8 of 12.
- **Too many people.** Some planets reach 1,000 million in the present. The Earth had about 500. To be tuned.
- **Two sets of rules for knowledge**, one for flat worlds and one for planets. Both answer through the same function, so the rest of history does not know which one it is in.

## 8. Left to the builder

The exact shape of the sheets and where one gives way to the next; how zooming passes from the globe to a sheet; how a link holds a spot on the planet; how much land a planet has when nobody chooses; the globe in the classic look; how many names it bears; how oceans are divided; the rates of the dawn; the texts.

## 9. Where the prototype cheats

- The dawn lowers the sea by 700 m, because the sea floor has no shelves yet, and lets rafts drift up to 3,200 km. Real shelves and islands replace both.
- The dawn runs on to the present and tells the yearly history what each land can know and feed. In the real thing the yearly history takes over in year 0.
- It uses the browser's own sine and cosine, which may differ between browsers. The core must not.
- Too many lakes in rainy lowlands, hardly any northern forest (1 per cent of the land).
- The log as numbers pretends to be a list of objects. For the pages it is turned back into objects once, for that while. Read directly it is quick: all events in 0.1 s.
- The picture planet has 15 km cells in three lands only, 60 km elsewhere, and provinces of 20,000 km². The measured one has 9 km on all land and provinces of 8,000 km².

## Appendix A. Every place that assumes a flat rectangle

Line numbers are those of version 1.5.0. Hydrology, biomes, land use and the town plans (but for one line) are not in the list: they need no change.

**Width and height of the map.** `climate/latitude.ts:9`, `climate/precipitation.ts:190`, `geometry/flat-mesh.ts`, `geometry/spatial-index.ts`, `history/economy.ts:121`, `history/trade-graph.ts:215-216`, `lines/spots.ts:72,92`, `terrain/elevation.ts:212`, `terrain/known-world.ts:68,79,80`, `terrain/plates.ts:72,82,83`, `world/digest.ts:8-9`, `world/settings.ts:215-216`, the settings `latitudeCenter` and `latitudeSpan`.

**The edge of the map is open sea.** `terrain/erosion.ts` (where rivers leave), `terrain/coastline.ts` (`fillSmallSeas`), `terrain/elevation.ts` (`EDGE_FORCE_M`), `terrain/known-world.ts` (the frame of ocean, and `landFraction` as a share of it), `world/regions.ts` (`findWaterBodies`: the ocean is what touches the edge), the checks `edge-not-water` and `land-fraction`.

**Noise read at x and y.** `terrain/plates.ts`, `terrain/known-world.ts`, `terrain/elevation.ts` (nine fields), `terrain/relief.ts` (two), `climate/precipitation.ts` (two).

**Directions in the plane.** `terrain/boundary-stress.ts`, `terrain/volcanoes.ts:50-52,70-71`, `climate/precipitation.ts` (winds, and the order of cells along them), `text/plan.ts:225-226` and `plan/record.ts:115-116` (compass directions).

**Straight distances and positions.**

- Provinces and peoples: `provinces/provinces.ts:88-94`, `peoples/peoples.ts:118-120,334`.
- History: `characters.ts:1470`, `crafts.ts:112-117`, `culture.ts:346`, `demography.ts:146-148,323-325,395`, `disasters.ts:89-95`, `features.ts:247,293,308-309,336`, `invariants.ts:282-284`, `landmarks.ts:1316-1317`, `leagues.ts`, `marriage.ts:105-107`, `markets.ts:93-95`, `places.ts:329-335`, `religion.ts:372-374`, `roads.ts:43-45,276-278`, `settlements.ts:373`, `soldiers.ts:82-87`, `sources.ts:46-48`, `towns.ts:159-161`, `trade-graph.ts:156-157,183,205-262`, `war.ts:221-225`.
- Names, stories, lines: `language/names.ts:189`, `stories/chronicle.ts:160-166`, `stories/detectors/works.ts:116-118`, `records/records.ts:98-100`, `lines/coast.ts:60-140`, `lines/spots.ts:39,98,112-113,144,149`, `lines/waters.ts:152-169`.

**The explorer.** `map/camera.ts`, `map/tiles.ts`, `map/atlas/climate.ts:67-76`, `map/atlas/glyphs.ts:142-182,238`, `map/atlas/relief.ts:28-37`, `map/highlight/geometry.ts:207`, `map/labels/` (`at.ts:34`, `candidates.ts:218-219,345,480-481,539-549`, `sites.ts:118-364`, `draw-labels.ts`), `map/overlay/` (`borders.ts:82-124,286`, `overlay-scene.ts:98`, `render-overlay.ts:388`, `ways.ts:54-55,109-117,211-212`), `saves/details.ts:54`, `ui/first-map/map-pictures.ts:100`, `ui/map-info.ts:120,170`, `ui/MapScreen.tsx:184,248,295,592`, `ui/pages/place-of.ts:33-43`, `ui/show/ground.ts`, `ui/show/rise.ts`, `worker/show-parts.ts:101-102,120,143`. Because every land opens as a flat sheet, these stay as they are, except those that work out the mean size of a cell from the size of the map (`climate.ts`, `relief.ts`, `borders.ts`, `ways.ts`).

**Tables with a line for each size.** `SIZE_TABLE` and `HISTORY_TABLE` (`world/settings.ts`), `PROVINCE_TARGET_KM2` and `MAX_SEA_LINK_KM` (`provinces/`), the rounds of erosion, the distance between markets (`history/markets.ts:30`), people for each settlement, `SPLIT_KM`, and the smoothing passes of rain and height, which count cells and so depend on their size.

**The calendar of inventions (`eraYear`).** `innovations.ts`, `crafts.ts:258`, `invariants.ts:481`, `landmarks.ts:871,1007,1070`, `religion.ts:390,453,881,919`, `sources.ts`. Each has to ask the land, not the calendar.

**Fixed limits.** At most 16 founding peoples (a planet has 40 to 75), at most 8 continents (a bit mask in `bestLayout`), 32 inventions.
