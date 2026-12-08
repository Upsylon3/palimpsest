import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { CONSONANT_POOL, VOWEL_SYSTEMS } from "../../src/language/phonology";
import { SPELLINGS, spell } from "../../src/language/orthography";
import { generateLanguage } from "../../src/language/lexicon";
import {
  SOUND_CHANGE_LIBRARY,
  applySoundChanges,
  deriveLanguage,
  lexiconDistance,
  normalisedDistance,
} from "../../src/language/sound-change";
import type { SoundChange } from "../../src/language/sound-change";

const V = ["a", "e", "i", "o", "u"];
const founder = (i: number) => generateLanguage(i, 0, createStreams(`sc-${i}`)("language"));
const daughter = (i: number) => deriveLanguage(founder(i), 100 + i, 300, createStreams(`sc-d-${i}`)("language"));
const split = (s: string): string[] => (s === "" ? [] : s.split("+"));

describe("applySoundChanges", () => {
  const p: SoundChange = { from: "p", to: "f", context: "intervocalic" };

  it("applies a change only in its context", () => {
    expect(applySoundChanges(["a", "p", "a"], [p], V)).toEqual(["a", "f", "a"]);
    expect(applySoundChanges(["p", "a"], [p], V)).toEqual(["p", "a"]);
    expect(applySoundChanges(["a", "p"], [p], V)).toEqual(["a", "p"]);
  });

  it("handles every context, and deletion", () => {
    const run = (from: string, to: string, context: SoundChange["context"], w: string[]) =>
      applySoundChanges(w, [{ from, to, context }], V);
    expect(run("t", "s", "initial", ["t", "a", "t"])).toEqual(["s", "a", "t"]);
    expect(run("t", "s", "final", ["t", "a", "t"])).toEqual(["t", "a", "s"]);
    expect(run("k", "ch", "before-front-vowel", ["k", "i", "k", "a"])).toEqual(["ch", "i", "k", "a"]);
    expect(run("t", "d", "after-nasal", ["n", "t", "a", "t"])).toEqual(["n", "d", "a", "t"]);
    expect(run("r", "l", "in-cluster", ["t", "r", "a", "r"])).toEqual(["t", "l", "a", "r"]);
    expect(run("h", "", "intervocalic", ["a", "h", "a", "h"])).toEqual(["a", "a", "h"]);
    expect(run("s", "z", "any", ["s", "a", "s"])).toEqual(["z", "a", "z"]);
  });

  it("applies changes in order and regularly", () => {
    const ab: SoundChange[] = [
      { from: "t", to: "d", context: "any" },
      { from: "d", to: "dh", context: "any" },
    ];
    // Regular: the t that became d is then changed by the second rule.
    expect(applySoundChanges(["t", "a", "d"], ab, V)).toEqual(["dh", "a", "dh"]);
    // Order matters.
    expect(applySoundChanges(["t", "a", "d"], [ab[1]!, ab[0]!], V)).toEqual(["d", "a", "dh"]);
    // A change sees the word as it was before that change, not mid-way through it.
    const aa: SoundChange = { from: "a", to: "e", context: "intervocalic" };
    expect(applySoundChanges(["a", "a", "a"], [aa], V)).toEqual(["a", "e", "a"]);
  });

  it("uses only known phonemes and has at least 25 changes", () => {
    expect(SOUND_CHANGE_LIBRARY.length).toBeGreaterThanOrEqual(25);
    const known = new Set([...CONSONANT_POOL, ...VOWEL_SYSTEMS[4]!]);
    for (const ch of SOUND_CHANGE_LIBRARY) {
      expect(known.has(ch.from), ch.from).toBe(true);
      expect(ch.to === "" || known.has(ch.to), ch.to).toBe(true);
      expect(ch.from === ch.to).toBe(false);
    }
  });
});

describe("normalisedDistance", () => {
  it("is Levenshtein over phonemes divided by the longer length", () => {
    expect(normalisedDistance(["a", "b"], ["a", "b"])).toBe(0);
    expect(normalisedDistance(["a", "b"], ["a", "c"])).toBe(0.5);
    expect(normalisedDistance([], ["a", "b"])).toBe(1);
    expect(normalisedDistance(["a", "b", "c", "d"], ["b", "c"])).toBe(0.5);
  });
});

describe("deriveLanguage", () => {
  it("lands the mean distance to the parent in [0.1, 0.5] and uses 2 to 4 changes", () => {
    for (let i = 0; i < 25; i++) {
      const parent = founder(i);
      const d = deriveLanguage(parent, 7, 300, createStreams(`sc-d-${i}`)("language"));
      const dist = lexiconDistance(parent, d);
      expect(dist, `seed ${i}`).toBeGreaterThanOrEqual(0.1);
      expect(dist, `seed ${i}`).toBeLessThanOrEqual(0.5);
      expect(d.changes.length).toBeGreaterThanOrEqual(2);
      expect(d.changes.length).toBeLessThanOrEqual(4);
      expect(d.parent).toBe(parent.id);
      expect(d.id).toBe(7);
      expect(d.born).toBe(300);
    }
  });

  it("is applying its own changes to the parent's lexicon", () => {
    const parent = founder(2);
    const d = daughter(2);
    for (const [id, root] of Object.entries(parent.lexicon)) {
      expect(d.lexicon[id]).toBe(applySoundChanges(split(root), d.changes, parent.phonology.vowels).join("+"));
    }
  });

  it("keeps roots unique and readable, with phonemes that exist in its inventory and can be spelled", () => {
    for (let i = 0; i < 25; i++) {
      const d = daughter(i);
      const roots = Object.values(d.lexicon);
      expect(new Set(roots).size).toBe(roots.length);
      const cons = new Set(d.phonology.consonants);
      const vows = new Set(d.phonology.vowels);
      for (const root of roots) {
        const w = split(root);
        let vr = 0;
        let cr = 0;
        for (let k = 0; k < w.length; k++) {
          const ph = w[k]!;
          expect(cons.has(ph) || vows.has(ph), `${i} ${ph}`).toBe(true);
          if (vows.has(ph)) {
            vr++;
            cr = 0;
          } else {
            cr++;
            vr = 0;
            if (ph === "w" || ph === "kw") expect(w[k + 1]).not.toBe("u");
          }
          expect(vr).toBeLessThanOrEqual(2);
          expect(cr).toBeLessThanOrEqual(3);
        }
        expect(w.some((x) => cons.has(x))).toBe(true);
        expect(spell(w, d.orthography).length).toBeGreaterThan(0);
      }
      for (const piece of [d.morphology.linker, d.morphology.peopleSuffix, ...d.morphology.placeSuffixes]) {
        for (const ph of split(piece)) expect(cons.has(ph) || vows.has(ph)).toBe(true);
      }
      expect(d.morphology.placeSuffixes.every((s) => s !== "")).toBe(true);
      expect(d.phonology.onsets).toContain("");
      expect(d.phonology.codas).toContain("");
    }
  });

  it("spells phonemes new to the daughter with an unused alternative where there is one", () => {
    let fresh = 0;
    for (let i = 0; i < 25; i++) {
      const parent = founder(i);
      const d = daughter(i);
      for (const [ph, letters] of Object.entries(d.orthography.spelling)) {
        if (parent.orthography.spelling[ph] !== undefined) {
          expect(letters).toBe(parent.orthography.spelling[ph]);
          continue;
        }
        fresh++;
        expect(SPELLINGS[ph]).toContain(letters);
        const others = Object.entries(d.orthography.spelling).filter(([q]) => q !== ph);
        const free = SPELLINGS[ph]!.find((a) => !others.some(([, l]) => l === a));
        if (free !== undefined) expect(letters).toBe(free);
      }
    }
    expect(fresh).toBeGreaterThan(0);
  });

  it("is deterministic and plain", () => {
    expect(daughter(5)).toEqual(daughter(5));
    expect(structuredClone(daughter(5))).toEqual(daughter(5));
  });

  it("leaves unrelated languages at least 0.55 apart", () => {
    for (let i = 0; i < 5; i++) {
      expect(lexiconDistance(founder(i), founder(i + 50))).toBeGreaterThanOrEqual(0.55);
    }
  });
});
