import { describe, expect, it } from "vitest";
import { WINDOW } from "../../src/history/events";
import { EventLog } from "../../src/history/log";
import type { NewEvent } from "../../src/history/log";
import type { Cause, EventType, HistoryEvent } from "../../src/history/types";

const fertile: Cause = {
  kind: "condition",
  code: "fertile-land",
  province: 0,
  realm: -1,
  people: 0,
  value: 0.8,
};

function event(year: number, causes: Cause[] = [fertile]): NewEvent {
  return {
    year,
    type: "people-founded",
    province: 0,
    cell: 0,
    realms: [],
    peoples: [0],
    settlements: [],
    wars: [],
    provinces: [0],
    causes,
    effects: [],
    notable: true,
  };
}

describe("EventLog", () => {
  it("gives dense ascending ids and stores the events", () => {
    const log = new EventLog();
    const ids = [0, 0, 3, 3, 10].map((y) => log.add(event(y)));
    expect(ids).toEqual([0, 1, 2, 3, 4]);
    expect(log.events.map((e) => e.id)).toEqual([0, 1, 2, 3, 4]);
    expect(log.events.map((e) => e.year)).toEqual([0, 0, 3, 3, 10]);
  });

  it("keeps every event as it was, when it has become numbers too", () => {
    const types: EventType[] = ["battle", "famine", "peace"];
    const log = new EventLog();
    const all: HistoryEvent[] = [];
    for (let id = 0; id < 3 * WINDOW + 7; id++) {
      const e = { ...event(id >> 1), type: types[id % 3]!, realms: [id % 5] };
      log.add(e);
      all.push({ ...e, id, subjects: [], actor: -1 });
    }
    const some = [0, 5, WINDOW, all.length - 1];
    const battles = all.filter((e) => e.type === "battle");
    for (const events of [log.events, log.events.finish()]) {
      expect(events.length).toBe(all.length);
      expect([...events]).toEqual(all);
      expect(events.get(-1)).toBeUndefined();
      expect(events.get(all.length)).toBeUndefined();
      expect(some.map((id) => events.year(id))).toEqual(some.map((id) => all[id]!.year));
      expect(some.map((id) => events.type(id))).toEqual(some.map((id) => all[id]!.type));
      expect(events.of("battle")).toEqual(battles);
      expect(events.of("peace", "battle")).toEqual(all.filter((e) => e.type !== "famine"));
    }
  });

  it("accepts a cause on an earlier event", () => {
    const log = new EventLog();
    log.add(event(0));
    expect(() => log.add(event(1, [{ kind: "event", event: 0 }]))).not.toThrow();
  });

  it("throws on a cause to a later id, to itself or to a missing event", () => {
    const log = new EventLog();
    log.add(event(0));
    expect(() => log.add(event(1, [{ kind: "event", event: 1 }]))).toThrow(/not earlier/);
    expect(() => log.add(event(1, [{ kind: "event", event: 5 }]))).toThrow(/not earlier/);
    expect(() => log.add(event(1, [{ kind: "event", event: -1 }]))).toThrow(/not earlier/);
    expect(log.events).toHaveLength(1);
  });

  it("throws on a year before the last event's year", () => {
    const log = new EventLog();
    log.add(event(5));
    expect(() => log.add(event(4))).toThrow(/before year 5/);
    expect(() => log.add(event(5))).not.toThrow();
  });

  it("throws on an event without causes, even a founding", () => {
    const log = new EventLog();
    expect(() => log.add(event(0, []))).toThrow(/no cause/);
    expect(() => log.add(event(0))).not.toThrow();
  });
});
