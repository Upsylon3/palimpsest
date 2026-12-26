import { generateWorld } from "../src/world/generate";
import type { World } from "../src/world/types";

/**
 * The first of some standard worlds in which `has` holds. What a seed makes changes with every
 * generator, so a test that needs something only some worlds have looks for it.
 */
export function worldWith(has: (world: World) => boolean, seeds = 8): World {
  for (let i = 0; i < seeds; i++) {
    const world = generateWorld({ seed: `with-${i}`, size: "standard" });
    if (has(world)) return world;
  }
  throw new Error(`none of ${seeds} standard worlds has it`);
}
