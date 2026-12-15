import type { HistoryEvent } from "./types";

/**
 * The ordered record of everything that happened. Ids are dense and ascend with (year, order of
 * emission). `add` enforces the rules every reader relies on: an event has at least one cause,
 * a cause that is an event points to an earlier one, and years never go back.
 */
export class EventLog {
  readonly events: HistoryEvent[] = [];

  /**
   * Appends an event and returns its id; `characters` and `dynasties` default to empty lists.
   * Throws on no cause, a forward cause or a year going back.
   */
  add(
    e: Omit<HistoryEvent, "id" | "characters" | "dynasties"> &
      Partial<Pick<HistoryEvent, "characters" | "dynasties">>,
  ): number {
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
    const last = this.events[id - 1];
    if (last !== undefined && e.year < last.year) {
      throw new Error(`EventLog: year ${e.year} comes before year ${last.year} of event ${id - 1}`);
    }
    this.events.push({ ...e, characters: e.characters ?? [], dynasties: e.dynasties ?? [], id });
    return id;
  }
}
