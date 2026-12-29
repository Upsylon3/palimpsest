import { generateWorld, stateAt, type FlatWorld, type YearState } from "@palimpsest/core";

/**
 * The first of some worlds in whose present `has` holds. What a seed makes changes with every
 * generator, so a test that needs something only some worlds have looks for it, beginning with
 * number `first`, which had it when the test was written.
 */
export function worldWith(
  size: "tiny" | "standard",
  has: (present: YearState, world: FlatWorld) => boolean,
  first = 0,
): FlatWorld {
  for (let i = 0; i < 12; i++) {
    const world = generateWorld({ seed: `with-${(first + i) % 12}`, size, historyYears: 1500 });
    if (has(stateAt(world.society.history, 1500), world)) return world;
  }
  throw new Error(`none of these ${size} worlds has it`);
}

/** A small world with at least three realms in its present, and a folk faith somebody still holds. */
export const worldOfRealms = (): FlatWorld =>
  worldWith("tiny", (s, { society: { history } }) => {
    const realms = new Set(s.provinceOwner.filter((r) => r >= 0));
    return (
      realms.size >= 3 &&
      s.provinceReligion.some((r) => r >= 0 && history.religions[r]!.origin === "folk")
    );
  });
