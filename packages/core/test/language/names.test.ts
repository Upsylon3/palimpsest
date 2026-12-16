import { beforeAll, describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { CONCEPTS } from "../../src/language/concepts";
import { generateLanguage } from "../../src/language/lexicon";
import { deriveLanguage } from "../../src/language/sound-change";
import { JARRING, OFFENSIVE } from "../../src/language/blocklist";
import {
  NAME_UNIQUENESS,
  adjectiveStem,
  coinName,
  coinNameTraced,
  countLetterSyllables,
  countSyllables,
  foldName,
  isNameFree,
  languageAdjective,
  maxSyllablesOf,
  nameSkeleton,
  namesSharing,
  registerName,
} from "../../src/language/names";
import type { NameBook, NameKind, NameRecord } from "../../src/language/names";
import { generateWorld } from "../../src/world/generate";
import type { Language } from "../../src/language/lexicon";
import { joinPhonemes } from "../../src/language/morphology";
import { spell } from "../../src/language/orthography";

const language = (i: number) => generateLanguage(i, 0, createStreams(`nm-${i}`)("language"));
const emptyBook = (): NameBook => ({ records: [], used: {}, skeletons: {} });
const record = (text: string) => ({
  text,
  gloss: "x",
  languageId: 0,
  concepts: [],
  kind: "people" as const,
  coinedYear: 0,
  coinedBy: -1,
});
const ALPHABET = /^[a-záéíóúâêôäëöü' ]+$/;
/** The gloss of the first language whose name for `tuple` keeps every concept (none is too long). */
const fullGloss = (kind: "lake" | "people", tuple: string[]): string => {
  for (let i = 0; i < 40; i++) {
    const r = coinName(emptyBook(), language(i), kind, [tuple], 0, -1, createStreams("c")("n"));
    if (r.concepts.length === tuple.length) return r.gloss;
  }
  throw new Error(`no language keeps ${tuple.join(" ")}`);
};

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
    expect(isNameFree(book, "Dyrnth")).toBe(false); // "rnth" is 4 consonant letters
    expect(isNameFree(book, "Ald'str")).toBe(true); // an apostrophe breaks a run
    expect(isNameFree(book, "Famuairrsau")).toBe(false); // "uai": 3 vowel letters
    expect(isNameFree(book, "Quaitar")).toBe(true); // the u of "qu" is not a vowel letter
    expect(isNameFree(book, "Dlorin")).toBe(false); // "dl" is no onset
    expect(isNameFree(book, "Thlotdal")).toBe(false);
    expect(isNameFree(book, "Skarin")).toBe(true);
    expect(() => registerName(book, record("Zhoplavngpapa"))).toThrow();
    registerName(book, record("Tessar"));
    expect(isNameFree(book, "TESSAR")).toBe(false);
    expect(isNameFree(book, "Téssar")).toBe(false);
    expect(() => registerName(book, record("tessar"))).toThrow();
    expect(book.records.map((r) => r.id)).toEqual([0]);
    expect(book.used["tessar"]).toEqual([0]);
    expect(book.skeletons["tesar"]).toEqual([0]);
  });

  it("rejects short rude words and slurs as whole names, and their doubled-letter forms", () => {
    const book = emptyBook();
    const whole = ["Paki", "Nig", "Jap", "Fag", "Wog", "Spik", "Fuk", "Anus", "Arse", "Cum", "Sex"];
    for (const name of [...whole, "Homo", "Pübe", "Wóg", "Fük", "Árse", "Paaki", "Seex"]) {
      expect(isNameFree(book, name), name).toBe(false);
    }
    // Only the whole name is barred: the same letters inside a longer name are fine.
    expect(isNameFree(book, "Pakira")).toBe(true);
    expect(isNameFree(book, "Tanusel")).toBe(true);
    // "niga" and "nigr" are barred anywhere in a name.
    for (const name of ["Niga", "Níga", "Toniga", "Nigrel", "Kanigra"]) {
      expect(isNameFree(book, name), name).toBe(false);
    }
  });
});

describe("nameSkeleton", () => {
  it("folds, collapses doubled letters and drops trailing vowels", () => {
    expect(nameSkeleton("Glina")).toBe("glin");
    expect(nameSkeleton("Gliini")).toBe("glin");
    expect(nameSkeleton("Dristoova")).toBe("dristov");
    expect(nameSkeleton("Tess")).toBe("tes");
    expect(nameSkeleton("Kerry")).toBe("ker");
  });

  it("takes a name's skeleton with it into the book", () => {
    const book = emptyBook();
    registerName(book, record("Glina"));
    for (const near of ["Glini", "Gliina", "Gliini", "GLINO", "Glinau", "Glinna"]) {
      expect(isNameFree(book, near), near).toBe(false);
    }
    expect(isNameFree(book, "Glinar")).toBe(true);
    expect(isNameFree(book, "Galina")).toBe(true);
  });
});

describe("coinName", () => {
  it("glosses a tuple in English order", () => {
    let exact = 0;
    for (let i = 0; i < 30; i++) {
      const l = language(i);
      const r = coinName(
        emptyBook(),
        l,
        "river",
        [["white", "ford"]],
        10,
        3,
        createStreams("c")("naming"),
      );
      expect(r).toMatchObject({ kind: "river", coinedYear: 10, coinedBy: 3, languageId: i, id: 0 });
      if (r.concepts.join(" ") === "white ford") {
        exact++;
        expect(r.gloss).toBe("white ford");
      }
    }
    expect(exact).toBeGreaterThan(15);
    expect(fullGloss("lake", ["ford", "old"])).toBe("old ford");
  });

  it("glosses peoples as the X for a people noun, people of the X, or the X people", () => {
    const gloss = (tuple: string[]) => fullGloss("people", tuple);
    expect(gloss(["white", "ford"])).toBe("people of the white ford");
    expect(gloss(["white"])).toBe("the white people");
    expect(gloss(["long", "host"])).toBe("the long host");
    expect(gloss(["folk"])).toBe("the folk");
    expect(gloss(["old", "hall"])).toBe("people of the old hall");
  });

  it("skips empty concept tuples, and throws a clear error when every tuple is empty", () => {
    const l = language(3);
    const a = coinNameTraced(
      emptyBook(),
      l,
      "river",
      [[], ["ford"]],
      0,
      -1,
      createStreams("e")("n"),
    );
    const b = coinNameTraced(emptyBook(), l, "river", [["ford"]], 0, -1, createStreams("e")("n"));
    expect(a).toEqual(b);
    expect(a.record.concepts).toEqual(["ford"]);
    for (const empty of [[[]], [], [[], []]]) {
      expect(() =>
        coinName(emptyBook(), l, "river", empty, 0, -1, createStreams("e")("n")),
      ).toThrow(/no concept tuple/);
    }
  });

  it("never varies a taken one-root name by a vowel", () => {
    for (let i = 0; i < 20; i++) {
      const l = language(i);
      const book = emptyBook();
      const rng = createStreams(`v${i}`)("naming");
      const first = coinNameTraced(book, l, "river", [["ford"]], 0, -1, rng);
      const second = coinNameTraced(book, l, "river", [["ford"]], 0, -1, rng);
      expect(first.stage).toBe("first");
      expect(second.stage).not.toBe("retry");
      expect(nameSkeleton(second.record.text)).not.toBe(nameSkeleton(first.record.text));
    }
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
      return cap(spell(joinPhonemes(parts, l.phonology, l.orthography), l.orthography));
    };
    const seen = new Set<string>();
    for (let i = 0; i < 80 && seen.size < 2; i++) {
      const l = language(i);
      const order = l.morphology.order;
      if (seen.has(order)) continue;
      const reversed = order === "head-modifier";
      const settlement = coinNameTraced(
        emptyBook(),
        l,
        "settlement",
        [["white", "ford"]],
        0,
        -1,
        createStreams(`b${i}`)("naming"),
      );
      const people = coinNameTraced(
        emptyBook(),
        l,
        "people",
        [["ford"]],
        0,
        -1,
        createStreams(`b${i}`)("naming"),
      );
      if (settlement.stage !== "first" || people.stage !== "first") continue;
      seen.add(order);
      // The first candidate takes one of the place endings: a suffix, or none.
      const suffix = [...l.morphology.placeSuffixes, ""].find(
        (x) => expected(l, ["white", "ford"], x, reversed) === settlement.record.text,
      );
      expect(suffix, settlement.record.text).toBeDefined();
      expect(people.record.text).toBe(expected(l, ["ford"], l.morphology.peopleSuffix, false));
      // The other head order would give another name, so the order is really applied.
      const other = expected(l, ["white", "ford"], suffix!, !reversed);
      expect(other).not.toBe(settlement.record.text);
      // Both the suffix and the roots show in the text.
      expect(people.record.text.length).toBeGreaterThan(
        spell(split(l.lexicon["ford"]!), l.orthography).length,
      );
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
    let drawn = 0;
    let retried = 0;
    for (let n = 0; n < 3000; n++) {
      const l = langs[n % 3]!;
      const noun = nouns[rng.int(0, nouns.length - 1)]!.id;
      const adj = adjs[rng.int(0, adjs.length - 1)]!.id;
      const { record, stage } = coinNameTraced(
        book,
        l,
        kinds[n % kinds.length]!,
        [[adj, noun], [noun]],
        n % 400,
        -1,
        rng,
      );
      if (stage === "substitution") drawn++;
      if (stage !== "first") retried++;
      expect(record.id).toBe(n);
    }
    expect(book.records.length).toBe(3000);
    // The fixed retry order finds most names, though one book held to the world rule fills
    // up (551 drawn when measured, of 3000).
    expect(retried).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(750);
    const folded = new Set<string>();
    for (const r of book.records) {
      const f = foldName(r.text);
      expect(folded.has(f), r.text).toBe(false);
      folded.add(f);
      expect(book.used[f]).toEqual([r.id]);
      expect(ALPHABET.test(r.text.toLowerCase()), r.text).toBe(true);
      expect(/[^aeiouyáéíóúâêôäëöü' ]{4}/.test(r.text.toLowerCase()), r.text).toBe(false);
      expect(r.text[1]!.toLowerCase(), r.text).not.toBe(r.text[0]!.toLowerCase());
      expect(r.text[0]).toBe(r.text[0]!.toUpperCase());
      expect(r.text[0]).not.toBe(r.text[0]!.toLowerCase());
      for (const bad of OFFENSIVE) expect(f.includes(bad), r.text).toBe(false);
      expect(JARRING.includes(f), r.text).toBe(false);
      expect(r.text.replace(/[' ]/g, "").length).toBeLessThanOrEqual(12);
    }
  });

  it("is deterministic and plain", () => {
    const run = () => {
      const book = emptyBook();
      const rng = createStreams("det")("naming");
      const l = language(5);
      for (let n = 0; n < 200; n++)
        coinName(book, l, "settlement", [["white", "ford"], ["ford"]], n, 1, rng);
      return book;
    };
    expect(run()).toEqual(run());
    expect(structuredClone(run())).toEqual(run());
  });

  it("succeeds even when every tuple is taken", () => {
    const book = emptyBook();
    const rng = createStreams("tiny")("naming");
    const l = language(6);
    let drawn = 0;
    for (let n = 0; n < 300; n++) {
      if (coinNameTraced(book, l, "river", [["ford"]], 0, -1, rng).stage === "substitution")
        drawn++;
    }
    expect(drawn).toBeGreaterThan(0);
    expect(new Set(book.records.map((r) => foldName(r.text))).size).toBe(300);
  });

  it("names are still coined: every root comes from its language's lexicon", () => {
    // Filled until concepts are drawn, every name still has concepts, each a word of its
    // language, and starts with the spelling of its first root (a junction never changes it).
    const l = language(8);
    const book = emptyBook();
    const rng = createStreams("fb")("naming");
    for (let n = 0; n < 300; n++) coinName(book, l, "settlement", [["white", "ford"]], 0, -1, rng);
    for (const r of book.records) {
      expect(r.concepts.length, r.text).toBeGreaterThan(0);
      const roots = r.concepts.map((id) => l.lexicon[id]);
      for (const root of roots) expect(root, r.text).toBeDefined();
      if (l.morphology.order === "head-modifier") roots.reverse();
      const first = foldName(spell(roots[0]!.split("+"), l.orthography));
      expect(foldName(r.text).startsWith(first), `${r.text} ${first}`).toBe(true);
    }
  });

  it("coins 4,000 names across founders and daughters with no near copies and nothing unreadable", () => {
    const founders = [20, 21, 22, 23].map(language);
    const langs = [
      ...founders,
      ...founders.map((f, k) =>
        deriveLanguage(f, 30 + k, 200, createStreams(`dt${k}`)("language")),
      ),
    ];
    const book = emptyBook();
    const rng = createStreams("regression")("naming");
    const kinds = ["settlement", "province", "people", "river", "lake", "realm"] as const;
    const nouns = CONCEPTS.filter((c) => c.kind === "noun").map((c) => c.id);
    const adjs = CONCEPTS.filter((c) => c.kind === "adjective").map((c) => c.id);
    let settlements = 0;
    let compounds = 0;
    for (let n = 0; n < 4000; n++) {
      const kind = kinds[n % kinds.length]!;
      const noun = nouns[rng.int(0, nouns.length - 1)]!;
      const adj = adjs[rng.int(0, adjs.length - 1)]!;
      const r = coinName(book, langs[n % langs.length]!, kind, [[adj, noun], [noun]], 0, -1, rng);
      if (kind === "settlement") {
        settlements++;
        if (r.concepts.length === 2) compounds++;
      }
    }
    expect(book.records.length).toBe(4000);
    // Names are short: most settlements keep one concept and a suffix, some keep both (0.19).
    expect(compounds / settlements).toBeGreaterThanOrEqual(0.1);

    const skeletons = new Map<string, string>();
    // prettier-ignore
    const barredOnset = /^(dl|tl|db|gb|bd|gd|dv|tv|cv|kv|gv|pv|bv|thl|shl|dz|ghl|khl|dhl|zhl|sr|shp|shn|tsv|ng|ll|rr|ss)/;
    for (const r of book.records) {
      const f = foldName(r.text);
      // Fold, collapse doubled letters and drop trailing vowels: no two names may share this.
      const skeleton = f.replace(/(.)\1+/g, "$1").replace(/[aeiouy]+$/, "");
      expect(skeletons.get(skeleton), `${r.text} / ${skeletons.get(skeleton)}`).toBeUndefined();
      skeletons.set(skeleton, r.text);
      expect(JARRING.includes(f), r.text).toBe(false);
      for (const bad of OFFENSIVE) expect(f.includes(bad), r.text).toBe(false);
      expect(f, r.text).not.toMatch(barredOnset);
      const noQu = f.replace(/qu/g, "q");
      expect(noQu, r.text).not.toMatch(/[aeiou]{3}/);
      expect(noQu, r.text).not.toMatch(/[^aeiouy' ]{4}/);
      expect(f, r.text).not.toMatch(/quu|[stdkcg]wu|([hjqvwxy])\1/);
      expect(r.text.replace(/[' ]/g, "").length, r.text).toBeLessThanOrEqual(12);
    }
  });

  it("throws on a concept the language lacks", () => {
    expect(() =>
      coinName(
        emptyBook(),
        language(1),
        "river",
        [["no-such-concept"]],
        0,
        -1,
        createStreams("x")("n"),
      ),
    ).toThrow();
  });
});

describe("languageAdjective", () => {
  it("starts with the name's stem, which drops final vowels, and gives six different words", () => {
    const names = [
      "Tess",
      "Kela",
      "Ori",
      "Vamo",
      "Dunim",
      "Brax",
      "Mar",
      "Ósa",
      "Têm",
      "Famuairrsau",
    ];
    for (const name of [...names, "Sequa", "Kerry", "Ya"]) {
      const stem = adjectiveStem(name);
      expect(name.startsWith(stem)).toBe(true);
      expect(stem.length).toBeGreaterThan(0);
      for (let v = 0; v < 6; v++) {
        const a = languageAdjective(name, v);
        expect(a.startsWith(stem), a).toBe(true);
        expect(a.length).toBeGreaterThan(stem.length);
      }
      expect(new Set([0, 1, 2, 3, 4, 5].map((v) => languageAdjective(name, v))).size).toBe(6);
    }
    expect(languageAdjective("Tess")).toBe("Tessian");
    expect(languageAdjective("Tess").startsWith("Tess")).toBe(true);
    expect(languageAdjective("Kela")).toBe("Kelan");
    expect(languageAdjective("Kela", 1)).toBe("Kelic");
    expect(languageAdjective("Vanto")).toBe("Vantan");
    expect(languageAdjective("Famuairrsau")).toBe("Famuairrsan");
    expect(languageAdjective("Ósa")).toBe("Ósan");
    expect(languageAdjective("Sequa")).toBe("Sequan");
    expect(languageAdjective("Dunim")).toBe("Dunimish");
    for (const name of ["Kela", "Vanto", "Famuairrsau", "Deghi"]) {
      expect(languageAdjective(name)).not.toMatch(/[aeiou](ic|ian|an)$/);
    }
  });
});

describe("syllables", () => {
  it("syllables count a diphthong once", () => {
    const vowels = ["a", "e", "i", "o", "u", "ai", "au"];
    expect(countSyllables(["t", "ai", "n"], vowels)).toBe(1);
    expect(countSyllables(["t", "a", "n", "o"], vowels)).toBe(2);
    expect(countSyllables(["k", "au", "r", "ai", "s"], vowels)).toBe(2);
    // Two vowels side by side read as one long vowel.
    expect(countSyllables(["n", "e", "a", "m"], vowels)).toBe(1);
    // A registered name is counted on its letters; a y between consonants is a vowel.
    expect(countLetterSyllables("Kelan")).toBe(2);
    expect(countLetterSyllables("Tessian")).toBe(2);
    expect(countLetterSyllables("Kyra")).toBe(2);
    expect(countLetterSyllables("Yara")).toBe(2);
  });
});

describe("place names", () => {
  const at = (text: string, kind: NameKind, x: number) => ({ ...record(text), kind, x, y: 0 });

  it("a repeated place name is at least 1000 km from its twins", () => {
    const book = emptyBook();
    registerName(book, at("Tessar", "settlement", 0));
    expect(isNameFree(book, "Tessar", "river", { x: 990, y: 0 })).toBe(false);
    expect(isNameFree(book, "Tessar", "river", { x: 1000, y: 0 })).toBe(true);
    // A near-copy (the same skeleton) only within 300 km.
    expect(isNameFree(book, "Tessara", "lake", { x: 250, y: 0 })).toBe(false);
    expect(isNameFree(book, "Tessara", "lake", { x: 350, y: 0 })).toBe(true);
    // A name a reader must tell apart never repeats, and a place never takes one.
    expect(isNameFree(book, "Tessar", "realm", { x: 5000, y: 0 })).toBe(false);
    expect(isNameFree(book, "Tessar", "river")).toBe(false);
    registerName(book, { ...record("Orvan"), kind: "realm" });
    expect(isNameFree(book, "Orvan", "settlement", { x: 5000, y: 0 })).toBe(false);
  });

  it("no text names more than three places", () => {
    const book = emptyBook();
    for (const x of [0, 1500, 3000]) registerName(book, at("Tessar", "settlement", x));
    expect(isNameFree(book, "Tessar", "settlement", { x: 4500, y: 0 })).toBe(false);
    expect(namesSharing(book.records, 0)).toEqual([1, 2]);
  });
});

describe("names of a tiny world", () => {
  let names: NameRecord[];
  beforeAll(() => {
    names = generateWorld({ seed: "short-names", size: "tiny" }).society.names;
  });

  it("every coined name has 1 to 4 syllables and at most 12 letters", () => {
    expect(new Set(names.map((r) => r.kind)).size).toBeGreaterThanOrEqual(6);
    for (const r of names) {
      expect(r.syllables, r.text).toBeGreaterThanOrEqual(1);
      expect(r.syllables, `${r.kind} ${r.text}`).toBeLessThanOrEqual(maxSyllablesOf(r.kind));
      expect(r.text.replace(/[' ]/g, "").length, r.text).toBeLessThanOrEqual(12);
    }
  });

  it("realm, people and language names are unique", () => {
    for (const r of names) {
      if (NAME_UNIQUENESS[r.kind] !== "world") continue;
      // Given names repeat by design (`NAME_UNIQUENESS.given` is "none"), so the book never holds
      // them and a house may share a text with a man or woman: only held names are twins.
      const twins = names.filter(
        (o) =>
          o.id !== r.id &&
          NAME_UNIQUENESS[o.kind] !== "none" &&
          (foldName(o.text) === foldName(r.text) || nameSkeleton(o.text) === nameSkeleton(r.text)),
      );
      expect(
        twins.map((o) => o.text),
        r.text,
      ).toEqual([]);
    }
  });

  it("repeats a place name only 1000 km from its twins, for at most three places", () => {
    // Given names check nothing and keep nothing out, so they are left aside on both sides.
    const checked = (id: number): boolean => NAME_UNIQUENESS[names[id]!.kind] !== "none";
    for (const r of names) {
      if (!checked(r.id)) continue;
      const twins = namesSharing(names, r.id).filter(checked);
      expect(twins.length, r.text).toBeLessThanOrEqual(2);
      for (const id of twins) {
        const o = names[id]!;
        expect(NAME_UNIQUENESS[o.kind], o.text).toBe("local");
        expect(
          Math.sqrt((o.x - r.x) * (o.x - r.x) + (o.y - r.y) * (o.y - r.y)),
        ).toBeGreaterThanOrEqual(1000);
      }
    }
  });
});
