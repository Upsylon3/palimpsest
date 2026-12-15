# Milestone 3, part 1: rulers and dynasties — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every realm has a ruler from a dynasty. Rulers and their families are born, marry, have children, die, inherit, get usurped and lead wars. Their traits tip real decisions. Dynasties have names, coats of arms, cadet branches and family trees. All of it can be explored on pages.

**Architecture:** Two new history systems run after `war` every year: `life` (deaths, marriages, births) and `throne` (successions, usurpations). They share one per-run working object, the `Court`, with the war system, the same way expansion and settlements share a `SettlementIndex`. Every character is created through one function and every death goes through one function, so the events, epithets and dynasty extinction stay consistent. New discrete state (a realm's ruler and succession law) is held as effects and snapshot arrays, so `stateAt` replays it.

**Tech Stack:** TypeScript (strict), Vitest, React, Playwright; npm workspaces `packages/core`, `packages/explorer`, `tools`.

**Spec:** `docs/design/2026-12-15-palimpsest-m3-design.md`, section 6 (and sections 3, 5 and 7 for the rules every part follows). Read it alongside this plan.

## Global Constraints

- Determinism (CONTRIBUTING.md): in `packages/core/src` no `Math.sin cos tan asin acos atan atan2 sinh cosh tanh exp expm1 log log1p log2 log10 pow hypot cbrt random`, no `**`, no `Date`/`performance`/`crypto`; use `math/dmath.ts` (`dexp` etc.). No iteration over unordered collections where order can change the result (iterate ids ascending).
- One named stream per system: `ctx.rng("life")`, `ctx.rng("throne")`, `ctx.rng("dynasties")`; every character is created with `ctx.rng("characters")`. Per-people customs use `ctx.streams("customs." + peopleId)`. Nothing module-level; working state lives in the `Court` made by `createCourt()` per run.
- `geographyDigest` keeps its milestone 1 value for every seed (its test stays green untouched).
- Every change to discrete state is an `Effect`; `stateAt` must reproduce every snapshot (`replay-mismatch`).
- Adulthood is 16: nobody marries, commands or rules in their own name before it.
- Tone (main design 5.8): sober, never graphic; sentence patterns avoid `gore`, `slaughter`, `butcher`, `rape`, `torture`, `mutilat`, `bloodbath` (the existing source test covers new patterns).
- Generator version: `0.3.0-alpha.1` from Task 1 of PR A; each later pull request of this part that changes worlds bumps the alpha number (PR B `0.3.0-alpha.2`, PR C `0.3.0-alpha.3` if tuning moves worlds). A golden entry is added per version; an entry is edited only while its pull request is unmerged.
- Budgets: a standard history at 1 500 years under 45 s (0.64 s today), `stateAt` under 5 ms on a standard world.
- Workflow: branches `feat/<kebab>`, Conventional Commits (lower case, no trailing full stop), docs (ARCHITECTURE, CALIBRATION, PERFORMANCE) and `CHANGELOG.md` `[Unreleased]` updated in the same pull request as the change. Commits carry no AI co-author or session lines (owner's preference).
- Units and spelling as the existing docs: British spelling, km, years.

## Review Focus

1. **A realm that falls in the year its ruler dies** (a battle kills the ruler, the peace or a revolt ends the realm the same year). Expected: no succession or usurpation event for a dead realm, and no event names it after its `realm-fell`. Test in Task 7.
2. **A child on the throne at war.** Expected: a regency; the child never commands (a general does), never marries before 16, and the realm's usurpation chance rises. Test in Task 7.
3. **3 000-year tiny histories.** Expected: the cast stays bounded (lines beyond cousins stop recording children), invariants pass, and the run stays inside the tiny budget. Test in Task 9.
4. **A people that ends while its dynasties live on** (a split leaves the parent with no province). Expected: customs, given names and spouse searches still work for members of the ended people. Test in Task 7.
5. **Pages at years outside a life.** Expected: a character page before birth says "Not yet born — born in Year N", after death "Died in Year N" with the facts of the last year; a dynasty page before its founding says "Not yet founded". Test in Task 13.

---

## File structure

**Core** (`packages/core/src`):

| File                                                                | Responsibility                                                                                                     |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `history/types.ts` (modify)                                         | `Character`, `Dynasty`, `Marriage`, `Customs`, `GivenNames`, new event types, conditions, effects, snapshot fields |
| `history/log.ts` (modify)                                           | `add` defaults `characters` and `dynasties` to `[]`                                                                |
| `history/state.ts`, `history/simulate.ts` (modify)                  | `realmRuler`, `realmLaw` in state, snapshots, padding, replay                                                      |
| `world/digest.ts` (modify)                                          | the new records in section 10                                                                                      |
| `language/morphology.ts`, `language/names.ts` (modify)              | export the piece drawer; name kinds `person`, `person-female`, `dynasty`; a suffix override                        |
| `peoples/customs.ts` (create)                                       | succession, women, naming customs and the given-name stock of a people                                             |
| `history/court.ts` (create)                                         | the `Court`: per-run working state shared by war, life and throne                                                  |
| `history/characters.ts` (create)                                    | traits, ages, `createCharacter`, `recordDeath`, epithets                                                           |
| `history/heraldry.ts` (create)                                      | arms as data: tinctures, divisions, ordinaries, charges, cadency                                                   |
| `history/dynasties.ts` (create)                                     | `foundDynasty`, `foundCadetBranch`                                                                                 |
| `history/succession.ts` (create)                                    | laws and `lineOfSuccession` (pure)                                                                                 |
| `history/life.ts` (create)                                          | the `life` system: deaths, marriages, births                                                                       |
| `history/throne.ts` (create)                                        | the `throne` system: successions, regencies, usurpations, leading houses                                           |
| `history/realms.ts`, `history/unrest.ts`, `history/war.ts` (modify) | founders, revolt leaders, commanders, trait effects                                                                |
| `history/invariants.ts` (modify)                                    | six new codes                                                                                                      |
| `history/stats.ts`, `tools/src/generate.ts` (modify)                | ruler figures for `--stats` and the slow suite                                                                     |
| `text/entity.ts`, `text/describe.ts`, `text/causes.ts` (modify)     | names, titles, sentences and cause phrases                                                                         |

**Explorer** (`packages/explorer/src`): `worker/index-build.ts`, `ui/search-index.ts`, `ui/pages/facts.ts`, `ui/PagePanel.tsx`, `ui/pages/PageFrame.tsx` (modify); `ui/pages/CharacterPage.tsx`, `ui/pages/DynastyPage.tsx`, `ui/pages/ArmsView.tsx`, `ui/pages/heraldry-art.ts`, `ui/pages/family-tree.ts`, `ui/FamilyTree.tsx` (create); `styles/app.css`; `e2e/history.spec.ts`.

**Pull requests**: A = Tasks 1 to 2 (`feat/rulers-record`), B = Tasks 3 to 9 (`feat/rulers-simulation`), C = Tasks 10 to 11 (`feat/rulers-text`), D = Tasks 12 to 14 (`feat/rulers-pages`), then Task 15 (private progress page; no pull request).

---

### Task 1: The record holds characters, dynasties and marriages

**Files:**

- Modify: `packages/core/src/history/types.ts`, `history/log.ts`, `history/simulate.ts`, `history/state.ts`, `world/digest.ts`, `version.ts`
- Test: `packages/core/test/history/state.test.ts`, `test/history/log.test.ts`, `test/world/generate.test.ts`

**Interfaces:**

- Produces (in `types.ts`):

```ts
export type EventType =
  | /* existing */ "character-born"
  | "character-died"
  | "marriage"
  | "succession"
  | "usurpation"
  | "dynasty-extinct";
export type ConditionCode =
  | /* existing */ "old-age"
  | "illness"
  | "childhood-illness"
  | "childbirth"
  | "match"
  | "succession-law"
  | "minor-heir"
  | "line-ended"
  | "ruler-ambition"
  | "inept-rule"
  | "cruel-rule"
  | "commander-valour"
  | "famous-general"
  | "passed-over";
// Cause condition gains an optional field (absent = -1), so old conditions hash as before:
//   character?: number;
/** Primogeniture, seniority, elective. */
export type SuccessionLaw = 0 | 1 | 2;
export type Effect =
  /* existing */
  | { kind: "ruler"; realm: number; character: number } // -1: no ruler (a fallen realm)
  | { kind: "law"; realm: number; law: SuccessionLaw };
// HistoryEvent gains: characters: number[]; dynasties: number[];
export const TRAIT = {
  ambitious: 1,
  content: 2,
  capable: 4,
  inept: 8,
  brave: 16,
  craven: 32,
  just: 64,
  cruel: 128,
} as const;
export interface Character {
  id: number;
  nameId: number;
  female: boolean;
  /** Regnal number among the rulers of the realm they rule, 0 for none. */
  regnal: number;
  /** Index into EPITHETS (characters.ts), -1 for none; set at death. */
  epithet: number;
  dynasty: number;
  father: number;
  mother: number;
  people: number;
  born: number;
  died: number; // died -1 while alive; born may be < 0 for founders
  deathEvent: number; // -1 while alive
  traits: number; // TRAIT bits, exactly two
}
export interface Dynasty {
  id: number;
  nameId: number;
  founder: number;
  foundingEvent: number;
  people: number;
  parent: number; // the dynasty a cadet branch split from, -1
  arms: Arms; // heraldry.ts
  extinct: number; // year the last member died, -1
}
export interface Marriage {
  id: number;
  husband: number;
  wife: number;
  year: number;
  ended: number;
  event: number;
}
// History gains: characters: Character[]; dynasties: Dynasty[]; marriages: Marriage[];
// Realm gains: arms: Arms | null;   // a city-state's own arms (from its capital's name), else null
// Snapshot and YearState gain: realmRuler: Int32Array (-1 none); realmLaw: Uint8Array.
// SimState gains: realmRuler: number[]; realmLaw: number[];
```

- [ ] **Step 1: Write the failing tests**

`state.test.ts`: `it("replays ruler and law effects")`: a hand-built history (one realm, snapshots at 0 and 50, an event in year 10 with effects `ruler` 3 and `law` 2) gives `stateAt(h, 20).realmRuler[0] === 3`, `realmLaw[0] === 2`, and `stateAt(h, 5).realmRuler[0] === -1`.
`log.test.ts`: `it("defaults characters and dynasties to empty lists")`: `add` without them stores `[]` for both.
`generate.test.ts`: the existing golden test with `GENERATOR_VERSION` `0.3.0-alpha.1` and no entry fails with its "has no golden digest" message.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/core/test/history/state.test.ts packages/core/test/history/log.test.ts packages/core/test/world/generate.test.ts`
Expected: FAIL (unknown effect kinds, missing fields, no golden for 0.3.0-alpha.1).

- [ ] **Step 3: Implement**

`EventLog.add(e: Omit<HistoryEvent, "id" | "characters" | "dynasties"> & Partial<Pick<HistoryEvent, "characters" | "dynasties">>)` fills `[]`. `applyEffects` handles `ruler` and `law`; `copyOf`, `takeSnapshot` and `padSnapshot` carry the two arrays (`realmRuler` pads with -1, `realmLaw` with 0); `foundRealm` pushes `-1` and `0` onto the new state arrays until Task 6 sets them. `createSociety` and `simulateHistory` carry the three new lists. Digest, section 10, after the wars: each realm's `arms` (canonical JSON, `null` as such) after its `foundingEvent`; characters (count, then every field in declaration order, `female` as 0/1), dynasties (count, then fields; `arms` as canonical JSON), marriages (count, then fields); each event's `characters` and `dynasties` as Int32 arrays after its `provinces`; each snapshot's two new arrays after `peopleAlive`. Write that order into the `worldDigest` doc comment. `GENERATOR_VERSION = "0.3.0-alpha.1"` and its golden entry.

- [ ] **Step 4: Run the whole core suite**

Run: `npx vitest run --project core`
Expected: PASS, the golden for `0.3.0-alpha.1` included; `geographyDigest` tests unchanged.

- [ ] **Step 5: Commit**

`feat(core): add characters, dynasties and marriages to the record`

### Task 2: Customs and given names for every people

**Files:**

- Create: `packages/core/src/peoples/customs.ts`
- Modify: `language/morphology.ts`, `language/names.ts`, `peoples/peoples.ts`, `history/splits.ts`, `history/types.ts`, `world/digest.ts`
- Test: `packages/core/test/peoples/customs.test.ts`, `test/language/names.test.ts`

**Interfaces:**

- Produces:

```ts
// types.ts
export interface Customs {
  succession: SuccessionLaw; // the people's own law (a chiefdom's)
  women: "never" | "lacking-sons" | "equal";
  naming: "compound" | "single";
  /** Phonemes ("+"-joined) of the women's-name ending, shape V+C or C+V+C. */
  femaleEnding: string;
}
export interface GivenNames {
  male: number[];
  female: number[];
} // name record ids
// People gains: customs: Customs; givenNames: GivenNames;
// names.ts
export type NameKind = /* existing */ "person" | "dynasty";
export function coinName(
  book,
  lang,
  kind,
  concepts,
  year,
  coinedBy,
  rng,
  suffix?: string,
): NameRecord;
// morphology.ts — the existing inner `build` + `readable` loop, exported unchanged in behaviour:
export function drawPiece(
  p: Phonology,
  rng: Prng,
  shapes: readonly string[],
  o?: Orthography,
): string;
// customs.ts
export const GIVEN_NAMES_PER_SEX = 30;
export function customsFor(people: People, rng: Prng, lang: Language): Customs;
export function deriveCustoms(parent: Customs, daughterLang: Language, rng: Prng): Customs;
export function coinGivenNames(
  ctx: SimContext,
  people: People,
  year: number,
  rng: Prng,
): GivenNames;
```

Values. `customsFor` draws the law by subsistence: farming [primogeniture 0.6, seniority 0.3, elective 0.1], herding [0.2, 0.5, 0.3], fishing [0.3, 0.3, 0.4]; then if `mercantile >= 0.6` the elective weight doubles. Women: never 0.25, lacking-sons 0.6, equal 0.15. Naming: compound 0.6, single 0.4. Ending: `drawPiece(..., ["V+C", "C+V+C"])` (so a woman's name never shares a skeleton with the man's name it extends). `deriveCustoms`: each of succession, women and naming is kept with 0.8 and redrawn otherwise; the ending goes through the daughter's `changes` with `applySoundChanges`, and is redrawn if it is no longer readable. Given names: compound tuples `[adjective (colour|quality), noun (animal|ruler)]`, single tuples `[noun (animal|plant|landform)]`, drawn without repeats; male names are `kind "person"` with `suffix ""`, female ones `kind "person"` with `suffix = femaleEnding`. A daughter's stock coins **the parent's own concept tuples** in the daughter language, so the names are cognate. Customs and names use `ctx.streams("customs." + id)`: founders in `foundPeoples` after the culture, daughters in the splits system after the culture, so no existing stream moves. A `person` record's gloss is the concepts ("bright wolf"); a `dynasty` record takes `lang.morphology.peopleSuffix`. Digest: per people, after the culture, the customs as canonical JSON and both given-name lists as Int32 arrays.

- [ ] **Step 1: Write the failing tests**

`customs.test.ts`:

- `it("gives every founding and daughter people customs and 30 + 30 given names")` on tiny `variety-0` .. `variety-4` and standard `palimpsest` (600 years): every `people.givenNames.male.length === 30` and `female.length === 30`, every record's `kind === "person"` and `languageId === people.languageId`.
- `it("coins a daughter's names from its parent's concepts")`: for every people with `parent >= 0`, the concept lists of its given names equal its parent's, in order.
- `it("never lets a woman's name share a skeleton with a man's")`.
- `it("draws the same customs whatever the other streams do")`: `customsFor` on the same people and stream twice gives equal results.
- `it("keeps the people founding draws")`: the cradle provinces and cultures of `palimpsest` equal those of the version before this task (pin the 8 cradle ids and the first culture as literals read once from 0.3.0-alpha.1).

`names.test.ts`: `it("adds a suffix override to coinName")`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run packages/core/test/peoples/customs.test.ts packages/core/test/language/names.test.ts`
Expected: FAIL (no `customs.ts`).

- [ ] **Step 3: Implement as specified above**

- [ ] **Step 4: Run the core suite, update the alpha.1 golden (unmerged), lint**

Run: `npx vitest run --project core && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Docs and commit**

ARCHITECTURE.md: a "Customs and given names" bullet under History; the digest paragraph. Commit `feat(core): give every people customs and a stock of given names`. Open PR A.

### Task 3: Characters: traits, ages, creation and death

**Files:**

- Create: `packages/core/src/history/court.ts`, `history/characters.ts`
- Test: `packages/core/test/history/characters.test.ts`

**Interfaces:**

- Consumes: Task 1 types, `GivenNames` (Task 2).
- Produces:

```ts
// court.ts — per-run working state, never snapshotted, built by generateWorld per run.
export interface Court {
  /** Living characters, ascending ids (kept sorted on insert/remove). */
  living: number[];
  /** Per realm, the heir presumptive the throne system last computed, -1. */
  heir: Map<number, number>;
  /** Per city-state realm, its three leading-house dynasty ids. */
  leadingHouses: Map<number, number[]>;
  /** Victories won per general (character id). */
  victories: Map<number, number>;
  /** Per character, the current marriage id, -1. */
  marriageOf: Map<number, number>;
  /** Per dynasty, its living member count. */
  livingMembers: Map<number, number>;
}
export function createCourt(): Court;
// characters.ts
export const ADULT_AGE = 16;
export const EPITHETS = [
  "the Usurper",
  "the Conqueror",
  "the Cruel",
  "the Just",
  "the Old",
  "the Young",
] as const;
export function ageOf(c: Character, year: number): number;
export function isAdult(c: Character, year: number): boolean;
export function hasTrait(c: Character, bit: number): boolean;
export function drawTraits(rng: Prng, culture: Culture, parents: readonly Character[]): number;
export interface NewCharacter {
  female: boolean;
  dynasty: number;
  father: number;
  mother: number;
  people: number;
  born: number;
  nameId?: number;
}
export function createCharacter(ctx: SimContext, court: Court, c: NewCharacter): number;
export function chooseGivenName(ctx: SimContext, c: NewCharacter, rng: Prng): number;
export function recordDeath(
  ctx: SimContext,
  court: Court,
  character: number,
  year: number,
  causes: Cause[],
  place: { province: number; cell: number },
): number; // the event id
```

Rules. `drawTraits`: first, each parent trait is taken with 0.3 when its pair is still free; then free pairs are drawn uniformly until there are two; the side within a pair is 0.5, except brave `0.5 + 0.3 x (martial - 0.5)` and content `0.5 + 0.3 x (mercantile - 0.5)`. `chooseGivenName`: with 0.4, the name of the nearest ancestor of the same sex in the dynasty (parent, then grandparent), else a uniform pick from the stock of the child's people. `createCharacter` draws only from `ctx.rng("characters")`, pushes the record, adds it to `court.living` and to `livingMembers`. `recordDeath` sets `died` and `deathEvent`, removes the character from `living`, ends their marriage (`ended`), assigns the epithet (rules below), emits `character-died` (`characters [id]`, `dynasties [its dynasty]`; notable when the character rules a living realm at the time or the cause is a `battle` event), and when `livingMembers` of the dynasty reaches 0, emits `dynasty-extinct` (cause: the death event; notable if any member ever ruled) and sets `extinct`. Epithets, the first that holds, for rulers only: Usurper (took the throne by `usurpation`), Conqueror (3 or more `province-conquered` with their realm first during their reign), Cruel (trait cruel and a `revolt` citing `cruel-rule` in their reign), Just (trait just and a reign of 10+ years with no revolt in their realm), Old (reigned 40+ years or died at 70+), Young (died reigning before 25).

- [ ] **Step 1: Write the failing tests**

- `it("draws exactly two traits from two different pairs")` over 10 000 draws.
- `it("tilts bravery by martial culture")`: with martial 1 the brave share among brave/craven draws is 0.65 ± 0.03; with 0 it is 0.35 ± 0.03.
- `it("passes a parent's trait on more often than chance")`: a parent with `cruel` gives cruel in at least 0.40 of 10 000 children (chance alone gives about 0.25).
- `it("names a child after a same-sex ancestor about 40 % of the time")`.
- `it("records a death once, ends the marriage, and ends a dynasty with its last member")`: a constructed context with a dynasty of two; two deaths give two `character-died` events and one `dynasty-extinct` after the second, citing it.
- `it("gives epithets only from the record")`: a constructed ruler who took 3 provinces gets "the Conqueror"; one with the trait `cruel` and no such revolt gets none.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run packages/core/test/history/characters.test.ts`
Expected: FAIL (no module).

- [ ] **Step 3: Implement the signatures above**

- [ ] **Step 4: Run and pass**

- [ ] **Step 5: Commit**

`feat(core): add characters with traits, given names and recorded deaths`

### Task 4: Dynasties and their arms

**Files:**

- Create: `packages/core/src/history/heraldry.ts`, `history/dynasties.ts`
- Test: `packages/core/test/history/heraldry.test.ts`, `test/history/dynasties.test.ts`

**Interfaces:**

- Produces:

```ts
// heraldry.ts
export const TINCTURES = ["or", "argent", "gules", "azure", "vert", "sable", "purpure"] as const; // 0-1 metals
export const DIVISIONS = [
  "plain",
  "per-pale",
  "per-fess",
  "quarterly",
  "per-bend",
  "per-chevron",
] as const;
export const ORDINARIES = [
  "fess",
  "pale",
  "bend",
  "chevron",
  "cross",
  "saltire",
  "chief",
  "wavy-bars",
] as const;
export const CHARGES = [
  "wolf",
  "bear",
  "stag",
  "hawk",
  "raven",
  "boar",
  "horse",
  "fish",
  "swan",
  "tower",
  "gate",
  "bridge",
  "tree",
  "crown",
  "mount",
  "ship",
] as const;
/** Concept id -> charge (wolf->wolf, fox/hound->wolf, deer/stag->stag, crow/raven->raven, eel/salmon->fish,
 *  heron/swan->swan, fort/hold/tower->tower, gate->gate, bridge/crossing->bridge, oak/ash/elm/pine/birch/willow/yew->tree,
 *  king->crown, hill/mountain/peak/ridge/cliff->mount, harbour/bay->ship, bear, hawk/owl->hawk, boar, horse/stag... ). */
export const CHARGE_OF_CONCEPT: Readonly<Record<string, number>>;
export interface Arms {
  division: number; // DIVISIONS index
  tinctures: [number, number]; // field (plain: second = first)
  ordinary: number; // -1 none
  ordinaryTincture: number;
  charge: number; // -1 none
  chargeCount: 1 | 3;
  chargeTincture: number;
  difference: "none" | "label" | "bordure";
  differenceTincture: number;
}
export function isMetal(t: number): boolean;
export function drawArms(
  rng: Prng,
  echoes: readonly string[],
  seat: { river: boolean; mountain: boolean; coast: boolean },
): Arms;
export function differenced(parent: Arms, rng: Prng): Arms;
export function followsTincture(a: Arms): boolean;
// dynasties.ts
export function foundDynasty(
  ctx: SimContext,
  court: Court,
  founder: number,
  year: number,
  seat: number /* settlement, -1 */,
  foundingEvent: number,
): number;
export function foundCadetBranch(
  ctx: SimContext,
  court: Court,
  member: number,
  year: number,
  seat: number,
  foundingEvent: number,
): number;
```

Rules. Arms forms: 0.5 plain field and a charge (1 or 3), 0.25 plain field and an ordinary, 0.25 a divided field (one metal and one colour, no charge). Rule of tincture: a charge or ordinary is a metal on a colour field and a colour on a metal field. The echo: the first concept of the founder's given name, then of the seat's name, that has a charge in `CHARGE_OF_CONCEPT`; otherwise wavy bars for a river seat, a mount for a mountain seat, a ship for a coast seat; otherwise a uniform charge. `differenced` adds a label (0.6) or a bordure in a tincture of the opposite class to the field. `foundDynasty` coins the name with `kind "dynasty"` from the founder's given-name concepts, then the seat's, in the founder's people's language; it draws only from `ctx.rng("dynasties")`. `foundCadetBranch` moves `member` and their living descendants of the same dynasty to the new branch (`parent` = the old dynasty), with `differenced` arms.

- [ ] **Step 1: Write the failing tests**

- `it("always follows the rule of tincture")` over 5 000 `drawArms` draws.
- `it("echoes the founder's name")`: echoes `["bright", "wolf"]` give charge `wolf`; `["high", "fort"]` gives `tower`; none with `river: true` gives ordinary `wavy-bars`.
- `it("differences a cadet branch and keeps the parent's field")`.
- `it("founds a dynasty with a unique name in the founder's language")` and `it("moves a cadet founder's descendants to the branch")`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run and pass**

- [ ] **Step 5: Commit**

`feat(core): found dynasties with names and coats of arms`

### Task 5: Succession laws and the line of succession

**Files:**

- Create: `packages/core/src/history/succession.ts`
- Test: `packages/core/test/history/succession.test.ts`

**Interfaces:**

- Produces:

```ts
export const LAW = { primogeniture: 0, seniority: 1, elective: 2 } as const;
export function lawFor(customs: Customs, form: GovernmentForm): SuccessionLaw;
export interface LineInput {
  law: SuccessionLaw;
  women: Customs["women"];
  year: number;
  ruler: number; // the ruler who died or reigns, -1
  candidates: readonly Character[]; // living members eligible by dynasty (see below)
  characters: readonly Character[]; // the whole record, for parent links
  rulingElsewhere: (id: number) => boolean;
}
/** Candidates in order of right, best first; [] when the line is empty. */
export function lineOfSuccession(input: LineInput): number[];
export function heirOf(input: LineInput): number; // -1 when empty
```

Rules. `lawFor`: city-state gives elective; chiefdom gives `customs.succession`; kingdom or empire gives `customs.succession`, except elective becomes seniority. Candidates are the living members of the ruling dynasty (for a city-state, of its leading houses). Anyone ruling another realm is skipped. Women follow `women`: never, they are skipped; lacking-sons, all eligible men come first in their order, then the women in theirs; equal, no difference. Primogeniture walks the dead ruler's descendants depth-first, children by birth year (ties by id), then up through each ancestor in the dynasty to that ancestor's other descendants. Seniority: adults by birth year, then minors by birth year. Elective: adults ranked capable 1, neither 0, inept -1, then by birth year; then minors by birth year.

- [ ] **Step 1: Write the failing tests**

On a constructed family (founder; sons A b.10, B b.12; daughter C b.11; A's son D b.30; B's daughter E b.33):

- primogeniture, `lacking-sons`, ruler founder dead in year 60: `[A, D, B, E, C]`. With `never`: `[A, D, B]`. With `equal`: `[A, D, C, B, E]`.
- seniority at year 60: `[A, C, B, D, E]` with `equal`, `[A, B, D]` with `never`.
- elective at year 60 with B capable and A inept: B first.
- `it("skips a candidate who rules elsewhere")`.
- `it("returns [] for an empty dynasty")`.
- `lawFor` table: 4 forms x 3 customs.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run and pass**

- [ ] **Step 5: Commit**

`feat(core): add succession laws and the line of succession`

### Task 6: Realms get founders, revolts get leaders, laws are recorded

**Files:**

- Modify: `packages/core/src/history/realms.ts`, `history/unrest.ts`, `world/generate.ts`
- Test: `packages/core/test/history/realms.test.ts`

**Interfaces:**

- Consumes: `createCharacter`, `foundDynasty`, `foundCadetBranch`, `lawFor`, `Court`.
- Produces:
  - `foundRealm(ctx, year, provinces, capital, people, causes, leader: number): number`. It adds the `ruler` effect (leader) and the `law` effect (`lawFor(customs of people, form)`) to the `realm-founded` event, with `characters [leader]` and `dynasties [leader's dynasty]`, and sets `state.realmRuler` and `realmLaw`. For a city-state it also founds two more leading houses (each with an adult head of the people and that head's dynasty) and records all three in `court.leadingHouses`; the realm's own `arms` are `drawArms` with the capital's name concepts as echoes (`null` for other forms). Characters who enter as adults (founders, leaders, generals, minor-house spouses) get no birth event; their `born` is drawn for the age the role needs.
  - `endRealm` adds `{ kind: "ruler", realm, character: -1 }`.
  - `reviewGovernment` adds a `law` effect to its `government-changed` event when `lawFor` changes.
  - `newLeader(ctx, court, people, year, seat): number`: an adult founder (age 25 to 45, male unless the people's women custom is `equal`, then 0.5), with a new dynasty founded at the next event id.
  - `generateWorld` builds `const court = createCourt()` per run and passes it to `createRealmsSystem(court)`, `createUnrestSystem(court)`, `createWarSystem({}, court)` and the two new systems (Tasks 7 and 8); the system list ends `..., war, life, throne`.

Revolt leaders: where the revolting province's people is the realm's own and the ruling dynasty has an adult member who is neither ruler nor heir, that member leads with 0.5 and founds a cadet branch (`foundCadetBranch`); otherwise `newLeader`.

- [ ] **Step 1: Write the failing tests**

- `it("gives every founded realm a ruler and a law")`: on tiny `variety-0` .. `variety-4`, every `realm-founded` event has one `ruler` effect naming an adult character of the realm's people, and one `law` effect.
- `it("founds a city-state with three leading houses")`.
- `it("lets a same-people revolt be led by a junior of the dynasty, as a cadet branch")`: a constructed realm where only that path is open.
- `it("clears the ruler of a fallen realm")`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core suite; update the 0.3.0-alpha.2 golden (new entry, PR B)**

- [ ] **Step 5: Commit**

`feat(core): give realms founders and revolts leaders`

### Task 7: The life and throne systems

**Files:**

- Create: `packages/core/src/history/life.ts`, `history/throne.ts`
- Test: `packages/core/test/history/life.test.ts`, `test/history/throne.test.ts`

**Interfaces:**

- Consumes: Tasks 3 to 6.
- Produces: `createLifeSystem(court): HistorySystem` (name `life`, every 1) and `createThroneSystem(court): HistorySystem` (name `throne`, every 1). Both are exported constants for the tests:

```ts
export const MORTALITY = {
  infant: 0.12,
  child: 0.03 /* 1-4 */,
  youth: 0.008 /* 5-15 */,
  adultBase: 0.008,
  adultGrowth: 0.075 /* q = base x dexp(growth x (age - 30)), at most 0.5 */,
};
export const FERTILITY = 0.35; // a year, mother 16 to 40, a year after the last birth
export const CHILDBIRTH_DEATH = 0.015;
export const MARRIAGE_CHANCE = 0.3; // a year, unmarried adults in tracked households
export const FOREIGN_MATCH = 0.6; // take a ruling-dynasty spouse when one is available
export const USURP = {
  chance: 0.004,
  weights: { regency: 3, inept: 2, famous: 3, elective: 1 },
  famousAt: 2,
  deposedKilled: 0.4,
};
```

**Life** (each year, ids ascending). (1) Deaths: each living character dies with the age-based chance. The cause is `childhood-illness` under 16, `illness` from 16 to 59 and `old-age` from 60. A mother dies after a birth with `CHILDBIRTH_DEATH` (cause `childbirth`). (2) Marriages: an unmarried adult in a tracked household marries with `MARRIAGE_CHANCE`. With `FOREIGN_MATCH`, the spouse is an unmarried adult of the opposite sex, in a tracked household of a living realm that borders theirs by land or sea link and is not at war with it, kin people first, then the lowest realm id. Otherwise the spouse comes from a minor house: a new character of their people, age within ±5 years and at least 16, with a new dynasty. A `marriage` event (cause `match`, character = the one who sought the match) is notable when both spouses belong to dynasties ruling a living realm. (3) Births: a couple where either spouse is tracked has a child with `FERTILITY` while the mother is 16 to 40, at least a year after her last child. A `character-born` event, caused by the marriage, sets the child's sex 0.5. The dynasty is the father's, or the mother's if she reigns. **Tracked** means alive and one of: the ruler of a living realm, that realm's heir (`court.heir`), an adult child of the ruler's parents (the ruler's siblings), or the head of a city-state's leading house.

**Throne** (each year, after life; living realms in id order). If the ruler is dead or -1: the heir comes from `heirOf` (law from `state.realmLaw`, women from the ruling people's customs). If the line is empty: a living son of a daughter or sister of the dead ruler, married into another dynasty and not ruling or heir elsewhere, founds a cadet branch (`foundCadetBranch`, cause `line-ended`); else a minor house is elevated (`newLeader`, cause `line-ended`). The `succession` event carries the `ruler` effect, the causes (the predecessor's death event when there is one, then `succession-law` with value law, then `minor-heir` with the heir's age when under 16) and `regnal` set (count of earlier rulers of this realm with the same `nameId`, plus one). It is notable in kingdoms and empires. Then usurpation: weights for the conditions that hold (regency: the ruler under 16; inept: the ruler is inept; famous: a living general of this realm with `victories >= 2`; elective: the law is elective), chance `USURP.chance x sum / 3`. The usurper is the famous general with the most victories (founds a dynasty), else an adult member passed over by the law (cause `passed-over`), else `newLeader`. The `usurpation` event cites the conditions that hold, and the deposed ruler dies with `deposedKilled` (`recordDeath`, cause the usurpation). Finally the heir is recomputed into `court.heir`. A realm with `realmAlive` 0 is skipped (Review Focus 1).

- [ ] **Step 1: Write the failing tests**

`life.test.ts` (constructed contexts and tiny worlds):

- `it("kills 20 to 40 % of children before 16")` over 20 000 simulated births of the mortality table alone.
- `it("never marries anyone under 16")` and `it("never marries anyone twice at once")` on `variety-0` .. `variety-9`.
- `it("records births only in tracked households")`: every `character-born` has a parent who was tracked that year (recomputed from the record).
- `it("keeps the cast bounded")`: tiny `variety-0` at 3 000 years has fewer than 25 000 characters (Review Focus 3).
- `it("still finds spouses and names for members of an ended people")` (Review Focus 4): a constructed context where the people has `ended` set.

`throne.test.ts`:

- `it("gives every living realm a living ruler at every snapshot")` on `variety-0` .. `variety-9`.
- `it("follows the law at every succession")`: recompute `heirOf` at each `succession` event that does not cite `line-ended`; equal to its `ruler` effect.
- `it("puts a child on the throne under a regency, never as commander")` (Review Focus 2): a constructed realm whose ruler dies leaving a son of 6, then a war: `succession` cites `minor-heir` 6; the war's commanders exclude the child until 16.
- `it("crowns nobody in a realm that fell that year")` (Review Focus 1).
- `it("founds a cadet branch through a daughter when the line is empty")`.
- `it("cites the conditions of every usurpation")`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core suite and lint**

- [ ] **Step 5: Commit**

`feat(core): let rulers' families live, marry, inherit and be usurped`

### Task 8: Commanders and traits in war and unrest

**Files:**

- Modify: `packages/core/src/history/war.ts`, `history/unrest.ts`
- Test: `packages/core/test/history/war.test.ts`, `test/history/realms.test.ts`

**Interfaces:**

- Produces: `createWarSystem(options, court)`. Exported constants:

```ts
export const RULER_WAR = { ambitious: 1.5, content: 0.6 };
export const VALOUR = { brave: 1.15, craven: 0.9 };
export const BATTLE_DEATH = { loser: 0.04, winner: 0.01 };
export const RULE_UNREST = { capable: -0.003, inept: 0.003, just: -0.002, cruel: 0.002 }; // just/cruel: foreign-ruled provinces only
export function commanderFor(ctx: SimContext, court: Court, realm: number, year: number): number;
```

Rules. The declaration chance is multiplied by the attacker's ruler's `RULER_WAR` factor. An ambitious ruler adds the cause `ruler-ambition` (`character` = the ruler) to `war-declared`. `commanderFor` returns the ruler when they are an adult and brave, or adult and their realm is a chiefdom; otherwise a general: `createCharacter` with no dynasty, an adult of the realm's people aged 25 to 45. The general stays the commander for the war until death. A battle uses `battleOdds(a x valour(cA), d x valour(cD), t)`. Its event lists `characters [winner's commander, loser's commander]`, and a brave winning commander adds `commander-valour`. After each battle, the loser's commander dies with 0.04 and the winner's with 0.01 (`recordDeath`, cause the battle), and a new commander is chosen for the next battle. A victory adds 1 to `court.victories` of a general. Unrest adds the ruler's `RULE_UNREST` terms each year. A revolt whose province had `inept` or `cruel` (foreign) rule cites `inept-rule` or `cruel-rule` with the ruler.

- [ ] **Step 1: Write the failing tests**

- `it("declares more wars under ambitious rulers")`: with `declareChance` raised for statistics, a constructed pair of realms whose ruler is ambitious declares about 1.5 x as often (±0.15) as with no ambition trait, over 2 000 seeded years.
- `it("cites the ruler's ambition")`.
- `it("names both commanders in every battle and never a child")` on `variety-0` .. `variety-9`.
- `it("makes a famous general after two victories")`.
- `it("cites inept and cruel rule in revolts that they fed")`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core suite**

- [ ] **Step 5: Commit**

`feat(core): let rulers' traits and commanders shape wars and unrest`

### Task 9: Invariants for the new record

**Files:**

- Modify: `packages/core/src/history/invariants.ts`
- Test: `packages/core/test/history/invariants.test.ts`

**Interfaces:**

- Produces new codes: `character-out-of-life`, `marriage-shape`, `birth-parents`, `ruler-alive`, `succession-legal` and `dynasty-shape`, exactly as the spec's section 6.8 defines them. `cause-missing` also checks a condition's `character` (when present) names an existing character. `actor-out-of-life` stays as is. `succession-legal` reuses `heirOf` with the record as of the event's year. `ruler-alive` runs in `checkSnapshot`.

- [ ] **Step 1: Write the failing tests**

One corruption test per code, in the existing style (corrupt a `structuredClone` of a clean tiny world, expect the code): a battle naming a commander aged 12; a marriage with a spouse of 15, and two overlapping marriages; a child born to a mother aged 50; a snapshot whose living realm's ruler died before it; a succession effect naming the second in line; a child put in another dynasty. Also `it("passes on tiny worlds of 100 and 3000 years")` (Review Focus 3).

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core suite; `npm run gen -- --seed palimpsest --size standard --stats` exits 0**

- [ ] **Step 5: Docs and commit**

ARCHITECTURE.md: "Rulers and dynasties" under History (the systems, the `Court`, the tracked households, the rules of Tasks 3 to 8), the new invariant codes, and the digest. CHANGELOG `[Unreleased]`, "Added": rulers, families, dynasties, arms, successions, usurpations, commanders. Commit `feat(core): check the rulers' record with six new invariants`. Open PR B.

### Task 10: Names, titles and sentences

**Files:**

- Modify: `packages/core/src/text/entity.ts`, `text/describe.ts`, `text/causes.ts`
- Test: `packages/core/test/text/describe.test.ts`, `test/text/entity.test.ts`

**Interfaces:**

- Produces: `EntityKind` gains `"character" | "dynasty"`. `displayName` for a character gives the given name, then the regnal numeral when another ruler of the same realm bears the same name ("Kelar II"; the first is "Kelar I" once a second exists), then the epithet from the year of death on. A dynasty is "House of X". New export: `rulerTitle(world, character, year): string`, giving "King", "Queen", "Chief", "Emperor", "Empress" or "First Magistrate" from the government of the realm they rule in that year, or "" when they rule none. `EVENT_LABELS`: birth, death, marriage, succession, usurpation, end of a dynasty. Each new event type gets two or three patterns. A ruler in running text is "King Kelar II" (title and link), and a death reads in sober terms (e.g. "was deposed and killed", "died in battle at …", "died of old age"). Each new condition gets a phrase in `causes.ts` (e.g. `ruler-ambition`: "Kelar II, ruler of the Kingdom of X, was ambitious"; `succession-law`: "the law of the realm gave the throne to the eldest child").

- [ ] **Step 1: Write the failing tests**

- `it("tells every new event type with its participants linked")`: on standard `palimpsest` (600 years), for each new type, every event's sentence links each id in its `characters` and `dynasties`.
- `it("numbers rulers who share a name")` and `it("gives an epithet only from the year of death")`.
- `it("titles a ruler by the realm's government in the year")`.
- The existing banned-words source test passes over the new patterns.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the core suite; `npm run gen -- --seed palimpsest --chronicle 40` reads soberly (check by eye)**

- [ ] **Step 5: Commit**

`feat(core): name and tell rulers, dynasties and successions`

### Task 11: Figures, calibration and timing

**Files:**

- Modify: `packages/core/src/history/stats.ts`, `tools/src/generate.ts`, `packages/core/test/history/slow.test.ts`, `test/history/variety.test.ts`, `docs/CALIBRATION.md`, `docs/PERFORMANCE.md`

**Interfaces:**

- Produces: `HistoryStats` gains `characters`, `dynasties`, `reigns`, `medianReign`, `violentRulerDeaths` (share), `childDeathsBefore16` (share of rulers' children), `medianDynastyTenure`, `usurpationShare`. `--stats` prints them on a "rulers:" line.

- [ ] **Step 1: Write the slow-suite targets (failing until tuned)**

`describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])("rulers on standard %s (1500 years)")`: median reign 10 to 25; violent ruler deaths 0.10 to 0.30; child deaths before 16 0.20 to 0.40; median dynasty tenure 50 to 300; usurpation share 0.05 to 0.25. Milestone 2's realm and war targets stay. Variety (tiny, 20 worlds): cv of reigns at least 0.2.

- [ ] **Step 2: Run them**

Run: `HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts`
Expected: some targets fail before tuning; record the figures.

- [ ] **Step 3: Tune within x0.5 to x2 of the plan's values**

Tune `MORTALITY.adultBase`, `USURP.chance`, `BATTLE_DEATH` and `RULER_WAR`; retune milestone 2 constants only if one of its targets breaks. Record every pass in CALIBRATION.md ("History: rulers and dynasties": the constants table, targets with sources (Blaydes and Chaney 2013 for reign lengths; Eisner 2011 for violent deaths), the figures on `palimpsest` and `a`, and the eight-seed spread table as in the wars section).

- [ ] **Step 4: Run the slow suite and the timing**

Run: `HISTORY_SLOW=1 npx vitest run packages/core/test/history/slow.test.ts` (PASS) and `npm run gen -- --seed palimpsest --size standard --time` and `--size deep --time`. Write a row for the history with rulers into PERFORMANCE.md; the standard history stays under 45 s.

- [ ] **Step 5: Commit, version and PR**

If tuning moved worlds, bump to `0.3.0-alpha.3` with a new golden entry. Commit `feat(core): calibrate rulers and dynasties against pre-modern figures`. Open PR C.

### Task 12: The index and search know characters and dynasties

**Files:**

- Modify: `packages/explorer/src/worker/index-build.ts`, `ui/search-index.ts`
- Test: `packages/explorer/test/index-build.test.ts`, `test/search-index.test.ts`

**Interfaces:**

- Produces: `WorldIndex` gains `byCharacter: Csr` and `byDynasty: Csr` (the events listing each in `characters` / `dynasties`), and `people: { text: string[]; folded: string[]; kind: Uint8Array /* 0 character, 1 dynasty */; id: Int32Array }`, holding every character who ruled or won 2+ victories and every dynasty that ruled. The text is `displayName` at the present. `INDEX_KINDS` gains `character` and `dynasty`; `person`-kind name records get `id` -1 (a given name has no single holder) and search skips them. `search` adds hits from `index.people` (kind label: their title in the viewed year, "general", or "dynasty"), ranked with the existing classes (a character before birth is "not yet founded" in rank, labelled "<kind>, from Year N").

- [ ] **Step 1: Write the failing tests**

- `it("lists each character's and dynasty's events once, ascending")`.
- `it("finds a ruler by given name and regnal number")`: typing "kelar ii" finds "Kelar II".
- `it("never offers a bare given name")`.

- [ ] **Step 2: Run and see them fail** — `npx vitest run --project explorer`

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run and pass**; index build stays under 15 ms on a standard world (`docs/PERFORMANCE.md` row)

- [ ] **Step 5: Commit**

`feat(explorer): index and search rulers and dynasties`

### Task 13: Character, dynasty and realm pages, with arms

**Files:**

- Create: `packages/explorer/src/ui/pages/CharacterPage.tsx`, `ui/pages/DynastyPage.tsx`, `ui/pages/ArmsView.tsx`, `ui/pages/heraldry-art.ts`
- Modify: `ui/pages/facts.ts`, `ui/pages/PageFrame.tsx`, `ui/pages/RealmPage.tsx`, `ui/PagePanel.tsx`, `styles/app.css`
- Test: `packages/explorer/test/pages/facts.test.ts`, `test/pages/heraldry-art.test.ts`

**Interfaces:**

- Produces:
  - `existsAt`/`lifeOf` for `character` (born, died) and `dynasty` (the founding event's year, `extinct`). The status says "Not yet born — born in Year N" and "Died in Year N" for a character, "Not yet founded — founded in Year N" and "Died out in Year N" for a dynasty.
  - `keyFacts` for a character: Title (with the realm link), Born, Died (and how, from the death event's cause), Dynasty, Father, Mother, Spouses, Children, Reigns (realm, years, how each began), and Traits. Each trait is a fact whose value lists the events that cite it ("Ambitious — declared war on … in Year 812"). For a dynasty: Founder, Founded, Seat (the realm or realms it ruled), Branch of (parent), Cadet branches, Rulers, and Status. For a realm: Ruler, Dynasty, Succession ("the eldest child", "the eldest of the dynasty", "chosen by the notables") and Rulers (every reign up to the viewed year: the ruler, the years, how it began; the latest 12 with a button for the rest, as the event lists).
  - `PageFrame` gains an optional `aside?: ReactNode` shown beside the key facts: `<ArmsView arms={...} size={72} />` on dynasty pages, and on realm pages the ruling dynasty's arms in the viewed year (a city-state shows its own `Realm.arms`).
  - `ArmsView({ arms, size }): JSX.Element`: an SVG heater shield. Tincture fills are muted versions of the eight overlay tints for the colours, and the land paper and a pale gold for argent and or, all inked in `--ink` at 1.2 px. Divisions, ordinaries, label and bordure are drawn as paths. Charges are `heraldry-art.ts` path strings on a 100 x 100 box, 16 of them, one per `CHARGES` entry, as simple ink silhouettes.
  - `PagePanel` routes `character` and `dynasty` to the new pages.

- [ ] **Step 1: Write the failing tests**

- `it("says a character is not yet born, then gives their facts, then says when they died")` (Review Focus 5).
- `it("lists the events each trait tipped")`.
- `it("gives every charge a path and every arms an SVG with no undefined fill")`: render `ArmsView` for 500 `drawArms` draws with `react-dom/server` and check no `undefined` or `NaN` in the markup.
- `it("names the realm's ruler and law in the viewed year")` and `it("lists the realm's reigns up to the viewed year")`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the explorer tests; open a standard world with `npm run dev` and look at three pages of each kind**

- [ ] **Step 5: Commit**

`feat(explorer): add character and dynasty pages with coats of arms`

### Task 14: The family tree

**Files:**

- Create: `packages/explorer/src/ui/pages/family-tree.ts`, `ui/FamilyTree.tsx`
- Modify: `ui/pages/DynastyPage.tsx`, `ui/MapScreen.tsx`, `styles/app.css`, `ui/MapScreen.tsx` (`controlRects` includes the overlay while open), `e2e/history.spec.ts`
- Test: `packages/explorer/test/pages/family-tree.test.ts`

**Interfaces:**

- Produces:

```ts
export interface TreeNode {
  character: number;
  row: number;
  x: number;
  ruler: boolean;
  leftRecord: boolean;
}
export interface TreeLink {
  kind: "child" | "marriage";
  from: number;
  to: number;
}
export interface TreeLayout {
  nodes: TreeNode[];
  links: TreeLink[];
  width: number;
  rows: number;
}
/** Generations from the founder as rows; a spouse from another dynasty sits beside their partner as a link to their own dynasty. */
export function layoutFamilyTree(world: World, dynasty: number): TreeLayout;
```

Layout: a tidy tree (each subtree laid out left to right by birth year; a parent centred over its children; spouses beside their partner), x in node widths. `FamilyTree` is a full-window overlay with a "Family tree of the House of X" heading and a Close button. Escape closes it and the focus returns to the button that opened it. It scrolls in both directions. Rulers are marked with their reign years, and a node opens the character's page in the panel. The labels stay clear of the overlay (`controlRects`).

- [ ] **Step 1: Write the failing tests**

- `it("puts every member of the dynasty in the tree once, a generation per row")` on standard `palimpsest` (600 years), for the five dynasties with the most members.
- `it("never overlaps two nodes in a row")`.
- e2e (`history.spec.ts`): open a realm page through search, follow the ruler link, then the dynasty link; "Family tree" opens an overlay with at least 2 nodes; Escape closes it and the focus is back on the button.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run all checks**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run e2e -- --trace off`
Expected: all PASS, the determinism e2e included (it digests the new record in every browser).

- [ ] **Step 5: Docs and commit**

ARCHITECTURE.md (explorer sections: index, search, pages, arms, the tree). CHANGELOG `[Unreleased]`: the pages. Commit `feat(explorer): draw each dynasty's family tree`. Open PR D.

### Task 15: The private progress page

**Files:**

- Scratchpad only (nothing in the repository).

- [ ] **Step 1:** Build the app at the merged commit. Take screenshots (deviceScaleFactor 2) of standard `palimpsest`: the map at the present; a realm page with its arms and ruler; a character page with traits and their events; a dynasty page; its family tree; and the same of tiny `variety-0`.
- [ ] **Step 2:** Collect `npm run gen -- --seed palimpsest --chronicle 30` and the `--stats` rulers line, with the targets.
- [ ] **Step 3:** Publish the private page "Palimpsest milestone 3 progress": part 1 in plain words, the screenshots, the chronicle excerpt, the figures against their targets, and the commit to run with `npm run dev`. Send the owner the link.
