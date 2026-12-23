# Palimpsest: saved worlds

The owner approved this design on 2026-12-23. It fills in §5.7 of the main design (`2026-12-05-palimpsest-design.md`) and is released as v0.4.1, before milestone 5. A settlement's detail, which §5.7 also keeps, comes with that milestone.

## 1. Intent

A link holds a world's seed, and only the generator that made the world can make it again. An update turns the same seed into another history: seed `palimpsest` has 68 realms and 148 wars in version 0.3.0, and 97 and 235 in 0.4.0, on the same land. Milestone 5 will do that again.

This work keeps the worlds themselves, so that a world you are exploring is never lost or changed under you.

## 2. Goals, non-goals, anti-goals

### Goals

- **A reload brings the same world back**, whatever version made it, without doing anything first.
- **Save** keeps a world until it is deleted.
- **The start page lists the worlds kept**, with a picture and a name.
- **A world travels as a file:** a backup, or a way to give someone the exact world.

### Non-goals

- No account, no server, no sync between devices.
- Not the reader's place: a world opened from the list opens on its present. A link still holds its year, page and view.
- No change to any world.

### Anti-goals (failure even if everything works)

- **A save that stops opening.** An update that forgets the older saves must fail the tests, not the reader.
- **A different world without a word.** Where the exact world is gone, the app says so before it makes another.
- **A slower first look.** Keeping a world must not hold back its map.

## 3. Constraints

- `packages/core` has no DOM. It turns a world into bytes and back; the explorer packs and stores them.
- The site shares its storage with the owner's other sites (one origin), so the database has a name of its own.
- Opening a kept standard world is quicker than making it (3.6 s from click to map).
- No new dependencies.

## 4. Approaches considered

**What is kept.**

- **The whole world**, 9 MB packed for a standard one (33 MB deep). _Chosen._ The terrain is most of it.
- Only the history, about 1 MB, on terrain made again from the seed. Smaller, but any later fix to the terrain would break every save at once.
- The picture of the map, the search index and the stories as well. Opening would be quicker, but an old save would keep old faults: they are made again by the current code.

**When it is kept.**

- **The last five opened by themselves, and more on request.** _Chosen by the owner._ Nobody loses a world by forgetting a button.
- Only on request.

**How it is written.**

- **One JSON text, with the number arrays taken out and laid end to end after it.** _Chosen._ Every value came back identical for four worlds, in 0.1 s.
- The browser's own copy of the objects. No code at all, but no file, no version number and nothing a test can read.
- A layout of its own per record. Smaller by less than a tenth, and every new field would need code.

## 5. What the reader sees

### Reopening

The address already holds the seed, size, length and version of the world on screen. When it opens, the app first looks for exactly that world among those kept:

- **found:** it opens as it was, on the link's year, page and view. A short screen shows its picture and "Opening Uztuli";
- **not found:** it is made from the seed, as today. If the version differs, the notice says so, as today.

The seed line on the map shows the version that made the world, and so does its link.

### Save

A **Save** button stands beside Copy link. Once saved it reads **Saved**. If there is no room, or the browser refuses, a notice above the timeline says so and what to do.

### The start page

Under New world:

```
Your worlds                                      [Open a file]
The last five you opened are kept in this browser, and every one you save.

┌─────────┐  Uztuli
│   map   │  seed "palimpsest" · standard · 1,500 years · v0.4.0
└─────────┘  [Open] [Save] [Rename] [Download] [Delete]
```

- The one opened last comes first. A saved world says "saved" at the end of its line and has no Save button.
- A world is named after its largest land. **Rename** changes that, and saves the world: a name means it matters.
- **Delete** asks once more ("Delete for good"), on the same button.
- **Download** gives `Uztuli.palimpsest`. **Open a file** opens one, from any version up to this one.
- With no world kept yet, only Open a file is there.

A new world and a world from a file open with their tour. One from the list does not: its reader has seen it.

### When a world cannot be opened

The app says why in one sentence: the file is not a Palimpsest world, its data is damaged, or a newer version of the app made it. Where the seed is known it offers to make the world again, and says beforehand if this version will make a different one.

## 6. How it works

### The record

`encodeWorld(world)` gives the format number, the length of the text, the text and the arrays. `decodeWorld(bytes)` reads it back, runs the migrations an older format needs, and refuses a newer one.

`SAVE_FORMAT` counts the changes to what a world holds, not the changes to the worlds: a new generator version alone leaves it as it is. It is one more than the number of migrations, so a migration cannot be added without the format moving with it.

A file is a line of text (`palimpsest {"name":"Uztuli"}`) followed by the packed record. The browser stores the same packed bytes, so a download copies them.

### The guard

The repository keeps a world file of every format. A test opens each one and compares it with a world made that day: every field that all records of a kind have today must be there, with the same type. Adding a field without a migration fails the test, which says what to do.

### Keeping

The worker that made the world sends it to the page, then writes, packs (0.3 s) and stores it, and ends. The page shows the map meanwhile.

The database `palimpsest-worlds` has two stores: `worlds`, a few lines and a small picture each, which the start page reads, and `records`, the packed bytes. The key is the version, size, length and seed: what a link holds. Each change to both happens in one transaction. After a world is stored or opened, those not saved beyond the five opened last are dropped.

If storing fails for want of room, the worlds not saved make way, the one opened longest ago first. Save tries again too, from the world in memory, so a world dropped by another tab can still be kept.

### After an update

The history never changes. Page text, the map's drawing, the search and the choice of stories are made by the current code. How rare a story is stays weighed against the 500 worlds of the current generator.

## 7. Checks

- Unit: a world comes back identical; every kept file opens and has today's fields; which worlds are dropped.
- Browser: a reload brings the world back without making it; Save outlives five newer worlds; a world of version 0.3.0 opens from a file, and again after a reload; rename and delete.
- Measured into `docs/PERFORMANCE.md`: size, time to store and to open, the wait before the map.

## 8. Delivery

Three pull requests: the save format; keeping, reopening and Save; the list and the files. Then v0.4.1.
