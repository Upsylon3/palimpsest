import { worldName, type World, type WorldSize } from "@palimpsest/core";

/** What the app knows of a world kept in this browser without opening it. */
export interface KeptWorld {
  id: string;
  /** Its largest land, until the reader names it. */
  name: string;
  seed: string;
  size: WorldSize;
  years: number;
  /** The generator that made it. */
  version: string;
  /** Kept until the reader deletes it, rather than only among the last few opened. */
  saved: boolean;
  /** When it was last opened, ms. */
  opened: number;
  /** The whole map in the present, small, as a data URL; null where a worker cannot draw. */
  picture: string | null;
}

/** How many worlds are kept that the reader did not save. */
export const KEPT_UNSAVED = 5;

/** What tells one world from another: all a link says of the world it was copied from. */
export function worldId(w: Pick<KeptWorld, "version" | "size" | "years" | "seed">): string {
  return `${w.version}/${w.size}/${w.years}/${w.seed}`;
}

/** Whether a version is still in the making (0.5.0-dev): what it makes of a seed changes daily. */
export const isInTheMaking = (version: string): boolean => version.includes("-");

/** The longest name a reader can give a world, in characters. */
export const NAME_LIMIT = 80;

/** A name on one line and not too long; empty when there is nothing in it. */
export const cleanName = (name: string): string =>
  [...name.replace(/\s+/g, " ").trim()].slice(0, NAME_LIMIT).join("");

/** The entry of a world opened just now, not saved and without a picture. */
export function keptWorldOf(world: World, called = ""): KeptWorld {
  const { seed, size, historyYears: years } = world.settings;
  const version = world.generatorVersion;
  const id = worldId({ version, size, years, seed });
  const name = cleanName(called) || worldName(world);
  const opened = Date.now();
  return { id, name, seed, size, years, version, saved: false, opened, picture: null };
}

/** The ids of the worlds to let go of: those not saved, beyond the ones opened last. */
export function surplus(worlds: readonly KeptWorld[]): string[] {
  return worlds
    .filter((w) => !w.saved)
    .sort((a, b) => b.opened - a.opened)
    .slice(KEPT_UNSAVED)
    .map((w) => w.id);
}
