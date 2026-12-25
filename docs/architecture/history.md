# History

How a history is run, recorded and read back. What each system does in a year (peoples, realms, wars, trade, faiths...) is in [history-systems.md](history-systems.md); how events are put into words is in [languages-and-text.md](languages-and-text.md).

The last two stages build `World.society` (`history/types.ts`). It holds the languages, the peoples, the name records (`names`, the `NameBook`'s records), the name id of every feature (`features`: landmass, waterBody, river, lake, province, each -1 until named) and the `History`. Three settings shape it: `historyYears` (an integer in [100, 3000], default 400 tiny and 1500 standard and deep, never drawn), `foundingPeoples` (an integer in [1, 16], drawn 2 to 3 tiny, 3 to 8 standard, 4 to 10 deep) and `turbulence` (0 to 1, drawn 0.2 to 0.8); the last two are drawn from the `settings` stream after `plateCount`, in that order, so the older values keep their draws.

## Event log

Files: `history/log.ts`.

`EventLog.add` appends a `HistoryEvent` and returns its id. Ids are dense, start at 0 and ascend with (year, order of emission). `add` throws on an event with no cause, on a cause that names an event that is not earlier (a smaller id) and on a year before the previous event's year. An event also carries where it happened, the realms, peoples, settlements, wars and provinces it concerns, a `notable` flag, its `effects`, its `subjects` (the characters, houses, faiths and other entities it is about) and its `actor` (the character who decided it, -1 for none); a system leaves out the last two when they are empty.

## Causes

Every event has at least one cause: an earlier event, or a condition record (`ConditionCode`, with the province, realm and people it concerns, -1 when unused, and a value). Even a founding carries a `fertile-land` condition. Nothing is an effect of nothing, so any event can be explained by following its causes back.

## Effects

An event lists the changes it makes to the discrete state: province owner and people, a settlement's life and role, a realm's life, capital, government, ruler, regent, law and overlord, a war's activity, a people's life, whether a route or a treaty is in force, the religion a province or a realm holds, whether an epidemic rages, the name a settlement goes by, the innovations a realm knows (`innovation`, a bit set in `realmInnovations`), and the state of a landmark (`landmark`: 1 building, 2 standing, 3 damaged, 4 ruined, in `landmarkState`). A `culture` effect records a people's trait as the event saw it; cultures drift every 10 years without events, so `stateAt` interpolates them instead of replaying it. Six effects tell what befell a settlement or what it built, for its sentences and its plan, and change no discrete state: `damage` (the share of its houses destroyed, and its people just before and just after), `siege` (whether it held, and how many months it took), `quarter` (why it was built, and whom or what it is of), `market` and `walls` (what they are of, the how manieth ring, and whether they replaced the last), and `books` (how many copies burned, and which books with them for good).

## Year loop

Files: `history/simulate.ts`.

`simulateHistory(ctx, systems, onYear)` takes the year-0 snapshot (after founding, before any system), then for each year 1 to `historyYears` runs every system whose `every` divides the year, in list order, and takes a snapshot after the last system of every 50th year (`SNAPSHOT_INTERVAL`) and of the final year. Nothing runs at year 0. A system draws from `ctx.rng(name)`, the stream `history.<name>`, created once per system, so adding or changing one system never moves another's numbers.

When the run is over every snapshot's entity arrays are padded to the final entity counts (0, or -1 for a capital, a ruler or a regent), so all snapshots have the same shape.

The `history` stage reports progress every 10 years (`ProgressEvent.year` and `years`, plus `ticker`: the `describePlain` sentences of the notable events logged since the previous report, at most 3, the latest ones, oldest first; `[]` for a quiet decade) and once more when it is done, with none of the three. The log is not in `society.history` until the run ends, so the ticker words its events against a view of the world whose history holds the log so far; a new view is made for each report because `displayName` caches a history's governments. Reporting reads the world and never changes it, so the digest is the same with or without `onProgress`; the generation screen counts the stage as done only on that last event.

`generateWorld` builds the system list for every run (the factories `createDemographySystem`, `createPlagueSystem`, `createExpansionSystem`, `createSettlementsSystem`, `createSplitsSystem`, `createRealmsSystem`, `createHordesSystem`, `createCharacterSystem`, `createMarriageSystem`, `createUnrestSystem`, `createLeaguesSystem`, `createTemplesSystem`, `createWarSystem`, `createSoldiersSystem`, `createRaidsSystem`, `createHavensSystem`, `createFeudsSystem`, `createDiplomacySystem`, `createTradeSystem`, `createColoniesSystem`, `createReligionSystem`, `createCultureSystem`, `createInnovationSystem`, `createDisastersSystem`, `createPlacesSystem`, `createLandmarkSystem` and `createTownsSystem`, in that order (exported as `createHistorySystems`); the systems that found, strike or change settlements share one `SettlementIndex`, which their factories require, and the war system calls the places system's `afterBattle`), so no system keeps state from one world to the next.

## What is notable

A `settlement-grew` is notable only when the settlement becomes a city and is its people's first city or a realm's capital; of the `province-conquered` events of one peace, the first and the one taking the capital are notable. What befalls a settlement is notable when it strikes a great place, a city or the seat of a living realm, and hard: a siege of a seat, or one that took a city; any sack of either, or one of a town that destroyed 60 % of it; a fire of half of it, a flood of 45 %; every earthquake that reached a town. A fire, a flood or an earthquake names a realm (the one that holds the worst struck place) only when it is notable, so those of small places never push a realm's wars off its page; new quarters and walls name none either, but for the quarter of a court. The flags are in the digest.

## The world at a year: `stateAt`

`stateAt(history, year)` (`history/state.ts`) gives the world at the end of a year in [0, `years`] (a `RangeError` outside). The discrete fields come from the last snapshot at or before the year plus the effects of the events after that snapshot, up to and including the year, applied in id order (`applyEffects`). Populations, wealth and the peoples' cultures are not events: they are interpolated linearly between the two snapshots around the year. That is a display approximation, exact only at snapshot years, and a settlement that stands in only one of the two snapshots shows a population that grows or shrinks across the gap. The people a settlement loses in an event (a `damage` effect) fall in the event's own year: its line runs from the snapshot to the people just before the loss, and from those just after it to the next loss or snapshot. `everyYear` draws the same lines. The standard target is 5 ms.

## Digests

`worldDigest` section 8 is the land (fertility, capacity, resources, siteQuality) and section 9 the provinces (`provinceOf`, then each province's id, cells, seat, landmass, areaKm2, capacity and coastal, then the six CSR arrays).

Section 10 is the society, in this order:

- the languages (count, then per language id, parent, born, nameId, and its phonology, orthography, morphology, lexicon and changes each as canonical JSON with sorted keys);
- the peoples (count, then id, nameId, languageId, parent, originProvince, founded, ended and the culture's subsistence, seafaring, martial, mercantile);
- the names (count, then id, text, gloss, languageId, the concept count and each concept, kind, coinedYear, coinedBy);
- the six feature-name arrays;
- the history (years; the event count, then per event id, year, type, province, cell, the realms, peoples, settlements, wars and provinces lists as Int32 arrays, causes and effects as canonical JSON, notable as 0 or 1; the snapshot count, then per snapshot year and its arrays in the order of `Snapshot`);
- the settlements, realms, wars, characters, reigns, dynasties, marriages, routes, treaties, religions, epidemics, innovations and landmarks, each as a count and then every field in declaration order (a settlement's names as the count, then the year and nameId of each), a war's goal and allies, a route's provinces, a treaty's parties and provinces, a religion's holy sites and an epidemic's realms, provinces and infection years as Int32 arrays, a dynasty's arms as canonical JSON, a religion's aspects joined by spaces. The books come last, each with its copies.

The digests of tiny and standard `palimpsest-golden` are pinned for the current `GENERATOR_VERSION` in `test/world/generate.test.ts`, which keeps the entries of the older versions.

`geographyDigest(world)` hashes sections 3 to 7 only, without the version or the settings; the same share of land at the same latitude must keep its milestone 1 value for every seed, and a test pins it for `palimpsest-golden` (tiny) and `det-0` (standard) where they lay until 0.5.0. Since 1.1.0 a seed draws both from wider ranges.

## Invariants

`checkHistoryInvariants(world)` (`history/invariants.ts`) returns the violations of the properties every history must have, on top of the geography's. The state checks run at every snapshot, so the last one is the final state; a capital may be -1 only inside a year, never at a snapshot. The codes:

- `event-order`: ids are dense and equal the index, years never go back and stay in [0, `years`]. `cause-forward`: an event cause that is not an earlier event. `cause-missing`: an event with no cause, or a condition that names a province, realm or people that does not exist.
- `capital-outside`: a living realm whose capital is not a living settlement in a province the realm owns. `owner-dead-realm`: a province owned by a realm that is not alive, or an event that involves a realm (or gives it a province) after the event that ended it (the fallen overlord of a `vassal-freed` event that its fall caused excepted). `province-overfed`: a province holding more than 1.05 times what its people's effective capacity feeds.
- `actor-out-of-life`: an event that names a realm, settlement or war outside its lifetime (the first and last year included), or a people before it was founded (a realm's founding people may be long gone by the time its battles are fought, so a people's end is not checked). `settlement-outside`: a settlement whose cell is not a land cell of its province.
- `replay-mismatch`: a snapshot that replaying the effects from the year-0 snapshot (what `stateAt` does) does not reproduce, or snapshot arrays of the wrong length. `snapshot-years`: snapshots not at 0, every 50 years and at `historyYears`.
- `name-unique`: two names with the same text once case and diacritics are folded, or ids that are not dense. `name-language`: a settlement or province name whose language is not the language of the people holding the province at the moment it was coined (`Settlement.people` is the founding people; the people of a province now is `provincePeople`; a province keeps the name of its last settling), or a feature name whose language is not its coiner's.
- `actor-minor`, `actor-dead`: an event decided by a character under 16, or not alive, in its year. `ruler-dead`: a `ruler` effect naming someone not alive in its year, or a living realm whose ruler is not alive at a year's end. `realm-without-ruler`: a living realm with no ruler at a year's end. `regent-needed`: a living realm whose ruler is under 16 at a year's end without a living adult regent. `reign-overlap`: two reigns of a realm that overlap, or an open reign before another.
- `birth-mother-age`, `birth-after-mother-death`: a child born to a mother under 16 or over 45, or after her death.
- `succession-ineligible`: a succession that cites neither `no-heir` nor a law that allows its heir (`eligible`: of the dynasty the late ruler reigned for, a man under the agnatic and partible laws, an adult under the elective one). `dynasty-extinct-early`: a dynasty marked extinct while a member lived. `arms-duplicate`: two dynasties with the same arms.
- `marriage-minor`, `marriage-of-dead`: a partner under 16, or not alive, in the marriage's year. `bigamy`: a marriage that begins before an earlier one of the same partner has ended. `union-cycle`: a realm inheriting, in a year, a realm that inherited it that year.
- `route-endpoint-dead`: a route open after one of its markets was abandoned. `wealth-negative`: a realm's wealth below 0 in a snapshot. `population-negative`: a province or settlement with fewer than 0 people (or not a number) in a snapshot.
- `epidemic-overlap-province`: a province sick with two epidemics in the same year, or an epidemic whose infections do not fit it (lists of different lengths, a year outside its run).
- `name-history-order`: a settlement whose names do not start with its founding name in its founding year and then ascend by year, a later name not coined in the year it was taken, or a snapshot whose `settlementName` is not the name then in use. `assimilated-early`: a province assimilated before its realm had held it 50 years.
- `innovation-before-era`: an innovation taken up before its era, or a first appearance that is not the first event of it. `innovation-missing-requirement`: a realm taking up an innovation without what it requires (replayed in order).
- `landmark-transition`: a landmark's state moving other than building to standing or ruined, standing or damaged to damaged, standing or ruined, its built and ruined years not those of the moves, or its final state not the last snapshot's. `landmark-before-builder`: a landmark begun outside its builder realm's life, or by a ruler with no reign over it that year.
- `book-copies`: a book by somebody who was not alive that year, without a first copy where it was written, with two copies in one place at once or one in a place that did not stand, or lost while a copy is left (or the other way round).
- `place-event`: a siege or a sack that is not by one side of its war against the other, holding the place; damage to none or more than all of a settlement's houses, or that left more people than there were; walls weaker than the last, or not of the same ring or the next; a market in a province that has one; or any of these, or a quarter, in a settlement not standing (replayed in order).
- `religion-ended-held`: a province or living realm that takes up a religion after it ended, or still holds one in the year it ends (replayed a year at a time). `prophet-minor`: a prophet who is not an adult alive in the year their religion is founded.
- `goal-too-large`: a war aiming at more than 3 provinces. `overlord-dead`, `vassal-cycle`, `ally-at-war-with-ally`: at a year's end, a realm with an overlord where either is not alive, a realm above itself in its chain of overlords, or two allies on opposite sides of a war.
- The ruler checks replay the log a year at a time.
- `war-shape`: a war whose realms, years, outcome and goal do not fit, that was not declared exactly once (a `war-declared` of its two realms in its first year), that does not have exactly one `peace` in its last year (none while it goes on), whose battles are not between its two realms, or whose `province-conquered` events do not have `realms` = [winner, loser].

The tests run them on the 30 tiny and two standard worlds of the sweep (`test/world/sweep.test.ts`), on tiny worlds of 100 and 3000 years, and on a turbulent, a calm and a one-people world; the slow suite adds eight standard seeds. Every code has a test that corrupts a copy of a world and expects that code. The CLI runs them with the geography's on every world and exits with status 1 if one fails.

## Command line and speed

`npm run gen -- --seed <seed> [--size tiny|standard|deep] [--digest] [--stats] [--time] [--chronicle [N]] [--events] [--stories] [--save <file> [--open <numbers>]]` generates a world headlessly.

`--stats` adds the peoples (alive at the present and in all), the languages, the realms (ever and alive), the wars and battles, the settlements (ever, alive and by role, and the largest city), the event count, the characters (ever and living at the present) with the reigns and their median length, the dynasties (founded and extinct) with the share of usurped reigns and how many realms had each law, the marriages (and royal ones), unions of crowns and partitions, the trade routes (ever and open at the present, by mode) with the wealth spread (the richest living realm's wealth per person over the median one's), and the diplomacy (alliances, vassalages and the vassals at the present, tributes, sales and marriages made at a peace, the wars that allies joined and the wars of each goal kind).

It also adds religion (the religions living at the present and in all, those founded by prophets and by schism, and the conversions of provinces and realms); plague (the great and lesser epidemics and the deaths in the great ones); culture (the culture shifts, the provinces assimilated and the peoples absorbed, and the settlements renamed); innovations (each that appeared, with its year and how many living realms know it at the present); landmarks (begun, and at the present standing, damaged and in ruins, by kind, and the ranges named);

`--chronicle [N]` prints the first N notable events (20 without a number) as plain sentences, `Year 414: ...`, each followed by its causes on an indented `because ...` line and, when it has them, the character who decided it and what it is about on another (`by ...; about ...`, named by `subjectText`), and `--events` prints every event the same way. `--stories` prints what the world has to tell, each story with how rare it is, and the ten rarest findings that no story holds (see [Stories](stories.md)). `--save <file>` writes the world to a file, and `--open 0,7` puts the plans, families and legends of those settlements into it (see [Saved worlds](saved-worlds.md)). Timings are in [PERFORMANCE.md](../PERFORMANCE.md).
