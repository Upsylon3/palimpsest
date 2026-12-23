# Saved worlds

A seed gives its world only to the generator version that made it. To keep a world, the whole of it is saved. The design and its reasons are in [../design/2026-12-23-palimpsest-saved-worlds.md](../design/2026-12-23-palimpsest-saved-worlds.md).

## A world as bytes

`packages/core/src/save/` has no storage and no compression, only bytes, so the browser and Node share it.

- **Record** (`record.ts`). `encodeWorld(world)` gives one `Uint8Array`: the format and the length of the text (32-bit whole numbers), the world as JSON text, then the bytes of its typed arrays. In the text each array is a marker, `{"$":"Float32Array","n":4100}`, and the arrays follow in the order of their markers. `decodeWorld(bytes)` gives the same world back, each array with a buffer of its own, so that some can be transferred to a worker without the others. A standard world is 26 MB, 9 MB with gzip; `docs/PERFORMANCE.md` has the times.
- **Format** (`migrations.ts`). `SAVE_FORMAT` is written first in every record, and is one more than the number of `MIGRATIONS`. `decodeWorld` runs those an older record needs, one after the other. When and how to add one is in [CONTRIBUTING.md](../../CONTRIBUTING.md).
- **File** (`file.ts`). `joinWorldFile(name, packed)` puts a line of text before the record that the caller has packed with gzip: `palimpsest {"name":"Uztuli"}`. `splitWorldFile` takes them apart. The name is the reader's, so it is not in the world; until there is one, `worldName(world)` (`text/entity.ts`) gives the largest land with a name, else the seed.

Bytes that give no world throw a `SaveError`, whose `problem` is `foreign` (never a world), `damaged` or `newer` (a format this code does not know).

## The guard

`packages/core/test/fixtures/worlds/` keeps a small world of every format, made when that format was new; `format-1` comes from generator 0.3.0. `test/save/files.test.ts` opens each with today's code. It compares it with worlds made on the spot, place by place: a field that every new war (or realm, or language) has must be in every war of the old world, with a type that new ones have too. Then it puts every event and cause into words and looks for the stories, which catches a kind of event or cause that was renamed.
