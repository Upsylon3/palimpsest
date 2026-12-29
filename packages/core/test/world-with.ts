import type { HistoryEvent } from "../src/history/types";
import { generateWorld } from "../src/world/generate";
import type { WorldSettingsInput } from "../src/world/settings";
import type { World } from "../src/world/types";

/**
 * The first of some standard worlds in which `has` holds. What a seed makes changes with every
 * generator, so a test that needs something only some worlds have looks for it, beginning with
 * `likely`, the seeds that had it when the test was written.
 */
export function worldWith(
  has: (world: World) => boolean,
  likely: readonly string[] = [],
  others = 8,
): World {
  const found = (worlds: readonly World[]) => has(worlds.at(-1)!);
  return worldsWith({ size: "standard" }, likely, found, likely.length + others).at(-1)!;
}

/**
 * Worlds one after another until they have enough of what a test needs together: first those of
 * `likely`, the seeds that had it when the test was written, then others.
 */
export function worldsWith(
  settings: Omit<WorldSettingsInput, "seed">,
  likely: readonly string[],
  enough: (worlds: readonly World[]) => boolean,
  most = 30,
): World[] {
  const worlds: World[] = [];
  for (let i = 0; i < most; i++) {
    worlds.push(generateWorld({ ...settings, seed: likely[i] ?? `with-${i - likely.length}` }));
    if (enough(worlds)) return worlds;
  }
  throw new Error(`${most} worlds do not have it`);
}

/** How many events of these worlds are what a test needs. */
export const countEvents = (worlds: readonly World[], is: (e: HistoryEvent) => boolean): number =>
  worlds.reduce((n, w) => n + w.society.history.events.filter(is).length, 0);
