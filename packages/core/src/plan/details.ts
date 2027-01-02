import type { Waters } from "../lines/waters";
import { createStreams } from "../rng/streams";
import type { FlatWorld } from "../world/types";
import { familiesOf, type Family } from "./families";
import { legendsOf, type Legend } from "./legends";
import { createPlan, type Plan } from "./plan";

/** All that is made of a settlement when it is first opened, and kept from then on. */
export interface Details {
  plan: Plan;
  families: Family[];
  legends: Legend[];
}

/**
 * The plan of a settlement, with the families that live on it and what the place tells. `waters`
 * are the shores and rivers of the map, from whoever has them, and `homes` what grows where each
 * people comes from, for a sheet of a planet (`createPlan`).
 */
export function createDetails(
  world: FlatWorld,
  settlement: number,
  waters?: Waters,
  homes?: Uint8Array,
): Details {
  const plan = createPlan(world, settlement, waters, homes);
  const streams = createStreams(`${world.settings.seed}/plan/${settlement}`);
  const families = familiesOf(world, plan, streams);
  return { plan, families, legends: legendsOf(world, plan, families, streams) };
}
