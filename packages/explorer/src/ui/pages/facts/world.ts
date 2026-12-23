import type { SentencePart, World, YearState } from "@palimpsest/core";
import { grouped } from "../../text.js";
import type { Fact } from "./common.js";
import { link, linkList } from "./names.js";

/** The settlements the world's page lists. */
const LARGEST_SETTLEMENTS = 10;

export function worldFacts(world: World, s: YearState): Fact[] {
  const h = world.society.history;
  const year = s.year;
  const alivePeoples = world.society.peoples.filter((p) => s.peopleAlive[p.id] === 1).length;
  const foundedPeoples = world.society.peoples.filter((p) => p.founded <= year).length;
  const realms = h.realms.filter((r) => s.realmAlive[r.id] === 1).map((r) => r.id);
  const largest = h.settlements
    .filter((x) => x.founded <= year && s.settlementAlive[x.id] === 1)
    .sort((a, b) => s.settlementPopulation[b.id]! - s.settlementPopulation[a.id]! || a.id - b.id)
    .slice(0, LARGEST_SETTLEMENTS);
  const declared = h.wars.filter((w) => w.started <= year);
  const ended = declared.filter((w) => w.ended >= 0 && w.ended <= year).length;
  const largestValue: SentencePart[] = [];
  largest.forEach((x, i) => {
    if (i > 0) largestValue.push("\n");
    largestValue.push(
      link(world, "settlement", x.id, year),
      ` — ${grouped.format(s.settlementPopulation[x.id]!)}`,
    );
  });
  return [
    { label: "History", value: [`${h.years} years, from Year 0 to Year ${h.years}`] },
    { label: "Peoples", value: [`${alivePeoples} alive, ${foundedPeoples} founded so far`] },
    {
      label: "Realms",
      value: [
        `${realms.length}`,
        ...(realms.length > 0 ? [": "] : []),
        ...linkList(world, "realm", realms, year, ""),
      ],
    },
    {
      label: "Largest settlements",
      value: largest.length > 0 ? largestValue : ["None yet"],
    },
    {
      label: "Wars",
      value: [`${declared.length} declared, ${declared.length - ended} under way, ${ended} ended`],
    },
  ];
}
