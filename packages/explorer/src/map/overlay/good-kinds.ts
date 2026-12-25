import type { Good } from "@palimpsest/core";

/**
 * The kinds of goods that share an ink in the trade view, where one for each of them could not be
 * told apart. The inks keep their distance from each other on the parchment, for eyes that do not
 * tell red from green too. A name says what a kind's goods have in common, for the legend.
 */
export const GOOD_KINDS: readonly { name: string; ink: string; goods: readonly Good[] }[] = [
  { name: "Food", ink: "rgb(183,117,7)", goods: ["grain", "livestock", "fish"] },
  { name: "Heavy goods", ink: "rgb(117,134,146)", goods: ["salt", "timber", "stone"] },
  { name: "Ore", ink: "rgb(183,21,56)", goods: ["ore"] },
  { name: "From the wilds", ink: "rgb(79,47,18)", goods: ["furs", "honey", "horses", "ivory"] },
  { name: "Vine and olive", ink: "rgb(111,12,87)", goods: ["wine", "oil"] },
  { name: "Dyes", ink: "rgb(69,102,217)", goods: ["dyes"] },
  {
    name: "Spices and sweets",
    ink: "rgb(2,97,0)",
    goods: ["spices", "incense", "tea", "sugar"],
  },
  { name: "Jewels", ink: "rgb(176,48,170)", goods: ["amber", "pearls", "gems", "silver"] },
  {
    name: "Crafts",
    ink: "rgb(4,102,120)",
    goods: ["cloth", "glass", "silk", "paper", "porcelain", "arms"],
  },
];

/** The place in `GOOD_KINDS` of what a route carries the most of, -1 when it carries nothing. */
export function kindOf(cargo: readonly Good[]): number {
  return GOOD_KINDS.findIndex((k) => k.goods.includes(cargo[0]!));
}
