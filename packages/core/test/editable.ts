import type { Events } from "../src/history/events";
import type { EventType, HistoryEvent } from "../src/history/types";
import { ObjectList } from "../src/list/list";
import type { World } from "../src/world/types";

/** A log of objects: what a test changes in one of its events stays changed. */
export class LooseEvents extends ObjectList<HistoryEvent> implements Events {
  year(id: number): number {
    return this.get(id)!.year;
  }

  type(id: number): EventType {
    return this.get(id)!.type;
  }

  of(...types: EventType[]): HistoryEvent[] {
    return this.filter((e) => types.includes(e.type));
  }
}

/** A copy of `world` that a test may change all over, its events and characters too. */
export function editable(world: World): World {
  const copy = structuredClone(world);
  const { history } = copy.society;
  history.events = new LooseEvents([...world.society.history.events]);
  history.characters = new ObjectList([...world.society.history.characters]);
  return copy;
}
