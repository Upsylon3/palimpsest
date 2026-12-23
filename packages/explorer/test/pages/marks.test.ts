import { generateWorld, type World } from "@palimpsest/core";
import { beforeAll, expect, test } from "vitest";
import { subjectEvents } from "../../src/ui/pages/subject-events.js";
import { MARKS_MAX, marksFor } from "../../src/ui/pages/marks.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";

let world: World;
let index: WorldIndex;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
  index = buildWorldIndex(world);
});

test("at most 40, notable first", () => {
  const events = world.society.history.events;
  const busy = world.society.history.realms.find(
    (r) => subjectEvents(index, { kind: "realm", id: r.id }).length > MARKS_MAX,
  );
  expect(busy, "a realm with more than 40 events").toBeDefined();
  const ref = { kind: "realm", id: busy!.id } as const;
  const all = subjectEvents(index, ref);
  const notable = all.filter((id) => events[id]!.notable);
  const marks = marksFor(world, index, ref);
  expect(marks).toHaveLength(MARKS_MAX);
  expect(new Set(marks).size).toBe(MARKS_MAX);
  for (const id of marks) expect(all).toContain(id);
  if (notable.length <= MARKS_MAX) {
    expect(marks.slice(0, notable.length)).toEqual(notable);
  }
  // A page with few events marks them all.
  const quiet = world.society.history.realms.find((r) => {
    const n = subjectEvents(index, { kind: "realm", id: r.id }).length;
    return n > 0 && n <= MARKS_MAX;
  })!;
  expect(marksFor(world, index, { kind: "realm", id: quiet.id }).sort((a, b) => a - b)).toEqual(
    subjectEvents(index, { kind: "realm", id: quiet.id }),
  );
});

test("no page, no marks", () => {
  expect(marksFor(world, index, null)).toEqual([]);
});
