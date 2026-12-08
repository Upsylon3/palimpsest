import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { CONCEPTS } from "../../src/language/concepts";
import { generateLanguage } from "../../src/language/lexicon";
import { JARRING, OFFENSIVE } from "../../src/language/blocklist";
import {
  coinName,
  coinNameTraced,
  foldName,
  isNameFree,
  languageAdjective,
  registerName,
} from "../../src/language/names";
import type { NameBook } from "../../src/language/names";
import type { Language } from "../../src/language/lexicon";
import { joinPhonemes } from "../../src/language/morphology";
import { spell } from "../../src/language/orthography";

const language = (i: number) => generateLanguage(i, 0, createStreams(`nm-${i}`)("language"));
const emptyBook = (): NameBook => ({ records: [], used: {} });
const ALPHABET = /^[a-záéíóúâêôäëöü' ]+$/;

describe("foldName", () => {
  it("lowercases and removes the 12 accents", () => {
    expect(foldName("ÁÉÍÓÚÂÊÔÄËÖÜ")).toBe("aeiouaeoaeou");
    expect(foldName("áéíóúâêôäëöü")).toBe("aeiouaeoaeou");
    expect(foldName("Tess'Vale")).toBe("tess'vale");
  });
});

describe("blocklists", () => {
  it("has at least 300 jarring names, all folded and unique, and a content filter of 4+ letters", () => {
    expect(JARRING.length).toBeGreaterThanOrEqual(300);
    expect(new Set(JARRING).size).toBe(JARRING.length);
    for (const j of JARRING) expect(foldName(j)).toBe(j);
    expect(OFFENSIVE.length).toBeGreaterThan(20);
    for (const o of OFFENSIVE) expect(o.length).toBeGreaterThanOrEqual(4);
  });

  it("rejects blocked, duplicate and out-of-alphabet names", () => {
    const book = emptyBook();
    expect(isNameFree(book, "Paris")).toBe(false);
    expect(isNameFree(book, "Rome")).toBe(false);
    expect(isNameFree(book, "Kafucker")).toBe(false);
    expect(isNameFree(book, "Tess1")).toBe(false);
    expect(isNameFree(book, "Tessar")).toBe(true);
    expect(isNameFree(book, "Zhoplavngpapa")).toBe(false); // vngp: 4 consonant letters in a row
    expect(isNameFree(book, "Strand")).toBe(true); // 3 in a row is fine
    expect(isNameFree(book, "Rrêrít")).toBe(false);
    expect(isNameFree(book, "Ssana")).toBe(false);
    expect(isNameFree(book, "Tess")).toBe(true);
    expect(isNameFree(book, "Dyrnth")).toBe(false); // y is a vowel, but "rnth" is 4
    expect(isNameFree(book, "Ald'str")).toBe(true); // an apostrophe breaks a run
    expect(() =>
      registerName(book, { text: "Zhoplavngpapa", gloss: "x", languageId: 0, concepts: [], kind: "people", coinedYear: 0, coinedBy: -1 }),
    ).toThrow();
    registerName(book, { text: "Tessar", gloss: "x", languageId: 0, concepts: [], kind: "people", coinedYear: 0, coinedBy: -1 });
    expect(isNameFree(book, "TESSAR")).toBe(false);
    expect(isNameFree(book, "Téssar")).toBe(false);
    expect(() =>
      registerName(book, { text: "tessar", gloss: "x", languageId: 0, concepts: [], kind: "people", coinedYear: 0, coinedBy: -1 }),
    ).toThrow();
    expect(book.records.map((r) => r.id)).toEqual([0]);
    expect(book.used["tessar"]).toBe(0);
  });
});

describe("coinName", () => {
  it("glosses a tuple in English order", () => {
    let exact = 0;
    for (let i = 0; i < 30; i++) {
      const l = language(i);
      const r = coinName(emptyBook(), l, "river", [["white", "ford"]], 10, 3, createStreams("c")("naming"));
      expect(r).toMatchObject({ kind: "river", coinedYear: 10, coinedBy: 3, languageId: i, id: 0 });
      if (r.concepts.join(" ") === "white ford") {
        exact++;
        expect(r.gloss).toBe("white ford");
      }
    }
    expect(exact).toBeGreaterThan(15);
    const l = language(1);
    const flipped = coinName(emptyBook(), l, "lake", [["ford", "old"]], 0, -1, createStreams("c")("naming"));
    expect(flipped.gloss).toBe("old ford");
  });

  it("glosses peoples as people of the X or the X people", () => {
    const l = language(2);
    const rng = createStreams("c")("naming");
    expect(coinName(emptyBook(), l, "people", [["white", "ford"]], 0, -1, rng).gloss).toBe("people of the white ford");
    expect(coinName(emptyBook(), l, "people", [["white"]], 0, -1, rng).gloss).toBe("the white people");
  });

  it("builds names from the roots in head order, the linker and the kind's suffix", () => {
    const split = (x: string): string[] => (x === "" ? [] : x.split("+"));
    const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
    const expected = (l: Language, ids: string[], suffix: string, reversed: boolean): string => {
      const roots = ids.map((id) => split(l.lexicon[id]!));
      if (reversed) roots.reverse();
      const parts: string[][] = [];
      roots.forEach((r, i) => {
        if (i > 0 && l.morphology.linker !== "") parts.push(split(l.morphology.linker));
        parts.push(r);
      });
      if (suffix !== "") parts.push(split(suffix));
      return cap(spell(joinPhonemes(parts, l.phonology), l.orthography));
    };
    const seen = new Set<string>();
    for (let i = 0; i < 80 && seen.size < 2; i++) {
      const l = language(i);
      const order = l.morphology.order;
      if (seen.has(order)) continue;
      const reversed = order === "head-modifier";
      // The first settlement candidate uses the suffix the first rng draw picks.
      const start = createStreams(`b${i}`)("naming").int(0, l.morphology.placeSuffixes.length - 1);
      const settlement = coinNameTraced(emptyBook(), l, "settlement", [["white", "ford"]], 0, -1, createStreams(`b${i}`)("naming"));
      const people = coinNameTraced(emptyBook(), l, "people", [["ford"]], 0, -1, createStreams(`b${i}`)("naming"));
      if (settlement.stage !== "first" || people.stage !== "first") continue;
      seen.add(order);
      const suffix = l.morphology.placeSuffixes[start]!;
      expect(settlement.record.text).toBe(expected(l, ["white", "ford"], suffix, reversed));
      expect(people.record.text).toBe(expected(l, ["ford"], l.morphology.peopleSuffix, false));
      // The other head order would give another name, so the order is really applied.
      const other = expected(l, ["white", "ford"], suffix, !reversed);
      expect(other).not.toBe(settlement.record.text);
      // Both the suffix and the roots show in the text.
      expect(people.record.text.length).toBeGreaterThan(spell(split(l.lexicon["ford"]!), l.orthography).length);
    }
    expect([...seen].sort()).toEqual(["head-modifier", "modifier-head"]);
  });

  it("gives 3000 distinct, clean, capitalised names in one book", () => {
    const book = emptyBook();
    const rng = createStreams("many")("naming");
    const langs = [language(10), language(11), language(12)];
    const kinds = ["settlement", "province", "people", "river", "lake", "realm"] as const;
    const nouns = CONCEPTS.filter((c) => c.kind === "noun");
    const adjs = CONCEPTS.filter((c) => c.kind === "adjective");
    let fallbacks = 0;
    let retried = 0;
    for (let n = 0; n < 3000; n++) {
      const l = langs[n % 3]!;
      const noun = nouns[rng.int(0, nouns.length - 1)]!.id;
      const adj = adjs[rng.int(0, adjs.length - 1)]!.id;
      const { record, stage } = coinNameTraced(book, l, kinds[n % kinds.length]!, [[adj, noun], [noun]], n % 400, -1, rng);
      if (stage === "fallback") fallbacks++;
      if (stage !== "first") retried++;
      expect(record.id).toBe(n);
    }
    expect(book.records.length).toBe(3000);
    // The fixed retry order finds nearly every name; syllable appending is rare.
    expect(retried).toBeGreaterThan(0);
    expect(fallbacks).toBeLessThan(60);
    const folded = new Set<string>();
    for (const r of book.records) {
      const f = foldName(r.text);
      expect(folded.has(f), r.text).toBe(false);
      folded.add(f);
      expect(book.used[f]).toBe(r.id);
      expect(ALPHABET.test(r.text.toLowerCase()), r.text).toBe(true);
      expect(/[^aeiouyáéíóúâêôäëöü' ]{4}/.test(r.text.toLowerCase()), r.text).toBe(false);
      expect(r.text[1]!.toLowerCase(), r.text).not.toBe(r.text[0]!.toLowerCase());
      expect(r.text[0]).toBe(r.text[0]!.toUpperCase());
      expect(r.text[0]).not.toBe(r.text[0]!.toLowerCase());
      for (const bad of OFFENSIVE) expect(f.includes(bad), r.text).toBe(false);
      expect(JARRING.includes(f), r.text).toBe(false);
      expect(r.text.replace(/[' ]/g, "").length).toBeLessThanOrEqual(14);
    }
  });

  it("is deterministic and plain", () => {
    const run = () => {
      const book = emptyBook();
      const rng = createStreams("det")("naming");
      const l = language(5);
      for (let n = 0; n < 200; n++) coinName(book, l, "settlement", [["white", "ford"], ["ford"]], n, 1, rng);
      return book;
    };
    expect(run()).toEqual(run());
    expect(structuredClone(run())).toEqual(run());
  });

  it("succeeds even when every tuple is taken", () => {
    const book = emptyBook();
    const rng = createStreams("tiny")("naming");
    const l = language(6);
    let fallbacks = 0;
    for (let n = 0; n < 300; n++) {
      if (coinNameTraced(book, l, "river", [["ford"]], 0, -1, rng).stage === "fallback") fallbacks++;
    }
    expect(fallbacks).toBeGreaterThan(0);
    expect(new Set(book.records.map((r) => foldName(r.text))).size).toBe(300);
    for (const r of book.records) expect(r.text.replace(/[' ]/g, "").length).toBeLessThanOrEqual(14);
  });

  it("glosses a fallback name with only the concepts whose roots remain", () => {
    const l = language(8);
    const book = emptyBook();
    const rng = createStreams("fb")("naming");
    let fallbacks = 0;
    let kept = 0;
    for (let n = 0; n < 400; n++) {
      const { record, stage } = coinNameTraced(book, l, "river", [["white", "ford"]], 0, -1, rng);
      if (stage !== "fallback") continue;
      fallbacks++;
      // Only roots that remain are glossed, and each shows in the text.
      expect(["white", "ford"]).toEqual(expect.arrayContaining(record.concepts));
      const text = foldName(record.text);
      for (const id of record.concepts) {
        const letters = foldName(spell(l.lexicon[id]!.split("+"), l.orthography));
        expect(text, `${record.text} ${id}`).toContain(letters);
      }
      if (record.concepts.length === 0) {
        expect(record.gloss).toBe("a river");
      } else {
        kept++;
        expect(record.gloss).toBe(record.concepts.join(" "));
        const order = ["white", "ford"].filter((id) => record.concepts.includes(id));
        expect(record.concepts).toEqual(order);
      }
    }
    expect(fallbacks).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(0);
  });

  it("throws on a concept the language lacks", () => {
    expect(() => coinName(emptyBook(), language(1), "river", [["no-such-concept"]], 0, -1, createStreams("x")("n"))).toThrow();
  });
});

describe("languageAdjective", () => {
  it("starts with the name and is longer", () => {
    for (const name of ["Tess", "Kela", "Ori", "Vamo", "Dunim", "Brax", "Mar", "Ósa", "Têm"]) {
      for (let v = 0; v < 6; v++) {
        const a = languageAdjective(name, v);
        expect(a.startsWith(name)).toBe(true);
        expect(a.length).toBeGreaterThan(name.length);
      }
      expect(new Set([0, 1, 2, 3, 4, 5].map((v) => languageAdjective(name, v))).size).toBe(6);
    }
    expect(languageAdjective("Tess")).toBe("Tessian");
  });
});
