# Palimpsest: design

_A procedurally generated pre-modern world you can explore._
_Name chosen by the owner to match their other projects (repo `palimpsest`). A palimpsest is a manuscript scraped and written over many times, with older layers still showing through, like a world whose history shows in its present._
_Status: approved by the owner, 2026-12-05._

## 1. Intent

One button generates a complete pre-modern world: its land, climate, peoples, languages, religions, realms, dynasties, towns and villages, and about 1,500 years of history by default, adjustable from 100 to 3,000 years. Someone can then spend 30 to 45 minutes exploring it at every scale, from the whole map down to a single village, and never run into something that feels wrong or arbitrary. When they're done, they press the button again and get a world that feels genuinely different.

**Who it's for, in order:** the owner (Upsylon), who wants a world to get lost in; then other worldbuilding and history enthusiasts; then a portfolio. The owner prefers depth over generation speed and will wait longer for a better world.

**Why it replaces the Nation Wheel Sandbox instead of extending it.** The sandbox (an October 2026 artifact) rolls each nation's attributes independently on weighted wheels, drops the nation onto free land, then writes four template history lines after the fact. Nothing causes anything else, and that is exactly what makes a generated world feel fake. This project inverts the order: **the world is simulated forward in time, and the present is just the last frame.** Every border, name, rivalry, ruin and coat of arms exists because something in the simulation produced it, and the explorer can follow that cause. The sandbox contributes only two ideas: separate seeded random streams per subsystem, and showing why a number is what it is.

The two pillars, which every decision below serves:

- **Coherence:** everything clicks. Facts agree across scales and have causes.
- **Variety:** worlds don't blur together, even after a hundred generations.

## 2. Goals, non-goals, anti-goals

### Goals

- **G1 Coherence.** Every fact shown has a recorded cause that can be traced in the interface ("why is this so?").
- **G2 Depth at every scale.** World → natural region → realm → province → settlement (with a drawn town plan) → dynasty and ruler.
- **G3 Variety.** A hundred generated worlds feel different from each other in structure, stories, names and text. This is measured automatically (section 7).
- **G4 One button.** Default settings produce a great world without any setup. Generation is shown as the world being born, not a progress bar alone.
- **G5 Determinism.** The same seed, settings and generator version produce the identical world in every supported browser.
- **G6 A solid base.** Modular, tested and documented, so the project can keep growing (more systems, later eras, playing forward) without rewrites.

### Non-goals (for now; the architecture must not rule them out)

- Playing or steering a realm, or continuing history past the present. History is simulated year by year, so "let history continue" can be added later.
- A whole planet with civilizations at very different levels of development. This is a planned later expansion (section 12).
- Modern or industrial eras, magic, non-human peoples. Gods and myths exist as beliefs only; nothing supernatural happens.
- 3D or walkable towns. Towns are drawn plans.
- Servers, accounts, multiplayer, cloud saves.
- Simulating ordinary individuals. Only rulers, their families, and notable figures (founders, generals, saints, rebels, chroniclers) exist as characters.
- Phone-first layout. Desktop first; tablets should work; phones are out of scope for v1.
- Customization beyond a small settings drawer. It's welcome but not a priority.

### Anti-goals (failure even if everything technically works)

- **Hand-written outcomes.** No pre-written events, names, legends, gods, coats of arms, town layouts or story texts. Only building blocks (concepts, vocabulary, sentence patterns, drawing rules) are authored; everything shown is assembled from them by what happened in that world.
- **Contradictions between scales.** For example, a town page says it was sacked in 812 while the realm page says the realm was at peace, a capital lies outside its realm, or a city is larger than its land could ever feed.
- **Worlds blurring together.** Recurring names, recognisable story shapes in the guided tour, identical sentences, look-alike towns.
- **Traits rolled first and justified afterwards** (the Nation Wheel pattern).
- **Text that reads like a form being filled in** ("X is a kingdom. X has 2.1M people.").
- **A frozen page during generation, or losing a world you were exploring.**

### Where version 1.0.0 stands

| Goal                    | Met | How it is known                                                                                                                                                                                                                                                                                |
| ----------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 Coherence            | yes | All 167 538 events of five worlds (three standard, one of 3 000 years, one deep) have a recorded cause. The page of an event tells it, with a link when the cause is an event itself. The checks for contradictions (7.6) find none in them, and run on every pull request.                    |
| G2 Depth at every scale | yes | Pages for the world, its natural regions, realms, provinces, settlements, dynasties and rulers, and a plan with streets, houses and fields for every settlement, in any year.                                                                                                                  |
| G3 Variety              | yes | The sameness check (7.5) on 100 standard worlds: two of them put 46 % of their sentences in the same shapes (limit 55 %), share 0.1 % of their settlement names (limit 1 %), and no two plans are more alike than 0.88 (a place and itself 60 years earlier come to 0.98). All 15 limits hold. |
| G4 One button           | yes | **New world** needs nothing else, and the world is seen in the making.                                                                                                                                                                                                                         |
| G5 Determinism          | yes | A test makes the same worlds in Chromium, Firefox and WebKit on every pull request and compares their digests with those of the same worlds made in Node.                                                                                                                                      |
| G6 A solid base         | yes | The generator needs no browser and has no dependency on the page. Over 800 unit tests, 72 browser tests, and a document for each part in `docs/architecture/`.                                                                                                                                 |

Of the anti-goals: the longest stop of the page is 0.13 s when a standard world arrives and 0.22 s for a deep one, and the last five worlds stay in the browser through reloads and updates. The constraints hold: a standard world takes 3 to 4 seconds on a desktop computer, a deep one 12, and the largest that can be asked for 24 seconds and 1.46 GB at its peak ([PERFORMANCE](../PERFORMANCE.md#deep-worlds-081)).

Not covered: Safari was tested as Playwright's WebKit, not on a Mac or an iPhone. Phones stay out of scope, but the app works on a screen of their size.

## 3. Constraints

- **Runs entirely in the browser**, with static hosting (GitHub Pages). No backend. Targets the current Chrome, Edge, Firefox and Safari on desktop.
- **Generation time** (targets, to be measured and tuned): a _standard_ world in roughly 3 minutes or less on a mid-range laptop, and a _deep_ world (bigger map, more settlements and history) in up to roughly 15 minutes. Peak memory stays under roughly 1.5 GB for a deep world.
- **Cross-browser determinism.** The simulation must not depend on functions whose results differ between JavaScript engines (`Math.sin`, `cos`, `tan`, `exp`, `log`, `pow`, `atan2`, `hypot` and so on). It uses its own deterministic implementations (section 8). Basic arithmetic and `Math.sqrt` are exact by the IEEE standard and are allowed. No `Math.random`, no clock reads, no dependence on unordered iteration.
- **Language:** English interface and generated text.
- **Owner's workflow:** GitHub account Upsylon3; short-lived branches; Conventional Commits; pull requests; docs and changelog updated in the same PR. The published workflow lives in `CONTRIBUTING.md`.

## 4. Approaches considered

1. **TypeScript web app, simulation in Web Workers (chosen by the owner).** Opens in any browser, one language end to end, and the generator also runs headless in Node for tests. JavaScript is roughly 2 to 4 times slower than compiled code at this kind of number crunching. That is acceptable given the owner's tolerance for long generation, and the hottest loops can later move to WebAssembly without changing the design.
2. **Rust simulation core compiled to WebAssembly, with a TypeScript interface.** Faster, with bit-identical results for free, but uses two languages and a heavier build. It also slows down iteration on the simulation rules, which is where most of the work will be, and it's further from the owner's other projects (all JS/TS).
3. **Desktop app built with a game engine (for example Godot).** Native speed and smooth zooming, but it needs an install, there are no shareable links, and its interface tools are weak for the encyclopedia-style pages that make up half the experience.

**Why 1:** how quickly the rules can be tuned matters more than raw speed, and tuning will dominate the work.

## 5. The experience

### 5.1 Start

A start screen with one prominent **New world** button. A settings drawer (secondary, optional) offers: world size (standard / deep), a seed field, and a handful of sliders with good defaults (land vs. sea, climate, length of history, number of founding peoples, how turbulent history is). It offers histories from 300 years: a shorter one leaves a world all but empty. It also lists worlds generated earlier on this device, so they can be reopened.

### 5.2 Generation as a show

While the world generates, the map forms in front of you: landmasses rise, rivers carve their way to the sea, peoples spread from their homelands, and realms appear, swell and break apart through the centuries. A running ticker shows notable events as they happen ("Year 412: the Kaldric Schism"). Stage names and a time estimate are shown. Generation can be cancelled. The page never freezes.

### 5.3 Guided opening

When generation finishes, the world introduces itself with a short tour of the **4 to 6 most striking stories** that this world's history produced. Each tour stop is a short illustrated card. The map flies to the relevant place and highlights what matters, and the card links to the full pages. After the tour, or at any moment by skipping it, the explorer roams freely. How stories are found and chosen is in section 7.

### 5.4 Free exploration

- **The map** fills the screen in the **antique atlas style** chosen by the owner (section 9). A toggle switches to a **painted political view** for clarity about who rules where; that toggle comes after the atlas style is solid.
- **Pan and zoom continuously** from the whole world down to a single settlement. Detail appears with zoom: realm names, then provinces and towns, then villages, roads and landmarks. Past a zoom threshold on a settlement, the map gives way to that settlement's **town plan**.
- **A page panel** beside the map shows the encyclopedia page of whatever is selected.
- **A timeline slider** sets the year being viewed. The map and the pages reflect that year (borders, settlements that existed then, who ruled). The present is the default.
- **Search** finds anything by name. **Back/forward** history and breadcrumbs keep the explorer oriented. Hovering over anything shows a short tooltip.
- **Reading the world** (milestone 4, phase A, designed in `2026-12-16-palimpsest-m4a-reading-the-world.md`):
  - Hovering a name in text lights it up on the map, and a short card says who or what it is.
  - Every year in text is a link, and the timeline takes a typed year.
  - The map can be coloured by faith, peoples, wealth, population or trade as well as by realm.
  - The world page summarises the viewed year and ranks the realms, and pages chart their subject over time.
- **Stories** (milestone 4, phases B to E, designed in `2026-12-22-palimpsest-m4b-stories.md`):
  - The most unusual things of a history are found and weighed against 500 other worlds.
  - A new world opens with a guided tour of four to six of them, which the reader can stop at any point.
  - A page leads with what is unusual about its subject, and "why?" opens the event behind a fact.
  - Each world favours its own wordings, and a check keeps worlds from growing alike.
- **Settlements up close** (milestone 5, designed in `2026-12-23-palimpsest-settlements.md`):
  - Zooming in past the map opens the plan of a settlement, drawn from what happened there. It follows the timeline, and so does the small one its page begins with.
  - Names say what is what on a plan, and a click tells when and why it came to be.
  - The page tells the families the place remembers and its legends, each beside what really happened.

### 5.5 Pages

Every kind of thing has a page: world, natural region (mountain range, sea, river, forest…), realm, province, settlement, people/culture, language, religion, dynasty, character, war, battle, treaty, notable event, landmark. Each page has:

- prose written from the facts (section 7.4), leading with what is most unusual about the subject;
- a key-facts box, with a coat of arms where one applies;
- the subject's own timeline of events;
- links to everything mentioned;
- **"Why?" explanations**: any notable fact can be expanded to show the causes that produced it, as links to the events and conditions behind it.

Two features that are central to the feeling of a real world:

- **Names have meanings.** Place and personal names are built from words in that world's generated languages, so a page can say _"Velmar: 'white ford' in Old Tessic"_. Names drift as languages change, so an old map shows older forms.
- **Dynasties have family trees** that show marriages between dynasties, cadet branches and contested successions.

### 5.6 Settlements up close

Zooming into any settlement, or opening its page, shows its **town plan** in the atlas style: terrain, river or coast, fields around it, roads coming in, streets, districts (market, temple quarter, harbour, craft quarters matching its trades), and landmarks. A village is a small plan with a few dozen buildings; a capital is a dense city. **Every feature has a reason in the recorded history:** walls exist only if they were built, a repaired breach marks a siege that broke through, a former capital keeps its old palace, a burned quarter was rebuilt in a later style, and a bridge stands where a trade route crossed the river. Clicking a landmark shows when and why it was built.

The settlement's page adds its notable local families, what it produces and trades, who holds it, its population over time, and **local legends** (section 7.3).

Town plans and local detail are **generated on demand** when the explorer opens a settlement, deterministically from the world seed and that settlement's recorded history. So every settlement in the world is explorable without pre-drawing thousands of towns, and a settlement looks the same on every visit.

**Town plans are grown, not drawn once** (my call). Generating a plan replays the settlement's growth through its recorded history: the founding core, quarters added as it grew, walls raised in the year they were built, fires and sieges with the rebuilding that followed, and decline. The present layout is therefore the result of its past, the way real towns are: an irregular old core, later planned quarters, and old wall lines that survive as streets. As a consequence, **the town plan follows the timeline:** viewing year 800 shows the town as it was in 800. Before its founding, the site appears as open land with a note on when it will be founded; after abandonment, it appears as ruins. Target time: about a second for typical settlements and a few seconds for the largest capitals.

### 5.7 Keeping and sharing worlds

(My calls, chosen so that a world you are exploring is never lost or changed under you.)

- **A saved world stores its complete record:** the map, the full event log and the state snapshots, in the browser (IndexedDB). Reopening a world never re-runs the simulation.
- **A settlement's detail is stored the first time it's opened** (town plan, families, legends), so it stays identical on later visits even after the generator changes.
- **Page text is re-rendered from the stored facts** by the current code. Wording can improve between versions, but the facts never change.
- **Saved worlds carry a format version.** A change to the format ships with a migration. If a migration is impossible, the app says so plainly and offers to regenerate the world from its seed. It never silently shows a different world.
- **Sharing** uses the seed, settings and generator version. A shared world reproduces exactly only under the same generator version, and the app says so when versions differ.
- **The site deploys tagged releases, not every merge,** and shows its version, so the generator doesn't change under people between releases.

### 5.8 Tone: a sober chronicle (owner's decision)

History is as harsh as the simulation makes it. Cities are sacked, populations massacred or enslaved, minorities persecuted, rivals executed, and serfdom and slavery exist as institutions wherever the economy and the culture produce them. All of it is told in a plain, factual, encyclopedic tone and **never graphic**: no gore, no sexual violence, no lingering on suffering. A typical sentence is _"the city was sacked and much of its population killed or enslaved."_ **Marriages happen only between adults.** Royal betrothals may be arranged earlier, as real courts did, but the marriage itself takes place at adulthood.

## 6. What the world contains and how it's generated

The generator is a **pipeline of stages**, then a **year-by-year history simulation**, then a **narrative layer** that reads the result. Each stage owns its own seeded random stream, so changing one system doesn't reshuffle the others.

### 6.1 Geography

- **The world is a bounded flat region, not a planet** (agreed in conversation: a globe costs a lot for little in a pre-modern setting). It's a "known world" of a few continents and island chains with seas between them, roughly the size of Europe and the Mediterranean together (my call; the exact size and shape vary from world to world within a range). The map's edges are open ocean. The region spans a band of latitudes, which varies by world, so climate still follows latitude. **Nothing beyond the edges is simulated:** no outside peoples arrive from off the map. The age of sail at the end of history means long-distance contact across this known world's seas, not the discovery of new continents. Every continent starts out settled by founding peoples; whether an island stays empty until someone sails to it depends on the simulation.
- **Physical scale** (my call, to be tuned): a standard world's cells average roughly 15 km across, and a deep world's roughly 8 km. Calibration against real history (7.7) uses these sizes.
- **The map is a mesh of irregular cells** (for example Voronoi cells over jittered points), not a square grid, so coasts and borders look organic. Order of magnitude: tens of thousands of cells for a standard world and well over a hundred thousand for a deep one, to be tuned for quality versus time.
- **Elevation from plate-like processes:** colliding plates raise mountain ranges, rifts and island arcs form, and a light erosion pass is applied, so mountains form ranges instead of random blobs.
- **Climate:** temperature from latitude and elevation; prevailing winds carry moisture, so mountains cast rain shadows and dry lands are where geography says they should be.
- **Water:** rivers come from flow accumulation over depression-filled terrain, so they always run downhill and end in a sea or an endorheic lake. Lakes, marshes, deltas.
- **Biomes** from temperature and moisture; **soils, resources** (ores near mountains, timber, salt, fish, stone, fertile floodplains) and **carrying capacity** per cell.
- **Named geography:** seas, gulfs, ranges, rivers, forests and regions get names once peoples exist, in the language of whoever named them. Later peoples may rename them, and older names are kept as history.

### 6.2 Peoples, languages and cultures

- **Founding peoples** start in favourable cradles at the dawn of history. They grow, migrate when land fills up, and **split into daughter peoples** as they spread.
- **Languages** are generated per world: a phonology (sounds and how they combine), simple morphology (how words are built), and a lexicon of roots for concepts that names need (water, ford, hill, white, old, new, king, holy, iron…). Daughter languages derive from parents through **regular sound changes**, so related peoples have related names, and names drift over centuries. Names are compounds with glosses (5.5). A filter rejects generated words that collide with real-world words on a blocklist (offensive or jarring words).
- **Cultures** carry values and customs derived from their environment and history (seafaring, pastoral, martial, mercantile, pious…), their building materials and styles (which feed town plans), naming customs and succession customs. Cultures drift, mix and assimilate over time.

### 6.3 Settlements, demography and economy

- **Settlements** are founded where site quality is good (fertile land, fresh water, coasts, river mouths, fords, passes, defensible hills, crossroads of trade) and where people actually are. They grow toward what their land and trade can support, shrink after famine, plague or war, change role (village → market town → city; port; fortress; holy city; capital) and can be abandoned and become ruins.
- **Scale** (target, to be measured): several thousand settlements in a standard world and tens of thousands in a deep world, **every one of them explorable** (5.6).
- **Demography:** births, deaths, famine from bad harvests and overpopulation, **plagues that spread along trade routes**, migrations.
- **Economy:** production per province from land and resources; **trade routes** form between surplus and need along the cheapest paths (rivers and sea are cheap, mountains expensive); towns on routes grow rich; markets, ports and tolls follow.
- **Slow change of era:** a modest set of innovations (for example better ploughs, mills, stronger ships, navigation instruments, new fortification styles) appears in one place and spreads along contact and trade, so regions differ in how advanced they are, and the present ends around an age of sail with no industry. The innovations are authored concepts; when and where they appear and how they spread is simulated.

### 6.4 Realms, rulers and dynasties

- **Realms** form from settled peoples (chiefdoms consolidating into kingdoms) and take many forms: tribal confederations, kingdoms, empires, city-states, merchant leagues, theocracies, and others the rules allow. Their **form of government changes** over time through events (reforms, revolutions, conquests).
- **Territory is held as provinces** (stable groupings of cells around a central settlement), which change hands through conquest, inheritance, marriage, purchase, revolt and treaty. Vassals and overlords exist.
- **Characters**: rulers, heirs, spouses and notable figures, with birth, death, personality traits, relationships and deeds. **Rulers' personalities drive decisions** (an ambitious ruler starts wars, a pious one founds temples). Notable figures emerge from events (a general from a victory, a saint from a plague, a rebel from oppression).
- **Dynasties** with founders, succession laws taken from culture, royal marriages linking dynasties, cadet branches, usurpations, extinctions, and **coats of arms** generated from heraldic rules, with charges that echo the dynasty's or realm's history and land.

### 6.5 Relations, war and peace

- **Relations between realms come from real drivers**: shared borders, claims, religion, trade ties, marriages, past wars and grievances, and rulers' personalities. Every relationship can show its drivers.
- **Wars** have a cause and a goal (a claim, a succession, a holy war, a revolt), battles and sieges at real places on the map, outcomes decided by strength, terrain, supply, leadership and chance, and peace treaties that transfer provinces, pay tribute or arrange marriages.

### 6.6 Religion and memory

- **Religions** arise from a culture's environment and experience (a seafaring people's chief god rules storms; a faith founded during a plague venerates a healer who really lived in that world). They spread through missions, trade and conquest, split into schisms over real disputes, and have holy sites tied to real places and events.
- **Landmarks** are built for reasons: walls after raids, bridges on trade routes, castles on contested borders, temples in rich or holy cities, palaces in capitals. Each has a build year and cause, and can be damaged, rebuilt or ruined.

### 6.7 The history record

History runs **year by year for about 1,500 years by default** (adjustable from 100 to 3,000 years) and is stored as an **ordered log of events**. Each event has a year, a type, its participants, its place, the **causes** that led to it (links to earlier events and conditions) and its effects on the world's state. **State snapshots are kept at regular intervals** so any year can be shown quickly by replaying from the nearest snapshot. This log is the single source of truth: the map at any year, every page and every story are derived from it.

## 7. Variety and coherence: how they're guaranteed

### 7.1 Worlds differ in structure, not just names

- World-level parameters are drawn from **broad continuous distributions, not presets**: land fraction, number and size of landmasses, climate, number of founding peoples, how fast ideas spread, how turbulent politics are, and so on. There are deliberately **no named world archetypes** ("the desert world", "the archipelago world"), because archetypes become recognisable.
- The simulation is built so different conditions produce **different historical dynamics**: a steppe empire, a sea of trading cities, centuries of petty kingdoms, a long peace under one dynasty, a theocratic age.

### 7.2 Stories are found, not written

- A **catalogue of story detectors** reads the finished history and finds notable patterns: a city that changed hands many times, a dynasty kept alive only by marriages, a schism that split a realm, a people who never had a state, a rebel who founded a kingdom, a trade route that made a backwater rich, an empire that fell within a single reign, a holy site fought over for centuries, and many more. The v1 target is **at least 40 detectors**, grouped into families, with the catalogue growing over time.
- Each found story gets a **surprise score**: how rare that pattern, at that intensity, is compared with a **baseline built from at least 500 generated worlds**. The baseline is stored as a data file in the repo and rebuilt whenever the generator changes meaningfully.
- **The tour picks the most surprising stories**, with a diversity rule: at most one story per detector family, and stops spread across the map and across the centuries. An ordinary fact (this world's oldest dynasty is of typical age) is never featured.
- The same scores decide **what each page mentions first**.

### 7.3 Legends are real events, warped by time

Local legends and myths are generated from **real events in that world**, transformed by rules according to how long ago they happened and who retells them: exaggeration, merging of figures, blame shifted onto enemies, a defeat retold as a betrayal. The page can show both the legend and what actually happened.

### 7.4 Text is written from facts

- Prose is generated by a **grammar** with many alternative phrasings for each kind of fact. Which facts are mentioned, in what order and with what emphasis depends on their surprise scores and on the subject.
- **Text never invents facts.** Every sentence is built from facts in the world record and can be traced back to them. This is enforced in code: sentence builders take fact references, not free strings.

### 7.5 The sameness check (automated)

A test generates **100 worlds** and fails when variety drops below thresholds. It runs on small worlds on every pull request and on standard-size worlds in a scheduled or manual job. It measures at least:

- **name collisions** across worlds (target: near zero);
- **exact sentence repetition** across worlds, and the **diversity of sentence shapes** once names and numbers are masked;
- **how often each story detector appears in tours** (no detector family in more than a set share of tours);
- **spread of world-level statistics** (number of realms, size of the largest realm, number of wars, religions, languages, largest city), which must vary widely;
- **similarity of town plans** (layout features compared across settlements of similar size).

Initial thresholds are set by the builder and tightened over time (a ratchet). Their intent is fixed: repetition must not be noticeable to someone exploring a hundred worlds.

### 7.6 Invariant checks (automated)

Every world generated in tests is checked against **invariants**. Breaking one is a bug. Examples: every capital lies inside its realm; rivers only flow downhill and end in a sea or lake; no settlement exceeds what its land and trade can feed (with a stated tolerance); nobody acts before adulthood or after death; marriages, births and successions are consistent; every war's participants exist at that time; every name belongs to a language spoken there at that time; a town plan's features match its recorded history (no walls that were never built); pages never contradict the record at the year being viewed.

### 7.7 Plausibility

Key quantities are calibrated against **real pre-modern historical ranges** (city and realm populations, reign lengths, how often wars happen, plague mortality, trade volumes), recorded with sources in the repo's docs. The aim isn't realism for its own sake: it's that nothing makes an enthusiast stop and frown.

## 8. Technical design (builder's calls already made)

- **Repository:** a new public GitHub repo `Upsylon3/palimpsest`, deployed to GitHub Pages (`https://upsylon3.github.io/palimpsest/`) from tagged releases of `main`.
- **Geometry behind an interface.** Every algorithm (neighbours, distances, areas, paths, latitude) goes through a mesh and geometry interface instead of assuming a flat rectangle, so a spherical mesh can be swapped in for the whole-planet expansion (section 12) without rewriting the simulation. It has `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, the same proprietary "all rights reserved" license as the owner's other projects, and this design under `docs/design/`.
- **Structure:** npm workspaces:
  - `packages/core`: the generator. Pure TypeScript with no DOM access. It runs in a Web Worker in the browser and in Node for tests and the command-line tools.
  - `packages/explorer`: the web app (Vite + React + TypeScript).
  - `tools/`: Node scripts to generate worlds headlessly, print statistics, build the story baseline and run the sameness check.
- **Strict TypeScript** throughout, ESLint and Prettier, **Vitest** for unit and property tests (plus the invariant and sameness checks), **Playwright** for end-to-end smoke tests of the app. **GitHub Actions CI** runs lint, typecheck, tests and the small sameness check on every PR. Deploying to Pages happens on tagged releases (5.7).
- **Determinism:** a seeded random generator with named streams per subsystem; a deterministic math module (trigonometry, exponentials, logarithms, powers) used everywhere in `core`; a lint rule that forbids the non-deterministic `Math` functions, `Math.random` and clock access in `core`; a test that generates the same world twice and in separate processes and compares a hash of the result.
- **Workers:** generation runs in a worker, sends progress snapshots for the "world being born" view, and supports cancellation. On-demand settlement detail also runs in a worker.
- **Persistence:** finished worlds are stored in IndexedDB, with the generator version recorded.
- **Map rendering:** Canvas 2D in the antique style, rendered in tiles cached per zoom level so panning and zooming stay smooth; labels placed with collision avoidance. The mockup approved by the owner (section 9), kept as `docs/design/atlas-style-reference.html`, is the reference for the look.
- **Generator versioning:** a semantic version embedded in every saved world and shared seed.

## 9. Visual direction

- **Main style: the antique atlas** the owner picked from the mockups: ink linework on parchment, mountains and forests drawn as symbols, dotted borders with hand-tinted edges, italic serif lettering, a title cartouche and compass rose. Town plans use the same engraved-ink language. Pages read like a well-designed chronicle: parchment-toned, serif typography, clean layout.
- **Secondary: the painted political view** (soft watercolour washes per realm over the shaded terrain) as a map toggle. It's built after the atlas style is solid.
- The interface around the map (panels, buttons, timeline) stays quiet and clear so the map and pages carry the atmosphere.

## 10. Order of work (outline; the implementation plan will detail it)

Each milestone ends in something explorable.

1. **Foundations and geography:** repo, CI, `core` skeleton, deterministic random and math, terrain, climate, rivers, biomes; atlas-style rendering with pan and zoom.
2. **A thin slice of history, end to end:** peoples, languages and names, settlements, a first version of realms and wars, the event log and timeline, basic pages. This proves the architecture early.
3. **Deepening history:** dynasties and characters, diplomacy, economy and trade, demography and plague, religion, culture drift, innovations, landmarks.
4. **Narrative layer:** first, reading the world (hover-to-highlight, year links and a typed year, map views, summaries and charts; released on its own as v0.3.1); then the text grammar, "why?" links, story detectors, the baseline, the guided tour and the sameness check (released as v0.4.0).
5. **Settlements up close:** on-demand town plans and local detail (released as v0.5.0).
6. **Polish:** settings (v0.6.0), the painted political view (v0.7.0), generation as a show (v0.8.0), performance for deep worlds (v0.8.1), saved worlds (released early, as v0.4.1, before the next change to the generator). Version 1.0.0 closes it.

## 11. Left to the builder

The exact algorithms (mesh type, tectonics method, erosion, river and climate models), data structures, cell and settlement counts, the simulation rules and their tuning, the story detector catalogue, the grammar content, town-plan generation techniques, rendering details, sameness thresholds, and the ordering inside milestones. All of them must serve the goals and anti-goals above.

## 12. Later expansion: a whole planet (to brainstorm when its time comes)

_Its time came on 2026-12-29: see [the design of the planet](2026-12-29-palimpsest-planet.md)._

The owner wants to be able, later in development, to grow from this "known world", which resembles the pre-modern Old World of the West, to **the equivalent of an entire Earth**. That would mean a whole planet where, as in real history, peoples live at **very different levels of culture, science and social organization** at the same moment: great literate empires, city-states, farming chiefdoms, herders and hunter-gatherers, some in contact and some isolated for millennia. Contact between very unequal civilizations would become one of history's driving forces.

This is far more expensive to compute (a far bigger map, more peoples and settlements, longer and more varied histories) and raises questions of its own: map projection and a globe view, how isolation and contact are modelled, how uneven development emerges instead of being assigned, and what "the present" means when regions are in different eras. It will get its own brainstorm and design when the time comes. **It is not designed here.**

What this design does now to keep the door open:

- Geometry and the mesh sit behind an interface (section 8), so a spherical mesh can replace the flat one.
- Innovations already appear locally and spread along contact (6.3), so uneven development is the simulation's normal behaviour, not a special case.
- Systems take their scale (map size, cell size, history length) from settings instead of constants, so bigger worlds are a matter of budget, not rewrites.
- Nothing assumes a single cultural template: cultures, governments, religions and economies are built from building blocks driven by environment and history (section 6), which is what a planet of diverse civilizations will need.
