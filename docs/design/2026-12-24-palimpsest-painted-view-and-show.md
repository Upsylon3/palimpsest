# Palimpsest: the painted view, and generation as a show

The owner approved this design on 2026-12-24. It fills in §5.2 and the painted view of §9 of the main design (`2026-12-05-palimpsest-design.md`). Both were tried with rough code first; the numbers are from that trial, on the machine of `docs/PERFORMANCE.md`.

## 1. Intent

**The painted view** answers one question at a glance: who rules where. Today's political view shows a realm by a band along its border, so on a large realm you have to follow the border to know where you are. Painted, the whole realm has its colour.

**The show** makes the wait worth watching. Today a new world is a small still picture and a list of thirteen steps. Instead the map forms in front of you, at the size and in the place it will have when it is done.

### Anti-goals (failure even if everything works)

- A painted view that hides the land. The mountains must read through the colour.
- A show that you wait for. Making a world takes as long as it does now, and Cancel works at every moment.
- A page that stutters, on a phone too.
- Another world for a seed. The generator only tells more about what it does; `GENERATOR_VERSION` stays 0.5.0.

## 2. The painted view

An entry of its own in the view switcher, **Painted**, right after **Political**, which stays the view a world opens in. The digit keys follow the list, so Faith to Trade move up by one (2 to 6 become 3 to 7). Links name the view, not the key, and keep working.

**What you see**

- **Washes.** Each realm in one of the eight tints it has today, transparent, with a darker rim where the paint gathers at the border, and slightly uneven like pigment on paper. A vassal has its overlord's colour, paler, inside a border of its own. Land that nobody rules stays bare paper.
- **Shaded terrain** in place of the small mountains, hills and trees of the atlas: light from the north-west on the real heights, with natural detail between the cells, so it holds from the whole world down to the closest zoom.
- **A pale blue-grey sea,** and lakes, so that land and water part at once. The water-lines, the inked coast and the rivers stay.
- Everything above it stays as it is: borders, roads, towns, names, highlights and the timeline.

**How it is drawn**

- The shaded land is a second look of the base tiles, drawn by the tile worker like the first: about 3 ms more for each. The heights travel with the scene as a small grid (1 to 5 MB, 35 ms to make for a standard world, 110 ms for a deep one).
- The washes are part of the layer over it, which already follows the year, so the timeline moves them as it moves the borders: about 1 ms for each tile.
- The borders along a coast get the exact line of the drawn coast. Today they can be a few pixels off at the closest zoom, which nobody sees in a band and everybody would see in a wash.
- While one look replaces the other, the old tiles stay until the new ones are there.

## 3. The show

**What you see**

1. **The land rises.** The first heights come out of the sea as the water goes down, then wear down to their final shape.
2. **The rivers run** from their springs to the sea, the lakes fill and the coast is inked.
3. **The peoples spread.** Each has its name on its homeland and a pale wash over the land where it lives.
4. **The realms grow.** They take their land in full colour, with borders, and swell, shrink and break apart as the centuries pass. Towns appear as dots.
5. **The finished map takes its place** with a short fade. It is the same map, at the same size, in the same place.

Below it one panel says the stage, the year, about how long is left, with a bar, and the last three events, with Cancel. It replaces the list of steps.

**How it works**

- The worker tells the page more than it does now: the heights twice, the lines of the coast, lakes and rivers once, the borders of the provinces once, then every ten years who owns and who lives in each province. That is a few kilobytes at a time.
- The page draws it with the code of the painted view, at most once a frame and always the latest state, so a slow phone skips years instead of falling behind. On a fast computer the picture may stay up to a second behind instead, or the land would have no time to rise; the worker never waits for it. A frame takes 2 to 6 ms.
- The lines of the map are built before the history now instead of after it. It is the same work at another moment. The extra work is about 100 ms for a standard world, 2 to 3 % of its time.
- **The time left** starts from what a world with these settings usually takes and is corrected by how fast this one goes, so it suits a slow computer after the first second. It is told roughly: "about 20 seconds left", then "nearly there".
- The colours that a realm has on the finished map depend on all its neighbours in all of history, which nobody knows yet. During the show a new realm takes the tint that is used least around it; some change in the last fade.
- With reduced motion nothing rises, runs or fades: each stage simply appears.
- A kept world and a file open as they do now, with their picture.

## 4. Considered and left out

- **Washes over the atlas symbols.** Cheaper, as it needs no second look of the tiles. But the symbols and the colours fight for the same place, and the map gets restless exactly where it should become clear.
- **A painted look for every view** (faith, peoples, wealth…). It would work, and it can be added later without redoing anything. One view first.
- **A parchment sea in the painted view.** It matches the atlas better. The blue-grey one is clearer, and changing it later is one colour.
- **The show on pixels,** as today's preview: simpler, but blurred, and it would not join the finished map.
- **The names of realms during the show.** A standard world lives 1 500 years in about three seconds; the names would only flicker. The events name them.
- **A slower show.** The timeline already plays the history again at any pace.

## 5. Checks

- A province has the colour of its realm in the painted view, and follows the timeline.
- The show reaches the finished map, and Cancel works while the history runs.
- The two timed browser checks that exist hold for the painted view too: the time of a tile, and the page answering while a world is made.
- A world is the same with and without the show, byte for byte.
- By eye, on a computer and on a phone: a standard and a deep world, a crowded one and an empty one.

It goes out in two releases: the painted view (v0.7.0), then the show (v0.8.0).
