# The globe

`packages/explorer/src/globe/` draws a planet as a ball that the reader turns, in any year and in every view of the map. It belongs to version 2.0. Until that is out only `?size=planet` in the address leads to one. Up close a land of a planet is a flat world of its own, a [sheet](geography.md#the-sheets-of-a-planet), and the map draws it over the globe.

What a planet looks like is split in two. What stays the same in all its years is painted once (`paintFaces`, about 7 s for a planet). What a year or a view changes is two small tables of colours, about 130 KB. So the globe turns while the years go by.

## The faces

`paintFaces(world, size)` (`faces.ts`) paints the planet as six square pictures, the sides of a cube seen from its middle, with `size` dots along a side. Dots are as far apart in angle, so they are about as wide everywhere: 5 km on a planet with 2,048 of them. For every dot a picture holds the province, how far the nearest shore is, the climate or how deep the sea is, and how the light falls.

- **Shores.** A dot counts the land among the cells around it, the nearer the more. The shore runs where half of it is land, so coasts are smooth and not made of cells. How far it is from every dot is kept to a 32nd of a dot close by. From that number each px works out by itself how much of the coast's ink lies on it, and the lines at sea and the bands of the classic look come from it too: they are as sharp from afar as up close.
- **Hills.** The cells of a planet are 9 km wide. Between them there are hills from noise, high ones where the ground is high. The light comes from the upper left, as on the tiles.
- **Levels.** Each level has half as many dots along a side as the one before, down to 128. A dot of it shows what most of its four do, or their mean. A lake that is less than six dots wide is left out there: from afar the ink of its shores would fill it, and a land of small lakes would be a land of blots.
- **Rims.** Every side goes on a little beyond its edge, a 64th of its width. Whoever looks around a dot never has to change sides.
- **Paper.** Blotches, stains and the places where the paint is thin come from pictures of the same kind, which are the same for every planet.

## Rivers and ways

`globeLines(world)` (`lines.ts`) gives all lines as points on the sphere.

- **Rivers.** A quarter of them is ever shown, and fewer from farther away. A river is held against those that end within 1,000 km, so every land shows its largest and not only the wettest one.
- **Ways of trade.** A route goes from market to market through the seats of the provinces between, but for those far out of its way. A `Guide` finds the ways over the cells. A road looks for even ground, so it runs along the foot of the mountains and through the passes. It goes round bays and lakes, and takes a ship where that saves much of the way or where no land joins the two sides. A ship goes straight or round what lies between. Goods of a route that goes mostly by sea stay on board from the first port to the last.

## Colours and looks

`colours.ts` makes the two tables: `provinceColours` for the regions (provinces, or climates in the land view) and `wayColours` for the routes. They come from the same `ViewColouring` as the map's own layers, so a realm has one colour everywhere. Next to its colour a region has marks: a vassal's hatching, whether the entry of the legend that the reader points at has it, and whose land it is.

`paintsOf(look)` (`look.ts`) says how strong everything is, for both painters, from the palettes of the map. `GlobeLook.under` names a sheet that lies on the globe and how far the globe has unrolled under it: at 0 it is a ball, and at 1 every place is where the sheet has it.

## Two painters

`createPainter` takes the graphics card where there is one, and else a plain canvas.

- **The card** (`painter-gl.ts`, `globe-shader.ts`) draws one triangle over the whole view, and every px works out what it sees. It looks once into the pictures, at the level that fits, filtered along the slant of the ground. It works out each edge from distances and not from many looks, and still every edge is smooth. The sixteen dots around tell where a border runs. How near another colour is comes from a small picture that is painted anew with every table, and read from afar. Lines are ribbons, bent by the card with the ball. A card can lose all it holds, and then everything is laid on it again.
- **The plain canvas** (`painter-canvas.ts`) stands in when the card is missing or only a slow stand-in for one. It paints dot by dot, at most 1,000 px a side and 500 while the globe moves, and the browser makes the picture larger. Edges are plainer. Away from them both pictures are the same to 2 of 255, and a test holds the colours against the palette.

## What a name lights up

A name in a page, in the tour or in the search shows on the globe what it means, as on a flat map, and so does an entry of the legend. What that is for each kind comes from one table for both ([map-drawing.md](map-drawing.md#whos-who-the-highlight)). `lightOnGlobe` (`lights.ts`) gives it as places on the sphere.

- **Lands and routes** are the painter's. `markedLands` tells it which province belongs to which of at most four outlines (`MOST_OUTLINES`), and `markedWays` which routes are lit. The card finds an outline as it finds a border, so it is as sharp from anywhere. A dashed one is broken by a pattern that lies on the ground.
- **Rings, the crosses of battles and the way of a treasure** are drawn on the canvas of the names (`draw-lights.ts`). The way runs straight over the ground from one owner to the next. On a sheet it follows the roads.
- **Names.** What is lit has its name where the globe has it anyway, or else over its place. When all of it lies behind the globe, an arrow at the rim says which way to turn it.
- **Under a sheet** the globe marks only what the sheet has none of.

## Turning it

A `GlobeCamera` (`globe-camera.ts`) is the place in the middle, the way up on the screen, and how many km a px stands for. A drag keeps the place that was taken hold of under the pointer, over the poles too. When the globe comes to rest, north turns up again. Zooming keeps the place under the pointer, unless a pole is too near for north to stay up. Arrow keys stop just short of the poles.

`GlobeView.tsx` is the globe on the page. Following the size of the window, the gestures, the ring that the keys aim with and the keys themselves are the map's own (`follow-size.ts`, `gestures.ts`, `aim.ts`, `map-keys.ts` in `src/map`). It draws a frame only when something changed. `onDrawn` tells when a year is on the screen, so that years play no faster than they are seen.

## Names

- **Where they may stand** (`sites.ts`). The middle of a land or a realm is the place deepest inside it. Those of lands and waters are found once, those of the realms for every year.
- **Which ones stand** (`globe-names.ts`). `createGlobeNames` has the wordings and the sizes of the map's labels. It sets the names of a year for a zoom, the weightiest first, and leaves out those that would touch another. The globe can turn under them: they lie on the ground, level with the parallels. Only another year or a zoom step sets them anew, while years play every 150 ms at most.
- **How they are drawn** (`draw-names.ts`, `letter-sheet.ts`). A name that stays glides to its new place, others fade. Each letter is turned with the ground and becomes paler towards the rim. A browser needs too long to draw hundreds of turned letters in every frame, so they are drawn once on a sheet and copied from there.

## The lands up close

`ui/PlanetStage.tsx` is a planet on the screen: the globe, and over it the sheets of its lands (`src/sheets/`), each with the map of a flat world.

- **When one opens** (`passing.ts`). The sheet whose lands lie nearest to the middle of the view opens once no more than 0.785 of the planet's radius is in view (`OPENS_AT`), 5,000 km of one as large as the Earth. It closes only from 1.02 on (`CLOSES_AT`), so that no view lies on the edge between the two. `sheetCamera` and `globeCamera` lead from the view of one to the same view of the other.
- **How it comes up** (`passage.ts`). It fades in within 400 ms (`PASS_MS`), while the globe unrolls under it until every place lies where the sheet has it. The next sheet comes up over the last, which goes once the new one is there. One that is not all drawn yet comes up after 600 ms all the same (`WAIT_MS`).
- **Moving it** (`steering.ts`). A hand moves the open sheet as it moves a flat map, and the globe turns along underneath. At rest the sheet lies upright.
- **Where it comes from** (`sheet-client.ts`). The page cuts it out of the planet, a few milliseconds at a time, and a worker of its own makes the map and draws its tiles. All sheets have their colours from the planet, so a realm looks the same on each. Two are kept (`KEPT`), since each takes some 300 MB. Once the globe has rested for 0.7 s (`AHEAD_MS`) the sheet under the middle of the view and the next one are made ready, and so most lands open at once. Another takes two or three seconds. After 0.4 s a line above the timeline says that it is being drawn, and one that cannot be drawn says so there, too.
- **What the screen asks for** (`ui/planet-goals.ts`). A flight to a place, a thing or the whole globe becomes a view of the planet and the sheet it lies on. It waits over its place until that sheet is there.
- **Towns.** The plan of a town lies on the sheet of its own land, though a neighbouring one may show the town at its rim.
