# Palimpsest: the visual update (1.4)

The owner approved this design on 2026-12-25. It changes how the map is drawn and read, and nothing of what it shows: seeds make the same worlds, and `GENERATOR_VERSION` stays 1.3.0.

## 1. Intent

A tester found the map hard to read: a cream land with faint colours along the borders. The owner looked for the densest and the richest provinces and could not find them. Both were right. At the opening zoom of 1.3 the colour of a view covers 28 to 42 % of the land that has a value, and 8 to 14 % once you zoom in; the rest is the colour of the climate, which no legend explains. The two densest steps of people cannot be told apart as drawn, and wealth is told per realm, so a whole empire has one colour.

After this update, somebody who has never seen the app finds the densest and the richest provinces within seconds.

### Anti-goals (failure even if everything works)

- A legend that has to be learned. Point at an entry and see it; click and see only it.
- A colour that means nothing. On a painted map every colour is in the legend.
- A page that stutters. The limits of `docs/PERFORMANCE.md` hold in both styles.
- Another world for a seed, or a kept world that no longer opens.

### Where version 1.4.0 stands

How different two colours look is given in CIEDE2000, as drawn on the map: 1 can just be seen, 10 is seen at a glance.

- **Colour.** On a painted map the whole land of every realm, faith, people and step wears its colour, where 28 to 42 % of it did at the opening zoom and 8 to 14 % close in. What stays plain has nothing to tell.
- **Steps.** The two densest are 8.7 apart. They were 4.7 in the middle of their band and 2.4 at its inner edge. No two neighbours are nearer than 6.4, or 5.9 for eyes weak in red or green.
- **Tints.** The two most alike of the twelve are 10.8 apart, and 6.2 for eyes weak in red or green. Among the eight of 1.3 it was 5.6 and 0.3.
- **Names** have a contrast of at least 5.5 to 1 on every colour, where 4.5 was the goal.
- **Legends** answer in all seven views, to the mouse, a finger and the keyboard. An entry lights up in 5 to 25 ms.
- **Time.** The limits hold in both styles: the middle tile of a painted map takes up to 4 ms, where 16 are allowed. A town's page shows its plan 0.1 to 0.2 s later than in 1.3 ([PERFORMANCE.md](../PERFORMANCE.md)).
- **The same worlds.** Seeds make what they made with 1.3.0, and a world kept in any format since 0.3.0 opens.

Not known yet is whether somebody who has never seen the app finds the richest provinces within seconds. Only such people can tell.

## 2. Painted or classic

Painted was a view of its own, and could show nothing but realms. It becomes a **style**, a switch beside the view, and every view has both:

- **Painted**, the first a visitor sees: plain land with light and shade on its hills, blue-grey water, and the whole land of a group in its colour.
- **Classic**, the atlas as it was: land in the colours of its climates, with small hills and forests, parchment water, and bands of colour along the borders.

The key `P` turns from one to the other. The views keep the digits, so Faith to Trade move down by one (3 to 7 become 2 to 6).

- **Remembered.** The reader's choice is kept in the browser and opens the worlds to come. A browser that keeps nothing opens them painted.
- **In links.** `style=classic` when the map is classic, nothing when it is painted. A link shows what its writer saw, whatever the reader's own choice, and does not change that choice. A link of 1.3 to the painted view (`view=painted`) opens the realms, painted, as it did.
- **Everywhere else.** A new world takes shape on the land and water of the style its map will open in, and the small pictures of kept worlds are painted.

## 3. Every view filled

In the painted style the land of every group is filled with its colour, not only that of a realm. For that the outlines are joined by the groups of the view.

- **Steps** (people per km², wealth) are one hue that grows steadily darker, and neighbours are clearly apart as drawn on the map, not only in the palette.
- **Tints** (realms, faiths, peoples) can be told apart by people who see little red or green, too. A test works that out from the palette. None of them is taken for water. There are twelve instead of eight, since with eight some neighbours and many entries of a legend had to share one.
- **Vassals** wear the colour of their overlord with fine lines through it. A paler colour looked like that of another realm.
- **Realm borders** stay easy to see in views that are not about realms: one sees where the dense land is and whose it is.
- **Names** keep a contrast of at least 4.5 to 1 on every fill.

Classic stays as it is, with the climate's colours, but wears the new steps and tints.

## 4. The legend as a tool

The same rules in every legend:

- **Pointing** at an entry, or giving it the focus, fades the rest of the map and strengthens the entry's own colour. It never runs over names. A finger does not point: it taps.
- **Clicking** it, or a tap or Enter, leaves only that in colour. "Show all" and Escape bring everything back, and so does a second click. The choice survives a change of the year; an entry that has nothing in a year stays chosen and says so.
- **A small arrow** beside an entry opens its page. Until 1.3 a click on the name did.
- Entries are known by what they are (this faith, this step), never by their colour or their place in the list.
- The first entries of a legend never share a colour. "And 15 more" opens the whole list.

The political view gets a legend of its realms, each with its vassals. In the trade view the kind of goods isolates its routes, and single goods keep their links; the other routes stay as thin lines, for a route makes sense only in the net. A chosen entry fills its land in the classic style too, or nobody would find it there. A chosen realm that falls under another keeps its own colour, so that its whole history can be watched.

A step of density means the same in every year, and a fifth of wealth is a rank within the year. The legend says which.

The number behind a view's colour leads the panel under the pointer: people per km², or wealth per person and in all. The town's own population does not pass for it.

## 5. Wealth by province

Wealth counts what the people of a province **have and sell**, not what the land could give: of each good what the province itself uses, what its market carries away, what its towns make, and its share of the trade that passes. The figures are the model's own (`FOOD_SOLD` and `WEALTH` in `history/economy.ts`). It is worked out from what a world records, so no event changes, nothing new is saved, and worlds kept from before 1.3 have it as well.

How it is reckoned (`provinceWealth`, described in `docs/architecture/history-systems.md`): what they use of their own, what they sell at the market they reach most cheaply, their towns' share of what a realm earns from the routes that pass, less the food they have to buy. What everybody eats is left out, since it would make the total a map of people. So wealth is what is left beyond the food, and it is told in food: "87 days of food" for each person, "food for 27,000" in all. It can fall below nothing where the land feeds nobody.

It is shown per person first, with a small switch to the total. Pointing at a province shows both, with its rank, and its page says what the wealth comes from. What a realm has put by is another thing, and is called its treasury.

Looked at in five worlds: the richest per person are great markets and the lands of silk, sugar, salt and grain; the richest in all are crowded coasts with a market or a craft. Empty land beside a road is not among them.

## 6. The land, and a key to the signs

- **The land** is a view of its own (key `7`), with a legend of its climates and the share each has of the land. Painted leaves the climate's colours out of the other views, and this keeps them within reach. Its colours lie over the small hills, woods and dunes of the atlas, and borders, roads and the names of realms stay away: rivers, ranges and lakes are named first.
- **The key** lists the signs that are drawn at the current zoom, with the same small drawings: capital, city, town, village, ruin, landmarks, vassals, borders, roads and sea routes. It is folded under the legend and opens in its place. It works as the legend does: pointing at a sign lifts all of its kind off a pale map, a click keeps them so. The signs of the ground (hills, woods, rivers) are only named.

## 7. The timeline

A button, or the space bar on the map, plays the years and stops them: thirty in a second, so 1,500 years take less than a minute. There is one pace, since the thumb and the steps cover the rest. Taking hold of the timeline stops them; an open page, or a town's plan, follows along. Where less motion is asked for, the years move in larger steps, without a glide.

The line under the thumb is drawn like the frame of an old map, dark and light from century to century, with a few figures. Marks of events that touch become one with a count, and a click on it lists them. All of a page's events are marked, no longer 40 at most, so that the count is right.

## 8. The phone

What a finger must hit is at least 40 px high. The map slides so that the place that was tapped stays in sight above its page, and only if the page would hide it; when the page closes, the map comes back by as much. The same goes on a computer, where closing a page used to move the map even if opening it had not.

The legend folds, and leaves the world free; it folds again once something is chosen in it. "Zoom in" and "Zoom out" are a + and a −, which makes room for the view and the style beside them on every screen. A phone on its side has its page at the side and its timeline in one row. A page that can be pulled to several heights is left out: it costs much, and the map moving out of the way does the same for the reader.

## 9. The first screen, menus and pages

- A real map behind the title: one land at four years of its history, which go by once, from the first chiefdoms to the realms of the present. The title stands on its open sea, in a frame like that of an old map. A button opens that world. An icon and a description for the browser's tab.
- Making a new world comes first, then the settings and the way to a file, then the kept worlds, each with "Open" as its one plain button.
- Five sizes of text, one accent colour for what is selected, italics for names only. The accent is the red ink of old books, used sparingly: what is chosen, the year, how far a world in the making has come, an error.
- The paper of the panels, the ink and the sizes have one name each, and a test keeps every rule to them. There used to be 17 sizes and fifteen shades of the same paper.
- The headings on Records, realms and trade routes, which lost their looks to a misplaced rule, are repaired.

## 10. Roads

Roads ran straight from place to place and broke off wherever that led over water: in one world looked at, half of the land routes had gaps. Now they look for their way. A road goes round a bay or a lake; where the bay is deep, it takes a ship, dotted as sea routes are, when that saves more than loading and unloading costs (60 km of road, the figure by which the core lets its merchants choose). It keeps a little off the shore and turns in curves, not corners. Only the drawing changes: which markets trade, through which provinces, and how much stays with the core.

## 11. Towns where the map has them

A plan made up its own shore: a straight coast on the side where the map has the sea, and a river through the middle. A small island lost its shape on the way from the map to its village and shrank from 5 km to a few hundred metres.

- **A plan is a piece of the map.** Its shores and rivers are the map's own lines at their real size, with coves and bends that a map has no room for. An island is there whole. Zooming in ends where it was aimed at, and the coast on the map becomes the coast of the plan under the reader's eyes.
- **Signs stand where the towns are.** A harbour town with a river stands at its mouth, a river town on its bank. Rivers that leave a lake begin at its shore.
- **Towns opened before.** The promise is that nobody finds another town where they have been. It holds for every place inland. A place by the water that was opened before 1.4 is laid out once more: the old plan would lie across the new coast, and it is what was wrong. Its history is the same, its streets are new, and its families and tales may be other ones.

## 12. Towns drawn as well as the map

Beside the new map a town looked unfinished: one flat ground, water in the colour of the land, streets hardly darker than the grass, every roof the same brown, trees as plain circles, empty markets. The owner asked for nicer textures, for the faults of rivers and roads to go, and for better small drawings, none of them made by a picture generator. So all of it is drawn by code, from the shapes a plan has.

- **The land** has light and shade, the colours of its climate, woods with crowns, and fields in strips between hedges.
- **The water** is that of the map the reader comes from, with sand, water-lines and a deep middle. It is the one thing that differs between painted and classic, so that the coast does not change its colour on the way in.
- **A harbour looks like one**: quays with goods on them, piers, ships that lie there or sail, boats on the sand.
- **Houses** differ from people to people, as before, and now from roof to roof. Gardens lie behind them.
- **Great buildings** can be told apart: every faith has temples of its own kind, a palace lies round a garden, walls have towers and gates.
- **Squares** are paved in a city, with a fountain, and a market has its stalls.
- **The closer, the more**: strokes, setts, chimneys and battlements come in where they can be made out, and nothing jumps.

What was wrong in how a town is laid out: roads ran side by side in pairs, bridges slanted along their river, some harbours had nowhere to land, and fields lay on one another and under walls. New plans are free of that. A place inland that was opened before keeps its plan, faults and all, and is only drawn anew: nobody should find another town where they have been.

## 13. Considered and left out

- **A dark mode.** The drawing code holds over a hundred colours, and a dark frame around light paper helps little at night.
- **Taking the climate's colours out of classic too.** With every view painted, a classic map without its colours would be a worse copy of it.
- **More views** (governments, languages, inventions, ruling houses, plagues). Each needs colours, a legend and both styles; the land is the one that keeps something reachable.
- **Wealth per km².** It is the map of people once more.
- **The chosen entry in the link.** One more thing that can go wrong in a link, for a click saved.
