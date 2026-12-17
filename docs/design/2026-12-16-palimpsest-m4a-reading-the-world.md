# Palimpsest: reading the world (milestone 4, phase A)

The owner approved this design on 2026-12-16. It adds a first phase to milestone 4, before the narrative layer. It extends §5.4 of the main design (`2026-12-05-palimpsest-design.md`), whose order of work (§10) now lists this phase.

## 1. Intent

A 0.3.0 world holds rulers, houses, wars, faiths, peoples, trade and plague for every year, but it is hard to read. The owner says that working out who's who is still a nightmare, despite the shorter names. Everything is drawn on the map at once, and the name you are looking for may not be drawn at the current zoom. The data exists; the explorer does not yet help you find it, link it to the map or see its shape.

This phase makes the world readable. Every name in text can be found on the map. Every year in text can be visited. The map can show what you are asking about (faith, peoples, wealth, population, trade), and a few summaries and charts show the shape of the history at a glance. The narrative work later in M4 builds on this: the guided tour and the story detectors need a map that can point at things.

## 2. Goals, non-goals, anti-goals

### Goals

- **Who's who.** Hovering any linked name in text lights it up on the map, wherever it is and whatever the zoom, and a short card says who or what it is.
- **Years.** Any year can be typed into the timeline, and every year in text is a link that takes the timeline there. You can step back to where you were.
- **Views.** The map can colour the world by faith, peoples, wealth, population or trade as well as by realm, each with a legend.
- **Summaries.** The world page says how the world stands in the viewed year and ranks its realms; pages show charts of their subject over time.

### Non-goals

- No change to any world. The generator stays at `0.3.0`, the digest is unchanged, and every 0.3.0 link opens the same world.
- The painted political view (M6), town plans (M5), the text grammar, "why?" expansions, story detectors and the guided tour (later in M4).
- A phone layout. Desktop first, tablets should work, as in §2 of the main design.

### Anti-goals (failure even if everything works)

- **A map that jumps around.** Hovering never moves the camera. Only a click that opens a page moves it, as it does today.
- **A highlight that lags.** A highlight that appears after the pointer has moved on is worse than none.
- **Clutter.** Permanent outlines, a legend that covers the map, or marks everywhere on the timeline. Each addition stays small and quiet when not in use.
- **Colours that disagree.** A colour chip in text that does not match the colour of that thing on the map in the current view.
- **Losing your place.** A view that hides where the realms are. Realm borders stay drawn, thin, in every view.
- **Text that reads like a form.** Rankings and charts are tables and figures, not sentences.

## 3. Constraints

- `packages/core` stays DOM-free and deterministic. The only core change is to the text builders, which do not change any world (§5.3).
- Performance on a standard world, on the machine in `docs/PERFORMANCE.md`:
  - A highlight is drawn within the frame in which the pointer enters the name: the largest realm's outline at fit in at most 4 ms.
  - Switching views repaints the overlay tiles within the existing budget of 16 ms per tile (median).
  - A page with charts opens in at most 50 ms more than it does today.
- Keyboard and screen readers: focusing a link does what hovering does. Every new control has an accessible name. The hover card is described by the link (`aria-describedby`), not read on every pointer move.
- The atlas style holds. Highlights are ink and a soft wash, not neon. View colours are muted watercolour bands like today's realm bands.
- No new runtime dependencies. Charts are drawn as SVG by hand.

## 4. Approaches considered

**The highlight.**

- **A layer drawn on top of the tiles each frame** from geometry the explorer already holds (province border chains, settlement and landmark points, route lines), transformed by the camera. _Chosen._ It is instant, it can draw a name the label placement left out at this zoom, and it never touches the tile caches.
- Repainting the overlay tiles with the highlight baked in: every hover would throw away and redraw dozens of tiles, so the highlight would lag and flicker.
- An SVG layer over the canvas: a second copy of the camera transform, and thousands of path points per realm in the DOM.

**The views.**

- **The overlay colours each province by a key the view picks** (its realm, faith, people, a wealth or density step) instead of always by its realm. _Chosen._ It reuses the border chains, the bands, the tile cache and the tile worker. A view change repaints the overlay tiles once, as a year change already does.
- A separate fill layer under the overlay: more code, and flat fills depart from the atlas style.

**The charts.**

- **Sampled at the history's snapshots** (every 50 years) and the present: about 30 points for 1,500 years, read without rebuilding any state. _Chosen._
- A state for every decade with `stateAt`: 150 states of about 5 ms each, 0.75 s per chart, far over budget.
- Series computed in the worker at generation: a bigger `done` payload for every world, whether or not anyone opens a chart. Possible later if the snapshots prove too coarse.

**Years in text.**

- **The core's sentence builders mark years** as their own part (`{ year, text }`), as they already mark names. _Chosen._
- Finding years in the finished strings with a pattern: fragile, since numbers also appear in counts, and a name could contain "Year".

## 5. The design

### 5.1 Who's who

**Hover to highlight.** Pointing at a linked name lights it up on the map, as of the viewed year. This works for names in a page's text, facts and event lists, search results, the legend, the world page's summaries and the timeline's event marks. The map does not move. Taking the pointer off the name clears the highlight, and focusing the link with the keyboard does the same as hovering. What lights up:

| Kind                                             | On the map                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| Realm                                            | the outline of its provinces in that year, in ink with a soft wash, and its name |
| Province                                         | its outline and its name                                                         |
| Settlement, landmark                             | a ring around its symbol and its name                                            |
| Trade route                                      | its line, drawn bold                                                             |
| Ruler, character                                 | the realms they hold in that year; with none, a ring at their place              |
| House                                            | the realms its members hold in that year                                         |
| War                                              | both sides' realms in two inks, and its battle sites as small crosses            |
| Faith, people                                    | the provinces that hold it in that year                                          |
| Language                                         | the provinces of the peoples who speak it                                        |
| Event                                            | a ring at each of its places                                                     |
| Mountain range, sea, lake, river, other features | its name at its label site, with a ring                                          |

- The name is drawn at its usual label place in the highlight ink, even where the label placement left it out at this zoom.
- A thing that does not exist in the viewed year (a realm not yet founded, a town already abandoned) is drawn dashed where it was nearest in time: its first year if it has not begun, its last if it has ended.
- **Off screen:** if what is lit lies outside the visible map (not under the page panel), an arrow at the edge of the map points toward it, with its name.

**Hover card.** After the pointer rests on a name for about 400 ms, a one-line card under it says who or what it is in the viewed year: "Te the Pious · Emperor of Bomemä since Year 1489 · House Yuke", "Bomemä · empire · 41 provinces · capital Nyucoshä", "Year 1491 · conversion". It is built from the facts the pages already compute. It disappears when the pointer leaves.

**Colour chips.** A name in text is preceded by a small chip of the colour that thing has on the map in the current view: realm names in the political view, faith names in the faith view, people names in the peoples view. A chip is never shown for something that has no colour in the current view.

**Follow.** While a page is open, its subject stays faintly outlined on the map (lighter than a hover) as you move through the years, so you can watch a realm grow and shrink or a faith spread. A hover is drawn over it.

### 5.2 Years

- **Typed year.** The year shown on the timeline is a button. Clicking it, or pressing `Y` while the map has the focus, turns it into a number field. Enter goes to the year typed, clamped to 0 and the present. Escape or leaving the field puts it back.
- **Year links.** Every year in text is a link that moves the timeline to that year: event list years, facts ("since Year 1489", "Year 1204 to 1261"), war years ("(812-830)" goes to the first) and years inside chronicle sentences. The page stays open and now reads as of that year.
- **Back and forward.** Following a year link or entering a typed year is recorded in the page history, with the page that was open. Back returns to the year and the page you came from. Moving the slider or pressing a step button is not recorded.
- **Event marks.** The open page's events show as small marks on the timeline's track: at most 40, the notable ones first. The world page's marks are the world's notable events, and with no page open the track has none. Hovering a mark shows its sentence and highlights its places; clicking it goes to that year.

### 5.3 Views and summaries

**Map views.** A small group of buttons by the zoom buttons switches between six views. Keys `1` to `6` work while the map has the focus. The view is part of the shared link (`view=faith`), and the political view is the default.

| View       | What colours the land                                                      | Legend                                  |
| ---------- | -------------------------------------------------------------------------- | --------------------------------------- |
| Political  | the realm (today's view)                                                   | none, as today                          |
| Faith      | the faith of each province                                                 | the faiths in that year, by followers   |
| Peoples    | the people of each province                                                | the peoples in that year, by population |
| Wealth     | the realm's wealth rank, in five steps from richest to poorest             | the five steps                          |
| Population | people per km² of each province, in five steps                             | the five steps with their figures       |
| Trade      | realms faded; open routes drawn at every zoom, coloured by their main good | the goods                               |

- Realm borders stay drawn, thinner, in every view.
- Colours in the faith and peoples views are picked so that touching areas differ, as realm colours are today. Two distant faiths may share a colour, and hovering a legend entry lights up exactly which provinces it means.
- **Legend.** A small panel in a corner of the map lists what the colours mean in the viewed year: at most 8 entries, then "and N more". Hovering an entry highlights it; clicking opens its page.

**The world in Year N.** The world page gains a section for the viewed year:

- the five biggest realms, by land and by people;
- the faiths by followers;
- the wars under way;
- any epidemic;
- how many realms, peoples and faiths there are.

Below it, a table ranks every realm alive in the year by land (provinces and km²), people, wealth and age, sortable by any column. Each name is a link, with a hover highlight like any other.

**Charts.** Small ink line charts over the whole history, sampled at the snapshots and the present, with a mark at the viewed year:

- a realm's land and people;
- a faith's followers;
- a people's population;
- the world's population and number of realms.

Hovering a chart shows the value at that point; clicking goes to that year.

**Filters.**

- Event lists on pages get filters by kind: wars, rulers, faith, plague, places, all.
- Search gets filters by kind under its box: all, realms, rulers, places, faiths, others.

**Shortcuts.** `?` opens a short list of every keyboard shortcut; Escape closes it.

### 5.4 Order and release

The phase is built in three steps, each a pull request merged when green:

1. Who's who.
2. Years.
3. Views and summaries.

When all three are in, the phase is released as **v0.3.1**: the generator stays at `0.3.0` and the worlds do not change. The changelog, `ARCHITECTURE.md` and `PERFORMANCE.md` are updated in each step's PR.

## 6. Left to the builder

- The colours: highlight ink, the war's two inks, the faith and peoples palettes, the five-step ramps. They must stay legible on the parchment and agree with the chips.
- The exact delays (the card's ~400 ms) and sizes (chips, rings, arrows, marks).
- The wording of the hover cards, within the facts the pages already show.
- How the legend and the view buttons sit beside the existing controls, and the look of the charts.
- How the highlight geometry is cached per year (outlines of a realm in a year, say), within the 4 ms budget.
- Which events count as "notable" for the timeline marks when a page has more than 40.
