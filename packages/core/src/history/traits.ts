import type { Prng } from "../rng/prng";
import type { Trait } from "./types";

/** Every trait, in opposite pairs: each even index and the next one are opposites. */
export const TRAITS: readonly Trait[] = [
  "ambitious",
  "content",
  "brave",
  "cautious",
  "pious",
  "worldly",
  "just",
  "harsh",
  "generous",
  "greedy",
  "diligent",
  "idle",
];

/** Each trait's opposite: a character never has both. */
export const OPPOSITE: Readonly<Record<Trait, Trait>> = {
  ambitious: "content",
  content: "ambitious",
  brave: "cautious",
  cautious: "brave",
  pious: "worldly",
  worldly: "pious",
  just: "harsh",
  harsh: "just",
  generous: "greedy",
  greedy: "generous",
  diligent: "idle",
  idle: "diligent",
};

/** The choices a character's traits weigh on. */
export type Decision = "war" | "peace" | "build" | "convert" | "usurp" | "marry-abroad" | "covet";

/**
 * How much each trait multiplies the chance of a decision; a missing entry is 1. Diligent and
 * idle weigh on no decision: they count in elections and usurpations instead.
 */
export const TRAIT_EFFECTS: Readonly<Record<Trait, Partial<Record<Decision, number>>>> = {
  ambitious: { war: 1.8, usurp: 3, build: 1.5 },
  content: { war: 0.5, usurp: 0.3, peace: 1.5, covet: 0.7 },
  brave: { war: 1.3 },
  cautious: { war: 0.7, peace: 1.5 },
  pious: { build: 1.3, convert: 2 },
  worldly: { convert: 0.5, covet: 1.4 },
  just: { war: 0.8 },
  harsh: { war: 1.2 },
  generous: { build: 1.2, covet: 0.6 },
  greedy: { build: 0.7, covet: 1.6 },
  diligent: {},
  idle: {},
};

/** The bounds of a trait factor. */
export const TRAIT_FACTOR_RANGE: readonly [number, number] = [0.2, 5];

/** The product of the traits' factors for `decision`, clamped to `TRAIT_FACTOR_RANGE`. */
export function traitFactor(traits: readonly Trait[], decision: Decision): number {
  let f = 1;
  for (const t of traits) f *= TRAIT_EFFECTS[t][decision] ?? 1;
  return Math.min(TRAIT_FACTOR_RANGE[1], Math.max(TRAIT_FACTOR_RANGE[0], f));
}

/** Traits per character. */
export const TRAITS_PER_CHARACTER = 2;
/** The chance each of a parent's traits passes to a child. */
export const TRAIT_INHERIT = 0.3;

/**
 * Two traits from different opposite pairs. Each trait of each parent (`parents`, father first)
 * passes with chance 0.3 while its pair is free; the rest are drawn uniformly from the traits of
 * the pairs still free. Returned in `TRAITS` order.
 */
export function drawTraits(rng: Prng, parents: readonly (readonly Trait[])[]): Trait[] {
  const out: Trait[] = [];
  const taken = (t: Trait): boolean => out.some((o) => o === t || o === OPPOSITE[t]);
  for (const traits of parents) {
    for (const t of traits) {
      if (out.length < TRAITS_PER_CHARACTER && rng.chance(TRAIT_INHERIT) && !taken(t)) out.push(t);
    }
  }
  while (out.length < TRAITS_PER_CHARACTER) {
    const free = TRAITS.filter((t) => !taken(t));
    out.push(rng.pick(free));
  }
  return out.sort((a, b) => TRAITS.indexOf(a) - TRAITS.indexOf(b));
}
