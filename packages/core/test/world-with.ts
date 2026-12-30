import { expect } from "vitest";
import { checkHistoryInvariants } from "../src/history/invariants";
import type { HistoryEvent } from "../src/history/types";
import { generateWorld } from "../src/world/generate";
import { checkGeographyInvariants } from "../src/world/invariants";
import type { FlatSize, WorldSettingsInput } from "../src/world/settings";
import type { FlatWorld, World } from "../src/world/types";
import { checkProvinces } from "./provinces/structure";

/**
 * The first of some standard worlds in which `has` holds. What a seed makes changes with every
 * generator, so a test that needs something only some worlds have looks for it, beginning with
 * `likely`, the seeds that had it when the test was written.
 */
export function worldWith(
  has: (world: FlatWorld) => boolean,
  likely: readonly string[] = [],
  others = 8,
): FlatWorld {
  const found = (worlds: readonly FlatWorld[]) => has(worlds.at(-1)!);
  return worldsWith({ size: "standard" }, likely, found, likely.length + others).at(-1)!;
}

/**
 * Worlds one after another until they have enough of what a test needs together: first those of
 * `likely`, the seeds that had it when the test was written, then others.
 */
export function worldsWith(
  settings: Omit<WorldSettingsInput, "seed"> & { size: FlatSize },
  likely: readonly string[],
  enough: (worlds: readonly FlatWorld[]) => boolean,
  most = 30,
): FlatWorld[] {
  const worlds: FlatWorld[] = [];
  for (let i = 0; i < most; i++) {
    worlds.push(generateWorld({ ...settings, seed: likely[i] ?? `with-${i - likely.length}` }));
    if (enough(worlds)) return worlds;
  }
  throw new Error(`${most} worlds do not have it`);
}

/** How many events of these worlds are what a test needs. */
export const countEvents = (worlds: readonly World[], is: (e: HistoryEvent) => boolean): number =>
  worlds.reduce((n, w) => n + w.society.history.events.filter(is).length, 0);

/** Fails with the seed and every rule of the geography, the history and the provinces it breaks. */
export function checkWorld(world: World): void {
  const broken = [...checkGeographyInvariants(world), ...checkHistoryInvariants(world)];
  const seed = `seed ${world.settings.seed}`;
  expect(broken.map((v) => `${v.code}: ${v.message}`).join("\n"), seed).toBe("");
  checkProvinces(world);
}
