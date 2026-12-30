import {
  chosenSettings,
  isRound,
  worldName,
  type ChosenSettings,
  type World,
  type WorldSize,
} from "@palimpsest/core";
import { writeChosen } from "./chosen-settings.js";

/** What the app knows of a world kept in this browser without opening it. */
export interface KeptWorld {
  id: string;
  /** Its largest land, until the reader names it. */
  name: string;
  seed: string;
  size: WorldSize;
  years: number;
  /** The settings it does not have from its seed; left out when there are none. */
  chosen?: ChosenSettings;
  /** The generator that made it. */
  version: string;
  /** Kept until the reader deletes it, rather than only among the last few opened. */
  saved: boolean;
  /** When it was last opened, ms. */
  opened: number;
  /** The whole map in the present, small, as a data URL; null where a worker cannot draw. */
  picture: string | null;
}

/** How many worlds are kept that the reader did not save, and how many planets besides them. */
export const KEPT_UNSAVED = 5;
export const KEPT_PLANETS = 2;

/** What it takes to make a world again: all a link says of the world it was copied from. */
export type Recipe = Pick<KeptWorld, "seed" | "size" | "years" | "chosen" | "version">;

export function recipeOf(world: World): Recipe {
  const { seed, size, historyYears: years } = world.settings;
  const { generatorVersion: version } = world;
  const chosen = chosenSettings(world.settings, version);
  return { seed, size, years, ...(Object.keys(chosen).length === 0 ? {} : { chosen }), version };
}

/** What tells one world from another. The seed comes last, since it can hold anything. */
export function worldId({ version, size, years, chosen, seed }: Recipe): string {
  const asked = writeChosen(chosen).map(([name, value]) => `${name}=${value}`);
  return `${version}/${size}/${years}${asked.length === 0 ? "" : `?${asked.join("&")}`}/${seed}`;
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
  const recipe = recipeOf(world);
  const name = cleanName(called) || worldName(world);
  const opened = Date.now();
  return { ...recipe, id: worldId(recipe), name, saved: false, opened, picture: null };
}

/** The ids of the worlds to let go of: those not saved, beyond the ones opened last. */
export function surplus(worlds: readonly KeptWorld[]): string[] {
  const unsaved = worlds.filter((w) => !w.saved).sort((a, b) => b.opened - a.opened);
  const beyond = (of: readonly KeptWorld[], kept: number): string[] =>
    of.slice(kept).map((w) => w.id);
  return [
    ...beyond(
      unsaved.filter((w) => !isRound(w.size)),
      KEPT_UNSAVED,
    ),
    ...beyond(
      unsaved.filter((w) => isRound(w.size)),
      KEPT_PLANETS,
    ),
  ];
}
