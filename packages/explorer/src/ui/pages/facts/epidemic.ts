import type { EntityRef, World, YearState } from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { grouped } from "../../text.js";
import { eventsOfType, type Fact } from "./common.js";
import type { Life } from "./life.js";
import { link, linkList } from "./names.js";

export function epidemicFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  s: YearState,
  life: Life,
): Fact[] {
  const h = world.society.history;
  const e = h.epidemics[ref.id]!;
  const year = s.year;
  // The realms reached by the year, in order, the first where it broke out.
  const reached: number[] = [];
  for (const type of ["epidemic-began", "epidemic-reached"] as const) {
    for (const x of eventsOfType(world, index, ref, type, year)) {
      for (const r of x.realms) if (r >= 0 && !reached.includes(r)) reached.push(r);
    }
  }
  const sick = e.provinces.filter((_, i) => e.infected[i]! <= year).length;
  const out: Fact[] = [
    { label: "Kind", value: [e.kind === "great" ? "A great plague" : "A lesser sickness"] },
    {
      label: "Began",
      value: [`Year ${e.began}, at `, link(world, "settlement", e.origin, e.began)],
    },
    { label: "Reached", value: linkList(world, "realm", reached, year) },
    { label: "Provinces", value: [`${sick}`] },
  ];
  // The toll is known once it is over.
  if (life.phase === "ended" && e.population > 0) {
    const share = Math.round((1000 * e.deaths) / e.population) / 10;
    out.push({
      label: "Deaths",
      value: [`${grouped.format(e.deaths)}, ${share}% of the known world`],
    });
  }
  return out;
}
