import { conceptsOf } from "../language/concepts";
import type { Language } from "../language/lexicon";
import { drawPiece, pieceReadable } from "../language/morphology";
import { coinName } from "../language/names";
import { split } from "../language/readability";
import { applySoundChanges } from "../language/sound-change";
import type { Prng } from "../rng/prng";
import type { SimContext } from "../history/simulate";
import type { Culture, Customs, GivenNames, People, SuccessionLaw } from "../history/types";

/** Given names in a people's stock, for each sex. */
export const GIVEN_NAMES_PER_SEX = 30;

/** Weights of primogeniture, seniority and elective succession by way of life. */
export const LAW_WEIGHTS: Readonly<Record<Culture["subsistence"], readonly number[]>> = {
  farming: [0.6, 0.3, 0.1],
  herding: [0.2, 0.5, 0.3],
  fishing: [0.3, 0.3, 0.4],
};
/** A people at least this mercantile doubles the weight of elective succession. */
export const ELECTIVE_MERCANTILE = 0.6;
/** Weights of the women customs, in the order of `WOMEN`. */
export const WOMEN_WEIGHTS = [0.25, 0.6, 0.15] as const;
export const WOMEN = ["never", "lacking-sons", "equal"] as const;
/** The chance of two-root given names. */
export const COMPOUND_NAMING = 0.6;
/** The chance that a daughter people keeps each custom of its parent. */
export const CUSTOM_KEPT = 0.8;

const FEMALE_SHAPES = ["V+C", "C+V+C"] as const;
const MALE_SHAPES = ["V+C", "C+V"] as const;
/** Draws of a men's ending before one whose consonants differ from the women's is given up on. */
const ENDING_ATTEMPTS = 60;

function drawLaw(culture: Culture, rng: Prng): SuccessionLaw {
  const w = LAW_WEIGHTS[culture.subsistence].slice();
  if (culture.mercantile >= ELECTIVE_MERCANTILE) w[2] = w[2]! * 2;
  return rng.weightedIndex(w) as SuccessionLaw;
}

const drawWomen = (rng: Prng): Customs["women"] => WOMEN[rng.weightedIndex(WOMEN_WEIGHTS)]!;
const drawNaming = (rng: Prng): Customs["naming"] =>
  rng.chance(COMPOUND_NAMING) ? "compound" : "single";

/** The consonants of a piece, "+"-joined: two endings with the same ones read alike. */
function consonantsOf(piece: string, lang: Language): string {
  const cons = new Set(lang.phonology.consonants);
  return split(piece)
    .filter((ph) => cons.has(ph))
    .join("+");
}

/** A men's ending whose consonants differ from the women's ending. */
function drawMaleEnding(lang: Language, female: string, rng: Prng): string {
  let piece = "";
  for (let attempt = 0; attempt < ENDING_ATTEMPTS; attempt++) {
    piece = drawPiece(lang.phonology, rng, MALE_SHAPES, lang.orthography);
    if (consonantsOf(piece, lang) !== consonantsOf(female, lang)) break;
  }
  return piece;
}

/**
 * The customs of a founding people, from `rng` (its own `customs.<id>` stream): the succession
 * law by its way of life (elective doubled for a mercantile people), whether women inherit, the
 * naming custom, and the women's and men's name endings in the sounds of `lang`.
 */
export function customsFor(people: Pick<People, "culture">, rng: Prng, lang: Language): Customs {
  const succession = drawLaw(people.culture, rng);
  const women = drawWomen(rng);
  const naming = drawNaming(rng);
  const femaleEnding = drawPiece(lang.phonology, rng, FEMALE_SHAPES, lang.orthography);
  const maleEnding = drawMaleEnding(lang, femaleEnding, rng);
  return { succession, women, naming, femaleEnding, maleEnding };
}

/** True if an ending still reads and still ends on a consonant after sound changes. */
function endingHolds(piece: string, lang: Language): boolean {
  const phonemes = split(piece);
  const last = phonemes[phonemes.length - 1];
  return (
    last !== undefined &&
    lang.phonology.consonants.includes(last) &&
    pieceReadable(lang.phonology, piece, lang.orthography)
  );
}

/**
 * A daughter people's customs: each of succession (drawn for its own `culture`), women and
 * naming is kept with 0.8 and redrawn otherwise; both endings go through the daughter
 * language's sound changes, and one that no longer reads or no longer ends on a consonant is
 * drawn afresh.
 */
export function deriveCustoms(
  parent: Customs,
  culture: Culture,
  daughterLang: Language,
  rng: Prng,
): Customs {
  const succession = rng.chance(CUSTOM_KEPT) ? parent.succession : drawLaw(culture, rng);
  const women = rng.chance(CUSTOM_KEPT) ? parent.women : drawWomen(rng);
  const naming = rng.chance(CUSTOM_KEPT) ? parent.naming : drawNaming(rng);
  const changed = (piece: string): string =>
    applySoundChanges(split(piece), daughterLang.changes, daughterLang.phonology.vowels).join("+");
  let femaleEnding = changed(parent.femaleEnding);
  if (!endingHolds(femaleEnding, daughterLang)) {
    femaleEnding = drawPiece(daughterLang.phonology, rng, FEMALE_SHAPES, daughterLang.orthography);
  }
  let maleEnding = changed(parent.maleEnding);
  if (
    !endingHolds(maleEnding, daughterLang) ||
    consonantsOf(maleEnding, daughterLang) === consonantsOf(femaleEnding, daughterLang)
  ) {
    maleEnding = drawMaleEnding(daughterLang, femaleEnding, rng);
  }
  return { succession, women, naming, femaleEnding, maleEnding };
}

const COMPOUND_ADJECTIVES = conceptsOf("adjective", ["colour", "quality"]);
const COMPOUND_NOUNS = conceptsOf("noun", ["animal", "ruler"]);
const SINGLE_NOUNS = conceptsOf("noun", ["animal", "plant", "landform"]);

/** `count` distinct concept tuples of the naming custom. */
function freshTuples(naming: Customs["naming"], count: number, rng: Prng): string[][] {
  const out: string[][] = [];
  const seen = new Set<string>();
  while (out.length < count) {
    const tuple =
      naming === "compound"
        ? [rng.pick(COMPOUND_ADJECTIVES).id, rng.pick(COMPOUND_NOUNS).id]
        : [rng.pick(SINGLE_NOUNS).id];
    const key = tuple.join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tuple);
  }
  return out;
}

/**
 * Coins a people's stock of given names, 30 for each sex, in its language, with `rng` (its own
 * `customs.<id>` stream). A founding people draws distinct tuples of its naming custom; a
 * daughter coins its parent's tuples in order, so the names of related peoples are cognate.
 * Men's names take no ending under the compound custom and `maleEnding` under the single one;
 * women's names take `femaleEnding`. Every name is a `person` record in the book.
 */
export function coinGivenNames(
  ctx: SimContext,
  people: People,
  year: number,
  rng: Prng,
): GivenNames {
  const { society, book } = ctx;
  const lang = society.languages[people.languageId]!;
  const parent = people.parent >= 0 ? society.peoples[people.parent] : undefined;
  const { naming, femaleEnding, maleEnding } = people.customs;
  const tuplesFor = (sex: "male" | "female"): string[][] => {
    if (parent === undefined) return freshTuples(naming, GIVEN_NAMES_PER_SEX, rng);
    return parent.givenNames[sex].map((id) => {
      const concepts = society.names[id]!.concepts;
      return concepts.length > 0 ? concepts.slice() : freshTuples(naming, 1, rng)[0]!;
    });
  };
  const coin = (tuples: string[][], suffix: string): number[] =>
    tuples.map((t) => coinName(book, lang, "person", [t], year, people.id, rng, suffix).id);
  const male = coin(tuplesFor("male"), naming === "compound" ? "" : maleEnding);
  const female = coin(tuplesFor("female"), femaleEnding);
  return { male, female };
}
