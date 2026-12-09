# Performance

Time to generate a world, from the mesh to the provinces (`npm run gen -- --seed perf-1 --size <size> --time --stats`). The budget is 30 s for a standard world.

**Machine:** Intel Core i7-12700F (20 threads), 32 GB RAM, Windows 11, Node 26.12. Generation is single-threaded. Times are one run, in milliseconds, and vary a few percent between runs.

| Stage     | standard (81,918 cells) | deep (325,496 cells) |
| --------- | ----------------------- | -------------------- |
| mesh      | 191                     | 643                  |
| plates    | 79                      | 248                  |
| elevation | 234                     | 1027                 |
| erosion   | 279                     | 1221                 |
| climate   | 77                      | 321                  |
| hydrology | 50                      | 200                  |
| biomes    | 3                       | 5                    |
| regions   | 12                      | 26                   |
| land      | 17                      | 29                   |
| provinces | 46                      | 139                  |
| **total** | **988**                 | **3860**             |

A standard world takes about a second, far inside the budget, and a deep one about 3.9 s, so no profiling or optimisation was needed. Deep has four times the cells and takes 3.9 times as long. Elevation and erosion together are about half the total; the land and provinces stages add about 6 % (standard) and 4 % (deep).

Timing lives in the CLI (`tools/src/generate.ts`), never in `packages/core`, which bans clocks.

## Peoples and history

The two stages after the provinces (`npm run gen -- --seed perf-1 --size <size> --time --stats`, one run each, the history reports every 10 years and the CLI sums them). The history stage runs the year loop with the seven systems so far (demography, expansion, settlements, splits, realms, unrest, war) over the default 1 500 years.

| Stage                                 | standard (perf-1) | deep (perf-1) |
| ------------------------------------- | ----------------- | ------------- |
| peoples                               | 147 ms            | 352 ms        |
| history                               | 713 ms            | 3 038 ms      |
| **end to end, with the stages above** | **2 031 ms**      | **9 063 ms**  |

The history takes about a third of a standard world's time and a third of a deep one's (after the tuning pass, when most of the continents get settled), far inside the 45 s history budget (90 s end to end; 8 min for deep). The realms and unrest systems added about 15 % to a standard history (a yearly scan of the provinces); the war system adds a yearly scan of the provinces and, per war on, a few levy sums, within the noise of one run (the figures above are one run each; the realm rates were also re-tuned, which changes how many realms there are to scan); the budget leaves ample room for them. A tiny world's whole generation takes about 0.1 s.

## Drawing the map

After the last core stage the worker builds the atlas scene (`buildAtlasScene`: coastlines, rivers, glyphs and the simplified view of every tile level), the thirteenth step, "Drawing the map". It is on the explorer side and not part of the core total above, but it is part of the wait.

| Step                          | standard (perf-1) | deep (perf-1) |
| ----------------------------- | ----------------- | ------------- |
| Drawing the map (scene build) | about 0.33 s      | about 3.1 s   |
| `done` message payload        | about 35 MB       | about 104 MB  |

Measured on the machine above, in Node 26 with a throwaway script that generated the world, ran `buildAtlasScene` once to warm up, then timed three further runs (all within 6% of each other) and summed the byte lengths of the buffers `transferablesOf({ world, scene })` returns, which is what the `done` message transfers (1 MB is 10^6 bytes). The payload moves between threads by transfer, not by copy, so its size costs memory and no time. A deep world's wait is therefore dominated by generation (3.9 s) and the scene build (3.1 s) together; tiles are then drawn on demand on the main thread.
