import type { Good } from "@palimpsest/core";

/**
 * The kinds of goods that share an ink in the trade view, where one for each of them could not be
 * told apart. The inks keep their distance from each other on the parchment, for eyes that do not
 * tell red from green too.
 */
export const GOOD_KINDS: readonly { ink: string; goods: readonly Good[] }[] = [
  { ink: "rgb(183,117,7)", goods: ["grain", "livestock", "fish"] },
  { ink: "rgb(117,134,146)", goods: ["salt", "timber", "stone"] },
  { ink: "rgb(183,21,56)", goods: ["ore"] },
  { ink: "rgb(79,47,18)", goods: ["furs", "honey", "horses", "ivory"] },
  { ink: "rgb(111,12,87)", goods: ["wine", "oil"] },
  { ink: "rgb(69,102,217)", goods: ["dyes"] },
  { ink: "rgb(2,97,0)", goods: ["spices", "incense", "tea", "sugar"] },
  { ink: "rgb(176,48,170)", goods: ["amber", "pearls", "gems", "silver"] },
  { ink: "rgb(4,102,120)", goods: ["cloth", "glass", "silk", "paper", "porcelain", "arms"] },
];

/** The place in `GOOD_KINDS` of what a route carries the most of, -1 when it carries nothing. */
export function kindOf(cargo: readonly Good[]): number {
  return GOOD_KINDS.findIndex((k) => k.goods.includes(cargo[0]!));
}
