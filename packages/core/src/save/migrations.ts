/** Turns a world saved in one format into the next, in place or as a new object. */
export type Migration = (world: Record<string, unknown>) => Record<string, unknown>;

/**
 * What older saves need to become today's `World`: entry 0 turns format 1 into format 2, and so on.
 * A change to the fields of `World` adds one at the end (CONTRIBUTING.md says how). One that has
 * been released is never changed or removed, for the worlds saved before it still need it.
 */
export const MIGRATIONS: readonly Migration[] = [
  // Format 2, from 0.5.0 on, has what befalls single places: new kinds of events, causes and
  // effects. A world made before them has none, and needs nothing.
  (world) => world,
  // Format 3, from 1.1.0 on, knows the volcanoes and their names, and how much rain falls. Worlds
  // made before have no volcano, and all the rain that the winds could bring.
  (world) => {
    const { settings, geography, society } = world as {
      settings: Record<string, unknown>;
      geography: Record<string, unknown>;
      society: { features: Record<string, unknown> };
    };
    settings["rain"] = 1;
    geography["volcanoes"] = new Int32Array(0);
    society.features["volcano"] = new Int32Array(0);
    return world;
  },
  // Format 4, from 1.2.0 on, has books. In worlds made before nobody had written any.
  (world) => {
    const { society } = world as { society: { history: Record<string, unknown> } };
    society.history["books"] = [];
    return world;
  },
  // Format 5, from 1.3.0 on, has more goods, the lands of the rare ones, the crafts of towns with
  // the inventions behind them, great roads, and what a route carried over time. Worlds made before knew the
  // first eight goods and fourteen inventions, and noted what a route opened with.
  (world) => {
    const { society } = world as { society: { history: Record<string, unknown> } };
    const { history } = society;
    history["goods"] = 8;
    history["sources"] = [];
    history["crafts"] = [];
    history["roads"] = [];
    const inventions = history["innovations"] as Record<string, unknown>[];
    for (const v of inventions) v["out"] = -1;
    while (inventions.length < 21)
      inventions.push({
        innovation: inventions.length,
        year: -1,
        realm: -1,
        province: -1,
        out: -1,
      });
    for (const route of history["routes"] as Record<string, unknown>[]) {
      route["cargo"] = [{ year: route["opened"], goods: route["goods"] }];
      delete route["goods"];
    }
    return world;
  },
  // Format 6, from 1.4.0 on, has settlements whose plans lie on the map's own shores and rivers.
  // Nothing changed in the world itself.
  (world) => world,
  // Format 7, from 1.5.0 on, records how each reign ended, what each faith asks and what good a war
  // was fought for, and has treasures and canals. Worlds made before say none of it.
  (world) => {
    const { society } = world as { society: { history: Record<string, unknown> } };
    const { history } = society;
    for (const r of history["reigns"] as Record<string, unknown>[])
      r["out"] = (r["end"] as number) >= 0 ? "unknown" : "";
    history["treasures"] = [];
    for (const r of history["religions"] as Record<string, unknown>[]) r["asks"] = [];
    for (const w of history["wars"] as Record<string, unknown>[]) w["good"] = -1;
    for (const l of history["landmarks"] as Record<string, unknown>[]) l["course"] = [];
    return world;
  },
];

/**
 * Counts the changes to what a world holds, and is written first in every save. It has nothing to
 * do with `GENERATOR_VERSION`: a new generator that fills the same fields leaves it as it is.
 */
export const SAVE_FORMAT = MIGRATIONS.length + 1;
