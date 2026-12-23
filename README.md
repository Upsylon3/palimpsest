# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** v0.4.2, Milestone 4: reading the world and its stories. A new world opens with a guided tour of the few things that happened there and hardly anywhere else, found by weighing its history against 500 other worlds. Every page leads with what is unusual about its subject, a "why?" after a fact opens the event behind it, and each world tells its history in its own words. Names light up on the map, and the map can be coloured by realms, faiths, peoples, wealth, population or trade. **Records** says who has the most of everything, in any year and of all time. The last five worlds you open stay in the browser through reloads and updates, and any world can be saved, named and downloaded as a file. Milestone 3 gave realms rulers and houses, trade, alliances, faiths, epidemics, innovations and landmarks, each with a page.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
