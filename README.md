# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** v0.3.1, Milestone 4: reading the world. Pointing at a name in text lights it up on the map, every year in a page is a link, the map can be coloured by realms, faiths, peoples, wealth, population or trade with a legend, and the pages sum up the world, rank its realms and chart a realm, a faith or a people over time. Milestone 3 gave realms rulers and houses, trade, alliances, faiths, epidemics, innovations and landmarks, each with a page.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
