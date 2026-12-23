# Palimpsest: stories (milestone 4, phases B to E)

The owner approved this design on 2026-12-22. It fills in §5.3, §5.5 and §7 of the main design (`2026-12-05-palimpsest-design.md`). Phase A, reading the world, was released as v0.3.1, and phases B to E as v0.4.0.

## 1. Intent

The explorer shows everything that happened in a world and says nothing about what matters in it. A new world opens on a map of its present. A page lists its facts in the same order for an ordinary village and for a city that fourteen realms held in turn. Worlds also read alike: with names and numbers masked, two standard worlds share 79 % of their sentence shapes.

This work lets a world speak first. It opens with the few things that happened here and hardly anywhere else, its pages start with what is unusual about their subject, and its text stops sounding like the last world's.

## 2. Goals, non-goals, anti-goals

### Goals

- **Stories.** The program finds what is unusual in a finished history, and knows how unusual it is.
- **A guided opening.** A new world shows its 4 to 6 most surprising stories on the map.
- **Pages that lead.** A page opens with two to four sentences, the most surprising first, and its facts can answer "why?".
- **Worlds that differ.** A check on 100 worlds measures how alike they are and fails when they grow more alike.

### Non-goals

- No change to any world. Stories and text only read the history. (Holy wars, which come before this work, take the generator to 0.4.0.)
- Legends (§7.3 of the main design), town plans and saved worlds.
- Longer names. Variety comes from stories and sentences, never from the length of a name.

### Anti-goals (failure even if everything works)

- **The same tour every time.** After five worlds, a reader can guess what the sixth will tell.
- **Records nobody cares about.** Every world has an oldest road.
- **A tour in the way.** It must go with one key, and never take the map from someone who is using it.
- **Telling the future.** A page read in year 800 does not say what happens in 1200.
- **Invented drama.** Every sentence states what the record holds, in the plain tone of §5.8.

## 3. Constraints

- The same world and the same baseline always give the same stories and the same text. All of it lives in `packages/core`, without the DOM.
- Finding the stories takes at most 150 ms on a standard world, in the worker.
- As little hand-written content as possible: a detector is one rule, a title and a sentence or two.
- The tour works with the keyboard and a screen reader. With reduced motion, nothing flies and nothing plays.
- No new runtime dependencies.

## 4. Approaches considered

**What a story is.**

- **A subject and the two or three most unusual things about it.** Small rules each find one unusual thing, and the program puts together those that fall on the same place, ruler or realm. _Chosen._ Fifty rules make hundreds of combinations, so stories differ in shape and not only in names.
- One hand-written story per detector. Each reads better on its own, but there are only as many shapes as someone wrote, and they return in every world.
- Chains of causes, from a first event to a last one. Tried on three worlds: the most varied chain of each holds six events, and all three tell the same tale (a revolt, a war, a battle, a peace, a lost province, a fallen realm).

**What counts as surprising.**

- **How few other worlds hold something as extreme**, counted over 500 generated worlds. _Settled in the main design (§7.2)._
- **And how far it goes past the usual.** _Chosen, as an addition._ Every world has a road a thousand years old. One that is thirty years older is rare on paper and dull to read.

**The picture of a tour stop.**

- **The map itself, playing the years of the story.** A realm spreads, a city changes hands, a faith fades, in about three seconds. _Chosen._ It is the largest and liveliest picture the app has, and the timeline already draws every year.
- Two small maps in the card, before and after: more code, and too small to read.

**Text that differs between worlds.**

- **Each world favours its own wordings, picked by its seed.** _Chosen._ In a simulation on six worlds, shared sentence shapes fell from 79 % to between 40 and 56 %.
- Only writing more wordings. Every world would still draw from the same list with the same odds, so two worlds would still read alike.

## 5. The design

### 5.1 Finding the stories

One walk through the events builds the tables every detector reads: who held each province and when, the size of each realm by year, thrones, houses, faiths, wars. Two kinds of detector use them:

- A **measure** is one number for each subject of a kind: how often a place was taken in war, how long a realm went without a war, how many thrones a house held. A shared routine finds the extremes.
- A **pattern** needs events in a certain order: a revolt that outgrew the realm it left, a ruler who lost the throne and came back, a city won back after centuries.

About 40 measures and 15 to 20 patterns, in some 24 families:

| Family       | Measures                                                        | Patterns                                                                       |
| ------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Sieges       | times taken in war, realms it belonged to, battles there        | won back after generations                                                     |
| Holy places  | times taken                                                     | lost by its faith and regained                                                 |
| Rise         | provinces gained in 40 years                                    | a revolt that outgrew its old master, a vassal that became its lord's overlord |
| Fall         | land lost in 40 years                                           | an empire that lasted one lifetime, a realm ended by its former vassal         |
| Greatness    | share of the settled world, vassals at once                     |                                                                                |
| Endurance    | years a realm of three provinces or fewer lasted                |                                                                                |
| Peace        | years without a war                                             |                                                                                |
| Wars         | wars per century, realms in one war                             |                                                                                |
| Rivals       | wars between the same two realms                                | allies for generations                                                         |
| Thrones      | usurpations, rulers in six years                                | a ruler who came back, a general who took the throne                           |
| Rulers       | length of a reign, women in a row                               | a child ruler who reigned for decades                                          |
| Conquerors   | provinces taken in one reign                                    |                                                                                |
| Houses       | thrones held, years on one throne, realms inherited             | a house that regained a lost throne                                            |
| Peoples      | share of the settled world, daughter peoples, peoples in turn   |                                                                                |
| Stateless    |                                                                 | never had a realm, waited centuries for one                                    |
| Lost peoples |                                                                 | a people that vanished                                                         |
| Faiths       | share of the settled world, schisms                             | a schism that outgrew its parent                                               |
| Lost faiths  |                                                                 | a widespread faith that died out                                               |
| Plague       | share of the known world killed, rulers dead, returns to a city |                                                                                |
| Hunger       | famines in one place                                            | a famine that ended in a new realm                                             |
| Trade        | growth after a road opened                                      | a town that dwindled when its road closed                                      |
| Cities       | largest city, realms it was the capital of, capitals moved      | a great city abandoned                                                         |
| Works        | times rebuilt, years to build, works in one city                |                                                                                |
| Knowledge    | years an innovation took to spread, innovations of one people   |                                                                                |

As built there are 79 rules. Some of the ideas above fell away because no history holds them: the plague kills no rulers, no famine ends in a new realm, and no work stands unfinished for long. The full list is in `packages/core/src/stories/detectors/`.

A story is plain data: its subject, one to three findings from different families, the others to light up, its years and its events. It holds no text.

### 5.2 How surprising it is

- A tool generates 500 standard worlds and writes a small file, stamped with the generator version. For each detector it keeps the best value of each world (to choose the tour) and the values of all subjects (to choose what a page says first). A test fails when the file is older than the generator.
- A finding's surprise is how few of those worlds hold something at least as extreme. A story adds its second finding at half weight and its third at a quarter.
- To lead a story, a finding must clear two bars: at most one world in three has its like, and it goes at least a quarter past the best of a typical world.
- A second or third finding must clear the first bar as well.
- Counts and durations of a longer history are compared as if it were 1,500 years long. Without that, a 3,000-year world is all records. A shorter history gets no bonus for what it lacks.
- A share of the settled world is taken of 100 provinces at least, so that a tiny world holds no easy records. Otherwise world size hardly matters.

### 5.3 The tour

- It opens by itself on a new world, once the map is drawn. A shared link opens without it.
- **4 to 6 stops**, the most surprising stories with at most one per family and none about the same subject, spread over the map and the centuries. They are told from the earliest to the latest, so the years only move forward. A world with too few drops the second bar of §5.2 before the first, and never features an ordinary fact.
- **At each stop** the map flies there and zooms to fit, takes the view that suits the story (faith for a schism, trade for a road), lights up the subject and plays the story's years, then rests.
- **The card** has a title, two to four sentences with the usual links, and the arms or a chart when they help. A last quiet line says how rare the story is: "About 1 world in 30 has a place like it." Buttons: Back, Next, Skip, and Play again.
- **The reader comes first.** Dragging the map, opening a page or changing the year stops the playing and leaves the card in place. Next carries on.
- Escape skips. Skipping and the last stop both end on the whole map, in the present, in the political view.

### 5.4 Pages

- `facts.ts` is first split by kind of page.
- Under its title, a page says what its subject is in one sentence, then up to three unusual things about it, the most surprising first. A thing is worth telling when at most one subject in ten of its kind has its like, so an ordinary village gets the first sentence only.
- Only what has happened by the year on the map is told.
- The world page lists the stories of the tour. Picking one opens the tour at that stop.
- **"Why?" on facts.** A fact's "why?" opens the latest event that set it: the owner, the capital, the ruler, the faith, the law, the name. No event, no link.

### 5.5 Wording

- **Sentences vary because facts vary.** A sentence can add one thing the record knows about the event: the third time in a century, the first war in 200 years, the last province of the realm.
- **Each world has its own voice**: from its seed, it favours about a third of the wordings of each kind of event. The voice only chooses between plain wordings. No world is told by a poet or a joker.
- Long lists are cut short: "Aro, Bel and 20 other provinces".

### 5.6 The sameness check

| What it compares                                             | Today            | First limit    |
| ------------------------------------------------------------ | ---------------- | -------------- |
| Sentence shapes two standard worlds share                    | 79 %             | 55 %           |
| The ten commonest shapes, as a share of a world's sentences  | 33 to 41 %       | 30 %           |
| Tours led by the same detector                               | 25 % (trial)     | 25 %           |
| Stops two tours have in common, on average                   | 0.6 of 5 (trial) | 1              |
| Settlement names of a world that another world also has      | 0.3 %            | 1 %            |
| Spread of realms, peoples, wars, faiths and the largest city | to be measured   | today's spread |

The limits sit in a data file that the tool can tighten and never loosen. Tiny worlds are checked on every pull request, and 100 standard worlds before a release.

## 6. What the trial showed

A throwaway version with 46 detectors read 60 standard worlds, before any of this was written:

- 54 of the 60 worlds had at least four stories past both bars. With the first bar alone, all had.
- No detector led more than 15 of the 60 tours, and two tours had 0.6 stops in common on average.
- Without the second bar, the age of a landmark was among the most common leads: rare on paper, dull to read.
- Reading one world took 57 ms. Building the baseline of 500 should take about 12 minutes.
- Eight deep worlds gave about the same values as standard ones, apart from two detectors (realms a place belonged to, peoples without a realm). Twelve 3,000-year worlds gave higher counts and durations, hence the correction in §5.2.

## 7. Order of work

1. **Holy wars**, since they change every world and the baseline must come after them.
2. **Phase B**, the stories and the baseline. The owner reads the best stories of five worlds as plain text before the tour is built.
3. **Phase C**, the tour.
4. **Phase D**, the pages.
5. **Phase E**, the sameness check and the wording it asks for. Then v0.4.0.

Left to the builder: the final list of detectors (at least 40), the exact weights and bars, what the card looks like and where it sits, how the map flies, and the limits after the first ones.
