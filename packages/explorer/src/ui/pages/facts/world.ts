import type { World, YearState } from "@palimpsest/core";
import type { Fact } from "./common.js";
import { linkList } from "./names.js";

export function worldFacts(world: World, s: YearState): Fact[] {
  const h = world.society.history;
  const year = s.year;
  const alivePeoples = world.society.peoples.filter((p) => s.peopleAlive[p.id] === 1).length;
  const foundedPeoples = world.society.peoples.filter((p) => p.founded <= year).length;
  const realms = h.realms.filter((r) => s.realmAlive[r.id] === 1).map((r) => r.id);
  const declared = h.wars.filter((w) => w.started <= year);
  const ended = declared.filter((w) => w.ended >= 0 && w.ended <= year).length;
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
      label: "Wars",
      value: [`${declared.length} declared, ${declared.length - ended} under way, ${ended} ended`],
    },
  ];
}
