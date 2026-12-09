# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** milestone 2: a thin slice of history (v0.2.0). A world now has peoples, languages, settlements, realms and wars simulated year by year; move the timeline to see the map at any year, click anything for a page that tells its story from the record, and search the names of the world.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
