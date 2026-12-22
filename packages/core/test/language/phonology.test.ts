import { describe, expect, it } from "vitest";
import { createStreams } from "../../src/rng/streams";
import {
  CONSONANT_POOL,
  VOWEL_SYSTEMS,
  generatePhonology,
  makeRoot,
} from "../../src/language/phonology";
import { SPELLINGS, generateOrthography, spell } from "../../src/language/orthography";

const ALPHABET = /^[a-záéíóúâêôäëöü]+$/;
const ACCENTED = /[áéíóúâêôäëöü]/;

function language(i: number) {
  const rng = createStreams(`lang-${i}`)("language");
  const p = generatePhonology(rng);
  const o = generateOrthography(p, rng);
  return { rng, p, o };
}

function isValidRoot(
  root: string[],
  consonants: Set<string>,
  onsets: Set<string>,
  codas: Set<string>,
): boolean {
  const runs: string[][] = [[]];
  for (const ph of root) {
    if (consonants.has(ph)) runs[runs.length - 1]!.push(ph);
    else runs.push([]);
  }
  const first = runs[0]!.join("+");
  const last = runs[runs.length - 1]!.join("+");
  if (runs.length === 1) return false; // no vowel at all
  if (!onsets.has(first) || !codas.has(last)) return false;
  for (let r = 1; r < runs.length - 1; r++) {
    const run = runs[r]!;
    let ok = false;
    for (let k = 0; k <= run.length; k++) {
      if (codas.has(run.slice(0, k).join("+")) && onsets.has(run.slice(k).join("+"))) ok = true;
    }
    if (!ok) return false;
  }
  return true;
}

describe("phoneme pools", () => {
  it("spell every phoneme within the name alphabet and never longer than its symbol", () => {
    for (const ph of [...CONSONANT_POOL, ...new Set(VOWEL_SYSTEMS.flat())]) {
      expect(SPELLINGS[ph]?.length, ph).toBeGreaterThan(0);
      for (const a of SPELLINGS[ph]!) {
        expect(a, ph).toMatch(ALPHABET);
        expect(a.length, ph).toBeLessThanOrEqual(ph.length);
      }
    }
  });
});

describe("generatePhonology", () => {
  it("keeps inventory sizes in range and syllable patterns over C and V", () => {
    for (let i = 0; i < 50; i++) {
      const { p } = language(i);
      expect(p.consonants.length).toBeGreaterThanOrEqual(12);
      expect(p.consonants.length).toBeLessThanOrEqual(24);
      expect(new Set(p.consonants).size).toBe(p.consonants.length);
      for (const c of p.consonants) expect(CONSONANT_POOL).toContain(c);
      expect(VOWEL_SYSTEMS.some((s) => s.join() === p.vowels.join())).toBe(true);
      expect(p.syllables.length).toBeGreaterThan(0);
      for (const s of p.syllables) {
        expect(s.pattern).toMatch(/^[CV]+$/);
        expect(s.pattern).toContain("V");
        expect(s.weight).toBeGreaterThan(0);
      }
      expect(p.onsets).toContain("");
      expect(p.codas).toContain("");
      expect(p.oneSyllableShare).toBeGreaterThanOrEqual(0.45);
      expect(p.oneSyllableShare).toBeLessThanOrEqual(0.75);
    }
  });

  it("spells every inventory phoneme, with different phonemes spelled differently", () => {
    for (let i = 0; i < 50; i++) {
      const { p, o } = language(i);
      const all = [...p.consonants, ...p.vowels];
      for (const ph of all) expect(o.spelling[ph], ph).toMatch(ALPHABET);
      expect(new Set(all.map((ph) => o.spelling[ph])).size).toBe(all.length);
    }
  });
});

describe("makeRoot and spell", () => {
  it("builds readable roots from allowed clusters, spelled in 2-10 letters with no triple", () => {
    for (let i = 0; i < 50; i++) {
      const { p, o, rng } = language(i);
      const cons = new Set(p.consonants);
      const onsets = new Set(p.onsets);
      const codas = new Set(p.codas);
      for (let k = 0; k < 400; k++) {
        const root = makeRoot(p, rng);
        expect(isValidRoot(root, cons, onsets, codas), root.join("+")).toBe(true);
        // At most three consonants or two vowels in a row.
        const shape = root.map((ph) => (cons.has(ph) ? "C" : "V")).join("");
        expect(shape, root.join("+")).toMatch(/^(?!.*CCCC)(?!.*VVV).*C/);
        const w = spell(root, o);
        expect(w).toMatch(ALPHABET);
        expect(w.length).toBeGreaterThanOrEqual(2);
        expect(w.length).toBeLessThanOrEqual(10);
        expect(w).not.toMatch(/(.)\1\1/);
      }
    }
  });

  it("collapses a triple letter and softens c", () => {
    const o = { spelling: { a: "a", k: "c", e: "e" } };
    expect(spell(["a", "a", "a"], o)).toBe("aa");
    expect(spell(["k", "e"], o)).toBe("ke");
    expect(spell(["k", "a"], o)).toBe("ca");
  });
});

describe("readable onsets", () => {
  const ALLOWED = new Set([
    "pl",
    "pr",
    "bl",
    "br",
    "tr",
    "dr",
    "kl",
    "kr",
    "gl",
    "gr",
    "fr",
    "thr",
    "shr",
    "fl",
    "sp",
    "st",
    "sk",
    "sm",
    "sn",
    "sl",
    "sw",
    "tw",
    "dw",
    "kw",
    "gw",
  ]);
  const flat = (onset: string): string => onset.split("+").join("");

  it("allows no onset outside the English-readable set", () => {
    for (let i = 0; i < 50; i++) {
      const { p } = language(i);
      for (const onset of p.onsets) {
        if (onset.split("+").length < 2) continue;
        expect(ALLOWED.has(flat(onset)), `lang-${i}: ${onset}`).toBe(true);
      }
    }
  });

  it("never puts a u vowel after a w onset, over 1000 roots of each language", () => {
    for (let i = 0; i < 50; i++) {
      const { p, o, rng } = language(i);
      const cons = new Set(p.consonants);
      const codas = new Set(p.codas);
      const forbidden = (onset: string): boolean => onset === "kw" || onset.endsWith("+w");
      const onsets = new Set(p.onsets);
      for (let k = 0; k < 1000; k++) {
        const root = makeRoot(p, rng);
        const w = spell(root, o);
        expect(w, `lang-${i}`).not.toMatch(/quu/);
        // Each u needs a parse of its consonant run in which its onset is not a w onset.
        root.forEach((ph, at) => {
          if (ph !== "u") return;
          let start = at;
          while (start > 0 && cons.has(root[start - 1]!)) start--;
          const run = root.slice(start, at);
          let ok = false;
          for (let c = 0; c <= run.length; c++) {
            const coda = run.slice(0, c).join("+");
            const onset = run.slice(c).join("+");
            const codaOk = start === 0 ? c === 0 : codas.has(coda);
            if (codaOk && onsets.has(onset) && !forbidden(onset)) ok = true;
          }
          expect(ok, `lang-${i}: ${root.join("+")}`).toBe(true);
        });
      }
    }
  });
});

describe("readable codas and joins", () => {
  const CODAS = new Set([
    "n+t",
    "n+d",
    "n+k",
    "m+p",
    "l+t",
    "l+d",
    "l+k",
    "l+p",
    "l+f",
    "l+m",
    "l+s",
    "r+t",
    "r+d",
    "r+k",
    "r+n",
    "r+m",
    "r+s",
    "s+t",
    "s+k",
    "s+p",
    "f+t",
    "k+t",
    "k+s",
  ]);

  it("allows only readable codas, and never h, w, kw, ny, y, zh, gh or dh alone", () => {
    for (let i = 0; i < 50; i++) {
      const { p } = language(i);
      for (const coda of p.codas) {
        if (coda === "") continue;
        if (coda.includes("+")) expect(CODAS.has(coda), `lang-${i}: ${coda}`).toBe(true);
        else
          expect(["h", "w", "kw", "ny", "y", "zh", "gh", "dh"], `lang-${i}: ${coda}`).not.toContain(
            coda,
          );
      }
    }
  });
});

describe("root length", () => {
  it("draws roots of 1 or 2 syllables, or exactly the number asked for", () => {
    for (let i = 0; i < 20; i++) {
      const { p, rng } = language(i);
      const vowels = new Set(p.vowels);
      // A vowel phoneme starts a syllable nucleus unless it follows another vowel.
      const nuclei = (root: string[]) =>
        root.filter((ph, k) => vowels.has(ph) && !vowels.has(root[k - 1] ?? "")).length;
      for (let k = 0; k < 200; k++) {
        expect(nuclei(makeRoot(p, rng, [1, 1]))).toBe(1);
        expect(nuclei(makeRoot(p, rng))).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe("variety across languages", () => {
  const langs = Array.from({ length: 50 }, (_, i) => language(i));

  it("gives at least 45 distinct consonant inventories", () => {
    expect(new Set(langs.map((l) => l.p.consonants.join(","))).size).toBeGreaterThanOrEqual(45);
  });

  it("gives at least 30 distinct sets of the five most frequent bigrams", () => {
    const sets = new Set<string>();
    for (const { p, o, rng } of langs) {
      const counts = new Map<string, number>();
      for (let k = 0; k < 200; k++) {
        const w = spell(makeRoot(p, rng), o);
        for (let j = 0; j + 1 < w.length; j++) {
          const bg = w.slice(j, j + 2);
          counts.set(bg, (counts.get(bg) ?? 0) + 1);
        }
      }
      const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 5)
        .map((e) => e[0])
        .sort();
      sets.add(top.join(","));
    }
    expect(sets.size).toBeGreaterThanOrEqual(30);
  });

  it("uses accented vowels in at most a quarter of languages", () => {
    const n = langs.filter((l) => Object.values(l.o.spelling).some((s) => ACCENTED.test(s))).length;
    expect(n).toBeLessThanOrEqual(12);
  });
});
