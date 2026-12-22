import { EVENT_LABELS } from "@palimpsest/core";
import { expect, test } from "vitest";
import { EVENT_FILTER_OF, EVENT_FILTERS } from "../../src/ui/pages/event-filters.js";

test("every event type has a filter", () => {
  // The record's keys are checked against EventType when it compiles; this checks the running
  // list too, so a type core adds later cannot slip through as "all" only.
  expect(Object.keys(EVENT_FILTER_OF).sort()).toEqual(Object.keys(EVENT_LABELS).sort());
  const kinds = EVENT_FILTERS.map((f) => f.filter).filter((f) => f !== "all");
  for (const filter of Object.values(EVENT_FILTER_OF)) expect(kinds).toContain(filter);
  // Each filter but "all" keeps some kind of event.
  for (const kind of kinds) expect(Object.values(EVENT_FILTER_OF)).toContain(kind);
});
