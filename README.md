# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** v0.2.1: choose the length of a world's history from 100 to 3,000 years on the start screen. Tiny defaults to 400 years; Standard and Deep default to 1,500 years.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
