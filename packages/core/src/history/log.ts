import { GrowingEvents } from "./events";
import type { EventType, HistoryEvent, Subject } from "./types";

/** An event as a system writes it: no id yet, and no subjects or actor unless it has them. */
export type NewEvent = Omit<HistoryEvent, "id" | "subjects" | "actor"> & {
  subjects?: Subject[];
  actor?: number;
};

/**
 * The ordered record of everything that happened. Ids are dense and ascend with (year, order of
 * emission). `add` enforces the rules every reader relies on: an event has at least one cause,
 * a cause that is an event points to an earlier one, and years never go back.
 */
export class EventLog {
  readonly events = new GrowingEvents();

  /**
   * Appends an event and returns its id; subjects default to none and the actor to -1. Throws on
   * no cause, a forward cause or a year going back.
   */
  add(e: NewEvent): number {
    const id = this.events.length;
    if (e.causes.length === 0) {
      throw new Error(`EventLog: ${e.type} in year ${e.year} has no cause`);
    }
    for (const cause of e.causes) {
      if (
        cause.kind === "event" &&
        !(Number.isInteger(cause.event) && cause.event >= 0 && cause.event < id)
      ) {
        throw new Error(
          `EventLog: ${e.type} (event ${id}) has a cause on event ${cause.event}, which is not earlier`,
        );
      }
    }
    const last = id === 0 ? -Infinity : this.events.year(id - 1);
    if (e.year < last) {
      throw new Error(`EventLog: year ${e.year} comes before year ${last} of event ${id - 1}`);
    }
    const { year, type, ...rest } = e;
    this.events.push({ id, year, type, ...rest, subjects: e.subjects ?? [], actor: e.actor ?? -1 });
    return id;
  }
}

/** The latest event of one of `types` that passes `test`, if any. */
export function latestEvent(
  log: EventLog,
  types: ReadonlySet<EventType>,
  test: (e: HistoryEvent) => boolean,
): HistoryEvent | undefined {
  const { events } = log;
  for (let id = events.length - 1; id >= 0; id--) {
    if (!types.has(events.type(id))) continue;
    const e = events.get(id)!;
    if (test(e)) return e;
  }
  return undefined;
}

/** The ids of the events of `year`, the latest in the log, of one of `types`, ascending. */
export function eventsThisYear(
  log: EventLog,
  year: number,
  types: ReadonlySet<EventType>,
): number[] {
  const { events } = log;
  const out: number[] = [];
  for (let id = events.length - 1; id >= 0 && events.year(id) === year; id--) {
    if (types.has(events.type(id))) out.push(id);
  }
  return out.reverse();
}
