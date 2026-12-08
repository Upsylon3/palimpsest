import { describe, expect, it } from "vitest";
import { CONSONANT_POOL } from "../../src/language/phonology";
import {
  NO_CODA,
  consonantSkeleton,
  isCoda,
  isOnset,
  letterClasses,
  lettersReadable,
  runsReadable,
  split,
  startReadable,
  wordReadable,
} from "../../src/language/readability";

const CONSONANTS = new Set(CONSONANT_POOL);
const isConsonant = (ph: string): boolean => CONSONANTS.has(ph);
const word = (s: string): string[] => split(s);

describe("phoneme rules", () => {
  it("splits phoneme strings", () => {
    expect(split("")).toEqual([]);
    expect(split("k+a+r")).toEqual(["k", "a", "r"]);
  });

  it("allows only the onsets and codas of the table", () => {
    for (const ok of ["", "p", "y", "kh", "p+r", "th+r", "s+t", "s+t+r", "s+k+w", "t+w", "g+w"]) {
      expect(isOnset(split(ok)), ok).toBe(true);
    }
    for (const bad of ["ng", "d+l", "t+l", "s+r", "sh+l", "d+v", "g+b", "s+f+r", "n+t"]) {
      expect(isOnset(split(bad)), bad).toBe(false);
    }
    for (const ok of ["", "n", "kh", "x", "n+t", "r+s", "k+s"])
      expect(isCoda(split(ok)), ok).toBe(true);
    for (const bad of ["h", "w", "kw", "ny", "y", "zh", "gh", "dh", "t+r", "s+t+r"]) {
      expect(isCoda(split(bad)), bad).toBe(false);
    }
    expect([...NO_CODA].sort()).toEqual(["dh", "gh", "h", "kw", "ny", "w", "y", "zh"]);
  });

  it("bars u only after kw or a w that ends a cluster", () => {
    expect(runsReadable(word("w+u+n"), isConsonant)).toBe(true);
    expect(runsReadable(word("a+n+w+u"), isConsonant)).toBe(true);
    expect(runsReadable(word("kw+u+n"), isConsonant)).toBe(false);
    for (const c of ["s", "t", "d", "k", "g"]) {
      expect(runsReadable(word(`${c}+w+u+n`), isConsonant), c).toBe(false);
      expect(runsReadable(word(`a+${c}+w+u`), isConsonant), c).toBe(false);
    }
  });

  it("keeps runs to 2 vowels and 3 consonants", () => {
    expect(runsReadable(word("k+a+i+t"), isConsonant)).toBe(true);
    expect(runsReadable(word("k+a+i+o+t"), isConsonant)).toBe(false);
    expect(runsReadable(word("a+n+s+t+a"), isConsonant)).toBe(true);
    expect(runsReadable(word("a+n+s+t+r+a"), isConsonant)).toBe(false);
  });

  it("needs a word to start with an onset and split every medial run", () => {
    expect(wordReadable(word("s+t+r+a+n"), isConsonant)).toBe(true);
    expect(wordReadable(word("d+l+a+n"), isConsonant)).toBe(false);
    expect(wordReadable(word("ng+a+r"), isConsonant)).toBe(false);
    expect(wordReadable(word("k+a+n+t+r+a"), isConsonant)).toBe(true); // n | tr
    expect(wordReadable(word("k+a+zh+g+a"), isConsonant)).toBe(false); // zh is no coda
    expect(wordReadable(word("k+a+d+l+a"), isConsonant)).toBe(true); // d | l
    expect(wordReadable(word("a+i"), isConsonant)).toBe(false); // no consonant
    expect(wordReadable(word("s+t"), isConsonant)).toBe(false); // no vowel
  });

  it("takes the consonants of a piece as its skeleton", () => {
    const skel = (s: string) => consonantSkeleton(word(s), isConsonant);
    expect(skel("n+a")).toBe(skel("n+u"));
    expect(skel("n+a")).not.toBe(skel("m+a"));
    expect(skel("a+i")).toBe("");
  });
});

describe("letter rules", () => {
  it("classes letters, with y, apostrophe and space ending runs and the u of qu left out", () => {
    expect(letterClasses("Quaitar")).toBe("cvvcvc");
    expect(letterClasses("Ayo't")).toBe("v-v-c");
  });

  it("allows at most 2 vowel letters and 3 consonant letters in a row", () => {
    for (const ok of ["Strand", "Tessar", "Quaitar", "Ayoa", "Kaul", "Ald'str", "Ainbrek"]) {
      expect(lettersReadable(ok), ok).toBe(true);
    }
    for (const bad of ["Famuairrsau", "Kaúi", "Dyrnth", "Zhoplavngpapa", "Toeia"]) {
      expect(lettersReadable(bad), bad).toBe(false);
    }
  });

  it("bars quu, wu after a cluster consonant, and doubled h j q v w x y", () => {
    for (const bad of [
      "Quun",
      "Swun",
      "Atwu",
      "Kwun",
      "Cwüra",
      "Pishhe",
      "Doravvi",
      "Hajja",
      "Faxxu",
      "Tawwa",
      "Kayyo",
    ]) {
      expect(lettersReadable(bad), bad).toBe(false);
    }
    for (const ok of [
      "Wun",
      "Anwu",
      "Quan",
      "Tella",
      "Kessa",
      "Doree",
      "Fooki",
      "Rinni",
      "Bruuk",
    ]) {
      expect(lettersReadable(ok), ok).toBe(true);
    }
  });

  it("needs a name to start with a spelled onset and no doubled first letter", () => {
    for (const ok of [
      "Strand",
      "Thrak",
      "Shrin",
      "Quan",
      "Ama",
      "Skwel",
      "Yaro",
      "Chen",
      "Kasa",
      "Cara",
      "Ésta",
    ]) {
      expect(startReadable(ok), ok).toBe(true);
    }
    for (const bad of [
      "Dlan",
      "Tlok",
      "Ngar",
      "Srin",
      "Thlad",
      "Llan",
      "Rrom",
      "Ssana",
      "Ééra",
      "Gbaro",
    ]) {
      expect(startReadable(bad), bad).toBe(false);
    }
  });
});
