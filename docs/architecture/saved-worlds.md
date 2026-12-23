# Saved worlds

A seed gives its world only to the generator version that made it. To keep a world, the whole of it is saved. The design and its reasons are in [../design/2026-12-23-palimpsest-saved-worlds.md](../design/2026-12-23-palimpsest-saved-worlds.md).

## A world as bytes

`packages/core/src/save/` has no storage and no compression, only bytes, so the browser and Node share it.

- **Record** (`record.ts`). `encodeWorld(world)` gives one `Uint8Array`: the format and the length of the text (32-bit whole numbers), the world as JSON text, then the bytes of its typed arrays. In the text each array is a marker, `{"$":"Float32Array","n":4100}`, and the arrays follow in the order of their markers. `decodeWorld(bytes)` gives the same world back, each array with a buffer of its own, so that some can be transferred to a worker without the others. A standard world is 26 MB, 9 MB with gzip; `docs/PERFORMANCE.md` has the times.
- **Format** (`migrations.ts`). `SAVE_FORMAT` is written first in every record, and is one more than the number of `MIGRATIONS`. `decodeWorld` runs those an older record needs, one after the other. When and how to add one is in [CONTRIBUTING.md](../../CONTRIBUTING.md).
- **File** (`file.ts`). `joinWorldFile(name, packed)` puts a line of text before the record that the caller has packed with gzip: `palimpsest {"name":"Uztuli"}`. `splitWorldFile` takes them apart. The name is the reader's, so it is not in the world; until there is one, `worldName(world)` (`text/entity.ts`) gives the largest land with a name, else the seed.

Bytes that give no world throw a `SaveError`, whose `problem` is `foreign` (never a world), `damaged` or `newer` (a format this code does not know).

## Kept in the browser

`packages/explorer/src/saves/` keeps worlds in IndexedDB.

- **Store** (`store.ts`). The database `palimpsest-worlds` has two stores: `worlds`, with one `KeptWorld` for each (`kept-world.ts`: its name, settings, version and small picture, whether it is saved, when it was last opened), and `records`, with the packed bytes under the same key, so that a list never reads the worlds themselves. The key is `worldId`: the version, size, length and seed, which is what a link holds. A change runs in one transaction over both stores. The database is opened for each and closed again, so an open tab never keeps a later version from changing its layout. `onWorldsChange` hears of the changes of every page and worker.
- **What is kept.** Every world that is opened. Beyond the five opened last (`KEPT_UNSAVED`), those that are not saved are dropped (`surplus`). When there is no room for a new one, the unsaved worlds make way, the one opened longest ago first.
- **Who stores it.** The worker that made the world, after it has sent it to the page (see [worker-and-tiles.md](worker-and-tiles.md)), so the map never waits for it. It draws the picture (`picture.ts`: the map's own tiles in the present; none in a browser without `OffscreenCanvas`), then writes the record, packs it with the browser's gzip (`pack.ts`) and stores both. If any of it fails, the map is there all the same.
- **Opening one.** `App` looks for the world of a link by its id, for 1.5 s at most. If it is there, `OpeningScreen` shows its picture while a worker reads it; if not, it is made from its seed. Worlds of a version in the making (`-dev`) are always made again, since they change from day to day. For a world that cannot be opened the screen says why, and offers to make one from its seed.
- **Save** (`ui/use-save.ts`). The button beside Copy link marks the world as saved, once the worker has stored it. If it is not in the store (there was no room, or another tab has dropped it since), the page stores it from memory. If that fails too, a notice says whether there is no room or the browser keeps nothing at all (Firefox can block a site's data; the rest of the app works all the same). The first save also asks the browser not to clear the site's data by itself (`navigator.storage.persist`).
- **The list** (`ui/WorldList.tsx`, on the start page). It shows the entries, the one opened last first, and reads them again at every change. It is drawn once the browser has answered for the first time, so that nothing moves, and a hidden `role="status"` line says what was saved, renamed or deleted. Rename and Delete put a form or a question in the place of the world's buttons, for one world at a time, so that an answer never lands on another. A new name saves the world: a name means that it matters. A world opened from here has no link, so it opens on the present, and without its tour.
- **Files** (`saves/files.ts`). Download joins the name and the packed record as they are stored. Open a file hands the file to a worker, which reads its first line, so that a film is refused before it is read, then unpacks and opens it. The world is then kept like any other, under the name in the file. If it was saved here before, it stays saved under its own name.

The history of a kept world never changes. Its pages, its map and its tour are made by the current code. The version it shows, and puts in its links, is the one that made it (`world.generatorVersion`).

## The guard

`packages/core/test/fixtures/worlds/` keeps a small world of every format, made when that format was new; `format-1` comes from generator 0.3.0. `test/save/files.test.ts` opens each with today's code. It compares it with worlds made on the spot, place by place: a field that every new war (or realm, or language) has must be in every war of the old world, with a type that new ones have too. Then it puts every event and cause into words and looks for the stories, which catches a renamed kind of event or cause if the small world has one.

`test/save/lists.test.ts` covers what the small worlds do not contain. It lists every word that worlds saved by 0.4.2 can hold (kinds of events, causes, effects, landmarks and so on), so that the type check fails at one that has been renamed or removed. It also compares the lists that saved numbers point into, such as the laws of succession, the innovations and the biomes, with what they were: they may only grow at their end.
