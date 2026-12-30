# Changelog

All notable changes to Palimpsest are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). The generator has its own version
(`GENERATOR_VERSION` in `packages/core`), described in CONTRIBUTING.md.

## [Unreleased]

### Changed

- **Towns lie closer together.** Once the good sites of a land are taken, new villages settle poorer ground too: dry plains, cold shores, rough hills. Before, a land where only one good site lay kept one or two places, however many people lived there. A standard world ends with about 2,000 settlements instead of 1,250, and with as many towns and cities among them as before. Only bare rock, ice and sand stay empty.
- **A plague does not come back to a province it has been in.** Now and then one went round a map for half a century and struck the same people twice.
- **Maps open sooner.** The land of a standard world is drawn in 0.2 s instead of 0.35, that of a deep one in half a second instead of one and a half.
- **The map shows where goods go by ship.** It used to draw a road round a whole bay now and then where they cross it by ship, or when one of the two towns lies by a lake.
- **Every seed makes another world than in 1.6.** Links from before say so when they open. Worlds that 1.6 kept still open as they are, with the towns you opened in them.

## [1.6.0] - 2026-12-29

### Changed

- **Large worlds need much less memory.** Everything that ever happened, and everybody who lived, is kept as plain numbers now, in the browser as in a file. The largest world, 3,000 years on a deep map, takes 0.9 GB at the most while it is made, instead of 1.6, and opens again in 4.5 seconds instead of 5.6. Every world stays as it was, to the last event.
- **Worlds that an earlier version kept have to be made again.** They are written in a form that Palimpsest no longer reads. Open one from the list and press "Make a world from its seed": a world of 1.5.0 comes out the very same, under its name, and the towns you opened in it are as you left them. A world of an older version becomes another one, as its link always did. Files that an earlier version wrote no longer open.

## [1.5.0] - 2026-12-26

Rulers, treasures and faiths. Kings are murdered, fall in battle or sit in a foreign prison until somebody pays for them. Crowns, swords and pearls with names of their own pass from court to court, are buried in haste and turn up again centuries later. Every faith asks something of its people, and quarrels about it. Realms go to war for silver or silk, and towns build arenas, dikes and aqueducts. The same seed makes another world than in 1.4, so an old link opens another land, unless you kept or saved the world: those open exactly as they were, and say nothing of what nobody recorded then.

### Added

- **Reigns end in more ways than one.** Rulers still die of age and illness, but the plague takes some of them too, and others are thrown by a horse, drown at a ford, break through the ice or fall on the hunt. Some are murdered, by a brother who wants the throne or by somebody who was never found. And some, tired, pious or in mourning, lay down the crown, often for a monastery, and never rule or marry again. Each of these is an event with its causes, and the lists of rulers say how a reign ended.
- **Rulers who go to war may not come home.** A ruler at the head of an army can fall in battle, go down with a ship on the way to a war across the sea, or be taken prisoner. A captive's realm is governed by the heir, the consort or another regent, and gets its ruler back for a ransom, for a province, with the peace, by an escape, or not at all. Pages say who was held by whom, and who governed meanwhile.
- **Treasures.** The crown of a new empire, the sword of a ruler who won a war, the staff of a prophet, a great pearl or the finest silk robe of a town now have names and a way through the centuries. They are taken in a sack, come along with a bride, buy a captive ruler free, are given to a house of worship, sold, stolen, buried in haste and dug up again by a plough. The page of a treasure lists everybody who ever had it, the map draws the way it went from court to court, and towns, realms, faiths and rulers say which ones are theirs. Search finds them by name or by a word such as "crown".
- **Faiths ask something of their people.** One forbids wine, another meat or images of gods and rulers. One wants incense at every prayer, another that everybody learns to read or goes to the holy city once in their life. Each people burns its dead, raises mounds over them or leaves them to the birds, as its land has it. The page of a faith says what it asks for. When a faith splits, the quarrel is about one of these things, and the page and the sentences say which. The heads of a great faith now and then hold a council and change one of them; whoever cannot live with that breaks away and keeps to the old way. Herders and hill people take up no faith that forbids meat.
- **What a faith asks shows in the land.** Where wine is forbidden the vineyards are pulled up and no court buys any, and incense goes a long way to a people that burns it at every prayer. Statues fall when a court comes to a faith without images. A people that is to read has more schools and writes more books. A holy city that everybody has to visit grows rich and may become a great market. And every town has a place for its dead: a graveyard, a burning ground by the water, a tower for the birds or a field of mounds.
- **Wars for what others have.** A court that wants silver, silk, wine or horses, and has neither a land that gives them nor a road that brings them, may take them from a neighbour. The war is named after what it is fought for, "the war for the silver of Dweled", and its page and the page of the good say so. Nobody settles such a war with an oath: whoever wins it takes the land.
- **New buildings.** Rulers who won a war, or who love glory, have statues of themselves set up on the squares of their towns, and those come down again when a conqueror takes the town or somebody else the throne. Great cities build arenas. Beside old schools stand observatories, whose people find the compass and the astrolabe sooner. Inns wait along the great roads and stand empty when no merchant comes any more. A town that the sea has flooded builds a dike along its shore and is flooded less from then on. A great city whose wells run dry brings water in on arches from the hills and grows, until an enemy cuts them. And where many goods are carried over low land from one river or sea to the next, a realm may dig a canal, and trade takes the way of the boats. All of them have a page. Statues, arenas, observatories and inns have a sign on the map and canals a blue line, and all but the inns and canals can be found on the plan of their town.
- **Worlds have habits.** How often rulers are murdered, fall in battle, are taken, have accidents or lay down the crown, how often treasures travel with brides, are stolen, sold or given away, how many statues, arenas, observatories, inns, dikes, aqueducts and canals there are, how often faiths hold councils and how often realms go to war for goods, now differs from world to world, by up to three times more or less than usual. In some worlds courts build more than in others, and small towns wall themselves in.
- **Stories of all this.** The tour of a new world and the pages may now tell of a ruler who sat in a foreign prison for years, of seven rulers in a row who came to a bad end, of a sword that nobody saw for five centuries, of a faith that changed its mind, of a town against the sea or of the wars that were fought over silk. The page of the world has three more records: the treasure with the most owners, the longest time in a foreign prison and the good most fought over.

### Changed

- Search puts the thing that bears the very name you typed first.

### Fixed

- While the tour of a new world is open, its card no longer lies over the edge of the legend in a low window.
- The record holders of the first years no longer name a year below 0.
- The page of a ruler who died on the throne says from when to when they ruled, no longer only since when.
- The story of somebody who wrote many books shows the towns where they wrote them, not the whole map.
- Search finds every tomb by the name of its ruler, not only the first of several that share it.
- Legends tell of "an armourer" and "an oil-maker", no longer of "a armourer".

## [1.4.0] - 2026-12-26

The map at a glance. Every view fills its land with colour, painted or classic, so the crowded and the rich provinces stand out at once, and a legend picks out whatever you point at. You can let the years go by, look at the bare land, and do all of it on a phone. Towns are drawn anew and lie on the map's own land, and roads no longer break off at the sea. The same seed makes the same world as in 1.3, so the line under the map goes on saying v1.3.0. Worlds you kept or saved open as they are; only the towns by the water that you had opened are laid out once more.

### Added

- **Painted or classic, in every view.** A switch beside the view draws the map as painted land on blue-grey water or as the classic atlas; the key P does the same. A map opens painted, and the browser remembers which of the two you chose last. Links say which one the map was in, and older links to the painted view still open it.
- **Legends you can use.** Point at an entry and the rest of the map turns pale; click it and only that keeps its colour, also while you move through the years. "Show all" or Escape brings the others back. It works in every view, with the mouse, a finger or the keyboard, and the small arrow beside an entry opens its page. In the trade view you can follow one kind of goods on its own.
- **A legend of realms.** The political view lists its realms by land, each with its vassals.
- **How rich each province is.** The wealth view ranks provinces now, not realms, by what each person has or, with a small switch in its legend, by what they have in all. Wealth is what people have in a year beyond the food they eat: what they use, what they sell at the market they can reach, and what passing trade leaves in their towns. A province's page says where its wealth comes from, and how densely it is peopled.
- **A view of the land.** Key 7 shows forests, steppes, deserts, ice and the other climates in colours of their own, with a legend that says how much of the land each covers. Rivers, lakes and mountains are named first there, and no border or road is in the way.
- **Play the years.** The button beside the timeline, or the space bar on the map, lets the history of the world go by, thirty years in a second, up to the present. Take hold of the timeline to stop it. An open page and the plan of a town follow along. Where your system asks for less motion, the years go in steps.
- **A map to begin with.** Behind the title lies a real land, and you see four years of its history go by, from the first chiefdoms to the realms of the present. Choose a year to stay there, or open that world. The browser's tab has an icon of its own.
- **What the signs on the map mean.** "Map signs", under the legend, lists every small drawing the map shows at this zoom: capitals, towns, herders' camps, holy places, strongholds, bridges, borders, roads and more. Point at one and all of its kind stand out on a pale map; click it and they stay so.

### Changed

- **The whole land in colour.** On the painted map every view now colours all the land it tells about, not only a band along the borders, and plain land means that there is nothing to tell. People and wealth each run through five steps of one colour, from light to dark, so the crowded and the rich lands stand out at once.
- **Colours that can be told apart.** Twelve new colours for realms, faiths and peoples instead of eight, chosen so that people who see little red or green can tell them apart, too. Two that touch never share one, and the entries of a legend look different from one another.
- Realms that serve another wear its colour with fine lines through it. Roads, villages and borders keep a pale edge on dark land, and the colours in a legend are those you see on the map.
- The painted map is no longer a view of its own, so the keys of the views have moved: Faith is 2, Trade is 6, and the new view of the land is 7.
- The panel under the pointer begins with what the view colours the land by: people per km², wealth per person and in all, or the realm, faith or people, with its colour and the province's rank. The title is the province's name. Beside an open page the panel keeps to the essentials.
- What a realm has put by is called its treasury, so that it is not taken for the wealth of its people.
- A legend with many entries opens in full instead of saying how many more there are. The kinds of goods have names, and the legend says whether its steps mean the same in every year.
- The map opens with its land beside the legend, not under it.
- The timeline is longer and drawn like the frame of an old map, dark and light from century to century. It marks all events of an open page, not only 40: where marks would touch, one stands for them with their number, and a click on it lists them.
- A new world takes shape on the land and water that its finished map will have, and the small pictures of kept worlds are painted.
- **Made for a finger, too.** On a phone everything you press is large enough for a finger. A town you tap stays in sight above its page, the legend folds once you choose something in it, and the timeline and its buttons take two rows instead of three. Turned on its side, the phone shows a page beside the map instead of over it.
- Zooming in and out are a small + and − beside the view, and the legend stands higher up. In a narrow window the legend starts folded.
- **Towns lie on the map's own land.** Zoom into a harbour and the coast of the map becomes the coast of the town, at its real size, with the same bays, river mouths and side rivers. Harbour towns with a river stand at its mouth on the map, and rivers that leave a lake begin at its shore. Places by the water that you opened before are laid out once more to fit; those inland stay as you know them.
- **Towns drawn anew.** Woods stand in light and shade, fields lie in strips between hedges, and the water is that of the map, with sand along the shore. Harbours have quays, piers and ships, markets have stalls, and the squares of a city are paved round a fountain. Roofs differ from house to house, walls have towers and gates, and every faith builds temples of its own kind. The closer you come, the more there is to see.
- **Calmer menus and pages.** What you have chosen, the year and your place in a list are marked in red ink, and nothing else is. Text comes in five sizes instead of seventeen, the smallest of them larger than it was, and only names are in italics. The parts of a page all begin with the same heading under a line. The seed, "Copy link" and "Save" are one panel, and the button that plays the years stands out from the ones beside it.

### Fixed

- The map stays where it is when you open a page by clicking on it, unless the page would hide the place, and it comes back when the page closes. It used to creep a little to the side each time.
- **Small islands keep their shape.** The plan of a village on an island shows the whole island as it is on the map. It used to be another one, a few hundred metres across.
- **Roads no longer stop at the sea.** They go round bays and lakes, in curves, and take a ship over a deep bay where that is much shorter; the crossing is dotted. They used to run straight on and break off wherever there was water.
- **Roads and rivers in towns.** Two roads that ran side by side are one now, bridges go straight over their river, and rivers part and join without corners. Every harbour has a place to land, and no field lies on another or under a wall. A place inland that you opened before keeps its streets and is only drawn anew.
- The small plan on a town's page fills its frame on a phone.
- A sea is named once on a small screen, where it lies widest, and not two or three times.
- The dots of a busy sea route no longer run together into a solid line.
- The headings on the pages of the world, of realms and of trade routes look like headings again.
- The search lists a place once, also when both its name and a former one match.
- The names of goods in the legend of the trade view are no longer cut off.
- The small plan on a town's page says that it is being drawn instead of staying blank.

## [1.3.0] - 2026-12-25

Trade of many goods. Silk, spices, salt and wine go from one great market to the next, on roads that turn to other goods, take other ways and fall silent, and the longest of them have names. Towns become known for what they make, and some of them keep how it is made a secret. Which goods a world has, and where they come from, differs from world to world. The same seed makes another world than in 1.2; worlds you kept or saved open as they are.

### Added

- **Great roads.** Where silk, spices, salt or another good that goes to far lands takes the same way from market to market for a generation, people give it a name: the Silk Road, the Spice Way, the Amber Road. It leads over many towns and thousands of kilometres, takes another course when a war or the fall of a market cuts it, and falls silent when nobody travels it any more. Each has a page and stands on the trade map, and a town's page says which of them it lies on.
- **A page for every good.** It tells where silk, salt or pearls come from in the year shown, which towns make them and which once did, how many roads carry them, since when they are traded, and what great roads they had. Open it and the map lights up every land, town and road that has to do with it. Search finds goods by name, and the legend of the trade map and the pages of towns, realms and roads lead to them.
- **What towns make.** A few towns become known for one thing: the cloth of one, the glass, sugar, paper or arms of another. A ruler calls masters to his court, weavers move to a town that has none, and when a town is sacked its masters are carried off by the victors or flee to the next one and begin again there. Furnaces that burn for centuries use up the woods, and a small town gives up when a great one sells more for less. The pages of towns and realms say what they are known for, and what they were known for once.
- **Vineyards and workshops.** The plan of a town shows what it lives from: vines and olives on the slopes, tea, cane, mulberries for the silkworms, fields of flax and dyes, and in its streets the cloth hall, the glasshouse, the forge or the kilns of its craft, for as long as people work there. Click a field or a workshop to read what it is.
- **Stories of trade.** The tour of a world and its pages can tell of the road that outlived nineteen realms, silk from 6,400 km away, a secret kept for five centuries until a bride told it, the town whose masters taught the weavers of forty others, the realm that had all the tea in the world, the last ivory, and a market where sixteen kinds of goods changed hands.
- **Two records**: the longest great road, and the market with the most kinds of goods.
- **Seven inventions**: the treadle loom, glassblowing, silk weaving, sugar refining, papermaking, porcelain and the printing press. Each world has them in another century, and some worlds never print.
- **Secrets.** Whoever learns to weave silk or to fire porcelain keeps it to himself, often for three hundred years. It gets out with a bride who has seen how it is done, with masters led away from a burning town, or in a book.
- **Silver** from mines in the mountains that are found, dug out and closed again, a few in each world.

### Changed

- **Trade in many goods.** Three in four trade roads used to carry nothing but food, fish above all, in every world and every century. Now 28 goods are traded instead of eight. Honey, wine, oil and horses come from the lands that suit them; dyes, spices, incense, tea, ivory, amber, pearls and gems from a few corners of the world, which people find one by one over the centuries, and some of which are used up in the end. Salt and grain stay near home, wine goes to the next countries, and spices cross the world.
- **Roads between great markets.** Trade runs from one great market to the next, so that everything bound for far lands passes through the towns on its way. There are about twice as many roads as before, a few of them great ones that many goods share, and each says why it closed: a war, pirates, a neighbour that outgrew one of its markets, or a better way through another town.
- **Roads change with the times.** A road that opened for salt may carry wine two centuries later and spices after that. Its page tells what it carried and when.
- The trade map colours each road by the kind of goods it mostly carries in the year shown, and its legend names them.
- A town has ten more trades to be known for, among them the vintner, the dyer and the jeweller, and raiders carry off whatever a land is rich in.

### Fixed

- Search finds a book by its whole title when that holds a word such as "castle", "river" or "war".
- The list of keys names all seven views of the map: 2 is the painted one.

## [1.2.0] - 2026-12-25

Powers and learning. Cities swear leagues, priests take their holy city, raiders gather in havens, and what is known gets written down, copied, burned and lost. Each grows out of what happened, so one world is full of leagues and the next has none. The same seed makes another world than in 1.1; worlds you kept or saved open as they are.

### Added

- **Leagues of cities.** Trading cities that have had enough of their lord's wars or his greed swear to stand together, with the free cities near them. A league has no ruling house: its cities choose a warden for nine years, hire soldiers when they are attacked, and take in more cities. In a long peace they may go their own ways again, or the first among them makes itself the master of the others.
- **Temple states.** The priests of a great faith may take their holy city out of the hands of a ruler of another faith, or of a weak one of their own, and rule it themselves under a high priest whom they choose for life. Pilgrims from every land of the faith make it rich, and its realms come to defend it.
- **Raiders' havens.** A small realm whose ships raid the coasts often enough gives itself up to plunder. Raiders gather there, its ships sail farther, and merchants give up the sea lanes that run past it, until somebody goes to war for it and burns its harbour, or no ship sails out any more.
- **Schools.** A realm whose largest city has grown rich pays for teachers there. Whoever has a school finds new crafts sooner and takes them up faster from others, and the page of an invention says so. A school has its own sign on the map and its own building, four wings round a court, in the plan of its town.
- **Books.** At the schools people write chronicles of the wars just over, lives of rulers, travels to far cities, books on crafts and on their faith, and songs. A book is copied for the towns that merchants go to, so what is written on one shore is read on another, and a realm may learn a craft out of a book. When a town burns or is sacked its books burn with it; of about one in six, nobody has a copy left. Every book has a page with its author, its copies and where they were lost, the page of a town shows its library, and the pages of wars, rulers and faiths the books about them. Search finds books by their titles.
- Pages, search and stories know them all: cities that swore the same oath again a century later, empires that lost their cities one by one, priests who ruled for eight hundred years, the last copy of a book that seven towns once had, and schools where four of the great inventions were made.

## [1.1.0] - 2026-12-25

Worlds that differ. One is a dry steppe whose riders overrun the farmed coasts, the next an archipelago of harbours and colonies, another a cold land of furs and long winters. The same seed makes another world than in 1.0; worlds you kept or saved open as they are.

### Changed

- **Worlds of every climate.** A seed can put its world anywhere from the tropics to the cold, and on a few islands as well as on wide continents. Until now every world lay in the same mild belt. The same seed makes another world than before; worlds that were kept or saved open as they are, and links to them still find them.
- **Dry worlds and wet ones.** How much rain falls differs from world to world: some are steppe and desert with green coasts, where herders hold most of the land, others are farmed or wooded from shore to shore. Until now it rained more than twice as much as on Earth everywhere. The start screen has a slider for it.
- **Peoples live as their land lets them.** Besides farmers there are now herders on the grasslands, seafarers on the islands, hill people, and hunters in the forests of the cold. Each lives on something else, settles and founds realms in its own way, and a people that has spread over land of another kind may part in two. A people's page says how it lives.
- **Herders ride.** Peoples of the grasslands raid the realms beside them for cattle, salt or captives, more often after a famine, and may be paid to stay away. Under a strong leader their clans gather into a horde, a new kind of realm that grows fast, goes to war often, and seldom outlives its leader by much.
- **Seafarers sail.** Peoples of the islands raid the coasts within their reach. Harbours send ships to found colonies on shores that nobody lives on, farther once the compass is known, so that far lands fill up late in a history. A colony is named after its mother town, belongs to her realm, and often breaks free after a century or so.
- **Hills hold out.** Hill people fight best on their own ground, bear strangers badly, and lend their soldiers to the weaker side of other people's wars, for money; an employer who cannot pay is robbed. At home their clans feud for years, over a stolen herd or an old insult.
- **The cold woods trade in furs.** Peoples of the cold forests lose little land in a war but become vassals who pay in furs. Furs are a new good, wanted by the towns of cold countries, and have their own colour among the trade routes.
- **Disasters are rarer and greater.** The dry lands know droughts that last for years, the cold ones winters that kill the herds, and here and there a volcano buries a town and spoils the harvests far around. People who go hungry leave, raid their neighbours or ride out as a horde, so the wake of one bad year can be followed down the centuries. Everyday fires and floods are fewer: only those that take a good part of a place are told.
- **More to tell.** Stories and pages now know of hordes and what became of them, of towns that raiders came back to, of realms that lived by raiding, of colonies that outgrew the town that sent them, of soldiers who fought for whoever paid, of peoples nobody could conquer, of the longest feuds, and of the worst eruptions, droughts and winters. The legends of a town tell of raids and of its mountain. A people's page and the map's legend of peoples say how each lives.
- **Calm worlds and wild ones.** Some worlds are now drawn calm, with a tenth of the wars of the wildest, and the **Turbulence** setting makes as much of a difference. Peoples keep something of their nature through all they live through, so warlike ones stay warlike and traders stay traders, with more towns.
- **Less of the same.** The chronicle no longer fills up with weddings of rulers' cousins, trade roads that open and close every few years, walls round every hamlet and famines on tiny islands. Merchants keep to their old partners and wait out a short war.
- **Camps, towers and long houses.** Herders pitch felt tents round the fold where the herd stands at night, with hardly a field about them. Hill people build tower houses close together on a height, over small walled fields. A village in the cold woods is a few long log houses far apart, and seafarers draw their boats up behind the house. On the map a village of herders is a tent, and one of hill people a tower. The plans of places you have already opened stay as they were drawn.
- The map shows its climates: the ground takes a soft colour from what grows there, jungles are drawn with palms, and grasslands with tufts of grass.
- In a small window a realm's name that has to make way for a button may reach over the coast, so more realms keep their names there.

### Added

- **Volcanoes** stand where a sea floor sinks under the land. They have a mark on the map, a name, and a page that lists their eruptions, and the search finds them all under "volcano".
- The page of the known world begins with what kind of world it is: "A warm and dry world. Herders hold 60% of the settled land, farmers 30% and hill people 10%."
- A design for [worlds that differ](docs/design/2026-12-24-palimpsest-worlds-that-differ.md): lands of every climate, peoples who live as their land lets them, and rarer but greater disasters. The check of how alike worlds are now also compares what happens in their histories.

### Fixed

- A trade road's sentence no longer names the end of another road that was still open at the time.
- Two gates of one town no longer share a name: a second one on the same side is the "Little North Gate", and those of an old ring of walls within a new one are the old ones.

## [1.0.0] - 2026-12-24

The first full version. All that was planned for it is there: one press makes a world and shows it coming to be, and its centuries can be read and traced from the whole map down to the streets of a village. Worlds are the same as before for the same seed (the generator version is still 0.5.0), and links and kept worlds of earlier versions open as they were.

### Fixed

- Turning a phone, or resizing the window, while a world is made no longer leaves a band of strong colour for a moment.

### Changed

- What was checked for this version, and how, is written down in the [design](docs/design/2026-12-05-palimpsest-design.md): every event has a cause that can be followed, a hundred worlds stay different from each other, and the same seed gives the same world in every browser.

## [0.8.1] - 2026-12-24

The same worlds in less memory.

### Fixed

- While a long history was shown in the making, the page could pile up a gigabyte of memory that it no longer needed.

### Changed

- The largest world with the longest history now takes 1.5 GB at the most, not 2.2, and a standard one 0.5 GB instead of 0.7.
- A deep world that you kept opens in about 3 seconds instead of 4.

## [0.8.0] - 2026-12-24

Watch your world come to be. Worlds are the same as before for the same seed (the generator version is still 0.5.0), and those you keep open as they were.

### Added

- A world is now drawn while it is made, over the whole window: the land rises out of the sea and wears down, rivers run to the coast, each people spreads from its homeland, and realms grow over them, swell and break apart. The finished map then takes its place, at the same spot and size.
- One panel says what is going on, the year, about how long the rest will take, and the latest events.

### Changed

- The list of steps and the small elevation picture are gone. Making a world takes as long as before, and **Cancel** works at any moment.
- For readers who ask their system for less motion, the stages just appear.

## [0.7.0] - 2026-12-24

See who rules where at a glance. Worlds are the same as before for the same seed (the generator version is still 0.5.0), and those you keep open as they were.

### Added

- **Painted**, a new map view: each realm's land in its own colour, like watercolour over shaded mountains, on a pale blue-grey sea. A vassal has its overlord's colour, paler. Land that nobody rules stays bare. It follows the timeline, and links open in it.

### Changed

- The number keys follow the list of views: **2** is now Painted, and Faith to Trade are **3** to **7**.
- Colours and borders along a coast now end exactly at the drawn shore, also at the closest zoom.

## [0.6.0] - 2026-12-24

You can now say what kind of world you want. Worlds are the same as in 0.5.0 for the same seed (the generator version is still 0.5.0), and those you keep open as they were.

### Added

- **Settings** on the start page: how much of the map is land, how hot or cold the climate is and on which side of the equator, how much it differs from north to south, how many peoples begin the history and how turbulent it is. Each is left to the seed until you move its slider, and **Undo** gives it back. One press on **New world** is still all it takes. When a world will take much longer to make than usual, a line says so. The settings stay as they are for your next world.
- Links carry the settings that you chose, so whoever opens one gets the same world. Older links work as before. The list of your worlds and the line under the timeline say what was chosen.

### Changed

- The size, the seed and the length of the history have moved into the settings. A new history has at least 300 years, since after 100 a world could have as few as five villages. Links to shorter ones still open.

### Fixed

- A tap on the map while the plan of a settlement is still being laid out opens nothing any more. On a phone, the page it opened lay over the plan and over **Back to the map**.

## [0.5.0] - 2026-12-24

Settlements up close. Every village, town and city of a world has a plan of its own, drawn from what happened there, and a page with the families it remembers and its legends. Worlds differ from those of 0.4.2 for the same seed (the generator version is 0.5.0). The worlds kept in your browser or saved as files stay as they are, and their settlements have plans too.

### Added

- Settlements up close. Zoom in past the closest zoom of the map, or press **See it up close** on the page of a village, a town or a city, and you stand over its streets, its houses, its walls and its fields, each drawn from what happened there. The timeline builds them up and takes them away again, from the open land before the founding to the ruins. Zoom out past the whole plan, or press Escape, and you are back on the map where you were. A link to it opens it again, and a world that is kept keeps the plans you have opened as they were.
- The names on a plan: its gates by the towns their roads lead to, its quarters by why they are there, its temple, market, mills and landmarks, and, close by, the plots of the families the place remembers. Press a name, a wall, a road or any house, and you read when and why it came to be, with a link to the event.
- The page of a village, a town or a city begins with its plan, small, as it was in the year shown. Below it stand what the place makes, what it is short of and whom it trades with, its people over time, the families it remembers and what became of them, and its legends, each beside what really happened.
- What befalls single places: sieges and sacks in the wars, great fires, floods and earthquakes, each with its cause. The great ones, those that struck a city or the seat of a realm hard, stand among the events of its realm; every one stands on the page of each place it struck.
- What towns become: rulers grant them markets, wars make them build walls, and new quarters come of a court that moves in, of trade, and of people who lost their homes near by. The three commonest lives of a settlement covered about 85 % of a world's settlements; now they cover about 23 %.

### Changed

- Towns have ups and downs of their own. A new one starts small, one that was sacked or burned takes a few generations to recover, and a younger one with the market can outgrow the oldest of its province. What a disaster cost a town shows in the year it happened.
- A town by the sea or a lake stands on the shore on the map too, with its landmarks, and no longer in the middle of its land. Its ships go round the capes to the next port, where the lines of the sea routes were cut off at the coast before.
- A landmark in a town comes to harm when the town does, in a sack, a siege, a fire or an earthquake, and its page says in which.

### Fixed

- About one standard world in a thousand could not be made and showed an error, because two lakes claimed the same ground: one had grown over the floor of a closed basin beside it. The two are one lake now. Worlds that could be made have not changed.

## [0.4.2] - 2026-12-23

Record holders, and the bugs found since 0.4.1. Worlds differ from those of 0.4.0 and 0.4.1 for the same seed (the generator version is 0.4.2). The worlds kept in your browser or saved as files stay as they are.

### Added

- Record holders. **Records**, beside the search box, opens the page of the world on who has the most of everything, in the year shown and of all time up to it: the largest settlement, the richest realm, the longest reign, the deadliest epidemic and 16 more, and the longest river, the largest lake and so on. Press a record for its first ten.

### Changed

- The page of the world no longer lists the largest settlements and realms apart: the records name them.

### Fixed

- Nobody marries a brother, a sister, a parent or a child any more. Only people of two different houses marry, and a prince who founded a house of his own counted as a stranger to his sisters: a standard world saw about a dozen such matches.
- An ocean's name is no longer printed twice in nearly the same place, as it was in 8 of the 20 worlds looked at.
- Copy link answers on its own button, so on a phone Save no longer moves away under your finger. When the link cannot be copied, a note above the timeline says so in full.
- On a phone the list of the search no longer runs off the screen.
- Dismissing a note above the timeline gives the keyboard focus to the button it was about, or to the map.
- The start page tells a screen reader when a world is saved, renamed or deleted. Its title and Open a file no longer jump while the page loads.

## [0.4.1] - 2026-12-23

Saved worlds. The last five worlds you open stay in the browser as they are, through reloads and updates, and you can save others, name them and give them away as files.

The worlds themselves are those of 0.4.0, and so is the generator version. What earlier versions made was not kept: a link made with one of them still makes a new world, and says so.

### Added

- The last five worlds you opened are kept in the browser. Reloading the page, or opening a link to one of them, brings back that very world in about two seconds (a deep one in about six), even after an update that makes other worlds from the same seed. Its history stays as it was; the wording and the look of the map are the current version's.
- **Save**, beside Copy link, keeps a world in this browser however many you open after it. A browser can still clear what a site has stored (Safari does after a week of use without a visit), so download the worlds you care about.
- **Your worlds** on the start page lists the worlds kept in this browser, each with a small picture of its map. You can open, save, rename, download and delete them. A world has the name of its largest land until you give it another.
- **Download** saves a world as a file, and **Open a file** on the start page opens one, from this version or an earlier one: a copy for safety, or a way to give someone the very world you are looking at. A standard world takes 9 MB, a deep one 33 MB.
- `npm run gen -- --seed <seed> --save <file>` writes the whole world to a file.

### Fixed

- On a phone the timeline and the buttons around it have the whole width of the screen. They were squeezed into a strip a few letters wide.

## [0.4.0] - 2026-12-23

Milestone 4, second part: the stories of a world. A new world opens with a guided tour of what happened there and hardly anywhere else, its pages lead with what is unusual about their subject, and it tells its history in its own words.

Every world is different from 0.3 for the same seed (the generator version is 0.4.0). A link made with an earlier version still opens, and says that the world may not be the same.

### Added

- Holy wars. A pious ruler can take up a missionary faith that part of the realm already follows, and the realm follows its ruler. A prophet's faith can now leave the city it was born in, win realms and spread with their conquests, and its rulers may go to war for it. About two worlds in three see at least one holy war; before, one in five did, and most of those saw a single one. Such a war is called a holy war wherever it is named, and the "why?" of its declaration says which faith it was for.
- A new world opens with a guided tour of its stories. The map flies to a place, plays the years of the story and says in a few sentences what happened there and how rare it is. Next, Back and Play again move through the four to six stories, and Skip or Escape ends the tour on the whole map in the present. The reader comes first: dragging the map, opening a page or changing the year stops the playing and leaves the story on screen. A shared link opens without the tour. Where the system asks for less motion, the map jumps instead of flying and the years play only on request.
- The stories are what is unusual in that one history: 79 rules look for things like a town taken ten times in war, a throne regained after three centuries or a people that lives nowhere near its homeland, and each find is weighed against 500 other worlds. `npm run gen -- --seed <seed> --stories` prints them.
- Pages lead with what is unusual. Each opens with one sentence on what its subject is in the year shown, then says up to three things that set it apart: a town that has belonged to ten realms, a ruler whose three children all came to rule, a faith that lost most of its land. Only what has happened by that year is told. A place where nothing unusual happened gets the one sentence.
- A small "why?" after a fact opens the event that made it so: how the ruler came to the throne, how the province came to its realm, when the faith or the capital changed.
- The page of the world lists the stories of its tour, and picking one takes up the tour there.
- Each world tells its history in its own words. Every kind of event has two to seven wordings, and the seed decides which of them a world favours.
- About two events in five say one thing more that the record knows by then: the third battle there in a century, a town since 265, the last province the loser had, only one realm that had learned the craft before.
- `npm run sameness` measures how alike worlds are, in their sentences, tours, names and size, and fails when they get more alike than today.

### Fixed

- About one seed in 500 made no world at all and showed an error: it gave a people a name from which no name for its language could be made. Such a name is no longer given. Worlds that could be made have not changed.
- A large realm half hidden by a control or by the hover card's corner shows its name further along its own land. Before, the opening map could leave out the name of one of the world's largest realms.

### Changed

- A sentence names at most three places. A war, a revolt or a famine that touches more says "Aro, Bel and 20 other provinces".
- The tests are steadier and shorter. The unit suite has about a quarter fewer tests and takes about 60 s instead of 83 s: worlds are generated once and shared, and a test that repeated another is gone. The slow suite generates each standard world once. In the browser tests, WebKit no longer compares tiles pixel by pixel (it checks that the map is drawn), a test that pressed a key while the map was still moving waits for it, and the label placement budget is looser on CI.

## [0.3.1] - 2026-12-22

Milestone 4, first part: reading the world. Coming from 0.3.0, the worlds are the same (the same seed makes the same world, and links made with 0.3.0 still open), but they are easier to read: a name in text lights up what it names on the map, every year is a link, the map can be coloured by faith, people, wealth, population or trade, and the pages sum up the world, rank its realms and chart a realm, a faith or a people over time.

### Added

- Year links: every year in a page (its facts, its reigns, its event list, the years of a war in a sentence) is a link that moves the timeline to that year; the page stays open and reads as of then. An event in a list keeps a small "why?" link to its own page.
- Type a year: click the year beside the timeline, or press Y on the map, type a year and press Enter. Escape cancels.
- Back and Forward remember years: after following a year link, typing a year or clicking a mark, Back returns to the year and the page you came from.
- Event marks on the timeline: the open page's events (up to 40, the notable ones first) are ticks above the slider. Pointing at one lights the event on the map and says what it was; a click goes to its year.

- Who's who on the map: pointing at a name in a page, a search result or an event list lights it up on the map as of the year shown, and focusing the link with the keyboard does the same. A realm, a province, a faith or a people shows the outline of its land with a soft wash and its name, a war its two sides in two inks and its battles as crosses, a town or a landmark a ring, a route its line in bold, a ruler or a house the realms they hold. Something that does not exist in the year is drawn dashed where it was nearest in time, and something off the map gets an arrow at the edge, with its name, pointing toward it. The map never moves on a hover.
- A hover card: after the pointer rests on a name for under half a second, a one-line card says who or what it is in that year ("Bomemä Empire · empire · 121 provinces · capital Bometu", or "founded in Year 1044" before it exists).
- Colour chips: a realm's name in text has a small chip of its colour on the map before it.
- The open page's subject stays faintly outlined on the map as the years change, so a realm can be watched growing and shrinking.
- Map views: the map can be coloured by realms (as before), faiths, peoples, wealth, population or trade, from the view button under the zoom buttons or with the keys 1 to 6 on the map. The colours are muted bands in the atlas style, and realm borders stay, thinner, in every view. In the trade view the open routes are drawn from the first level in the ink of their main good.
- A legend for each view: the faiths by followers, the peoples by number, the realms by fifths of wealth, the people per km² in five steps, or the goods by open routes, at the year shown. A faith, a people or a realm in it is a link like any name in text, so pointing at it lights its land.
- The view rides in a shared link (`view=faith`), so a link reopens the map as it was coloured. Links without it open in the realms' colours, as before.
- Colour chips follow the view: in the faith view a faith's name has its colour, in the wealth view a realm's name has its fifth's, and so on.
- The world's page sums up the year shown ("The world in Year N"): the largest realms, the most peopled, the faiths, the wars and epidemics under way, and how many realms, peoples and settlements there are. Below it, every living realm is ranked in a table by provinces, area, people, wealth or age; a click on a column sorts by it, a second reverses it.
- Charts over time: the pages of a realm (provinces and people), a faith (followers), a people (population) and the world (population and realms) chart the figure at every 50 years and the present, with a mark at the year shown. Pointing at a chart says the nearest point ("Year 850: 41 provinces"); a click goes to that year, and Back returns. From the keyboard a chart is a slider: the arrow keys move between points and Enter goes.
- Event filters: a page's events can be cut down to wars, rulers, faith, plague or places, and the search to realms, rulers, places, faiths or others. Only the filters that keep something are offered.
- A list of the keyboard shortcuts: press ? anywhere but in a text field. Escape closes it.

### Changed

- The unit suite is leaner: a check repeated over seeds, levels or inputs is one test that loops over them (986 tests instead of 1,119, about 70 s instead of 78 s on the dev machine). Timing checks run only in the slow suite (`HISTORY_SLOW=1`), so a busy machine no longer fails them; the overlay tile and label placement budgets are still asserted in the browser on every run.

### Fixed

- A faith's hover card said "NaN provinces", and a people's card gave no count of provinces; both now count them.
- A name that went away while the pointer was on it (a legend entry after a change of view, a link on a page that closed) kept its highlight and card on the map.

## [0.3.0] - 2026-12-16

Milestone 3: deepening history. Realms now have rulers, families and houses with coats of arms, laws of succession, marriages and usurpers; they trade, make alliances and swear fealty, follow faiths and found new ones, suffer epidemics, change their ways, learn innovations and raise landmarks. Each has a page and is found by search, and the map draws trade routes, landmarks, vassals and mountain ranges. Coming from 0.2.x, every world is new: the same seed makes a different world.

### Added

- Rulers: every realm now has a ruler from its founding, and when a ruler dies the eldest child or a sibling follows, or the realm picks a new ruler when there is no heir. A child on the throne is governed by a regent until 16. Rulers have families, given names that run in them, and two traits each. The chronicle records each succession and regency, and wars, peace, changes of government and capital moves are decided by the ruler of the time.
- Dynasties: rulers belong to houses, named after their seat or with a name of their own, each with a coat of arms. Each realm has a law of succession that fits its people and government (agnatic seniority, primogeniture, male-preference, partible inheritance or election) and changes with it. Ambitious relatives and regents sometimes seize the throne, above all during a regency, under an idle or harsh ruler, in unrest or after a lost war, founding cadet branches. Houses die out with their last member.
- Royal marriages: the families of rulers marry into other ruling houses, preferring neighbours, and a ruler's daughter sometimes brings a border province as her dowry. An heir who already rules another realm unites the two crowns, and a realm under partible inheritance is divided among the sons of its ruler, each younger son founding a cadet branch in his share.
- Trade: towns and cities trade grain, livestock, fish, salt, ore, timber and stone along the cheapest paths over land, along rivers and, for seafaring peoples, along the coasts. The busiest links become trade routes that open, carry goods for decades and close when trade falls off, a market declines or war cuts the way. Realms grow rich from their people and from the routes through their land, spend on their wars, and a rich realm fights harder.
- Diplomacy: realms stand towards each other as their borders, claims, trade, marriages, old wars and rulers make them, and the chronicle says why. Friends with a common rival make alliances, and allies come to each other's defence. A small realm under threat swears fealty to a strong protector, a beaten one may become a vassal instead of losing land, and a ruler's younger sons may hold their shares as vassals. Vassals pay dues, fight beside their overlord and sometimes rise for their independence; an overlord with enough vassals rules an empire. A lost war can end in tribute for 20 years, a peace can be sealed with a marriage, and a realm with an empty treasury can sell a border province to a willing neighbour.
- Wars are personal: an ambitious or brave ruler declares more often, a content or cautious one less, and the chronicle cites the trait. Each side has a commander, the ruler or a general named for the war, and a general who survives three battles may seize the throne. Wars are fought for a claim on the nearest provinces (never more than three), for conquest, for a throne the attacker's ruler can claim by blood, for independence, or to take back a realm that broke away.
- Religion: every founding people has a faith drawn from its homeland (the sea, rivers, forests, mountains, open country, harvests, sun and storms, and its ancestors). From year 200, prophets arise in cities struck by famine or conquest and found religions of their own, which spread to neighbours and along trade routes. Provinces take up their ruler's faith, realms follow their provinces or a ruler's pious spouse, far-flung religions split in schisms, and a pious ruler of a missionary faith may wage holy war. The chronicle says why each happened.
- Epidemics: great plagues break out in crowded trading cities and travel the trade routes as well as overland, killing a fifth to two fifths of the known world, while lesser sicknesses strike locally. Provinces recover and stay immune for a time, rulers and their families die of the plague, and plague years can raise prophets. The chronicle tells where each epidemic began, which realms it reached and how many it killed, a great plague as a share of the known world ("about two fifths of the people of the known world").
- Cultures that change: a people's seafaring, warlike and trading ways drift toward the life it leads (its coasts, its wars, its trade), and the chronicle notes when one turns. Provinces long ruled by another people take up their rulers' ways, and a people that loses its last province this way is gone. Towns take new names in the tongue of the people who have lived there for a century, names that keep their meaning; a settlement's page lists its former names, and search finds it by any of them.
- Innovations: realms invent and pass on fourteen innovations of the pre-modern world, from the heavy plough, the watermill and stone castles to the compass, gunpowder and the carrack, each in its era and where the land suits it, and learn them from their neighbours, trading partners, overlords and the lands they take. Better farming feeds more people, castles and cavalry tilt battles, and better ships and instruments make sea trade cheaper and open routes across the open sea. On histories longer than 1 500 years the eras stretch so that the age of sail still comes near the end.
- Landmarks: realms raise temples and shrines at holy sites, standing stones in the early eras, monasteries in the hills, castles, hillforts and walls against their foes, palaces for ambitious rulers, bridges where trade crosses a river, lighthouses at the busiest ports and tombs for great rulers, each named in the builder's language. War damages them, castles and walls most of all; a realm that cares for a work rebuilds it, and one that no one keeps falls into disrepair and then into ruin.
- Mountain ranges are named, by the first people to settle beside them or, for a range nobody reached, by the nearest of the first peoples.
- The map shows the trade routes open in the year as ink lines as wide as their trade (dotted at sea), landmarks as small atlas symbols (ruins faded) that a hover names and a click opens, and the names of mountain ranges along their ridges. A vassal's border band wears its overlord's colour, hatched, so a realm's sphere reads at a glance.
- The hover panel names the realm's ruler and house, the province's faith and the landmark under the pointer.
- Search finds rulers ("Aldric II"), houses, faiths, landmarks and mountain ranges, and the kind words "ruler", "king", "queen", "house", "faith", "temple", "castle", "bridge", "plague", "route" and "range" list them. Each has a page with its history.
- Rulers are named with a regnal number when the realm had another of that name, and some with an epithet ("the Builder", "the Conqueror", "the Old", "the Pious"), and the chronicle names them so ("Hesho II overthrew Hesho I").
- Character pages: birth, age, house, titles with years, regencies, parents, consorts, children and traits, a family tree of up to five generations and the character's deeds. House pages show the house's coat of arms and blazon, its founder, seat and branches, its rulers in every realm and its family tree. The tree is read with the arrow keys as well as the mouse.
- Realm pages name the ruler (and any regent) of the year, say the law of succession in plain words ("the eldest son inherits"), show the arms of the ruling house and list every reign.
- Pages for faiths (origin, what they hold sacred, holy sites, schisms and followers), landmarks (builders, why they were begun, their state), epidemics (the realms reached in order and the toll), innovations (adopters by year) and trade routes (goods and their trade by decade as a small bar chart).
- Realm pages list how the realm stands with its neighbours, allies, overlord and vassals, in a word and with the reasons ("hostile (a shared border and a lost war, though the same faith)"), and give its faith, wealth rank, innovations and landmarks. Settlement pages give their landmarks, routes and faith; province pages their faith, conversions and assimilations.
- A town found by a name it no longer bears says so ("formerly Ashford"), and a place whose name another place shares says where it is ("Ashford, in Grogrima") in search, under its page's title and in the causes of events.
- `npm run gen -- --chronicle` shows who decided each event and what it was about.

### Changed

- Every world differs from the same seed in 0.2.x (generator `0.3.0`), and a link made with 0.2.x says so.
- Names are shorter, as on Earth: most have one to three syllables and a few have four, never more, and none is longer than 12 letters. Each language has its own share of one-syllable roots, so some sound clipped and others flowing. A place name that would be too long keeps its main word and drops the rest. Many town and province names are now plain compounds with no ending.
- A place name may repeat far away, as Earth has many Newports: the same name is used by at most three places, each at least 1,000 km from the others. Realms, peoples and languages keep names of their own.
- Lakes are named with a quality as well as a colour, as rivers are.
- A kind word typed alone in the search ("war", "sea") lists first only the names that start with it, no longer every name that holds it somewhere.
- Names on the map find room more often: a realm's name with no room at its middle tries the realm's wider parts and may run a little past its width, a long name is set smaller where its realm is narrow, a landmass's name shrinks to fit between the realms' names, and a realm's name beside a control is set smaller where it stands before it is left out. On the first view the biggest realms and the biggest landmass are named.

### Fixed

- The chronicle no longer ends a battle or a conquest on a bare "in the war": it names the war by what it was fought for ("in the war for Dweled", "the war of independence"). A battle names its two realms without repeating "a realm of the …", and a war is declared over at most three provinces by name, a wider goal being "the borderlands of" a province, where a claim could list a realm's whole territory ("and 71 other provinces").

## [0.2.2] - 2026-12-15

### Added

- Search by kind: type "kingdom", "cities", "rivers", "war" or any other kind of thing (realm, empire, chiefdom, city-state, settlement, town, village, people, language, province, continent, island, sea, ocean, lake) to list those of the year shown, largest first (realms by the land they hold, settlements and peoples by population, rivers by length, wars by how much happened in them, those still going on first). A kind word with a name before or after it ("river ash", "ash river") keeps only that kind, and a title as the map writes it ("Kingdom of Velmar", "Velmar Empire") finds its realm.
- Share a world by link: the address always describes the world, year and page shown, Copy link beside the seed chip copies it, and opening such a link makes the same world and shows the same year and page. A link made by another version of the generator says so, since its world may differ.
- Pick places on the map with the keyboard: when the map has the keyboard focus a reticle marks its middle, the info panel describes what lies under it as the arrow keys move the map, and Enter opens its page, as a click there would.

### Changed

- The base map's tiles are drawn in a background worker where the browser allows it, so drawing them no longer takes time from the page; add `?tiles=main` to the address to draw them on the page as before.
- Under the hood: the determinism checks also catch platform clocks and random numbers reached through `globalThis` or `Reflect`, the generator's source can no longer use Node-only names, the elevation and lake code is split into smaller files, and a standard-size world's digest is pinned next to the tiny one. No world changes.

### Fixed

- Closing a page brings what was in the middle of the map beside the page to the middle of the whole map, instead of leaving the map off-centre.
- Two capitals close together no longer draw over each other: only the seat of the realm with more people shows until you zoom in far enough to separate them.
- A realm's name that moves aside to clear a control no longer slides across a border; it tries its shorter forms first.
- On high-density screens (a device pixel ratio of 2 or more), borders, realm tints and settlement symbols are now the same size as on other screens instead of half as wide.
- Zoomed in close, woods, hills and marshes are filled with up to three times as many glyphs instead of being thinly dotted.
- When the world generator stops with an error after it has started, the message says it failed instead of saying it could not start.
- The notes on map labels, label timings and realm calibration now match the code: a sea name only slides and has no other wording or place, the label timings are the measured ones, and the realm figures are the current ones.

## [0.2.1] - 2026-12-09

### Added

- A history-length slider on the start screen. Choose 100 to 3,000 years in 100-year steps; the defaults remain 400 years for Tiny and 1,500 years for Standard and Deep.

### Changed

- Restore the default history length for Standard and Deep worlds to 1,500 years.

## [0.2.0] - 2026-12-09

### Added

- Generated languages, first part: every language gets its own sound inventory (12 to 24 consonants from a pool of 31, and one of five vowel systems), syllable shapes with allowed clusters, an English-readable spelling, and word-building pieces (a linker, a people suffix and place suffixes), plus a short word root for each of 128 concepts (water, landforms, colours, animals, peoples and more). A daughter language can be derived from a parent by 2 to 4 regular sound changes, and names are coined from a language's roots with an English gloss such as "white ford" (unique within a world, never a near copy of another name, free of blocked words, readable by an English speaker and at most 14 letters). These are the names the places, peoples and realms of a world carry.
- The land stage: every land cell gets a fertility, a carrying capacity in people (from its
  biome, rivers, coast, height and cold), resources (ore, timber, salt, stone, fish and
  floodplain) and a site quality for settlements. `npm run gen -- --stats` prints the world's
  capacity, mean density and ore share. The generation screen lists a new step, "Judging the
  land". The numbers and their sources are in `docs/CALIBRATION.md`.
- The provinces stage: the land is divided into contiguous provinces of roughly 8 000 km² on a standard world (20 000 tiny, 6 000 deep), grown from the best settlement sites by travel cost over hills, mountains, marsh and rivers. Each province knows its land neighbours and border lengths and its sea links to provinces across the water. `npm run gen -- --stats` prints the province count and median area. The generation screen lists a new step, "Drawing the provinces".
- The history scaffolding: the world gains a `society` (languages, peoples, names, feature names and a history) built by two new stages, "Founding the peoples" and "Living through the centuries". The history is an event log in which every event has a cause (an earlier event or a condition) and effects, plus a snapshot every 50 years and at the last year, and `stateAt(history, year)` rebuilds the world at any year from them (populations are interpolated between snapshots, a display approximation). Three new settings: `historyYears` (100 to 3000, default 400 tiny and 1500 otherwise), `foundingPeoples` (1 to 16) and `turbulence` (0 to 1).
- The first peoples: at year 0 every world gets its founding peoples. Each settles a fertile cradle province (at or above the 60th percentile of the land's density; every continent-sized landmass gets one, the rest are spread as far apart as travel allows, the pool widens to the next-densest land when fertile provinces run short, and islands never get one), starts with 20 000 people (fewer where the cradle feeds fewer), and has its own generated language, a people name such as "people of the iron hall", a language name and a name for its homeland province. Each people has a culture (farming, herding or fishing, and how seafaring, martial and mercantile it is) that follows its homeland. Each founding is a notable `people-founded` event with a `fertile-land` cause. `npm run gen -- --stats` prints the number of peoples.
- The first history systems: peoples grow, spread and build settlements. Demography grows every settled province logistically toward its capacity (farming, herding and fishing peoples at their own rates, 0.6 of the capacity where their way of life does not suit the land) and sends bad harvests (`famine` events) over provinces near a random one. Expansion sends colonists from provinces at least 0.4 full to the best empty neighbour over land, or across a sea link for a seafaring people, and names the new province in the settlers' language (`province-settled`). Settlements are founded from year 5 at the best free sites (never next to another settlement; every settled province gets a seat, whatever its land; a name from the site: a ford, a harbour, a hill, a wood, with the site's own adjective, "high" on a hill or "green" on fertile land, first a fifth of the time; a river's mouth is a ford or a harbour, never "falls"), grow into towns and cities (`settlement-grew`, `settlement-declined`) and are abandoned when their province empties (`settlement-abandoned`). `npm run gen -- --stats` prints the present-day settlements and the share of continent provinces settled, and `--time` adds up a stage that reports more than once. The targets and what the runs reach are in `docs/CALIBRATION.md`.
- People splits: every 25 years a people whose provinces have drifted apart, a group cut off for 100 years or a group of at least 5 provinces farther than 300 km (tiny), 750 km (standard) or 900 km (deep) from its origin, splits off a daughter people (`people-split`). The daughter gets a language derived from its parent's (a mean distance of 0.1 to 0.5, so the parent's language lives on as the "Old" form of its daughters), a culture drifted by up to 0.15, and a name coined from its parent's, and a people left with no province ends. `npm run gen -- --stats` prints the peoples alive at the present and in all.
- Realms: from year 1 a populous province with a town founds a realm (`realm-founded`, named after its capital or its people), which grows by taking in unowned kin provinces (`province-joined`), changes government (`government-changed`: chiefdom, kingdom, empire or city-state) and moves its capital when it loses it (`capital-moved`). Unrest builds in provinces ruled by another people, far from the capital or in turbulent worlds (the foreign-people rise is 0.01 a year, and unrest falls 0.01 a year), and a province at full unrest can revolt (`revolt`), founding a new realm; a realm left with nothing ends (`realm-fell`). `npm run gen -- --stats` prints the realms ever, alive at the present and the median lifespan. The targets and the tuning are in `docs/CALIBRATION.md`.
- Wars: from year 1 a realm that is not at war may declare war on a neighbour (a land border, or a sea link for a seafaring people) for a claim on kin (a realm founded less than 30 years ago is spared), a grievance, a strength advantage or a border dispute (`war-declared`, citing those motives). A war has one or two battles a year (`battle`, odds from the two levies and the terrain), ends in a peace for the attacker, the defender or neither (`peace`, after at most 15 years) and, when the attacker wins, passes the provinces it occupies (`province-conquered`); a realm left with nothing falls and a conquered capital is replaced. `npm run gen -- --stats` prints the wars, the wars per realm per century, the battles and the median war length. The constants, the targets and the spread over seeds are in `docs/CALIBRATION.md`.
- Names for the land and sentences for the record: when a people first settles a province (the cradles at year 0, then every settling), the landmasses of at least 1 000 km², the oceans and seas on its shore, the lakes of at least 2 cells and the rivers of 100 m³/s or at least 10 cells that it touches are named in the settlers' language (a quality with "land", a direction or quality with "sea", a colour with "lake", a colour or quality with "river"). Every event can be told as a plain English sentence built only from the record, with links to its own place, people, realms, settlements and wars (`describeEvent`, `describePlain`, `describeCause`); a realm is written by the government it had just before the event ("Kingdom of X", "X Empire"), a war is called "the war" once its realms are named, and a name's meaning as "'white ford' in Old Tessic". `--chronicle` prints each event's causes under it. `npm run gen -- --stats` prints how many features are named.
- History invariants: `checkHistoryInvariants(world)` returns the violations of the properties every history must have (event order, causes that are earlier events, capitals inside their realms, no province owned by or event involving a dead realm, nobody out of their life, no province overfed, settlements inside their provinces, snapshots that replay from the effects, unique names in the language of the people holding the place, wars that match the log, snapshots every 50 years and at the last year). The CLI runs it with the geography's on every world and exits with status 1 on a violation. `npm run gen -- --stats` also prints the languages, the settlements (ever, alive and by role, and the largest city) and the event count; `--chronicle [N]` prints the first N notable events (20 without a number) as plain sentences (a settlement's growth is notable only for a people's first city or a capital, and only the first or capital-taking conquest of a peace) and `--events` prints every event. The final figures and the variety of the histories are in `docs/CALIBRATION.md`.
- History on the generation screen: while the history runs, the step reads "Living through the centuries: Year 812 of 1500", and under the list a ticker shows the last 5 notable events as sentences. The core's progress events for the history stage carry `ticker` (at most 3 sentences per report) and the worker's `done` message carries a `WorldIndex` (events by realm, settlement, province, people and war, and a search entry for every name) built in 1 to 7 ms.
- Realm borders and settlements on the map: the atlas carries the political map of a chosen year (the timeline chooses it). Every living realm gets a watercolour tint band inside its edge, in one of eight tints chosen so that realms that touch while both live never share one, and an inked dotted border where it meets another realm or unowned land; provinces of one realm are separated by faint dotted lines from the fourth zoom level. Settlements show as villages (from level 4), towns (from level 2) and cities, a star on each realm's capital and a cross on ruins (from level 3), thinned to one symbol per 24 x 24 px. The borders are smoothed, follow the coast, and the layer is drawn tile by tile over the base map, keeping the previous year's tiles on screen until the new ones are ready. An overlay tile draws in under 16 ms at standard fit (`docs/PERFORMANCE.md`). The worker builds the overlay scene after the atlas and sends it in `done`.
- Names on the map: realms, the land and the waters, rivers, settlements and provinces are labelled for the chosen year, on a canvas of their own over the map, in the atlas serif with a paper halo and sized in true CSS px at any screen density. A realm shows its name in the government it has in that year, in spaced italic capitals at the farthest point from its edge and only where it fits; continents, seas, lakes, rivers and provinces are named only once a people has named them, and settlements only while they stand. Settlements show their names beside their symbols (capitals and cities of 20 000 or more at every level, other cities from level 1, towns from 2, villages from 4), rivers a straight name along their middle third from level 2, provinces in small capitals from level 3, an ocean one name for each 1 500 km of width. Placement is greedy by importance (realm, continent and sea, capital, city, river, lake, town, province, village; population or area breaks ties) over a grid of placed boxes, so no two names overlap and a capital is never lost to a lesser name; names are always their true size in CSS px at any screen density and the same window names the same realms at every density; a name the window cuts is clipped at its edge, and one that meets a control (the buttons, info panel, compass, scale bar or seed chip), is not drawn. The names that matter most are kept in view: a realm that is too narrow for its full name is named by the name alone, or over two lines, and a realm, continent or sea name that a control covers slides (a sea name only slides), and a realm or continent name that cannot slide moves to another stretch of its land, so the realms holding the most land and the biggest landmass are named in the first view of the standard worlds tested at 1280 x 800 and at 800 x 600; a name at the edge of the world is moved inside it. Placing the names of a level takes 5 to 13 ms at standard in Chromium, and up to 26 ms (best of three cold runs) with the machine loaded by four browsers (`docs/PERFORMANCE.md`).
- The timeline and the history in the hover panel: a labelled "Year" range from the dawn to the present with buttons for -10, -1, +1, +10 and Present and the text "Year 812" sits at the bottom of the map, with the seed chip under it. It works from the keyboard (arrows step by 1, Page Up and Page Down by 10, Home and End go to the ends), the year text is not read out on every frame of a drag (a status line says the year once a drag ends or a button is pressed), and a change of year is applied at most once per animation frame. The hover panel also names the province, "Ruled by" the realm as it was called that year ("No realm" before one takes the province, "Uninhabited" where no people lives), the people, and the settlement within 10 px of the pointer with its role and population in that year (a ruin as "Ruins of X"; only symbols that are drawn count). A year's state is built once and the last 8 are kept (`createYearStates`, `docs/PERFORMANCE.md`).
- Pages for everything on the map: click a settlement (the nearest drawn symbol within 10 px, the same one the hover panel names), a province, a lake or the sea and a page opens on the right (a sheet over the lower part of the map in a window narrower than 900 px, so the controls stay reachable). It gives the name as it is called in the viewed year, the meaning of the name, the key facts of that year, and the subject's events as sentences with links, those after the viewed year in a lighter solid ink under "Later" (4.67:1 on the parchment). There are pages for the world, realms, provinces, settlements, peoples, languages (with five sample words), wars, events and the land's features. Every link opens its page and, for a place, pans the map there; Back, Forward and Close work through the pages. An entity before its life says "Not yet founded — founded in Year N" (a war "Not yet begun") and shows nothing else, and after it says "Ended in Year N" (a settlement "Abandoned") with the facts of its last year; a province or a feature is not named before its name is coined. An event's page tells why: each cause is a link, an earlier event leads to its own page. The names the map draws keep clear of the panel. The world index also lists the events of each language and the notable events.
- Two behaviours of the pages to know: a single click on the map waits briefly (250 ms) before it opens a page, so that a double click zooms and opens none; and in a window narrower than 900 px the hover panel is hidden while a page is open, because the page sheet would cover its lower rows (the page gives the same facts).
- Search: a box beside New world finds any name of the world as it is called in the viewed year. Typing matches case- and accent-blind, a name that starts with what you typed comes before one that only holds it, and within each of those realms come first, then settlements (the most populous first), peoples and the rest. Each hit says what it is in that year ("kingdom", "empire", "city", "river"). A province or a feature is offered only once a people has named it, and a realm, settlement or people not founded yet can be found too (its page says "Not yet founded"), after those that exist, and what has ended ranks between them. A hit that is not standing says so in its kind: "city, from Year 37" before it is founded, "kingdom, until Year 109" after it ended, "ruin, until Year 212" for an abandoned settlement. The arrow keys move through the hits, Enter opens the first or the highlighted one, a click opens the one clicked, and Escape closes the list; a hit opens its page the way a link does and, for a place, pans the map there. The list shows 12 names at most, and the box tells a screen reader "First 12 names shown." when more matched. Search is also the keyboard way into the pages. A search takes under 3 ms on a standard world (`docs/PERFORMANCE.md`).
- `npm run gen -- --history-years N` simulates N years of history (100 to 3000) instead of the size's default.
- The determinism end-to-end check now covers the history: a tiny world and a standard world with 600 years of history are digested in Chromium, Firefox and WebKit and compared with Node's digest of the whole world (geography, provinces, peoples, languages, names, every event, snapshots, settlements, realms and wars).

### Changed

- The app's version is 0.2.0 (the first release with history).
- The generator version is 0.2.0: worlds differ from 0.1.0 for the same seed, because the world digest now covers the land, the provinces and the society and the history adds a society to every world; the geography is unchanged (`geographyDigest` keeps its value for every seed). The golden digest of tiny `palimpsest-golden` is pinned for 0.2.0.

## [0.1.0] - 2026-12-08

### Added

- Deterministic math functions (`sin`, `cos`, `atan2`, `exp`, `log`, `pow`) so the same
  seed gives the same world in every browser.
- Named random streams and a stable hasher for world digests.
- Seeded gradient noise with fractal and ridged sums.
- The cell mesh: clipped Voronoi cells over a jittered hex lattice.
- Generate a world's geography from a seed: a few irregular continents with ranges and
  coasts, eroded terrain, climate (temperature and rain, with rain shadows behind mountains),
  lakes and rivers that reach the sea, a basin or each other, biomes, and a list of
  continents, islands, seas and lakes. `npm run gen -- --seed <seed>` prints a digest,
  statistics and per-stage timings, and checks the world for consistency.
- A start screen with a **New world** button, a size choice (Standard, or Deep, which is slower
  and richer) and an optional seed. Leave the seed empty for a random one; a seed that is not
  accepted is explained next to the field.
- A generation screen that lists the stages as the world is made, with a live elevation
  preview in parchment and sepia tones. The page stays responsive while the world is
  generated, and **Cancel** returns to the start screen.
- The map view: once a world is generated it fills the window, and you can pan (drag or
  arrow keys) and zoom (wheel, double-click, `+` and `-`) over it. A quiet **New world**
  button returns to the start screen.
- The antique-atlas base map: coasts with water-lines, lakes and rivers drawn as ink linework
  on mottled parchment. Coasts follow the 0 m contour with natural detail, and dense river
  combs are thinned until you zoom in; every river ends on the coast or lake it flows into,
  and no two shores cross. The generation screen
  has a ninth step, "Drawing the map".
- Terrain symbols on the map: mountains, hills, forests, marshes, dunes and ice, drawn in ink
  like the reference atlas and thinned as you zoom out, so a range stays a range at every zoom
  and symbols keep off coasts, lakes and (for mountains) rivers.
- The map screen: a scale bar in kilometres that follows the zoom, a compass rose, and a hover
  panel that gives the biome, elevation, temperature and precipitation under the pointer, the
  river's flow where there is one, and the depth of the sea or the surface height of a lake.
- End-to-end tests (Playwright) that check the same world gives the same digest in Chromium,
  Firefox, WebKit and Node, and exercise generating, hovering, zooming and cancelling.
  The comparison covers a tiny world and a standard-size one that has endorheic lakes and dry
  basins.
- A quiet chip at the bottom of the map shows the world's seed, size and generator version, as
  selectable text.
- Zoom in and Zoom out buttons, and pinch-to-zoom with two fingers (which also pans), so touch
  screens can zoom both ways.
- The release workflow publishes the GitHub Release only after the Pages deploy succeeded, and
  each job holds only the token permissions it needs (setup in CONTRIBUTING.md).
- The generation screen announces the current step to screen readers.
- Documentation of the "Drawing the map" step's time and payload size in PERFORMANCE.md.

### Fixed

- The conventions check no longer fails on the first push to a branch.
- A map tile that fails to draw no longer blanks the map: the others still draw, the coarser
  tile stands in, and the error is logged once.
- Zooming out after a long visit at deep zoom no longer shows bare parchment: the two coarsest
  tile levels are kept in the cache for good.
- The map canvas is sharp at a fractional display scale (it takes the browser's own device-pixel
  size), and a touch drag is no longer lost when a second finger is lifted.
- A coast or lake outline that cannot be drawn is reported in development builds instead of
  being dropped silently.
- The golden digest test is keyed by the generator version and says so when a version has no
  entry; the size table is frozen; and the documentation of the plate warp, the tile cache and
  the invariant tests now says what the code does. The Node requirement is 24 or newer.

## [0.0.0]

### Added

- Initial setup: npm workspaces (`core`, `explorer`, `tools`), strict TypeScript,
  ESLint with determinism rules for `packages/core`, Prettier, Vitest, and CI.
