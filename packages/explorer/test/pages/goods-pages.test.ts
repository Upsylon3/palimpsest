import {
  GOODS,
  cargoAt,
  displayName,
  generateWorld,
  roadCourse,
  roadName,
  stateAt,
  type EntityRef,
  type FlatWorld,
  type Good,
  type SentencePart,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { highlightOf } from "../../src/map/highlight/geometry.js";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { createYearStates } from "../../src/state/year-state.js";
import { keyFacts } from "../../src/ui/pages/facts/index.js";
import { subjectEvents } from "../../src/ui/pages/subject-events.js";
import { search } from "../../src/ui/search-index.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";

let world: FlatWorld;
let index: WorldIndex;
beforeAll(() => {
  world = generateWorld({ seed: "sameness-3", size: "standard" });
  index = buildWorldIndex(world);
}, 180_000);

const good = (g: Good): EntityRef => ({ kind: "good", id: GOODS.indexOf(g) });
const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
const factsAt = (ref: EntityRef, year: number): Map<string, string> =>
  new Map(
    keyFacts(world, index, ref, stateAt(world.society.history, year)).map((f) => [
      f.label,
      textOf(f.value),
    ]),
  );

describe("the page of a good", () => {
  it("tells where silk is made in a year, on how many routes it goes, and its history", () => {
    const h = world.society.history;
    const first = h.crafts.find((c) => c.good === "silk")!;
    const town = keyFacts(
      world,
      index,
      { kind: "settlement", id: first.settlement },
      stateAt(h, first.since),
    );
    expect(town.find((f) => f.label === "Known for")).toBeDefined();
    expect(factsAt(good("silk"), 100).get("Made in")).toBe("Nowhere yet");
    expect(factsAt(good("silk"), first.since).get("Made in")).toContain(
      `since Year ${first.since}`,
    );
    const now = stateAt(h, h.years);
    const open = h.routes.filter((r) => now.routeActive[r.id] === 1);
    const carry = open.filter((r) => cargoAt(r, h.years).includes("silk")).length;
    expect(factsAt(good("silk"), h.years).get("Carried by")).toMatch(
      new RegExp(`^${carry} of ${open.length} routes`),
    );
    const types = subjectEvents(index, good("silk")).map((id) => h.events.get(id)!.type);
    for (const type of ["innovation-appeared", "craft-begun", "road-rose"] as const)
      expect(types).toContain(type);
  });

  it("lights every route that takes it along, and a great road its own", () => {
    const h = world.society.history;
    const scene = buildOverlayScene(world);
    const states = createYearStates(world);
    const lit = highlightOf(world, scene, states, good("silk"), h.years);
    expect(lit.routes.length).toBeGreaterThan(3);
    for (const r of lit.routes) expect(cargoAt(h.routes[r]!, h.years)).toContain("silk");
    const road = h.roads.find((r) => r.ended < 0)!;
    const way = highlightOf(world, scene, states, { kind: "road", id: road.id }, h.years);
    expect(way.routes).toHaveLength(roadCourse(road, h.years).stops.length - 1);
    expect(way.rings).toHaveLength(2);
  });

  it("is found by its name, as great roads are by theirs", () => {
    const h = world.society.history;
    const hits = (query: string) => search(index, world, query, h.years, 20).map((x) => x.ref);
    expect(hits("silk")[0]).toEqual(good("silk"));
    expect(search(index, world, "silk", h.years, 1)[0]!.text).toBe("Silk");
    const road = h.roads.find((r) => r.ended < 0)!;
    expect(hits(roadName(world, road.id))[0]).toEqual({ kind: "road", id: road.id });
    expect(hits("roads").every((r) => r.kind === "road")).toBe(true);
    expect(hits("goods").every((r) => r.kind === "good")).toBe(true);
  });
});

describe("the page of a war for a good", () => {
  it("says which of the lands it was fought for the attacker took", () => {
    const { history } = world.society;
    const takenIn = (id: number): number[] =>
      subjectEvents(index, { kind: "war", id })
        .map((e) => history.events.get(e)!)
        .filter((e) => e.type === "province-conquered")
        .map((e) => e.province);
    const war = history.wars.find((w) => w.good >= 0 && takenIn(w.id).includes(w.goal[0]!))!;
    const won = war.goal[0]!;
    const other = world.provinces.provinces.find((p) => !takenIn(war.id).includes(p.id))!.id;
    const foughtFor = (goal: number[]): string => {
      const wars = history.wars.map((w) => (w.id === war.id ? { ...war, goal } : w));
      const told = { ...world, society: { ...world.society, history: { ...history, wars } } };
      const facts = keyFacts(told, index, { kind: "war", id: war.id }, stateAt(history, 1500));
      return textOf(facts.find((f) => f.label === "Fought for")!.value);
    };
    expect(foughtFor([won])).toMatch(/, which the attacker took$/);
    expect(foughtFor([other])).toMatch(/, which the attacker did not get$/);
    const name = displayName(world, { kind: "province", id: won }, 1500);
    expect(foughtFor([other, won])).toMatch(new RegExp(`, of which the attacker took ${name}$`));
  });
});
