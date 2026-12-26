/**
 * The world behind the title of the first screen, at several years of its history. Its pictures
 * lie beside this file; `npm run first-map` draws them anew (see `map-pictures.ts`).
 */
export const FIRST_MAP = {
  name: "Chubtuk",
  seed: "chronicle",
  /** The generator that made the world: another may make another one from the seed. */
  version: "1.3.0",
  years: [300, 700, 1100, 1500],
} as const;

export type FirstMapYear = (typeof FIRST_MAP.years)[number];

/** The two cuts of the map: one for wide windows, one for the upper part of a phone's. */
export type Cut = "wide" | "narrow";
export const CUTS: readonly Cut[] = ["wide", "narrow"];

/** The name of a picture's file. */
export const pictureFile = (cut: Cut, year: FirstMapYear): string => `${cut}-${year}.webp`;
