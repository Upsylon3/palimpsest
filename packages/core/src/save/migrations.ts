/** Turns a world saved in one format into the next, in place or as a new object. */
export type Migration = (world: Record<string, unknown>) => Record<string, unknown>;

/**
 * What older saves need to become today's `World`: entry 0 turns format 1 into format 2, and so on.
 * A change to the fields of `World` adds one at the end (CONTRIBUTING.md says how). One that has
 * been released is never changed or removed, for the worlds saved before it still need it.
 */
export const MIGRATIONS: readonly Migration[] = [];

/**
 * Counts the changes to what a world holds, and is written first in every save. It has nothing to
 * do with `GENERATOR_VERSION`: a new generator that fills the same fields leaves it as it is.
 */
export const SAVE_FORMAT = MIGRATIONS.length + 1;
