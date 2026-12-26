import {
  displayName,
  ownersOf,
  stateAt,
  type EntityRef,
  type SentencePart,
  type Treasure,
  type World,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { keyFacts, ownerRows, type Fact } from "../../src/ui/pages/facts/index.js";
import { search } from "../../src/ui/search-index.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";
import { worldWith } from "../world-with.js";

let world: World;
let index: WorldIndex;
let t: Treasure;

/** One that at least three courts had, the last of them to this day. */
const travelled = (w: World): Treasure | undefined =>
  w.society.history.treasures.find((x) => {
    const owners = ownersOf(w.society.history, x);
    return owners.length > 2 && owners.at(-1)!.until < 0 && owners.at(-1)!.realm >= 0;
  });

beforeAll(() => {
  world = worldWith("tiny", (_, w) => travelled(w) !== undefined);
  index = buildWorldIndex(world);
  t = travelled(world)!;
}, 120_000);

const factsAt = (ref: EntityRef, year: number): Fact[] =>
  keyFacts(world, index, ref, stateAt(world.society.history, year));
const linked = (facts: Fact[], label: string): number[] =>
  (facts.find((f) => f.label === label)?.value ?? []).flatMap((p) =>
    typeof p !== "string" && "ref" in p ? [p.ref.id] : [],
  );
const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

describe("treasures", () => {
  it("have a page that names everybody who had them, and are named where they lie", () => {
    const h = world.society.history;
    const now = ownersOf(h, t).at(-1)!;
    const facts = factsAt({ kind: "treasure", id: t.id }, h.years);
    expect(linked(facts, "Lies in")).toEqual([now.settlement]);
    expect(linked(facts, "Belongs to")).toEqual([now.realm]);
    expect(
      linked(factsAt({ kind: "settlement", id: now.settlement }, h.years), "Treasures"),
    ).toContain(t.id);
    expect(linked(factsAt({ kind: "realm", id: now.realm }, h.years), "Treasures")).toContain(t.id);
    const rows = ownerRows(world, t.id, h.years);
    const had = rows.filter((r) => !r.lost);
    expect(had).toHaveLength(ownersOf(h, t).length);
    expect(textOf(had.at(-1)!.parts)).toMatch(/since Year \d+/);
    // In the year it was made it had one owner, and the page knows of no other.
    expect(ownerRows(world, t.id, t.made)).toHaveLength(1);
  });

  it("are found by name and by kind", () => {
    const { years } = world.society.history;
    const ref = { kind: "treasure" as const, id: t.id };
    const name = displayName(world, ref, years);
    expect(search(index, world, name, years, 50).map((x) => x.ref)).toContainEqual(ref);
    expect(search(index, world, t.kind, years, 50).map((x) => x.ref)).toContainEqual(ref);
    expect(search(index, world, "treasures", years, 50).length).toBeGreaterThan(0);
  });
});
