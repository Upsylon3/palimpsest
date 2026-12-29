# Contributing

## Workflow

- Work on a short-lived branch named `<type>/<kebab-name>`, for example `feat/river-network` or `docs/release-guide`. Allowed types: `feat fix docs chore refactor test ci build perf`.
- Commit with [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <imperative summary>`, lower case, no trailing full stop. A `commit-msg` hook enforces it; enable it once with `git config core.hooksPath .githooks`.
- Open a pull request, wait for CI and the conventions check to pass, and squash-merge. The PR title is the squash commit, so it follows the same rule.
- Every user-visible change updates `CHANGELOG.md` under `[Unreleased]` and the relevant docs in the same PR.
- Releases are annotated `vX.Y.Z` tags on `main`. The tag must equal the root `package.json` version and the newest `CHANGELOG.md` heading (`node scripts/validate-release.mjs vX.Y.Z .` checks it). The app version in `package.json` is separate from `GENERATOR_VERSION`. See "Releasing" below for the one-time repository setup.

## Running the checks

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` runs the unit tests in Node. `HISTORY_SLOW=1 npm test` also runs the slow suite: standard worlds with their full history, and the timing checks, which are left out of the normal run because a busy machine fails them. A unit test does not assert a duration otherwise; a budget is asserted in the browser or measured into `docs/PERFORMANCE.md`. A check repeated over cases is one test that loops over them, with the case in each assertion's message. What must hold in every world is an invariant (`checkGeographyInvariants`, `checkHistoryInvariants`), checked on 32 worlds by `packages/core/test/world/sweep.test.ts`, so a module's own test does not check it again. A test of a React component (`packages/explorer/test/pages/*.test.tsx`) starts with `// @vitest-environment jsdom` and uses Testing Library. `npm run format` rewrites, with Prettier, the files git tracks or would track; `npm run format:check` only reports. `npm run e2e` builds the app with the test harness and runs the Playwright tests in Chromium, Firefox and WebKit (install the browsers once with `npx playwright install chromium firefox webkit`). The tests share `packages/explorer/e2e/helpers.ts`, and wait on what the page shows, never on a fixed delay.

## Determinism rules for `packages/core`

The generator must give bit-identical worlds for the same settings on every machine, in the browser and in Node. In `packages/core/src` ESLint therefore forbids:

- `Math.sin cos tan asin acos atan atan2 sinh cosh tanh exp expm1 log log1p log2 log10 pow hypot cbrt random`
- the `**` and `**=` operators
- `Date`, `performance` and `crypto`

Allowed: `+ - * / %` and `Math.sqrt abs floor ceil round trunc min max sign fround imul clz32`. Use the deterministic math module and the seeded random streams instead. Tests may call the forbidden `Math` functions as reference values.

Other rules for `core`: no DOM access (its `tsconfig` uses `lib: ["ES2022"]` only), and no iteration over unordered collections where the order can change the result.

## Bumping `GENERATOR_VERSION`

`GENERATOR_VERSION` (in `packages/core/src/version.ts`) is stored with every saved world and shared seed. It starts at `0.1.0`. **Bump it whenever the same settings produce a different world**: a changed algorithm, constant, noise parameter or order of random draws. Bump the minor version for a change to the world, the patch version for a fix that changes results only in rare edge cases. A refactor that leaves every world identical does not bump it. The golden digest test enforces this rule, so a forgotten bump fails CI. The pinned digests are keyed by `GENERATOR_VERSION` (`GOLDEN` for a tiny world and `GOLDEN_STANDARD` for a standard one, in `packages/core/test/world/generate.test.ts`): when you bump the version, add an entry to both for the new version; never edit an existing one. The one exception is a `-dev` version (such as `0.3.0-dev`, used while a milestone is built): each change to the world updates its entries, and the release version gets its own. A version with no entry fails with a message that says so.

Then run `npm run baseline`. It generates 500 worlds in about ten minutes and counts how rare each kind of story is among them; a test fails while that table belongs to another version.

`npm run first-map` draws the pictures behind the title of the first screen anew, from the world that their seed makes now; a test asks for that, too. Look at them: the land may have moved, or another seed may suit better (`packages/explorer/src/ui/first-map/first-map.ts`). The names on them need the font Palatino Linotype, which Windows has.

## Changing what a world holds

Readers keep their worlds, so a world outlives the code that made it, and a newer Palimpsest must never misread one. Whoever changes what `World` holds (a new field, another type, a renamed kind of event or cause) therefore gives its records a new format, once for each release:

1. Raise `SAVE_FORMAT` in `packages/core/src/save/record.ts` by one. Worlds in the format before no longer open then: the app says so, and offers to make them from their seed.
2. In `packages/core/test/fixtures/worlds`, put a world in the new format in the place of the old one, with two of its settlements opened: `npm run gen -- --seed fen --size tiny --history-years 800 --open 13,35 --save packages/core/test/fixtures/worlds/format-<n>.palimpsest`. The browser tests open it as well: `packages/explorer/e2e/saves.spec.ts` has its name.
3. Run `npx vitest run --project core packages/core/test/save`. It opens the kept world, and fails while that lacks a field that new worlds have, or has an event that cannot be put into words. It is also what tells you that a change needs a new format.

What is made of a settlement when a reader first opens it (`Details`: its plan, families and legends) is kept as well, and not made again: nobody should find another town where they have been. It has a format of its own, `DETAILS_FORMAT` in `packages/core/src/save/details.ts`. A change to its fields raises both, so that step 2 keeps a file with the new details too. A change to how a plan is drawn from its history raises neither, and shows in the settlements opened from then on.

The same goes for the words a world holds (the kinds of events, causes, effects, landmarks and so on) and for the lists its numbers point into (the laws of succession, the innovations, the biomes): a word renamed or removed, or an entry moved, needs a new format, and a new entry goes at the end of its list. `packages/core/test/save/lists.test.ts` holds them as the worlds of today's format do. `npm run typecheck` fails there at a word that is gone, and the test at a number that has changed its meaning.

The format has nothing to do with `GENERATOR_VERSION`: a new generator that fills the same fields leaves it as it is. How it works is in [docs/architecture/saved-worlds.md](docs/architecture/saved-worlds.md).

Up to 1.5.0 every change brought the older worlds along, one step for each format. That stopped while what a world holds changes from the ground up. It has to come back once there are worlds out there that somebody would miss.

## Units

Distance km, area km², elevation m (sea level 0), temperature in degrees Celsius (annual mean), precipitation mm/year, discharge m³/s. On the map, y = 0 is the north edge.

## Releasing

Pushing a `v*` tag runs `.github/workflows/release.yml` in three jobs: `build` validates the tag and checks the build, `deploy` publishes it to GitHub Pages, and only then `release` creates the GitHub Release from the matching `CHANGELOG.md` section. A rejected deploy therefore never leaves a public release behind. Each job holds only the token permissions it needs.

Before the tag, run `npm run sameness -- --size standard` (about five minutes). It compares 100 standard worlds and fails when they have become more alike than `tools/data/sameness-limits.json` allows. Then widen the wordings it lists; never raise a limit to get past it.

One-time repository setup, done by the owner before the first tag:

- Settings > Pages: set the source to "GitHub Actions".
- Settings > Environments > `github-pages`: under deployment branches and tags, allow `main` and add a deployment tag rule `v*` next to it. Without the tag rule the deploy job is rejected for a tag push.
