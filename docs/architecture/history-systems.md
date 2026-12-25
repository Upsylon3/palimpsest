# History systems

What each system of the year loop does, in about the order they run, and the founding before them. How the loop runs them and records their events is in [history.md](history.md). The numbers are tuned: [CALIBRATION.md](../CALIBRATION.md) says to what.

## Founding

Files: `peoples/`.

`foundPeoples(ctx, rng)` runs in the "peoples" stage, after the context is built and before the year loop, with `rng` = `streams("peoples")` (cradles and cultures). Languages come from `ctx.streams("language")` and names from `ctx.streams("naming")`, each created once per run and shared by all peoples, so adding a people never reshuffles another system.

**Ways of life** (`peoples/ways.ts`): a people farms, herds, fishes, lives in the hills or in the cold forests (`Culture.subsistence`). `landUse` says once per world which of the five suits each province: hills where 45 % of it is high, herding where half of it is open land, the forest where 60 % of it is cold, fishing on the coasts of small islands, else farming; `sod` marks open land with rain enough for fields. `feeds(way, land)` is the part of a province's capacity that a people of a way gets out of a land: herds feed few, hill people and hunters feed more than farmers would where they are at home. `LIFE` holds what a way makes of settlers, settlements and realms. Everything else asks this file, so a new way of life is a row in its tables and its words in `text/ways.ts`.

Cradles (`cradleSites`, `chooseCradles`): the cradle landmasses are those with an area of at least min(500 000 km², half the largest landmass); they stand for the continents. The candidates are, for each way of life apart, the provinces its people would choose first: at or above the 60th percentile of what the provinces of that way feed for their size, feeding at least 10 000, and on a cradle landmass; a small island is a candidate for a fishing people. Every cradle landmass that has a candidate gets one people first, at the best; each further people goes to the way of life that has the most land for the peoples it already has (its share over 2 x their number + 1), at that way's candidate farthest by travel from every cradle there is, ties drawn from `rng`. The count is `max(foundingPeoples, cradle landmasses that have a candidate)`; if the candidates are fewer than that, the pool widens with the next best provinces (feeding at least 1 000) until the count is met or none is left, so `foundingPeoples` is never silently ignored.

Each people then gets, in order, a language, a people name (a modifier and a head noun tagged people or place, coined in its own language), a language name (the people name's adjective, first free variant, registered in the name book), its cradle province's name (year 0, `features.province`) and a culture (`cultureFor`: subsistence from density, then homeland biome, then coast; seafaring from the coastal share of provinces within 3 steps, capped at 0.5 inland; martial and mercantile from three uniforms plus a biome or coast bonus; `subsistenceSuits` tells whether a way of life suits a province). The cradle gets min(20 000, its effective capacity for its people), `provinceSettled` 0 and a notable `people-founded` event (year 0, a `fertile-land` condition with the density, effects `people` and `people-alive`); no settlement exists at year 0.

## Naming the land

Files: `history/features.ts`.

`nameFeaturesOnSettling(ctx, province, year, people)` names the geographic features around a province the first time a people settles it: at year 0 for each cradle (called from `foundPeoples`) and on every `province-settled` (called from the expansion system). The names are coined in the settlers' language, drawing only from the `history.features` stream (`ctx.rng("features")`), and stored in `society.features`, so each feature carries the language of the first people to reach it and the year they arrived (`NameRecord.coinedBy`, `coinedYear`).

A landmass is named when it is at least 1 000 km² (a continent or an island, never an islet): a quality with "land" ("island" for an island). The oceans and seas on the province's shore (never lakes) get a direction or quality with "sea"; a lake of at least 2 cells on its shore gets a colour or quality with "lake"; a river through it with 100 m³/s at its end or at least 10 cells gets a colour or quality with "river". Each name is the first free one of three alternative tuples, found by `coinName`, so names stay unique. A feature nobody settled beside stays unnamed (-1). What touches each province is worked out once per province map and kept in a `WeakMap`, never in the world.

**Ranges**: `findRanges(world)` groups the land cells of 1 800 m or more into connected ranges of at least 40 cells (scaled with the cell spacing), cached per geography as `{rangeOf, start, cells}`; a range is named (a colour or quality with "mountain", "peak" or "ridge") when a people first settles a province holding one of its cells, and a range nobody settled is named in the last year by the founding people whose cradle seat lies nearest its first cell (`nameRemainingRanges`).

`featureCounts(world)` gives the named and qualifying features of each kind for `npm run gen -- --stats` (`named features: ...`).

## Demography, expansion and settlements

Files: `history/demography.ts`, `history/settlements.ts`.

Each system draws only from its own stream (`history.demography`, `history.expansion`, `history.settlements`), names included. `effectiveCapacity(province, people, ctx)` is the province's capacity times what the people's way of life gets out of its land (`feeds`). Farmers who know the heavy plough get 0.8 out of open land with rain enough (`sod`) instead of 0.3, and fields once broken go on feeding their people under a realm that lost the plough.

**Demography** (every year): each province with people grows by `r P (1 - P / K)` (r 0.016 farming, 0.012 herding, 0.014 fishing, 0.013 in the hills, 0.012 in the forest; skipped where K = 0), so a population never passes K, and each landmass with people has a 2 % chance of a bad harvest around a random settled province: the provinces of that landmass within 300 km above 60 % of K lose 10 to 25 % in one `famine` event (cause `bad-harvest`, no effects, notable from 20 000 deaths).

**Expansion** (every year): a province with at least 1 000 people and at least 0.4 K (0.2 for herders, 0.3 for forest people: `LIFE`) has a 10 % chance to send colonists, `max(500, 15 %)` of its people but at most half the target's K, to the empty neighbour (never settled) with the best `K / travel cost` among those with K of at least 1 000, half as often where it calls for another way of life, over land or, for seafaring of at least 0.4, over a sea link of at most `150 x (1 + 2 x seafaring)` km (then a draw below the seafaring must also succeed). The `province-settled` event (causes `population-pressure`, plus `sea-crossing`; effect `people`) moves the colonists, sets `provinceSettled`, names the province in the settlers' language from its landscape (coast, river, wood, marsh, mountain, plain) and is the cause of the seat's `settlement-founded`.

**Settlements** (every 5 years, each province with people): found one (cause `growth`; the first of a cradle comes at year 5) when there are fewer than `1 + floor(P / PEOPLE_PER_SETTLEMENT)` (20 000 tiny, 15 000 standard, 6 000 deep, times the way of life's `perSettlement`: herders and hunters have few), at the best free cell (site quality of at least 0.3, no living settlement on or next to it, not a ruin of the last 100 years); else abandon the smallest settlement that is not the seat (the oldest living one) or a realm capital when P is below `(count - 1) x per-settlement x 0.6` (cause: what struck it within 20 years, else the province's latest `famine` or `province-conquered` in that time, else `decline`). The first settlement of a province, its seat, may take the best free cell of any quality when none reaches 0.3 (else the best cell with no living settlement), so a settled province always has a seat once the settlements system has run for it.

Settlement populations are `P x urban share` (0.12, +0.08 with a realm capital, +0.04 for a coastal people at least 0.6 mercantile) split by `siteQuality^2 / rank` (rank 1 the oldest) times what draws people to each place (`DRAW`: a realm's seat 1.4, the market of the province 1.3 for the oldest place and 2.6 for a younger one, a harbour 1.3, other quarters 1.05 to 1.1), then multiplied by the settlement's own vigour (`VIGOUR`): 0.3 when it is founded, cut by whatever kills or drives out its people. At each step both go 8 % of the way to where they tend, a vigour to 1, so half way in some 40 years. The oldest place starts with at least twice the share of the next, so a younger one outgrows it only with the market: in some 3 to 14 % of the provinces with several, at the present. The people missing in one live in the country around it: a province's total never depends on its towns' luck. A settlement is a town from 2 000 and a city from 10 000 (`settlement-grew`, `settlement-declined` with effect `settlement-role`, a decline citing what struck the place within 20 years; it falls back only below 90 % of a threshold, so it does not flicker).

Names are coined at founding in the people's language from the site, which allows the heads of every feature it has (a river: ford, bridge, river, stream or brook, and falls where it drops 300 m or more to the cell it drains into; a coast: harbour, bay, shore or tide; wetland: marsh or fen; a lake or its shore: spring or pool; a hill: hill; a forest: wood or oak; fertile land: field). A site with none of these takes stead, hold, home or village, which also join the pool of a site whose own heads are all more used than one of them. The head is the one the people has used least (`index.heads` counts the uses of each head per people), ties broken by the settlements stream, so a people spreads its names over its heads instead of piling them on one. The modifier is "new" only when every head in the pool is already used, and then with probability 0.1; else it is the site's own adjective (high on a hill, green on fertile land) with probability 0.2, else a colour or quality adjective.

Expansion founds its seats through the same `foundSettlement`, passing its own stream. Where settlements and ruins are is kept in one `SettlementIndex` per run (`createSettlementIndex()`, made by `generateWorld` with the run's systems and passed to both expansion and settlements; nothing is module-level). `foundSettlement` and `abandonSettlement` are the only functions that add or remove settlements and keep it in step: later systems that kill or move settlements (conquest, realms) must go through them. A new settlement gets its population at the next refresh (the same year for the seat of a newly settled province).

## Epidemics

Files: `history/plague.ts`.

`createPlagueSystem()` runs every year right after demography, drawing from `history.plague`. `History.epidemics` holds every outbreak (`Epidemic`: great or lesser, the settlement it began at, its years, its deaths, the known world's people when it broke out, the realms reached in order, and every province it infected with the year it fell sick); `epidemicActive` (effect `epidemic-active`) says which rage.

**Outbreak**: a great epidemic begins with chance 0.003 x min(1, largest city / 20,000) x min(1, open routes' volume / (10 x `ROUTE_MIN`)), never while another great one rages or within 100 years of the last one's outbreak; else a lesser one with chance 0.02. It begins at a market at the end of an open route, weighted by its routes' volume (a lesser one before any route: at a town or city, weighted by its people), in a province with people that is neither sick nor immune (`epidemic-began`, causes `crowding` and `trade-route`). Volumes are the last interval trade worked out.

**Spread** (`spread`, pure): each province sick last year infects each land neighbour with chance 0.25 (great) or 0.15 (lesser), and each other province of each open route through it with chance 0.6 x the route's volume over the busiest's. A province is sick 2 years (great) or 1 (lesser), then immune for 40 or 15.

**Toll**: each sick province loses 20 to 35 % of its people a year (great; x1.3 where a city stands) or 2 to 6 % (lesser), and its settlements follow since the settlements system shares the province's people out; each member of a ruling family whose household is in a sick province dies that year with chance 0.15 or 0.02 (`plagueDeaths`, before the characters system buries them). The first sick province of each realm gets an `epidemic-reached` (caused by the outbreak, and `trade-route` when it came along a route); an epidemic with no sick province left ends (`epidemic-ended`). Great ones are notable. Plague is a crisis for prophets: the religion system reads each province's last sick year and the event that brought the sickness (`plagueCrises`).

## People splits

Files: `history/splits.ts`.

`createSplitsSystem()` runs every 25 years and draws only from `history.splits`, derivation, culture drift and names included. A living people splits when a connected group of its provinces (land borders, and sea links of at most 400 km, among the provinces the people holds) is (a) cut off from the group holding its origin for 100 years, (b) at least 5 provinces, all farther than `SPLIT_KM` in travel cost from the origin (tiny 300 km, standard 750, deep 900, calibrated; the people must be at least 300 years old), or (c) land that has called for another way of life than theirs for 150 years since they settled it (cause `other-way-of-life`): at least two provinces, as large together as 3 (tiny), 5 or 9 (deep) mean ones, and never all the people has.

The group becomes a daughter people: its language is `deriveLanguage` of the parent's (a mean distance in [0.1, 0.5], else the split waits for the next run), its seafaring, martial and mercantile are the parent's drifted by up to 0.15, and its name is coined in the daughter language from the parent name's concepts (all of them, then the last, then the first), so the two names are related; the language is named after it like a founder's. `People.parent`, `originProvince` (the group's oldest province by first settlement), `founded` and `Language.parent` are set. It lives as its land asks where that feeds everybody in each of its provinces, else as its parent did (`livesBy`), and is the more warlike for turning to herds or hills.

One notable `people-split` event records it, at the oldest province: causes `separated-by-sea` or `distance-from-kin` (value: years cut off, or km), then the event that settled that province (`province-settled` or `people-founded`); effects `people` for each province, `people-alive` true for the daughter and, if the parent holds nothing left, `people-alive` false for the parent, which ends that year (`People.ended`). The parent's language record is never changed: it lives on as the "Old" form of its daughters, which a display can derive from `Language.parent` (no display string is stored).

A settlement keeps its founding people (`Settlement.people`, the language its name was coined in) when its province moves to a daughter; who lives there now is `provincePeople` of the province. The cut-off clock of a province starts at the first 25-year tick that finds it cut off, so a group splits 100 to 124 years after the cut. The cut-off years, the travel cost from each origin and the founding events are working state of the system, built per run by the factory and never snapshotted; `createSplitsSystem({ splitKm })` lowers the distance for tests. The distances are calibrated so that splits are an ordinary part of a standard world (see CALIBRATION.md).

## Realms and unrest

Files: `history/realms.ts` holds the realm rules and the realms system, `history/unrest.ts` the unrest system.

`createRealmsSystem()` and `createUnrestSystem()` both run every year and each keeps per-run working state (the settlements of each province and the event that settled it; the unrest system also caches province steps from each capital), built by the factory, never module-level. The realms system draws from `history.realms` (founding, joining, government and every realm name, also those the unrest system founds), the unrest system from `history.unrest`.

**Founding**: a settled, unowned province with at least 40 000 people whose largest living settlement is a town or bigger (seafarers 20 000; herders and hill people 15 000 and forest people 8 000, with no need of a town: `LIFE`) founds a realm with a yearly chance of `0.01 x (1 + turbulence)`: one notable `realm-founded` event (causes `growth`, then the event that settled the province; effects `realm-alive`, `owner`, `capital` the largest settlement, `government`). The realm starts as a city-state when the conditions hold (at most 2 provinces, the capital a coastal city, the ruling people at least 0.6 mercantile), else as a chiefdom. Its name is coined in the ruling people's language from the capital's concepts first, then the people's, so realms are often named after their seat; `Realm.people` is that people.

**Joining**: each year an unowned settled land neighbour of a realm's province, whose people is that province's people, joins with a chance of 0.03 (`province-joined`, cause `kinship`, effect `owner`).

**Government** (`governmentFor`, re-evaluated for every realm every year, so a province count, capital or population change is caught at once): city-state while its conditions hold; chiefdom to kingdom at 4 provinces or 300 000 people; kingdom to empire at 25 provinces holding 2 peoples; empire to kingdom below 15 provinces; a city-state that stops qualifying becomes a kingdom if it meets the kingdom rule, else a chiefdom; a kingdom never falls back to a chiefdom. A `government-changed` event has cause `growth` or `decline`, or the revolt or conquest that caused it.

**Capital**: when the capital's province is lost, the largest living settlement left becomes the capital (`capital-moved`, causes `lost-capital` and the revolt or conquest). A realm with provinces but no living settlement keeps its old capital id only within a year (the realms system tries again each year), and a revolt that would cause it is put off, so the invariant (an alive realm's capital is a living settlement inside a province it owns) holds on every snapshot.

**Unrest** (per owned province, in `state.provinceUnrest`, not snapshotted): it rises by 0.01 where the people living there is not the realm's, by 0.01 more than 8 province steps (land borders and sea links) from the capital and by 0.011 x turbulence, and falls by 0.01, never below 0. At 1 or more a province has a 10 % yearly chance to revolt: a notable `revolt` event (causes `foreign-rule` and/or `overextension`, else `grievance`), and the province with its same-people neighbours of the same realm becomes a new realm (`realm-founded` caused by the revolt, over its largest living settlement, unrest reset). The old realm gets a new capital if it lost its own, a government review, and with no province left a `realm-fell`. A revolt never takes the whole of a realm of the revolting province's own people (nothing to break away from), so a realm ends only when its ruling people is foreign everywhere (or a war takes its provinces).

Ownership changes only through `realm-founded`, `province-joined` and, from the war system, `province-conquered`, each carrying `owner` effects, and every change to an owner, capital, government or a realm's life is an effect, so `stateAt` reproduces the snapshots.

`strengthOf(realm, ctx)` is the levy, 2 % of the people living in the provinces the realm owns, times what its wealth adds (`wealthFactor`: `1 + 0.3 x min(1, wealth / (0.5 x people))`).

`foundRealm`, `endRealm`, `repairCapital` and `reviewGovernment` are exported for the war system, with this contract: whoever removes a capital calls `repairCapital` at once and passes the event that removed it (a revolt, later a conquest); the realms system's yearly check passes none and looks up the `settlement-abandoned` or `province-conquered` event that ended the capital, else cites only the `lost-capital` condition. A `government-changed` cause is `growth` for chiefdom to kingdom or city-state, kingdom to empire and city-state to kingdom, `decline` for empire to kingdom, city-state to chiefdom and kingdom to city-state, or the revolt or conquest that caused it. The rates are calibrated (CALIBRATION.md).

## Characters and rulers

Files: `history/characters.ts`, `history/family.ts`, `history/traits.ts`.

`History.characters` holds every person the history needs and `History.reigns` every reign (realm, ruler, start, end, how: founding, inheritance, election, usurpation, union or partition, the first regent with the year the regency ended, and the dynasty the ruler reigned for). The snapshots and `stateAt` carry `realmRuler` and `realmRegent` per realm (-1 for none), changed only by the `ruler` and `regent` effects. The characters system runs every year after the realms system and draws only from `history.characters`, names included.

**Founders**: `foundRealm` calls `crownFounder`, which makes a ruler of 20 to 45 of the realm's people (a woman with chance 0.5 where the law lets women rule, male-preference or elective, else a man), born in its capital's province, with a consort and up to three children born before the founding year; the `realm-founded` event carries the `ruler` effect and names the founder as its subject, and the founder's `dynasty-founded` event follows it.

**Life**: when a character is made the year of death is drawn from the life table (`deathChance`: 0.15 under 1, 0.03 to 4, 0.008 to 15, 0.012 to 39 plus 0.004 for men from 16, 0.025 to 54, 0.05 to 64, 0.1 to 74, 0.22 after; nobody passes 100), from age 0 for a newborn and from the next year for anyone older, so `died` is set in that year (-1 for whoever outlives the history). Birth years before 0 are allowed for those who enter grown.

**The circle**: only each living ruler with the consort, children, grandchildren and siblings, every ex-ruler with the spouse, and the founder of each lasting cadet branch marry and have children; a child is of the father's dynasty, else the mother's.

**Marriages** (`history/marriage.ts`, the marriage system, after the characters, from `history.marriage`): `History.marriages` records each one (husband, wife, year, the year of the first death). Each year an unmarried adult of the circle under 55 marries with chance 0.3 (0.2 when widowed): the best of up to 12 sampled candidates (the circle's unmarried adults of the other sex and another dynasty, at most 15 years apart, and neither parent and child nor children of one father or mother), scored 2 when their two houses' realms share a border minus the km between the capitals / 1000 (0 when either house rules none), else a spouse new to the history of their people.

A match of two ruling houses is a `royal-marriage` event (subjects the husband, the wife and their houses; notable when either rules or is an heir), and a ruler's daughter then brings, with chance 0.1, a province of her parent's realm bordering her husband's (never its capital's, the giver keeping 6) as her dowry (`province-transferred`, causes the marriage and `dowry`).

A couple has a child with chance 0.25 while the mother is 16 to 35 and 0.12 to 45, at most 10, a son with chance 0.5. Everyone else keeps only life dates.

**Names and traits**: each people's given names, 24 for men and 24 for women, are coined the first time they are needed from quality, colour, animal and plant concepts (kind `"given"`, uniqueness none, so they repeat and keep no other name out); a child takes the given name of a same-sex parent or grandparent with chance 0.4, else one of the pool's.

Each character has 2 traits from different opposite pairs (`TRAITS`, `OPPOSITE`): each parent's traits pass with chance 0.3, the rest are drawn. `traitFactor(traits, decision)` multiplies `TRAIT_EFFECTS` and clamps to [0.2, 5].

**Successions** (`history/dynasties.ts`): each realm has a law (`Realm.law`; the snapshots and `stateAt` carry `realmLaw`, changed by the `law` effect), set by `lawFor(culture, government, vassals)` at its founding and reviewed at each change of government (a `law-changed` event caused by it when the law changes): a city-state elects, an empire elects with 3 vassals or more and else follows agnatic primogeniture, a chiefdom follows agnatic seniority when its people is at least 0.5 martial and else elects, and a kingdom divides when its people is at least 0.55 martial and herds or rules from horse country (its capital's province, `horseLand`; see Innovations), follows male-preference primogeniture when it is at least 0.55 mercantile or farms and is under 0.35 martial, and else agnatic primogeniture.

When a ruler dies `heirUnder` applies the law to the living members of the late ruler's dynasty who rule no other realm: agnatic seniority takes the eldest adult man of the male line; agnatic primogeniture (and partible, which also divides the realm, see below) the eldest son's line depth first, then the lines of the father's other sons; male-preference the same with daughters after their brothers; election the best `electionScore` (0.03 a year of age to 55, +0.5 diligent, +0.5 just, +0.3 brave, -0.5 idle, + a draw times 0.5) among the adults.

When the law finds nobody, the nearest blood relative who is no forebear succeeds (members of the dynasty first), else a new ruler as at a founding (cause `no-heir`, `how` election); an heir of no dynasty founds one. An heir who already rules another realm joins the two crowns (`realm-inherited`, cause `inheritance`): the realm with fewer provinces passes whole to the other and falls (`realm-fell` caused by the inheritance), and when the dead ruler's realm is the larger the heir moves to its throne (`how` union).

Under the partible law, the living adult younger sons of a dead ruler whose son succeeds each take a connected share of `floor(provinces / sons)` provinces when the realm has at least 4 per son (`partitionShares`: grown breadth-first from the free province farthest from the capital), as a new realm whose `realm-partitioned` event (causes `partible-law` and the succession) founds a cadet branch for him (`how` partition).

The `succession` event (causes `ruler-died`, then `law` or `no-heir`, then `minor-ruler`; effects `ruler` and `regent`; subjects the heir, the late ruler, the regent) is not notable.

**Dynasties**: `History.dynasties` holds each house (name, seat, founder, year, senior dynasty of a cadet branch, year of extinction, arms). A house takes its seat's name ("the House of X", `nameId` -1) with chance 0.5, else a coined name of kind `"dynasty"` (unique in the world); its arms (`history/heraldry.ts`: `drawArms`, `cadetArms`, `blazon`) follow the rule of tincture, are unique in the world and cant on the name's animal or plant when one has a charge. A dynasty whose last living member dies ends in a `dynasty-extinct` event (cause `last-of-line`).

**Usurpation**: each year, in a realm whose ruler lives, each candidate in id order (the regent, and the ruling dynasty's adult men of the male line other than the ruler and the ruler's children, if ambitious, never rulers and ruling nothing now) seizes the throne with chance 0.004 x `traitFactor(usurp)` x (1 + 3 in a regency + 2 under an idle or harsh ruler + 2 x the realm's unrest as a share of the revolt level + 1 after a lost war in the last 10 years). The `usurpation` event (causes `ambition`, then `minor-ruler`, `ruler-trait`, `unrest` from a share of 0.25, `defeat` for each that applied; the usurper is its actor) deposes the ruler, who lives on as an ex-ruler; a usurper of the ruling dynasty founds a cadet branch (`cadet-branch-founded`, differenced arms), one of no dynasty founds a new one. Houses, elections and usurpations draw from `history.dynasties`.

A ruler under 16 has a regent: the mother when she is alive and adult, else the eldest adult sibling of the late ruler, else a new regent of the realm's people. A `regency` event (cause the succession) ends the regency when the ruler comes of age or names a new regent when the regent dies.

A realm that falls ends its reign (`endReign`), clears its ruler and regent in the `realm-fell` event, and its ruler lives on as an ex-ruler.

**Actors**: `war-declared` (the attacker), `peace` (the side that gave in: the loser, or the attacker in a white peace), `government-changed` and `capital-moved` carry `actorOf` the realm: the regent during a regency, else the ruler.

## Wars

Files: `history/war.ts`.

`createWarSystem()` runs every year, after unrest, and draws only from `history.war`. Its working state (each war's score, exhaustion, battles per province and occupied provinces, when two realms last made peace, who last lost to whom) is built by the factory per run, never module-level; occupation itself is `state.occupiedBy` (per province, the realm holding it in a war, -1 for none), working state that is not snapshotted and not an effect. A realm is in at most one war at a time, as attacker or defender.

**Declaring**: after the year's battles each alive realm that is not at war, in id order, considers each neighbouring realm in id order that is not at war, made no peace with it in the last 20 years and was not founded less than 30 years ago (`YOUNG_REALM_YEARS`, revolts included). Neighbours share a land border, or a sea link when the attacker's people has seafaring of at least 0.4.

The motives are `claim-on-kin` (weight 3: the target holds a province whose people is the attacker's), `grievance` (2: the attacker lost to the target within 100 years; the cause also cites that `peace`), `strength-advantage` (2: its levy is at least 1.5 times the target's) and `border-dispute` (1: a land border). The chance is `0.01 x (0.5 + turbulence) x (0.5 + the people's martial) x the weights' sum / 3`. The goal is the claimed provinces, else up to 3 of the target's provinces next to the attacker. The notable `war-declared` event has the motives as causes and the effect `war-active`; the `War` record starts `ongoing`.

**Fighting**: each year one `battle` (two when both levies exceed 50 000) is fought in a goal province the defender still holds, or an attacker province the defender occupies, at the cell of the province nearest the other side.

`battleOdds(a, d, t, edge)` is `a^1.2 / (a^1.2 + d^1.2 x t)` plus `edge` (from `innovationEdge`, 0 without innovations; clamped to [0, 1]), with the levies from `strengthOf` and `terrainFactor(world, cell)` as `t` (1.5 in the Alpine biome or above 1 500 m, else 1.2 above 800 m, else 1.1 in forest, times 1.2 where a river of at least 100 m³/s runs). The loser loses 2 % of its levy as people of the province, the winner 1 % (at most half the province), the winner occupies it, the score moves 0.25 towards the winner and exhaustion rises by 0.1 a year plus the losses as a share of both levies. A battle event (cause the `war-declared`; `realms` lists the victor first) has no effects.

**Ending**: after the year's fighting the war ends with outcome `attacker` when every goal province the defender still holds is occupied or the score reaches 1, `defender` at -1, and `white-peace` after 15 years, at exhaustion 1, or when no goal province is left. A `peace` event (causes: the declaration and the last battle; effect `war-active` false) records it and every occupation of the war is lifted.

On an attacker outcome each occupied goal province passes in its own `province-conquered` event (`realms` [winner, loser], causes the peace and the battles there, effect `owner`); if that takes the loser's capital province `repairCapital` is called with the conquest, both realms' governments are reviewed citing the last conquest, and a defender left with nothing gets `realm-fell` caused by the last conquest (a conquest never leaves a realm with provinces but no living settlement: the capital's province then stays with it).

A war whose realm died (a revolt took its last province, a `realm-fell` earlier that year) ends that year in a white peace caused by that `realm-fell`, whose `realms` lists only the survivor, so no dead realm takes part in an event. The constants and the targets are in CALIBRATION.md.

**Sides, goals and tempers**: each war has two sides (`warSides`: the leader, then its allies). At the declaration the attacker's vassals and its allies at a score of 4 or more join it, and the defender's vassals, its overlord and its allies at 3 or more (or whose strength would make the defenders the stronger) join the defence, never against a realm they are bound to; battles sum each side's levies.

A vassal declares only on its overlord, for independence, when the overlord's levy is under twice its own and their score is below 0 (chance 0.01 a year); it is freed when it wins or its overlord falls. Allies and the attacker's own vassals (at any depth) are never targets. The declaration chance and the peace threshold of exhaustion are multiplied by the trait factors of the deciding ruler (`traitFactor`, "war" and "peace"), and each trait that moved them is a `ruler-trait` cause.

The goal kinds (`WAR_GOAL_KINDS`): `independence`; `revolt` when the target broke away from the attacker; `succession` when the attacker's ruler is a close blood relative of the target's (within 4 steps through parents and children, `CLAIM_STEPS`; `claimant` set, cause `succession-claim`); else `claim` (the claimed provinces nearest the attacker) or `conquest`; a goal never lists more than 3 provinces.

Each side has a commander (the ruler when adult and brave or of a martial people, else a new `general` of the realm's people), and each battle names both, the winner's first; a general who survives 3 battles may seize the throne.

At the peace an attacker's win makes a defender with 3 provinces or fewer, or 4 times weaker, its vassal instead of losing land with chance 0.55; when fewer than half the goal provinces pass (and on a defender's win) the loser pays tribute of 0.15 of its income for 20 years (`treaty-signed`); and a peace may be sealed with a marriage between the two ruling houses (chance 0.2, when both have an unmarried adult of the right sex).

## Diplomacy

Files: `history/diplomacy.ts`, `history/treaties.ts`.

_Relations_: `relationOf(world, history, state, a, b)` is pure (the explorer can call it at any year) and returns the score and its nonzero drivers (`Relation`, `DRIVER_CODES`): a land border -1; a claim -2 (either holds a province of the other's ruling people); trade up to +2 (the volume of the open routes with one end in each realm, over `ROUTE_MIN`); +1.5 per living marriage between the two ruling dynasties; a grievance of -2 x (1 - years since the last war between them that had a winner / 100); personality -1 when both rulers are ambitious, +0.5 for each ruler who is just or generous and -0.5 for each harsh one; +1 between a vassal and its overlord; religion +1 for one faith, -1 for two, -2 for two where either seeks converts. `relationScore` sums the drivers from the facts.

Within the run, `relationsOf(ctx, year)` works the year's relations out once from the state (and caches the scores of the pairs asked), so a change made later that year is seen only the next year.

**Treaties** (`History.treaties`, `TREATY_KINDS`): `peace` (recorded by every peace, its subject), `alliance`, `vassalage` (vassal, overlord), `tribute` (payer, receiver), `marriage` (each royal marriage; `war` set when a peace arranged it) and `sale` (seller, buyer). Only alliances, vassalages and tributes are ever in force: they start with the `treaty-active` effect and end with it, at the latest when a party falls (the fall's `realm-fell` carries the effects; an overlord's vassals are then freed in `vassal-freed` events caused by the fall, which name the fallen overlord second). The others begin and end in their year.

The snapshots and `stateAt` carry `realmOverlord` per realm (-1 for none, changed only by the `overlord` effect) and `treatyActive` per treaty. Overlord chains have no cycles. _The diplomacy system_ runs every year after the wars and before trade (so the year's payments follow its treaties) and draws only from `history.diplomacy`: a tribute ends after 20 years (`treaty-ended`); an alliance ends below a score of 0.5, or with chance 0.5 when a ruler of either side has died; a pair with a reason to be friends (trade, a marriage or a vassalage), at a score of 2.5 or more, with fewer than 2 allies each and a common rival at -2 or less (sought among the neighbours, the claimants and the recent enemies of either), allies with chance 0.05 (`alliance-formed`); a realm of 5 provinces or fewer facing a neighbour 5 times stronger at -1 or less swears, with chance 0.02, to the stronger realm with the best score of 2 or more (`vassal-sworn`, cause `protection`); and a realm with no wealth after its first year, at peace, sells a border province that is not its capital's to the neighbour with the best score of 1 or more that can pay 20 years of its income, with chance 0.005 (`province-transferred`, causes `debt` and the buyer's `alliance`, treaty `sale`).

A realm's government becomes an empire at 3 vassals and 30 provinces counting theirs, and a partition makes each younger son's share his elder brother's vassal with chance 0.5 (appanages).

## Economy and trade

Files: `history/economy.ts`, `history/trade.ts`.

The trade system runs every year after the wars and draws nothing at random.

**Goods** (`GOODS`: grain, livestock, fish, salt, ore, timber, stone). A province makes per person, times its population: what its people live on (`FOOD_OF`: grain for farmers, 1.3 x its mean fertility and 1.6 x on its floodplain share; livestock 1.2 for herders; fish 0.9 and some grain for seafarers; livestock 0.7 and some grain in the hills; fish 0.6 and livestock 0.5 in the forest), 0.3 more fish with the Fish resource for anyone, and salt 0.05, ore 0.03, timber 0.08 and stone 0.02 when any of its cells has the resource.

It needs per person food 1.0 (met by grain, then livestock, then fish), salt 0.02, ore 0.01 (0.02 for a realm at war), timber 0.03 (0.06 for town and city dwellers) and stone 0.01 per town and city dweller.

**Markets** (`marketsOf`): each standing town or city; an owned province trades through the nearest market of its realm within 3 land steps (cities first), and a market's balance is the sum of its provinces'.

**Paths** (`tradeGraph`, `legCost`): a leg per land border, costing per km of centroid distance 1.0 x the mean terrain factor of its two provinces (per cell: x1.5 from 500 m, x4 from 1 500 m or alpine, times x1.4 in forest or x2 in marsh and desert), or 0.4 when a river cell of one drains into a river cell of the other; a leg per sea link of at most 400 km at 0.5 per km, open only when the owner of either end has a people of seafaring 0.3 or more; an open-sea leg (`openSeaLegs`) between the ports of two coastal provinces 400 to 3 000 km apart in a straight line over water (a port is the sea-touching cell nearest the province centroid; each province keeps its 6 nearest such legs), open only within the reach of a sailing owner of either end (1 500 km with the compass, 3 000 with the astrolabe, `openSeaKm`); every sea leg costs per km the better `shipFactor` of the sailing ends (x0.8 with the cog, x0.85 with the lateen sail, x0.7 with the carrack, multiplied); +20 % across a realm's border; impassable between realms at war.

**Allocation** (`allocate`, every 10 years, `TRADE_INTERVAL`): for each want (food, salt, ore, timber, stone) the scarcer side searches, in settlement id order: when the world's surpluses of it add up to less than its shortfalls, each market with a surplus gives it to the cheapest markets short of it, else each market short of it takes from the cheapest markets with a surplus (Dijkstra over the province graph with `IndexedMinHeap`, cut off at cost 3 000), `min(surplus, shortfall)` at a time; a search goes on only for amounts of at least 1 % of `ROUTE_MIN` (`SEARCH_SHARE`), smaller ones are dealt on the way. The volumes add up per pair of markets and mode (`routeKey`: sea with any sea leg, river when rivers carry most of the km, else land).

**Routes** (`History.routes`, `settleRoutes`): a pair whose volume reaches `ROUTE_MIN` (35 000 units a year standard, 26 250 deep, 5 000 tiny) opens a route (`route-opened`, causes `surplus` and `need` for the largest delivery; effect `route-active`; subject the route); it keeps its path and goods, records its volume per interval (`Route.volume`) and closes below half of `ROUTE_MIN` (`route-closed`, cause `trade-fell`), in the year one of its markets is abandoned or stops being a town (cause that event) or when two realms its path joins go to war (causes the declaration and `war-closed-route`). Only the 20 largest routes at the time have notable events.

The snapshots and `stateAt` carry `routeActive` per route, changed only by the `route-active` effect.

**Wealth** (`state.realmWealth`; the snapshots carry `realmWealth`, which `stateAt` interpolates like the populations): each year a living realm earns 0.02 per person and 0.1 per unit of the volume of each open route through its provinces, and spends 0.05 per levy in a year of war; it never falls below 0, and a union passes the lost realm's wealth to the crown that keeps it.

A realm counts as at war as a leader or an ally (`realmsAtWar`), and paths are closed between any two realms on opposite sides of a war. A vassal pays 0.1 of its income (`WEALTH.vassalDues`) to its overlord, and a tribute's payer the treaty's share of its income to the receiver, each year.

## Religion

Files: `history/religion.ts`.

`History.religions` holds every faith (`Religion`: its origin `folk`, `prophet` or `schism`, the parent it came from, its prophet, founding and end years, 2 or 3 `ASPECTS`, whether it is proselytizing, and its holy sites). Each province and realm holds one (`provinceReligion`, `realmReligion`, changed by `province-religion` and `realm-religion` effects).

**Folk faiths**: at year 0 `foundFolkFaith` gives each founding people one, its aspects the best 2 or 3 scores of its cradle and the cradle's land neighbours (`folkScores`: sea from the coastal share, river from the river cells, forest and open country from the biomes, mountain from the mean elevation, sky from herding and open country, harvest and earth from farming, sun from a hot, dry land, storm from a wet one, ancestors 0.3 for all), each times a draw in [0.75, 1.25]; a folk faith has no name of its own ("the old faith of the <people>"). Settlers keep the faith of the province they left, and a new realm takes its capital province's.

`createReligionSystem()` runs every year after trade, drawing only from `history.religion` (prophets come from the characters stream).

**Prophets**: from era 200 (`eraYear`, see Innovations), a city of 5,000 or more whose province had a famine, an epidemic or a conquest in the last 10 years may give rise to a prophet (chance 0.0005 a year, doubled under a pious ruler), unless another religion was founded within 1,000 km in the last 150 years: a new adult character (role `prophet`) whose religion takes one aspect of the city's faith and one of the crisis (famine harvest, conquest law, plague mercy), seeks converts with chance 0.7, is named from its aspects and a divine word, and holds the city as its holy site (`religion-founded`, caused by the crisis).

**Conversion**: a province takes its owner's faith with chance 0.01 a year (doubled for a proselytizing one, times the actor's `convert` trait factor; `ruler-faith`), else a neighbouring proselytizing faith with chance 0.003 x its share of the province's neighbours + 0.002 x its share of the province's trade (`mission`); both are `province-converted` events, not notable.

A realm takes the faith most of its provinces hold once its own has been held by fewer for 50 years (`faith-majority`), or a missionary faith its pious ruler takes up (one that some province of the realm holds, the most held first; chance `courtChance` 0.05 a year, never for a realm that already follows a missionary faith; causes the faith's founding and `ruler-faith`), or its ruler's pious spouse's (the faith of the spouse's birth province, chance 0.01 a year; `ruler-faith`): a notable `realm-converted`. The ruler's choice is how a prophet's faith outgrows its city.

**Schisms**: a religion held in at least 3 realms whose provinces lie at least 1,200 km apart splits with chance 0.002 a year: the realm whose capital is farthest from its first holy site (else its people's cradle) takes its provinces of it, and its own faith if it held it, into a new religion with one aspect changed (`religion-schism`, `distance-from-holy-site`). A religion that no province and no living realm holds ends that year.

**Elsewhere**: a pious ruler of a proselytizing faith adds 2 to the motives against a realm of another faith, and such a war is a `holy-war` (cause `zeal`, with the faith), named as one in every sentence; two ruling houses whose realms share a faith score 1 more as a match.

## Culture

Files: `history/culture.ts`.

`createCultureSystem()` runs every year after religion, so it sees the year's changes of people and owner, drawing from `history.culture`. The snapshots carry `peopleCulture` (seafaring, martial and mercantile per people, 3 values each; a people's way of life never changes) and `settlementName`; the systems read a people's traits as they stand through `cultureNow`, and a split people starts from its parent's traits as they have drifted.

**Drift**, every 10 years per living people: each trait moves by a normal draw (σ 0.02) plus 0.05 of the way to its target, in [0, 1] (`driftStep`). The targets: seafaring the coastal share of its provinces; mercantile the volume of the open routes through its provinces over 2 x `ROUTE_MIN`, at most 1; martial the wars its realms fought in the last 50 years over 5, at most 1. A trait that moves into another band (edges 0.33 and 0.67, crossed only 0.025 past them) toward its target gets a `culture-shifted` event (cause `coast`, `trade-route` or `wars-fought`), notable for a founding people; one the noise alone carries away from its target changes band silently.

**Assimilation**, each year: a province whose people is not its realm's takes the realm's people with chance 0.004 (0.008 when it shares the realm's faith) when the realm has held it and its people has lived there 50 years, the realm's people holds most of the realm's provinces and lives on, and the province shares a land border with a province of that people within `SPLIT_KM` of its origin (`travelCost`, shared with the splits), so a people never takes in a group that would split from it again, and the land feeds that people at least as well as its own (`effectiveCapacity`), so no province is left overfed (`province-assimilated`, cause `long-rule`). A people left with no province ends in that event, which is then notable.

**Renaming**, each year: a standing settlement whose name is not in the language of the people who have lived in its province for 100 years takes a calque with chance 0.005: a name coined in their language from the same concepts, so the gloss is kept (`settlement-renamed`, cause `long-rule`, effect `settlement-name`; notable for a realm's seat). A calque that cannot keep every concept, or whose text another name already has, is taken back (`withdrawName`) and the settlement tries again another year.

`Settlement.names` lists every name with the year it was taken, the founding name first; `settlementNameAt(history, id, year)` gives the one in use, which `displayName`, the settlement page (with a "Formerly" fact) and the house names read, and the search index finds a settlement by any of its names.

## Innovations

Files: `history/innovations.ts`.

`INNOVATIONS` lists 14 innovations in the order of their bit in `realmInnovations` (per realm in the snapshots, changed only by the `innovation` effect), each with its era and what it requires: the heavy plough (250), the watermill (400), the horse collar (550), the three-field rotation (700, after the plough), the windmill (900, after the watermill), mounted warfare (300), stone castles (600), the cog (800), the lateen sail (900), the compass (1 100, after the lateen sail), the astrolabe (1 250, after the compass), gunpowder (1 300), bastions (1 380, after gunpowder and castles) and the carrack (1 400, after the cog and the compass).

Eras are read on `eraYear(year, historyYears)`, the year itself in a history of up to 1 500 years and else the year scaled so that the last is 1 500: a long history reaches the age of sail at its end, and a 400-year one never leaves its early eras. `History.innovations` records each first appearance (year, realm, province; year -1 for none).

`createInnovationSystem()` runs every year after culture, drawing from `history.innovations`.

**Land**: a realm that took a province since last year learns everything the province's previous owner knew (`innovation-adopted`, cause `contact` of kind land, not notable), so no province feeds fewer people for changing hands and a fallen realm's knowledge lives on; a new realm starts with what the owner of its capital's province knew (the `innovation` effects of its `realm-founded`, after the ruler).

**Appearance**: each innovation whose era has come and that has not appeared yet appears, with chance 0.004 a year per realm, in the first living realm by id that knows what it requires and wins the draw, at its most populous province that suits it (`suits`): farming people for the ploughs, the collar and the rotation; a river and a town for the watermill; dry (under 500 mm) or open country for the windmill; a people of martial 0.5 or more in horse country for mounted warfare (`horseLand`: its people herds, or half its area is grassland, shrubland or savanna; no founding people herds on the calibration seeds, whose cradles are the densest land); a city of 10 000 for gunpowder; a realm at war in the last 50 years for castles and bastions; a people of seafaring 0.5 or more with a port of 5 000 for the ships and instruments (`innovation-appeared`, cause `suitable-land`, notable).

**Spread**: each year a living realm that lacks an innovation of its era that has appeared, and knows what it requires, learns it with chance 0.02 per neighbour that knows it (land borders and sea links of at most 400 km, at most 3 counted), plus 0.03 x the share of its trade with realms that know it (by route volume of the last interval), plus 0.01 when its overlord or a vassal knows it (`innovation-adopted`, cause `contact` naming the realm it came from and how: border, trade or overlord; notable for the first 3 adopters of each). Knowledge is read as it stood at the start of the year, so an innovation travels one realm a year.

**Effects**: `capacityFactor` multiplies a province's capacity for a farming people by 1.15 with the heavy plough, 1.10 with the rotation and 1.05 with the collar, and for any people by 1.05 with the watermill on a river and 1.05 with the windmill in dry or open country, read through `effectiveCapacity` with the owner's innovations; `innovationEdge` gives an attacker that knows mounted warfare and rules from horse country (its capital's province) +0.1 in battle, and castles give the province's holder 0.1 (0.05 against gunpowder without bastions); the ships and instruments shorten and open the sea legs of trade (see Trade).

## What befalls a settlement

Files: `history/places.ts`.

`createPlacesSystem(index)` tells what strikes single settlements, drawing from `history.places`: `siege`, `settlement-sacked`, `fire`, `flood` and `earthquake` (`PLACE_EVENTS`). All its rates are in `PLACE_RULES`. A place under 40 people is left alone.

**Sieges and sacks** follow the wars and never decide them. The war system hands over every battle an army won in land its enemy held (`afterBattle`), so what the army does next comes before any peace of that year. It besieges the largest place of the province with chance 0.45 for a town and 0.6 for a city, at most once in 3 years; the siege lasts 1 to 14 months, and the place holds out 25 times in 100 when it is open, 35 behind a palisade, 50 behind a wall of stone and 65 behind bastions. A place that fell is sacked 6 times in 10; one that was not besieged, 12 times in 100. A sack destroys 15 to 85 % of the houses and costs 85 people for every 100 whose houses are gone. Both events name the war and the two realms, the army's first; a sack's cause is the siege or the battle, a siege's the battle.

**Fires** come once in some 1 400, 560 and 280 years for a village, a town and a city, more often among forests, less in deserts and savannas (causes `timber-houses`, `dry-season` or `crowded-streets`). **Floods** strike a place on a river, more often on a floodplain, or on a coast (causes `high-water`, whose value is the river, and `storm`, whose value is the sea), and with it, one time in two, each place on the same water within 120 km. **Earthquakes** begin at a place within 3 cells of the edge of a plate and reach 140 km, weaker with the distance (cause `restless-ground`).

Each event has a `damage` effect for every place it struck, the worst first; `settlements` names three of them at most, since a sentence names all its event refers to, and `placesStruck` gives them all. The people it cost come off the place's vigour (see the settlements above).

## Landmarks

Files: `history/landmarks.ts`.

`History.landmarks` holds every work a realm set out to build (`Landmark`: its kind, name, province, cell, settlement or -1, the realm and the ruler who began it, the religion of a faith work, and the years it was begun, finished and ruined, -1 for not yet); its state is `landmarkState`, changed only by the `landmark` effect. `createLandmarkSystem()` runs every year after innovations, drawing from `history.landmarks`. Each year, in this order:

**Decay**: the landmarks of a settlement abandoned this year are ruined (cause the abandonment); a battle won this year by a realm that did not own the province last year damages each standing landmark there that lies outside a settlement with chance 0.3, 0.5 for a castle (`landmark-damaged`, causes `sacked` and the battle, realms the winner); one in a settlement comes to harm with that settlement only: with chance 0.7 when it is sacked (0.9 for walls and castles, which a siege that took the place damages with chance 0.4), and with the share of the houses destroyed in an earthquake, half that in a fire (cause the event); a flood carries off a bridge of its province with chance 0.3; a standing landmark whose builder realm has fallen falls into disrepair with chance 0.002 a year (cause `neglect`); one damaged for 100 years is ruined (`neglect`, and the damage).

**Mending**: a landmark begun as long ago as its cost in years is finished (`landmark-built`, cause its beginning; a finished temple, shrine or standing stones makes its settlement a holy site of its faith); a damaged one is rebuilt with chance 0.05 (0.1 for a temple under a pious ruler) when its owner has the wealth of its cost and cares for it: a faith work only under its own religion, a palace or a tomb only by the realm that built it, a hillfort only by a realm without stone castles, a bridge only while a route crosses its province, anything else by any owner.

**Building**: each living realm with an income begins a work with chance 0.008 a year (times its decider's trait factor for building, `actorOf`: the regent, else the ruler), picked among the projects it can afford, one of each kind: a temple at a holy site of an organised faith (cause `holy-site`), standing stones before era 300 or else a shrine at the capital for a folk faith (`holy-site`), a monastery in the most populous rugged province of its faith (`remote-piety`), a castle (with stone castles) or else a hillfort on the province facing the latest foe for a realm attacked in the last 30 years (`border-threat`), walls round its largest city of 10 000 (`border-threat`), a palace at the capital of a kingdom or empire under an ambitious ruler (`prestige`), a bridge in the busiest province where a route crosses a river (`river-crossing`), a lighthouse at a port among the busiest tenth (`port-traffic`), and a tomb for a ruler who reigned 30 years or more, ambitious or pious, and died at the end of the reign within the last 20 years (`great-reign`).

The cost (`LANDMARK_COST`: years of building and years of income) is paid when the work is begun; the name is coined in the builder's people's language ("the Temple of X"). Building and ruin of the costlier kinds are notable.

## What towns become

Files: `history/towns.ts`.

`createTownsSystem(index)` runs last, every year, drawing from `history.towns`, so that it sees all that happened in the year. All its rates are in `TOWN_RULES`. Each of its events cites the one it came of; none is notable.

**Markets** (`market-granted`, effect `market`): the ruler of a province on an open route, or the regent, grants its market to one of its towns, with chance 0.012 a year for the oldest place and 0.018 for each younger one, which is to grow by it. A province has one market until its town is abandoned.

**Walls** (`walls-raised`, effect `walls`): a place of 900 people that has seen a battle or a siege in its province or the next within 40 years walls itself in with chance 0.03 a year, a city also in peace with chance 0.004: with a palisade, with stone from 3 000 people or in a realm that knows the stone castle, with bastions from 8 000 in one that knows them. It builds better walls when it can, on the line of the last (bastions go round them), and a wider ring once it has 2.4 times the people it had at the last. The landmark kind `walls`, the great walls of a few cities, counts as the widest ring.

**Quarters** (`quarter-founded`, effect `quarter`) come some years after what caused them, when the place has room (one from 300 people, two from 1 500, up to seven from 90 000):

- `court`: a realm took its seat there (chance 0.6, 3 to 20 years later);
- `harbour` and `crossing`: a route opened, by sea for a place on the coast (or for the port of an inland market's province), else for one on a river (0.6, 5 to 40 years); `craft`: the route carries off its goods (0.35);
- `newcomers`: a place within 120 km lost 30 % of its houses (0.4, 1 to 5 years) or was abandoned (0.7), or the land was conquered by a realm of another people (0.3, 5 to 25 years).
