import { describe, expect, it } from "vitest";
import { stateAt } from "../../src/history/state";
import { chronicleOf, countAt, idAt } from "../../src/stories/chronicle";
import { governmentAt } from "../../src/text/entity";
import { generateWorld } from "../../src/world/generate";

describe("the chronicle", () => {
  it("agrees with the state of any year: owners, peoples, faiths, sizes, overlords and governments", () => {
    for (const seed of ["chronicle-1", "chronicle-2"]) {
      const world = generateWorld({ seed, size: "tiny" });
      const h = world.society.history;
      const c = chronicleOf(world);
      for (const year of [0, 37, 150, 251, h.years]) {
        const s = stateAt(h, year);
        const what = `${seed}, year ${year}`;
        expect(
          c.owners.map((list) => idAt(list, year)),
          what,
        ).toEqual([...s.provinceOwner]);
        expect(
          c.peoples.map((list) => idAt(list, year)),
          what,
        ).toEqual([...s.provincePeople]);
        expect(
          c.faiths.map((list) => idAt(list, year)),
          what,
        ).toEqual([...s.provinceReligion]);
        expect(
          c.overlords.map((list) => idAt(list, year)),
          what,
        ).toEqual([...s.realmOverlord]);
        const held = h.realms.map((r) => s.provinceOwner.filter((o) => o === r.id).length);
        expect(
          c.sizes.map((list) => countAt(list, year)),
          what,
        ).toEqual(held);
        const standing = h.realms.filter((r) => s.realmAlive[r.id] === 1).map((r) => r.id);
        expect(
          standing.map((r) => governmentAt(h, r, year)),
          what,
        ).toEqual(standing.map((r) => s.realmGovernment[r]));
        expect(c.settled[year], what).toBe(s.provincePeople.filter((p) => p >= 0).length);
      }
    }
  });

  it("gives the events of some types in the order of the log", () => {
    const world = generateWorld({ seed: "chronicle-1", size: "tiny" });
    const { events } = world.society.history;
    const wanted = events.filter((e) => e.type === "realm-fell" || e.type === "realm-founded");
    expect(wanted.length).toBeGreaterThan(1);
    expect(chronicleOf(world).of("realm-founded", "realm-fell")).toEqual(wanted);
    expect(chronicleOf(world).of()).toEqual([]);
  });
});
