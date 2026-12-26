# Palimpsest

Palimpsest is a browser app that procedurally generates a pre-modern world, simulates its centuries of history, and lets you explore the result from the whole map down to a single village. The same seed always produces the same world, and everything it shows, from a chronicle page to a town plan, is written from facts the simulation actually produced.

**Status:** v1.5.0. One press makes a new world, and you watch it come to be: land rises from the sea, peoples spread, realms grow and break apart. Worlds differ: one is a dry steppe whose riders overrun the farmed coasts, another an archipelago of harbours and colonies, a third a cold land of fur traders, and every people lives, builds and fights as its land lets it. Cities swear leagues against their lords, priests rule holy cities, raiders gather in havens, and at the schools of rich cities people write books that travel with the merchants and burn with the towns. Silk, spices, salt and wine go from market to market, the longest of their roads have names, and towns are known for their cloth, their glass or their porcelain. Rulers are murdered, fall in battle or sit in a foreign prison until somebody pays for them. Crowns, swords and pearls with names of their own pass from court to court for centuries, faiths quarrel about wine and images, and realms go to war for silver or silk. **Settings** lets you ask for more land or less, another climate, a dry land or a wet one, a longer or more turbulent history. The map shows who rules, believes, trades and lives where, how rich and how crowded each province is, and the land itself, in any year, painted in full colour or inked like an old atlas. Point at an entry of its legend and the rest of the map turns pale; click it and only that keeps its colour. One button lets the years go by. Every village, town and city has a plan of its own, drawn from its history on the map's own coasts and rivers: zoom in past the map, or open one from its page, and stand over its streets, houses, walls and fields in any year. Names say what is what, and a click tells when and why it came to be. Its page tells what the place makes and trades, the families it remembers and its legends, each beside what really happened. A new world opens with a guided tour of the few things that happened there and hardly anywhere else, every page leads with what is unusual about its subject, and a "why?" opens the event behind a fact. **Records** says who has the most of everything, in any year and of all time. The last five worlds you open stay in the browser through reloads and updates, and any world can be saved, named and downloaded as a file.

Live app: https://upsylon3.github.io/palimpsest/

## Running it

```bash
npm ci
npm run dev
```

Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` (browser tests; run `npx playwright install chromium firefox webkit` once), `npm run format`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the workspace is laid out. The design lives in [docs/design/](docs/design/).

## License

All rights reserved. See [LICENSE](LICENSE).
