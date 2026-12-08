import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { generatePhonology, makeRoot } from "../../src/language/phonology";
import { generateOrthography, spell } from "../../src/language/orthography";
import { generateMorphology } from "../../src/language/morphology";

const ALPHABET = /^[a-záéíóúâêôäëöü]+$/;

function language(i: number) {
  const rng = createStreams(`lang-${i}`)("language");
  const p = generatePhonology(rng);
  const o = generateOrthography(p, rng);
  const m = generateMorphology(p, rng);
  return { rng, p, o, m };
}

const split = (s: string): string[] => (s === "" ? [] : s.split("+"));

describe("generateMorphology", () => {
  it("builds word pieces from the language's own inventory", () => {
    for (let i = 0; i < 50; i++) {
      const { p, m } = language(i);
      const inv = new Set([...p.consonants, ...p.vowels]);
      expect(["modifier-head", "head-modifier"]).toContain(m.order);
      expect(m.placeSuffixes.length).toBeGreaterThanOrEqual(2);
      expect(m.placeSuffixes.length).toBeLessThanOrEqual(4);
      expect(new Set(m.placeSuffixes).size).toBe(m.placeSuffixes.length);
      expect(m.peopleSuffix).not.toBe("");
      for (const piece of [m.linker, m.peopleSuffix, ...m.placeSuffixes]) {
        for (const ph of split(piece)) expect(inv.has(ph), `${i}: ${ph}`).toBe(true);
      }
      for (const s of m.placeSuffixes) expect(s).not.toBe("");
    }
  });

  it("is deterministic and plain", () => {
    expect(language(3).m).toEqual(language(3).m);
    expect(structuredClone(language(3).m)).toEqual(language(3).m);
  });

  it("spells cleanly when appended to a root", () => {
    for (let i = 0; i < 20; i++) {
      const { p, o, m, rng } = language(i);
      for (let k = 0; k < 50; k++) {
        const root = makeRoot(p, rng);
        for (const piece of [m.linker, m.peopleSuffix, ...m.placeSuffixes]) {
          const w = spell([...root, ...split(piece)], o);
          expect(w).toMatch(ALPHABET);
          expect(w).not.toMatch(/(.)\1\1/);
        }
      }
    }
  });
});
