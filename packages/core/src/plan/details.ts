import { createStreams } from "../rng/streams";
import type { World } from "../world/types";
import { familiesOf, type Family } from "./families";
import { legendsOf, type Legend } from "./legends";
import { createPlan, type Plan } from "./plan";

/** All that is made of a settlement when it is first opened, and kept from then on. */
export interface Details {
  plan: Plan;
  families: Family[];
  legends: Legend[];
}

/** The plan of a settlement, with the families that live on it and what the place tells. */
export function createDetails(world: World, settlement: number): Details {
  const plan = createPlan(world, settlement);
  const streams = createStreams(`${world.settings.seed}/plan/${settlement}`);
  const families = familiesOf(world, plan, streams);
  return { plan, families, legends: legendsOf(world, plan, families, streams) };
}
