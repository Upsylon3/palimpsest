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

## Drawing the map

After the last core stage the worker builds the atlas scene (`buildAtlasScene`: coastlines, rivers, glyphs and the simplified view of every tile level), the eleventh step, "Drawing the map". It is on the explorer side and not part of the core total above, but it is part of the wait.

| Step                          | standard (perf-1) | deep (perf-1) |
| ----------------------------- | ----------------- | ------------- |
| Drawing the map (scene build) | about 0.33 s      | about 3.1 s   |
| `done` message payload        | about 35 MB       | about 104 MB  |

Measured on the machine above, in Node 26 with a throwaway script that generated the world, ran `buildAtlasScene` once to warm up, then timed three further runs (all within 6% of each other) and summed the byte lengths of the buffers `transferablesOf({ world, scene })` returns, which is what the `done` message transfers (1 MB is 10^6 bytes). The payload moves between threads by transfer, not by copy, so its size costs memory and no time. A deep world's wait is therefore dominated by generation (3.5 s) and the scene build (3.1 s) together; tiles are then drawn on demand on the main thread.
