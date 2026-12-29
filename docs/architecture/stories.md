# Stories

What is unusual in a finished history, how unusual it is, and the words that tell it. All of it lives in `packages/core/src/stories`. It reads the history and changes nothing, so it needs no `GENERATOR_VERSION` bump. The design is in [design/2026-12-22-palimpsest-m4b-stories.md](../design/2026-12-22-palimpsest-m4b-stories.md).

`findStories(world)` gives a `Stories`: the `tour` (4 to 6 stories, from the earliest to the latest) and the `findings` (everything rare enough for the page of its subject, the rarest first). `storyTitle`, `tellStory`, `tellFinding` and `rarityLine` put them into words. `npm run gen -- --seed <seed> --stories` prints them, and the app opens a new world with the tour (see [pages-and-search.md](pages-and-search.md)).

## From the event log to a story

1. **The chronicle** (`chronicle.ts`). `chronicleOf(world)` walks the events once and builds the tables the rules read: the owner, people and faith of each province over time, and the capital, form, faith, overlord, size, reigns and wars of each realm. A test compares it with `stateAt`. It is kept for as long as the world is. A rule never walks the log itself: it asks `c.of(...)` for the events of the types it is about, once per search.
2. **The rules** (`detectors/`). A `Detector` finds one unusual thing about one kind of subject, such as how often a place was taken in war. It returns a `RawFinding` for each subject that goes far enough: a value (the larger, the more unusual), the years, the events, the others it is about, and the numbers its sentences need. It holds no text. Most files there hold the rules about one kind of subject; `ways.ts` has those that come of how a people lives (hordes, raids, colonies, soldiers for hire, feuds), `disasters.ts` those about eruptions, droughts and great winters, `powers.ts` those about leagues, temple states and raiders' havens, `learning.ts` those about books, libraries and schools, and `goods.ts` those about great roads, the crafts of towns and their secrets, and lands that had all of one good. What worlds record since 1.5.0 has rules in `fates.ts` (captive rulers, bad ends in a row, crowns laid down), `treasures.ts`, `works.ts` (statues pulled down, dikes broken, long canals), `faiths.ts` (councils, vineyards, the way to a holy city) and `goods.ts` (wars over one good). They find nothing in a world that did not record it.
3. **The rarity** (`baseline.ts`). Each finding is compared with 500 standard worlds, see below.
4. **The story** (`find.ts`). A subject and its one to three rarest findings.

## How rare a finding is

`baseline.data.ts` holds, for each rule, the value that a given share of 500 standard worlds reach at their best (`WORLD_SHARES`), and the value that a given share of all subjects of its kind reach (`SUBJECT_SHARES`). `rarity` reads three numbers from it: the share of worlds with something at least as extreme (`worlds`), the share of subjects that go as far (`subjects`), and how far the value goes past a typical world's best (`past`).

- A rule marked `perHistory` counts something that grows with the length of the history. In a history longer than 1,500 years its value is taken per 1,500 years. A shorter history gets no bonus, so it has fewer stories, and "about 1 world in 30" stays true of it.
- A share of the world is measured against the settled provinces of its year, and never against fewer than a third of all or fewer than 100 (`worldAt`). Otherwise every young or tiny world would have a realm that rules half of it. The sentence gives the true share.

The file belongs to one version of the generator, and a test fails when it does not match. After a change to the generator or to a rule, run `npm run baseline`: it generates the 500 worlds in five processes and takes about ten minutes.

## The tour

A finding must pass one bar to be told, and two to lead a story: at most 35 % of worlds have its like, and it goes at least a quarter past the best of a typical world. All numbers are in `TOUR`.

- The rarity of a story is counted in bits, so that 1 world in 50 beats 1 in 25 by as much as 1 in 4 beats 1 in 2. The second finding counts half, the third a quarter.
- What more than five subjects of a world share is a trait of that world, and no story tells it: when the plague came back four times to forty towns, no single town is told for it.
- The stops are picked one after the other, the best first. A tour never tells two stories of one family, nor two of the same subject. A story close to a chosen one in place and time loses 40 % of its score, and one about the same kind of subject 15 %.
- A world with fewer than four stories past both bars may tell some that pass only the first. No bar is dropped further than that: a short or small world has a short tour.

A rule can have a `role` other than leading: `"support"` may only join a story told for something else, and `"page"` is only for the page of its subject. Two rules that say much the same share a `topic`, and a story tells one of them.

## The words

Each rule has a `title` and a `tell`, written with the `Teller`, which names every entity as it was called in the year the sentence speaks of and links it. The tone is that of §5.8 of the main design: what the record holds, and nothing more.

- `tellStory` tells what led up to the lead first, then the lead, then the rest. Each finding knows what was told right before it, so that it does not say the same again. After the first, the subject is "the town" or "the realm", unless the story has named another one of its kind.
- `closing.ts` adds what became of the subject: what it is today, or how it ended. A rule that says so itself is marked `ends`.
- `rarityLine` is the last, quiet line: "About 1 world in 30 has a place like it."

## What a page says first

`leadOf(world, findings, ref, state)` (`lead.ts`) gives a page its first words: `what` its subject is in the year of `state`, and up to three `unusual` things about it.

- `WHAT` has one writer for each kind of subject. Someone who never ruled is told by whom they were closest to: the child, the husband or wife, or the grandchild of a ruler.
- The unusual things are the findings about the subject, those that go further than most of its kind first. No two are of one family or share a `topic`, and one that is `plain` is left out: a city is told for its size only when at most twenty others grew as large.
- A page tells nothing before it has happened. `known` is the year by which everything the sentences of a finding tell is over. It is mostly the finding's last year, and later when a sentence looks further ahead ("five of them left it to their family"). A reign or a peace that goes on is told up to the viewed year.
- On a page the subject is "it", "he" or "she", where a story names it first (`as` in `tellFinding`). A finding that already says what its subject is, such as the toll of a plague, takes the place of the first sentence.

## Adding a rule

1. Add it with `define` to the file of its kind in `detectors/`, with the least value that is worth a sentence.
2. Run `npm run baseline`. Look at how it spreads: a rule that hardly varies between worlds is no story, however large its values are.
3. Read what it says about a few worlds with `--stories`, and on the page of its subject.

`test/stories/check.ts` holds every finding and every sentence of 32 worlds, in a story and on a page, to the record: subjects that exist, events in order and about them, names that have a part in the story, and no slip in the text.

## The sameness check

`npm run sameness` measures how alike worlds are and fails when that is past a limit in `tools/data/sameness-limits.json`. It compares:

- the sentences: a sentence's shape is what is left once every name, year and number is a mark ("@, home to the @ in @, became a town."). The first measure is the share of their sentences that two worlds put in the same shapes, the second how much of a world its ten commonest shapes make up;
- what happens: how much of the mix of events (how large a share of a history each kind of event makes up) is the same in two worlds;
- the tours: the share of them that one rule leads, and how many rules two tours have in common;
- the settlement names two worlds share, and the lines of their legends that two places share;
- the plans of a village, a town and a city of each world (`tools/src/sameness-plans.ts`). A plan becomes a coarse picture: the share of its houses, and the water, in each of ten rings round its middle and 32 directions. Two of them are laid over each other in every turn and mirrored, and what counts is the most alike they can look: 1 is the same plan, and a place and itself 60 years earlier come to about 0.98. No two may come as close as 0.93, and the usual closest twin of a village, a town and a city has a limit too;
- how far worlds spread in realms, peoples, wars, faiths and the size of the largest city.

A test holds 24 tiny worlds to the limits on every pull request; 100 standard ones are checked before a release ([CONTRIBUTING](../../CONTRIBUTING.md#releasing)). `--tighten` brings the limits to 0.1 from what was measured, which leaves room for chance, and only ever makes them stricter. For the plans they were set nearer by hand. The tool lists the commonest shapes: they are the wordings to widen when worlds have become too alike.
