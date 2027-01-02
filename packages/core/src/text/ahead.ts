import { suited } from "../history/goods";
import { lords } from "../history/owners";
import { losses } from "../plan/record";
import { contests } from "../records/contests";
import { chronicles } from "../stories/chronicle";
import type { World } from "../world/types";
import { pasts } from "./context";

/**
 * Works out what the pages of a finished world need of its whole record, a few ms at a time, for
 * whoever has the time before the first of them is opened. A page that comes earlier works out the
 * rest of what it needs.
 */
export function* readAhead(world: World): Generator<void, void> {
  yield* chronicles.ahead(world);
  yield* pasts.ahead(world);
  yield* suited.ahead(world);
  yield* losses.ahead(world.society.history);
  yield* lords.ahead(world.society.history);
  yield* contests.ahead(world);
}
