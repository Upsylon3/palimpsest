import type { EntityRef, World } from "@palimpsest/core";
import type { WorldIndex } from "../../worker/index-build.js";
import { subjectEvents } from "./subject-events.js";

/** The most events the timeline marks for one page. */
export const MARKS_MAX = 40;

/** `n` of `ids`, evenly through the list (ascending ids run with the years). */
function spread(ids: readonly number[], n: number): number[] {
  if (n <= 0) return [];
  if (ids.length <= n) return [...ids];
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(ids[Math.floor(((k + 0.5) * ids.length) / n)]!);
  return out;
}

/**
 * The events the timeline marks for the open page: all of its events when there are at most
 * `MARKS_MAX`, else its notable events first and the rest spread over its years. The world page
 * marks the notable events; with no page open there are none.
 */
export function marksFor(world: World, index: WorldIndex, ref: EntityRef | null): number[] {
  if (ref === null) return [];
  const ids = subjectEvents(index, ref);
  if (ids.length <= MARKS_MAX) return ids;
  const events = world.society.history.events;
  const notable = ids.filter((id) => events[id]?.notable === true);
  if (notable.length >= MARKS_MAX) return spread(notable, MARKS_MAX);
  const rest = ids.filter((id) => events[id]?.notable !== true);
  return [...notable, ...spread(rest, MARKS_MAX - notable.length)];
}
