import { expect, it, vi } from "vitest";
import {
  generateWorld,
  goodsOf,
  lordsOf,
  peopleOf,
  readAhead,
  recordsAt,
  stateAt,
  type World,
} from "../../src/index";
import { factAbout } from "../../src/text/context";

it("reads the whole log before anybody asks, and gives the same as when it is asked", () => {
  const world = generateWorld({ seed: "ahead", size: "tiny" });
  const { history } = world.society;
  const { events, years } = history;
  const now = stateAt(history, years);
  const asked = (of: World): unknown => [
    recordsAt(of, now),
    history.settlements.map((s) => peopleOf(of.society.history, s.id, s.founded, years)),
    events.of("battle", "raid", "realm-founded").map((e) => factAbout(of, e, "")),
    world.provinces.provinces.map(({ id }) => [
      lordsOf(of.society.history, id),
      goodsOf(of, id, now),
    ]),
  ];
  /** The same world to look at, of which nothing is known yet. */
  const fresh = (): World => ({
    ...world,
    provinces: { ...world.provinces },
    society: { ...world.society, history: { ...history } },
  });
  const plain = asked(fresh());

  // Whoever asks while it is being read gets the rest at once.
  const half = fresh();
  const reading = readAhead(half);
  for (let i = 0; i < 20; i++) expect(reading.next().done).toBe(false);
  expect(asked(half)).toEqual(plain);
  expect([...reading]).toEqual([]);

  const read = fresh();
  expect([...readAhead(read)].length).toBeGreaterThan(years);
  const get = vi.spyOn(events, "get");
  expect(asked(read)).toEqual(plain);
  expect(get.mock.calls.length).toBeLessThan(events.length / 2);
});
