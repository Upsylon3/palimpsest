# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** v0.3.0, Milestone 3: deepening history. Realms have rulers, families and houses with coats of arms; they trade, ally and swear fealty, follow and found faiths, suffer epidemics, learn innovations and raise landmarks. Every ruler, house, faith, landmark, route and epidemic has a page and is found by search, and the map draws trade routes, landmarks, vassals and mountain ranges.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
