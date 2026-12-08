import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { generatePhonology, makeRoot } from "../../src/language/phonology";
import { generateOrthography, spell } from "../../src/language/orthography";
import { generateMorphology, joinPhonemes } from "../../src/language/morphology";

const ALPHABET = /^[a-záéíóúâêôäëöü]+$/;

function language(i: number) {
  const rng = createStreams(`lang-${i}`)("language");
  const p = generatePhonology(rng);
  const o = generateOrthography(p, rng);
  const m = generateMorphology(p, rng, o);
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

  it("keeps pieces readable: no kw, no w, h or kw at the end, no u after a cluster w", () => {
    for (let i = 0; i < 50; i++) {
      const { p, m } = language(i);
      const enders = new Set(p.codas.filter((c) => c !== "" && !c.includes("+")));
      for (const piece of [m.linker, m.peopleSuffix, ...m.placeSuffixes]) {
        const parts = split(piece);
        const label = `lang-${i}: ${piece}`;
        expect(parts, label).not.toContain("kw");
        parts.forEach((ph, at) => {
          if (ph === "w" && ["s", "t", "d", "k", "g"].includes(parts[at - 1] ?? "")) {
            expect(parts[at + 1], label).not.toBe("u");
          }
        });
        const last = parts[parts.length - 1];
        if (last !== undefined && p.consonants.includes(last)) {
          expect(["w", "h", "kw"], label).not.toContain(last);
          expect(enders.has(last), label).toBe(true);
        }
      }
    }
  });

  it("spells every piece alone with at most 2 vowel and 3 consonant letters in a row", () => {
    for (let i = 0; i < 50; i++) {
      const { o, m } = language(i);
      for (const piece of [m.linker, m.peopleSuffix, ...m.placeSuffixes]) {
        // The u of "qu" is not a vowel letter; y ends a run.
        const w = spell(split(piece), o).replace(/qu/g, "q");
        expect(w, `lang-${i}: ${w}`).not.toMatch(/[aeiouáéíóúâêôäëöü]{3}/);
        expect(w, `lang-${i}: ${w}`).not.toMatch(/[^aeiouyáéíóúâêôäëöü]{4}/);
      }
    }
  });

  it("gives place suffixes consonants that differ from each other and from the people suffix", () => {
    let pairs = 0;
    for (let i = 0; i < 200; i++) {
      const { p, m } = language(i);
      const vowels = new Set(p.vowels);
      const skeleton = (piece: string) =>
        split(piece)
          .filter((ph) => !vowels.has(ph))
          .join("+");
      const skeletons = [m.peopleSuffix, ...m.placeSuffixes].map(skeleton);
      expect(new Set(skeletons).size, `lang-${i}: ${skeletons.join(" ")}`).toBe(skeletons.length);
      pairs += m.placeSuffixes.length;
    }
    expect(pairs).toBeGreaterThan(400);
  });
});

describe("joinPhonemes", () => {
  it("keeps vowel runs to 2 and consonant runs to 3 in every joined name", () => {
    for (let i = 0; i < 50; i++) {
      const { p, o, m, rng } = language(i);
      const cons = new Set(p.consonants);
      const check = (parts: string[][]): void => {
        const joined = joinPhonemes(parts, p);
        const label = `lang-${i}: ${joined.join("+")}`;
        const w = spell(joined, o);
        expect(w, label).toMatch(ALPHABET);
        expect(w, label).not.toMatch(/quu/);
        expect(w, label).not.toMatch(/(.)\1\1/);
        let vowelRun = 0;
        let consonantRun = 0;
        for (const ph of joined) {
          vowelRun = cons.has(ph) ? 0 : vowelRun + 1;
          consonantRun = cons.has(ph) ? consonantRun + 1 : 0;
          expect(vowelRun, label).toBeLessThanOrEqual(2);
          expect(consonantRun, label).toBeLessThanOrEqual(3);
        }
      };
      for (let k = 0; k < 200; k++) {
        const r1 = makeRoot(p, rng);
        const r2 = makeRoot(p, rng);
        for (const s of m.placeSuffixes) check([r1, split(m.linker), r2, split(s)]);
        check([r1, split(m.peopleSuffix)]);
      }
    }
  });

  it("drops a lone linker consonant before it makes a run of four", () => {
    const p = { consonants: ["k", "r", "t", "s"], vowels: ["a"] } as never;
    expect(joinPhonemes([["a", "r", "k"], ["t"], ["s", "a"]], p)).toEqual([
      "a",
      "r",
      "k",
      "s",
      "a",
    ]);
  });

  it("counts letters as well as phonemes when given the spelling", () => {
    const p = { consonants: ["k", "n", "sh", "t"], vowels: ["a", "ai", "e"] } as never;
    const o = { spelling: { k: "k", n: "n", sh: "sh", t: "t", a: "a", ai: "ai", e: "e" } };
    // "ai" + "e" is two vowel phonemes but three vowel letters.
    expect(
      joinPhonemes(
        [
          ["k", "ai"],
          ["e", "k"],
        ],
        p,
      ),
    ).toEqual(["k", "ai", "e", "k"]);
    expect(
      joinPhonemes(
        [
          ["k", "ai"],
          ["e", "k"],
        ],
        p,
        o,
      ),
    ).toEqual(["k", "ai", "k"]);
    // "n" + "sh" + "t" is three consonant phonemes but four consonant letters.
    expect(
      joinPhonemes(
        [
          ["a", "n", "sh"],
          ["t", "a"],
        ],
        p,
      ),
    ).toEqual(["a", "n", "sh", "t", "a"]);
    expect(
      joinPhonemes(
        [
          ["a", "n", "sh"],
          ["t", "a"],
        ],
        p,
        o,
      ),
    ).toEqual(["a", "n", "sh", "a"]);
  });

  it("drops the leading vowel of the next part when three vowels would meet", () => {
    const p = { consonants: ["k"], vowels: ["a", "i"] } as never;
    expect(
      joinPhonemes(
        [
          ["k", "a", "i"],
          ["a", "k"],
        ],
        p,
      ),
    ).toEqual(["k", "a", "i", "k"]);
  });
});
