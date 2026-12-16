import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import { CONCEPTS } from "../../src/language/concepts";
import { generateLanguage } from "../../src/language/lexicon";
import { spell } from "../../src/language/orthography";
import { SOUND_CHANGE_LIBRARY, applySoundChanges } from "../../src/language/sound-change";

const lang = (i: number) => generateLanguage(i, 0, createStreams(`lex-${i}`)("language"));
const split = (r: string): string[] => (r === "" ? [] : r.split("+"));

/** Every concept id in order. CONCEPTS is append-only: this list may only grow at its end. */
// prettier-ignore
const PINNED_ORDER = [
  "ford river harbour bay lake sea spring marsh stream pool brook falls shore fen tide island coast",
  "stone hill mountain valley plain ridge cliff cape peak dale moor heath cave land field meadow",
  "wood oak ash elm pine birch willow thorn reed fern briar yew wolf bear deer hawk crow fox boar",
  "eel salmon swan raven stag horse sheep hound heron owl seal folk kin clan tribe kindred host band",
  "home hearth fort town hall well bridge village mill gate tower market crossing hold stead",
  "white black red green grey golden blue brown yellow pale dark silver high low old new great",
  "little deep long fair swift still cold warm bright broad narrow sacred lost wild hidden lonely",
  "bitter sweet north south east west far near king iron",
].join(" ").split(" ");

describe("CONCEPTS", () => {
  it("has at least 80 unique concepts with the ids and tags the name code relies on", () => {
    expect(CONCEPTS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
    const ids = new Set(CONCEPTS.map((c) => c.id));
    const nouns =
      "ford bridge river harbour bay hill wood oak field lake sea land mountain stone spring marsh island coast valley plain fort town hall well meadow";
    const adjectives =
      "white black red green grey golden high low old new great little deep long north south east west far";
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
    for (const t of [
      "water",
      "landform",
      "colour",
      "quality",
      "direction",
      "plant",
      "animal",
      "people",
      "place",
    ]) {
      expect(tags.has(t), t).toBe(true);
    }
  });

  it("keeps its order, with new concepts only appended", () => {
    expect(CONCEPTS.slice(0, PINNED_ORDER.length).map((c) => c.id)).toEqual(PINNED_ORDER);
    expect(CONCEPTS.find((c) => c.id === "king")).toMatchObject({ kind: "noun", tags: ["ruler"] });
    expect(CONCEPTS.find((c) => c.id === "iron")).toMatchObject({
      kind: "adjective",
      tags: ["colour"],
    });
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

  it("spells every root readably: letter runs, onset and first letter", () => {
    // prettier-ignore
    const onsets = new Set([
      "pl", "pr", "bl", "br", "tr", "dr", "kl", "kr", "gl", "gr", "fr", "thr", "shr", "fl",
      "sp", "st", "sk", "sm", "sn", "sl", "sw", "tw", "dw", "kw", "gw",
      "spl", "spr", "str", "skl", "skr", "stw", "skw",
    ]);
    for (let i = 0; i < 30; i++) {
      const l = lang(i);
      const vowels = new Set(l.phonology.vowels);
      for (const [id, r] of Object.entries(l.lexicon)) {
        const root = split(r);
        const w = spell(root, l.orthography);
        const label = `${i} ${id} ${w}`;
        const noQu = w.replace(/q[uúü]/g, "q");
        expect(noQu, label).not.toMatch(/[aeiouáéíóúâêôäëöü]{3}/);
        expect(noQu, label).not.toMatch(/[^aeiouyáéíóúâêôäëöü]{4}/);
        expect(w, label).not.toMatch(/q[uúü][uúü]|[stdkcg]w[uúü]|([hjqvwxy])\1/);
        expect(w[1], label).not.toBe(w[0]);
        const first = root.slice(
          0,
          root.findIndex((ph) => vowels.has(ph)),
        );
        if (first.length >= 2) expect(onsets.has(first.join("")), label).toBe(true);
        if (first.length === 1) expect(first[0], label).not.toBe("ng");
      }
    }
  });

  it("keeps roots short: one syllable for about the language's share, two for the rest", () => {
    const shares: number[] = [];
    for (let i = 0; i < 30; i++) {
      const l = lang(i);
      const vowels = new Set(l.phonology.vowels);
      const nuclei = (r: string[]) =>
        r.filter((ph, k) => vowels.has(ph) && !vowels.has(r[k - 1] ?? "")).length;
      let one = 0;
      for (const c of CONCEPTS) {
        const n = nuclei(split(l.lexicon[c.id]!));
        expect(n, `${i} ${c.id}`).toBeLessThanOrEqual(2);
        if (n === 1) one++;
      }
      const share = one / CONCEPTS.length;
      expect(Math.abs(share - l.phonology.oneSyllableShare), `${i}`).toBeLessThan(0.25);
      shares.push(share);
    }
    // Languages differ in rhythm.
    expect(Math.max(...shares) - Math.min(...shares)).toBeGreaterThan(0.15);
  });

  it("draws roots that no single library sound change would merge", () => {
    for (let i = 0; i < 30; i++) {
      const l = lang(i);
      const roots = Object.values(l.lexicon).map(split);
      for (const ch of SOUND_CHANGE_LIBRARY) {
        const out = roots.map((r) => applySoundChanges(r, [ch], l.phonology.vowels).join("+"));
        expect(new Set(out).size, `${i} ${ch.from}>${ch.to}/${ch.context}`).toBe(out.length);
      }
    }
  });

  it("is deterministic and plain", () => {
    expect(lang(4)).toEqual(lang(4));
    expect(structuredClone(lang(4))).toEqual(lang(4));
  });
});
