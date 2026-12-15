# Palimpsest: milestone 3, deepening history

_Design for milestone 3 of [the main design](2026-12-05-palimpsest-design.md) (section 10, item 3): dynasties and characters, diplomacy, economy and trade, demography and plague, religion, culture drift, innovations, landmarks._
_Status: draft for the owner's approval, 2026-12-15. Calls marked **(builder's call)** were made under section 11 of the main design; the owner can overturn any of them._

## 1. Intent

Milestone 2 gave every world peoples, languages, settlements, realms and wars, each event with its causes. But nobody lives in that history. Realms have no rulers, wars have no commanders, and nobody believes, trades or builds anything. Milestone 3 gives the history its people and their motives. An ambitious king starts the war, a trade route makes a backwater rich, a plague travels that route, a faith founded in the plague year splits a realm, and a wall stands because of a raid. Every border and ruin can then be traced to someone's decision or to a condition the simulation produced (G1). These systems also drive variety (G3). The different dynamics the main design asks for (a steppe empire, a sea of trading cities, a long peace under one dynasty, a theocratic age) mostly come from them.

## 2. Goals, non-goals, anti-goals

**Goals**

- The eight topics of section 10.3, each one **feeding back into the history**, never as decoration. Rulers' traits change whether wars start and how battles go. Trade grows towns and feeds levies. Plague follows trade. Faith shapes unrest and relations. Innovations change land capacity, battles and sea travel.
- The pages of section 5.5 that milestone 2 did not have: character, dynasty (with a family tree and a coat of arms), religion, treaty and landmark. Battles stay event pages.
- Every new fact has causes, every change of discrete state is a replayable effect, and every new rule has an invariant check.

**Non-goals for milestone 3**: the narrative layer (story detectors, surprise scores, the guided tour, the sameness check, legends: milestone 4), town plans (milestone 5), the painted political view, saved worlds and the settings drawer (milestone 6), and playing a realm.

**Anti-goals**, in addition to the main design's:

- **A system with no consequences.** Each one must change something another system reads. If it cannot, it is cut.
- **A cast of thousands.** Only rulers, their families and notable figures exist (main design, section 2). Lines far from any throne leave the record instead of multiplying.
- **Breaking milestone 2.** Every rule of the event log, the replay and determinism still holds, and milestone 2's calibration targets still hold unless this design moves one on purpose.

## 3. Constraints

- **Determinism** (CONTRIBUTING.md): one named stream per system (`history.<system>`), no unordered iteration, `dmath` only. `geographyDigest` keeps its milestone 1 value for every seed.
- **Replay**: every change to discrete state is an `Effect`, the snapshots gain the new arrays, and `stateAt` reproduces them (`replay-mismatch`).
- **Budgets** (PERFORMANCE.md): a standard history within 45 s (it takes 0.64 s today), a deep world within 8 minutes, `stateAt` within 5 ms on a standard world, and a deep world's peak memory under 1.5 GB.
- **Tone** (section 5.8): sober, never graphic. Marriages happen only between adults.
- **One release** (owner, 2026-12-15): milestone 3 ships as a single release, app version 0.3.0.
- **Private progress checks** (owner, 2026-12-15): after each part the owner gets a private look at the progress (section 7).

## 4. Approaches considered

How to cut the milestone:

1. **Five parts in dependency order, each merged into `main` when done, with one release at the end (chosen).** Pages deploy only from tags (CONTRIBUTING.md, "Releasing"), so `main` can carry unfinished milestone 3 work while the live site stays at 0.2.1. Each part is a few short-lived branches and pull requests, as CONTRIBUTING.md asks.
2. **One long-lived milestone branch, merged at the end.** This was rejected: weeks of drift from `main`, pull requests too large to review, and it goes against the short-lived-branch rule.
3. **A public release per part.** The owner chose a single release instead.

How to show the owner progress privately:

1. **A private progress page plus the local dev server (chosen).** The page is a claude.ai artifact visible only to the owner. It is updated after each part with screenshots of the real app on fixed seeds, a chronicle excerpt and the key figures against their targets. Hands-on checks run on the owner's machine (`git pull`, `npm run dev`).
2. **Hosting the built app as a private page.** This was rejected: every built file would have to be read in full before each upload, megabytes of bundled code each time.
3. **A second deployment for previews.** This was rejected: GitHub Pages for this repository is public.

## 5. The parts

The order follows dependencies. Rulers come first because every later system cites someone: a pious ruler founds a temple, a marriage seals a treaty, a general wins the battle. Trade comes before plague, missions, trade-tied relations and the spread of innovations, all of which travel along it. Religion comes before diplomacy, because relations weigh faith. Landmarks come last, because they are built for reasons the earlier parts provide: walls after raids, bridges where a route crosses a river, temples in holy or rich cities, castles on contested borders.

Each part gets **its own design section here before its plan**. Section 6 gives part 1 in full. Sections 8 to 11 give the intent of parts 2 to 5, to be designed in full when their turn comes.

**Rules for every part:**

- Each new system is a `HistorySystem` built by a factory, with its own stream and per-run working state, and nothing module-level. Its position in the system list is part of its design.
- New event types get an `EVENT_LABELS` entry, two or three sentence patterns (avoiding the banned words), and a stated rule for what is notable.
- New state gets effects, snapshot arrays, `stateAt` support, a documented place in `worldDigest`, and invariant codes, each code with a test that corrupts a world.
- Calibration goes into CALIBRATION.md: each quantity with a historical range and its source, targets checked by the slow suite on `palimpsest` and `a`, and the variety test on tiny worlds extended.
- Docs (ARCHITECTURE, CALIBRATION, PERFORMANCE) and the changelog's `[Unreleased]` section are updated in the same pull request.
- **Generator version (builder's call):** `0.3.0-alpha.1`, `alpha.2` and so on, bumped by each part that changes worlds, with a golden digest entry for each and none ever edited. It becomes `0.3.0` at the release.

## 6. Part 1: rulers and dynasties

### 6.1 What the explorer gets

Open a realm: it names its ruler in the viewed year, shows the ruling dynasty's coat of arms, and lists every reign with the years and how each ruler came to the throne. Open a ruler: their life, their family, their personality, and what it made them do ("Ambitious: declared war on the Kingdom of Tess in 812", a link to that declaration, whose "why" cites the ambition). Open a dynasty: its arms, its founder, its rulers, its cadet branches, and its family tree with its marriages into other dynasties. The chronicle gains births of heirs, marriages, successions, usurpations, regencies, deaths in battle and dynasties dying out.

### 6.2 Who exists

- **Rulers** of every living realm. A realm always has a ruler, except within the year a throne falls empty.
- **Their families**, in the **households that matter for succession**: the ruler's, the heir's, and those of the ruler's adult siblings. Children are recorded only in these households. A line that drifts beyond the ruler's cousins stops having recorded children and leaves the record, so the cast stays bounded **(builder's call)**.
- **Spouses**, from another realm's ruling dynasty or from a **minor house**: a dynasty with no realm, created when a ruler or heir marries locally.
- **Notable figures** in part 1: **realm founders** (the first ruler of each realm), **revolt leaders** (the first ruler of the realm a revolt creates), and **generals**, a commander created for a war when the ruler does not lead. Saints, prophets, missionaries and builders arrive with the parts that give them something to do.

Characters who enter the record as adults (founders, revolt leaders, generals, spouses from minor houses) have no birth event. Their birth year is drawn so that their age fits the role **(builder's call)**.

Estimated scale on a standard world: about 1 000 reigns over 1 500 years and 5 000 to 15 000 characters, well within the budgets.

### 6.3 Life

- **Adulthood is 16.** Nobody marries, commands or rules in their own name before it. A child can inherit, but under a **regency** until 16. The regency is a fact of the succession event, not a character **(builder's call)**.
- **Marriage**: both spouses adults. A ruler or heir marries, preferably into a neighbouring realm's ruling dynasty that is at peace with their realm (same or related people first), otherwise into a minor house of their own people. A widowed ruler may remarry. Nobody is in two marriages at once.
- **Children**: a married couple has a yearly chance of a child while the mother is 16 to 40, at least a year apart. Children die in childhood at a calibrated rate. A child belongs to the father's dynasty, except that **the children of a reigning queen belong to hers** **(builder's call)**, so a dynasty can survive through a queen.
- **Death**: a yearly chance rising with age (calibrated against pre-modern ruling families). Also death in battle (a commander on the losing side, a small chance) and death on deposition (part of a usurpation, told soberly: "was deposed and killed", "died in captivity").

### 6.4 Personality

Each character has **two traits** drawn at birth from four pairs: **ambitious / content**, **capable / inept**, **brave / craven** and **just / cruel**. A parent's trait passes on with a raised chance, and the people's culture tilts the draw (martial peoples run braver, mercantile ones more content). This is **(builder's call)**: nothing in the simulation causes a temperament, so it is drawn, but the draw is tilted by family and culture. What matters is the main design's rule: traits must cause things, never the reverse. Each trait in part 1 has an effect, and that effect is recorded as a cause when it tips a decision:

| Trait               | Effect in part 1                                                             | Cited as                   |
| ------------------- | ---------------------------------------------------------------------------- | -------------------------- |
| ambitious / content | war declaration chance x1.5 / x0.6                                           | `ruler-ambition` / none    |
| capable / inept     | unrest falls 0.003 faster / rises 0.003 a year in the realm                  | `able-rule` / `inept-rule` |
| brave / craven      | as commander: strength x1.15 / x0.9 in battle; a brave ruler leads in person | `commander-valour`         |
| just / cruel        | unrest in foreign-ruled provinces 0.002 lower / higher a year                | `cruel-rule`               |

Calibration keeps milestone 2's war and realm targets with these effects in place. Later parts add traits only together with their effects (pious arrives with religion).

**Epithets** are given at death from the record, never invented: "the Conqueror" (took 3 or more provinces), "the Old" (reigned 40 years or died at 70 or older), "the Young" (died reigning before 25), "the Cruel" or "the Just" (the trait, plus a record that shows it), and "the Usurper" (came to the throne by usurpation). Later parts add more (the Pious, the Builder).

### 6.5 Succession

Each realm has a **succession law** from its ruling people's culture and its government, set at founding and changed by a government change **(builder's call)**:

- **Primogeniture**: the ruler's eldest child, then that child's line, then the next child. Typical of farming kingdoms and empires.
- **Seniority**: the eldest adult member of the dynasty. Typical of herding and martial chiefdoms.
- **Elective**: the ablest adult of the dynasty, chosen by the realm's notables (capable beats inept, then age). Chiefdoms of mercantile peoples choose this way. City-states choose the ablest adult head among the city's **three leading houses** (minor houses created when the city-state is founded, each with one tracked household), so the office moves between families **(builder's call)**.

Each people also has a rule for women: **never**, **lacking sons** (the usual case) or **equal**. It is drawn per people and weighted toward "lacking sons" **(builder's call)**.

When a ruler dies, the law picks the heir among the recorded living members. When the line is empty, the throne passes, in this order: to a **daughter's or sister's husband's dynasty**, in the person of a junior member of that dynasty who does not rule elsewhere (this founds a **cadet branch** of that dynasty in this realm), or else to a **minor house** of the realm's people, elevated by the notables (a new dynasty). A dynasty whose last member dies **dies out** (`dynasty-extinct`).

A **usurpation** may replace a weak claim. The yearly chance rises with a regency, an inept ruler, an elective law, and a famous general (one with two or more victories) or an adult dynasty member passed over by the law. The usurper takes the throne, and the deposed ruler is killed, imprisoned or exiled. Civil wars and succession wars between realms are part 4.

A **revolt** gets a leader. Where the revolting province's people is the realm's own (a revolt far from the capital), the leader may be a junior member of the ruling dynasty, which then founds a **cadet branch** as the new realm's dynasty. Otherwise the leader founds a new dynasty. Personal unions (one ruler, two realms) are not in part 1. Inheritance of realms through marriage is part 4.

### 6.6 War gets commanders

Each side of a war has a commander: the ruler, if an adult who is brave or whose realm is a chiefdom, otherwise a **general** created for the war (an adult of the realm's people, with no dynasty, traits drawn like anyone's). The commander's valour enters `battleOdds` as a strength factor. A commander on the losing side of a battle dies there with a small chance. A ruler's death in battle starts a succession that year. A general with two or more victories is **famous**, which feeds usurpation. Battle events list their commanders.

### 6.7 Names, titles and arms

- **Personal names** follow each people's **naming custom**, part of its culture **(builder's call)**. A custom is either two-element compounds of a quality or colour with an animal or ruler noun ("bright wolf"), or one root with a personal suffix. Each people coins a **stock of given names** at founding: about 30 for men and 30 for women, women's names with a feminine ending drawn from the language's own sounds. They are registered in the name book once each, so they stay unique among all names. A daughter people's stock derives from its parent's by the same sound changes, so related peoples share related names. Rulers often take an ancestor's name, so **regnal numbers** appear ("Kelar II"), counted per realm. New concepts the names need go at the end of `CONCEPTS`.
- **Titles** follow the realm's government in the year: chief, king or queen, emperor or empress, and for a city-state "first magistrate" **(builder's call)**.
- **Dynasty names** are coined in the founder's language, after the founder ("the Kelarids") or the seat ("House of Velmar").
- **Coats of arms** are generated from heraldic rules, after section 6.4 of the main design. A field (plain or divided: per pale, per fess, quarterly, per bend, per chevron) follows the rule of tincture (no metal on metal, no colour on colour). An ordinary or a charge is chosen from what the dynasty's record holds: a charge from the founder's name or the seat's name (a wolf for "bright wolf", a tower for a "high fort"), and wavy bars for a river seat. A cadet branch bears its parent's arms **differenced** with a label or a bordure. A realm shows its ruling dynasty's arms, and a city-state shows the arms of its city. The arms are data in core, drawn as SVG by the explorer in ink over tinted fields **(builder's call)**, with about 16 authored charges in part 1.

### 6.8 The record

- **Records**: `Character` (id, given name, regnal number, epithet, sex, dynasty, father, mother, people, born, died, how they died, traits), `Dynasty` (id, name, founder, founding event, people, parent dynasty for a cadet branch, arms, the year it died out), and `Marriage` (the two spouses, the year, the year it ended).
- **Events**: `character-born` (in a tracked household; cause: the parents' marriage), `character-died` (cause: `old-age`, `illness`, `childhood-illness`, the battle, or the usurpation), `marriage`, `succession` (cause: the predecessor's death, and the law as a condition), `usurpation`, and `dynasty-extinct`. `realm-founded` and `revolt` gain their leader, and `battle` its commanders. Notable: successions in kingdoms and empires, every usurpation, a marriage between two ruling dynasties, deaths in battle, and a dynasty dying out.
- **Event fields**: `characters` and `dynasties` lists, like the existing `realms` and `wars`. A cause condition gains a `character` field (-1 when unused).
- **Effects and snapshots**: `ruler` (realm to character) and `law` (realm to succession law), with the snapshot arrays `realmRuler` and `realmLaw`.
- **Invariants**: `character-out-of-life` (an event that names a character before birth or after death, or acting before adulthood: commanding, marrying or ruling without a regency); `marriage-shape` (a spouse under 16, two marriages at once, or a dead spouse); `birth-parents` (a mother outside 16 to 45, or a father dead more than a year); `ruler-alive` (at every snapshot each living realm's ruler is a living character); `succession-legal` (a succession that does not follow the realm's law over the recorded living members); and `dynasty-shape` (lines that loop, a child in the wrong dynasty, a cadet branch with no parent, or a dynasty that died out while a member lived).

### 6.9 Pages and the map

- **Character page**: title with regnal number and epithet ("Kelar II the Conqueror"), name meaning, key facts (born, died and how, dynasty, parents, spouses, children, reigns with how each began, traits, each trait with the events it tipped), and their events.
- **Dynasty page**: arms, founder, seat, the rulers with their reigns, cadet branches, and a **Family tree** button. The tree opens in a wide overlay over the map **(builder's call)**, since the 380 px panel is too narrow for one. It draws generations as rows, with rulers marked, marriages linked to the spouse's dynasty, and lines that left the record shown as ended.
- **Realm page**: ruler in the viewed year, arms, succession law, and the list of reigns.
- **Search** finds characters (by given name and regnal number) and dynasties. The world index gains a lookup of events by character and by dynasty.
- **The map** is unchanged in part 1.

### 6.10 Targets (to be confirmed against sources when CALIBRATION.md is written)

| Quantity                                    | Target         | Basis                                                        |
| ------------------------------------------- | -------------- | ------------------------------------------------------------ |
| Median reign                                | 10 to 25 years | European monarchs AD 600 to 1500 (Blaydes and Chaney 2013)   |
| Rulers dying violently (battle, deposition) | 10 to 30 %     | about 22 % of European monarchs AD 600 to 1800 (Eisner 2011) |
| Rulers' children dying before 16            | 20 to 40 %     | pre-modern ruling families                                   |
| Median years one dynasty rules a realm      | 50 to 300      |                                                              |
| Successions that are usurpations            | 5 to 25 %      |                                                              |
| Milestone 2's realm and war targets         | unchanged      | CALIBRATION.md                                               |

## 7. Working method

- **Branches and pull requests** as CONTRIBUTING.md says, merged into `main` once CI passes, as in milestone 2. Every part ends with its docs, changelog entry and calibration notes.
- **The private progress page** gets, after each part: what is new in plain words, screenshots of the real app on fixed seeds (`palimpsest` standard, and one tiny world), a chronicle excerpt, the figures against their targets, and the commit to run it from.
- **Closing the milestone**: a calibration pass over everything, the performance table, docs, then the release (app 0.3.0, generator 0.3.0).

## 8. Part 2 (outline): economy, trade, plague and migration

Each province produces food (surplus or deficit against its people) and goods from its resources (ore, timber, salt, stone, fish). Trade routes form periodically between surplus and need along the cheapest paths, where rivers and sea are cheap and mountains dear. Towns on routes grow, ports and markets become settlement roles, and wealth adds to a realm's strength. Plague breaks out rarely and spreads along the routes over years (calibrated against pre-modern epidemics), producing deaths, decline and abandoned villages. Peoples migrate from emptied or war-torn provinces, which mixes populations for part 3. Trade routes appear on the map, and settlement pages say what a place produces and trades.

## 9. Part 3 (outline): religion and culture drift

Faiths arise from a people's land and experience, built from authored building blocks (a seafaring people's storm god, a faith founded in a plague year venerating a healer who lived). They have founders, saints, and holy sites at real places and events. They spread by missions along trade, by conquest and by rulers' conversion (the pious trait arrives here), and split in schisms over real disputes. A province's faith is replayable state, and religious difference feeds unrest. Cultures drift over time, mix where peoples share provinces, and minorities assimilate, so a province's people can change without conquest. New pages: religion, and saint as a character page.

## 10. Part 4 (outline): diplomacy

Relations between realms are computed from their drivers (a shared border, claims, faith, trade ties, marriages between their dynasties, past wars and grievances, rulers' personalities), and a page can show every driver. Alliances call allies into wars, so wars gain more than two parties. Vassals pay tribute and fight for their overlords, and can break free. Treaties carry terms: provinces, tribute, marriages. Wars gain succession and holy-war goals, and realms can pass by inheritance through marriage. New pages: treaty. The political map shows vassals.

## 11. Part 5 (outline): innovations and landmarks

Ten to fifteen authored innovations (the heavy plough, the watermill, stirrups and heavy cavalry, stone castles, better ship types, navigation instruments, and late gunpowder, with no industry) appear where wealth, contact and prerequisites allow. They spread along contact and trade, so regions differ in development, and each changes something: capacity, battles, sieges, the reach of sea links. Landmarks (walls, bridges, castles, temples, palaces, harbours) are built for reasons the record holds, by a builder (a ruler, a city), and are damaged, rebuilt or ruined. They are the input of milestone 5's town plans. New pages: landmark. The map shows landmarks at deep zoom.
