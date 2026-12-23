import { CONCEPTS, spell, type EntityRef, type World } from "@palimpsest/core";
import type { Fact } from "./common.js";
import { link, linkList } from "./names.js";

/** The words a language's page shows. */
const SAMPLE_WORDS = 5;

/** The first words of a language, in the order of the concept list: the same every time. */
function sampleWords(world: World, id: number): string[] {
  const language = world.society.languages[id]!;
  const words: string[] = [];
  for (const concept of CONCEPTS) {
    const root = language.lexicon[concept.id];
    if (root === undefined) continue;
    words.push(`${spell(root.split("+"), language.orthography)} '${concept.gloss}'`);
    if (words.length === SAMPLE_WORDS) break;
  }
  return words;
}

export function languageFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const l = world.society.languages[ref.id]!;
  const speakers = world.society.peoples
    .filter((p) => p.languageId === ref.id && p.founded <= year)
    .map((p) => p.id);
  const daughters = world.society.languages
    .filter((d) => d.parent === ref.id && d.born <= year)
    .map((d) => d.id);
  return [
    {
      label: "Parent",
      value:
        l.parent >= 0 ? [link(world, "language", l.parent, year)] : ["None — a founding language"],
    },
    { label: "Daughters", value: linkList(world, "language", daughters, year) },
    { label: "Spoken by", value: linkList(world, "people", speakers, year) },
    { label: "Sample words", value: [sampleWords(world, ref.id).join(", ")] },
    { label: "Began", value: [`Year ${l.born}`] },
  ];
}
