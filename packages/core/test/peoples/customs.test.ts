import { beforeAll, describe, expect, it } from "vitest";
import { generateLanguage } from "../../src/language/lexicon";
import { nameSkeleton } from "../../src/language/names";
import { customsFor } from "../../src/peoples/customs";
import { createStreams } from "../../src/rng/streams";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

let worlds: World[];
let standard: World;
beforeAll(() => {
  worlds = [0, 1, 2, 3, 4].map((i) => generateWorld({ seed: `variety-${i}`, size: "tiny" }));
  // 1 500 years: tiny worlds and shorter standard ones rarely split, and daughters are the point.
  standard = generateWorld({ seed: "palimpsest", size: "standard", historyYears: 1500 });
  worlds.push(standard);
}, 300_000);

describe("customs and given names", () => {
  it("gives every founding and daughter people customs and 30 + 30 given names", () => {
    let daughters = 0;
    for (const world of worlds) {
      const { peoples, names } = world.society;
      for (const people of peoples) {
        if (people.parent >= 0) daughters++;
        expect(["never", "lacking-sons", "equal"]).toContain(people.customs.women);
        expect(["compound", "single"]).toContain(people.customs.naming);
        expect([0, 1, 2]).toContain(people.customs.succession);
        expect(people.givenNames.male).toHaveLength(30);
        expect(people.givenNames.female).toHaveLength(30);
        for (const id of [...people.givenNames.male, ...people.givenNames.female]) {
          const record = names[id]!;
          expect(record.kind).toBe("person");
          expect(record.languageId).toBe(people.languageId);
          expect(record.concepts.length).toBeGreaterThan(0);
        }
      }
    }
    expect(daughters).toBeGreaterThan(0);
  });

  it("coins a daughter's names from its parent's concepts", () => {
    // A cognate that comes out identical to its parent's name is taken, so the book swaps one of
    // its concepts: most names keep their parent's concepts, never all of them can.
    let same = 0;
    let total = 0;
    for (const world of worlds) {
      const { peoples, names } = world.society;
      for (const people of peoples) {
        if (people.parent < 0) continue;
        const parent = peoples[people.parent]!;
        for (const sex of ["male", "female"] as const) {
          parent.givenNames[sex].forEach((id, i) => {
            const own = names[people.givenNames[sex][i]!]!;
            total++;
            if (own.concepts.join(" ") === names[id]!.concepts.join(" ")) same++;
            expect(own.text).not.toBe(names[id]!.text);
          });
        }
      }
    }
    expect(total).toBeGreaterThanOrEqual(240);
    expect(same / total).toBeGreaterThanOrEqual(0.75);
  });

  it("never lets a woman's name share a skeleton with a man's", () => {
    for (const world of worlds) {
      const { peoples, names } = world.society;
      const men = new Set(
        peoples.flatMap((p) => p.givenNames.male.map((id) => nameSkeleton(names[id]!.text))),
      );
      for (const p of peoples) {
        for (const id of p.givenNames.female) {
          expect(men.has(nameSkeleton(names[id]!.text))).toBe(false);
        }
      }
    }
  });

  it("draws the same customs whatever the other streams do", () => {
    const people = standard.society.peoples[0]!;
    const lang = generateLanguage(0, 0, createStreams("cu")("language"));
    const a = customsFor(people, createStreams("cu")("customs.0"), lang);
    const b = customsFor(people, createStreams("cu")("customs.0"), lang);
    expect(b).toEqual(a);
  });

  it("keeps the people founding draws", () => {
    // Read once from 0.3.0-alpha.1, before customs existed: founding draws must not move.
    const founders = standard.society.peoples.filter((p) => p.parent < 0);
    expect(founders.map((p) => p.originProvince)).toEqual([404, 68, 260]);
    expect(founders[0]!.culture).toEqual({
      subsistence: "farming",
      seafaring: 0.6563966431109041,
      martial: 0.5193644932005554,
      mercantile: 0.6514451451444377,
    });
  });
});
