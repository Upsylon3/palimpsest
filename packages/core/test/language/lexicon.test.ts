import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { CONCEPTS } from "../../src/language/concepts";
import { generateLanguage } from "../../src/language/lexicon";
import { spell } from "../../src/language/orthography";

const lang = (i: number) => generateLanguage(i, 0, createStreams(`lex-${i}`)("language"));

describe("CONCEPTS", () => {
  it("has at least 80 unique concepts with the ids and tags later tasks rely on", () => {
    expect(CONCEPTS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
    const ids = new Set(CONCEPTS.map((c) => c.id));
    const nouns =
      "ford bridge river harbour bay hill wood oak field lake sea land mountain stone spring marsh island coast valley plain fort town hall well meadow";
    const adjectives = "white black red green grey golden high low old new great little deep long north south east west far";
    for (const id of nouns.split(" ")) {
      const c = CONCEPTS.find((x) => x.id === id);
      expect(c, id).toBeDefined();
      expect(c!.kind).toBe("noun");
    }
    for (const id of adjectives.split(" ")) {
      expect(ids.has(id), id).toBe(true);
      expect(CONCEPTS.find((x) => x.id === id)!.kind).toBe("adjective");
    }
    const tags = new Set(CONCEPTS.flatMap((c) => c.tags));
    for (const t of ["water", "landform", "colour", "quality", "direction", "plant", "animal", "people", "place"]) {
      expect(tags.has(t), t).toBe(true);
    }
  });
});

describe("generateLanguage", () => {
  it("gives every concept a root, and roots are unique", () => {
    for (let i = 0; i < 30; i++) {
      const l = lang(i);
      for (const c of CONCEPTS) expect(l.lexicon[c.id], `${i} ${c.id}`).toBeTruthy();
      const roots = Object.values(l.lexicon);
      expect(new Set(roots).size).toBe(roots.length);
      const letters = roots.map((r) => spell(r.split("+"), l.orthography));
      expect(new Set(letters).size).toBe(letters.length);
      expect(l.parent).toBe(-1);
      expect(l.nameId).toBe(-1);
      expect(l.changes).toEqual([]);
    }
  });

  it("is deterministic and plain", () => {
    expect(lang(4)).toEqual(lang(4));
    expect(structuredClone(lang(4))).toEqual(lang(4));
  });
});
