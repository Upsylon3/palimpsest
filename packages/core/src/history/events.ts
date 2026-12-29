import { Listed, type List } from "../list/list";
import { ListWriter, PackedList, pack, recordOf, type Source } from "../list/packed-list";
import type { EventType, HistoryEvent } from "./types";

/** The log as its readers see it. Its events are never changed. */
export interface Events extends List<HistoryEvent> {
  /** The year and the type of an event are read without the rest of it, which is a lot quicker. */
  year(id: number): number;
  type(id: number): EventType;
  /** The events of these types, in the order of the log. */
  of(...types: EventType[]): HistoryEvent[];
}

/** Where an event's year and type stand in the pool, after the number of its shape and its id. */
const YEAR = 2;
const TYPE = 3;

const yearOf = ({ pool, start }: Source, id: number): number => pool[start[id]! + YEAR]!;
const typeOf = ({ pool, start, strings }: Source, id: number): EventType =>
  strings[pool[start[id]! + TYPE]!] as EventType;

/** Those of the first `length` events in `from` that are of one of `types`. */
function eventsOf(from: Source, length: number, types: readonly EventType[]): HistoryEvent[] {
  const { pool, start, strings } = from;
  const wanted = new Set(types.map((type) => strings.indexOf(type)));
  const out: HistoryEvent[] = [];
  for (let id = 0; id < length; id++) {
    if (wanted.has(pool[start[id]! + TYPE]!)) out.push(recordOf(from, id) as HistoryEvent);
  }
  return out;
}

/** The log of a finished history. */
export class EventList extends PackedList<HistoryEvent> implements Events {
  static of(events: Iterable<HistoryEvent>): EventList {
    return new EventList(pack(events));
  }

  year(id: number): number {
    return yearOf(this, id);
  }

  type(id: number): EventType {
    return typeOf(this, id);
  }

  of(...types: EventType[]): HistoryEvent[] {
    return eventsOf(this, this.length, types);
  }
}

/** At least this many of the latest events are objects while history runs: it asks for them most. */
export const WINDOW = 2048;

/** The log while history runs: the older events are numbers already. */
export class GrowingEvents extends Listed<HistoryEvent> implements Events {
  private readonly packed = new ListWriter();
  private latest: HistoryEvent[] = [];

  get length(): number {
    return this.packed.length + this.latest.length;
  }

  get(id: number): HistoryEvent | undefined {
    const { length } = this.packed;
    if (id >= length) return this.latest[id - length];
    return recordOf(this.packed, id) as HistoryEvent | undefined;
  }

  year(id: number): number {
    const { length } = this.packed;
    return id >= length ? this.latest[id - length]!.year : yearOf(this.packed, id);
  }

  type(id: number): EventType {
    const { length } = this.packed;
    return id >= length ? this.latest[id - length]!.type : typeOf(this.packed, id);
  }

  of(...types: EventType[]): HistoryEvent[] {
    const latest = this.latest.filter((e) => types.includes(e.type));
    return [...eventsOf(this.packed, this.packed.length, types), ...latest];
  }

  /** Appends `{ id, year, type, ...rest }`: the first three in this order. */
  push(event: HistoryEvent): void {
    this.latest.push(event);
    if (this.latest.length === 2 * WINDOW) this.packAll(this.latest.splice(0, WINDOW));
  }

  /** The whole log as numbers. */
  finish(): EventList {
    this.packAll(this.latest.splice(0));
    return new EventList(this.packed.finish());
  }

  private packAll(events: readonly HistoryEvent[]): void {
    for (const event of events) this.packed.add(event);
  }
}
