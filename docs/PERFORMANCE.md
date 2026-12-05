# Performance

Time to generate the geography of a world (`npm run gen -- --seed perf-1 --size <size> --time --stats`). The budget is 30 s for a standard world.

**Machine:** Intel Core i7-12700F (20 threads), 32 GB RAM, Windows 11, Node 26.12. Generation is single-threaded. Times are one run, in milliseconds, and vary a few percent between runs.

| Stage     | standard (81,918 cells) | deep (325,496 cells) |
| --------- | ----------------------- | -------------------- |
| mesh      | 182                     | 609                  |
| plates    | 71                      | 237                  |
| elevation | 213                     | 999                  |
| erosion   | 256                     | 1154                 |
| climate   | 74                      | 308                  |
| hydrology | 44                      | 192                  |
| biomes    | 3                       | 7                    |
| regions   | 12                      | 27                   |
| **total** | **854**                 | **3534**             |

A standard world takes under a second, far inside the budget, and a deep one about 3.5 s, so no profiling or optimisation was needed. Deep has four times the cells and takes 4.1 times as long. Elevation and erosion together are about half the total.

Timing lives in the CLI (`tools/src/generate.ts`), never in `packages/core`, which bans clocks.
