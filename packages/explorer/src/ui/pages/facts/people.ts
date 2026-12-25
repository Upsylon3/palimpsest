import { LIVES_AS, type EntityRef, type World, type YearState } from "@palimpsest/core";
import { grouped } from "../../text.js";
import { provincesOf, sum, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

export function peopleFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const p = world.society.peoples[ref.id]!;
  const year = s.year;
  const held = provincesOf(s, (q) => s.provincePeople[q] === ref.id);
  const daughters = world.society.peoples
    .filter((q) => q.parent === ref.id && q.founded <= year)
    .map((q) => q.id);
  return [
    { label: "They live as", value: [LIVES_AS[p.culture.subsistence]] },
    { label: "Language", value: [link(world, "language", p.languageId, year)] },
    { label: "Homeland", value: [link(world, "province", p.originProvince, year)] },
    { label: "Provinces held", value: [`${held.length}`] },
    { label: "Population", value: [grouped.format(sum(s.provincePopulation, held))] },
    {
      label: "Parent",
      value: p.parent >= 0 ? [link(world, "people", p.parent, year)] : ["None — a founding people"],
    },
    { label: "Daughters", value: linkList(world, "people", daughters, year) },
    { label: "Founded", value: [`Year ${p.founded}`] },
  ];
}
