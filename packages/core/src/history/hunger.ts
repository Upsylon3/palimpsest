/** What a province goes hungry from: the last famine, drought or great winter there. */
import type { SimContext } from "./simulate";
import type { EventType } from "./types";

/** The kinds of events that leave provinces hungry, all those in their `provinces`. */
export const HUNGER: ReadonlySet<EventType> = new Set(["famine", "drought", "great-winter"]);

interface Read {
  /** The events read so far. */
  seen: number;
  /** Per province, the last event of hunger there, -1 for none, and the last year it lasted. */
  event: Int32Array;
  until: Int32Array;
}

const reads = new WeakMap<SimContext["log"], Read>();

/**
 * The event of hunger that `province` still suffers from in `year`: the last there, if it ended at
 * most `after` years ago; -1 for none. A drought ends in the last of its years.
 */
export function hungerAt(ctx: SimContext, province: number, year: number, after: number): number {
  let r = reads.get(ctx.log);
  if (r === undefined) {
    const none = (): Int32Array => new Int32Array(ctx.state.provinceOwner.length).fill(-1);
    reads.set(ctx.log, (r = { seen: 0, event: none(), until: none() }));
  }
  const { events } = ctx.log;
  for (; r.seen < events.length; r.seen++) {
    const e = events.get(r.seen)!;
    if (!HUNGER.has(e.type)) continue;
    const lasted = e.effects.find((f) => f.kind === "hunger");
    const until = e.year + (lasted?.kind === "hunger" ? lasted.years - 1 : 0);
    for (const p of e.provinces) {
      r.event[p] = e.id;
      r.until[p] = until;
    }
  }
  return r.event[province]! >= 0 && year - r.until[province]! <= after ? r.event[province]! : -1;
}
