import { beforeAll, describe, expect, it } from "vitest";
import { worldDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { editable } from "../editable";

let world: World;
let base: string;
beforeAll(() => {
  world = generateWorld({ seed: "palimpsest-golden", size: "tiny" });
  base = worldDigest(world);
});

const changed = (edit: (w: World) => void): string => {
  const copy = editable(world);
  edit(copy);
  return worldDigest(copy);
};

describe("worldDigest society section", () => {
  it("has people to change", () => {
    expect(world.society.peoples.length).toBeGreaterThan(0);
    expect(world.society.history.events.length).toBeGreaterThan(0);
  });

  it.each<[string, (w: World) => void]>([
    ["a people's culture value", (w) => void (w.society.peoples[0]!.culture.martial += 0.01)],
    ["a people's subsistence", (w) => void (w.society.peoples[0]!.culture.subsistence = "fishing")],
    ["a people's origin province", (w) => void (w.society.peoples[0]!.originProvince += 1)],
    ["an event's year", (w) => void (w.society.history.events.get(0)!.year += 1)],
    ["an event's notable flag", (w) => void (w.society.history.events.get(0)!.notable = false)],
    [
      "an event's cause value",
      (w) => {
        const cause = w.society.history.events.get(0)!.causes[0]!;
        if (cause.kind === "condition") cause.value += 1;
      },
    ],
    [
      "a feature name id",
      (w) => void (w.society.features.province[w.society.peoples[0]!.originProvince] = 0),
    ],
    ["a name's gloss", (w) => void (w.society.names[0]!.gloss += "x")],
    ["a language's lexicon", (w) => void (w.society.languages[0]!.lexicon["ford"] += "a")],
    [
      "a snapshot's province population",
      (w) => void (w.society.history.snapshots[0]!.provincePopulation[0]! += 1),
    ],
    [
      "a snapshot's people-alive flag",
      (w) => void (w.society.history.snapshots[0]!.peopleAlive[0] = 0),
    ],
  ])("changes when %s changes", (_what, edit) => {
    expect(changed(edit)).not.toBe(base);
  });

  it("stays the same when nothing changes", () => {
    expect(changed(() => {})).toBe(base);
  });
});
