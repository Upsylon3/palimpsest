import { blazon, type EntityRef, type World, type YearState } from "@palimpsest/core";
import { membersOf } from "../../family.js";
import type { Fact } from "./common.js";
import { link, linkList } from "./names.js";

export function dynastyFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const h = world.society.history;
  const d = h.dynasties[ref.id]!;
  const year = s.year;
  const members = membersOf(h, ref.id)
    .map((id) => h.characters.get(id)!)
    .filter((c) => c.born <= year);
  const living = members.filter((c) => c.died < 0 || c.died > year).length;
  const ruling = h.realms
    .map((_, r) => r)
    .filter((r) => {
      const ruler = s.realmAlive[r] === 1 ? (s.realmRuler[r] ?? -1) : -1;
      return ruler >= 0 && h.characters.get(ruler)?.dynasty === ref.id;
    });
  const branches = h.dynasties.filter((b) => b.parent === ref.id && b.founded <= year);
  const out: Fact[] = [
    { label: "Founder", value: [link(world, "character", d.founder, year)] },
    { label: "Seat", value: [link(world, "settlement", d.seat, year)] },
    { label: "Founded", value: [`Year ${d.founded}`] },
    { label: "Arms", value: [blazon(d.arms)] },
  ];
  if (d.parent >= 0) {
    out.push({ label: "Senior line", value: [link(world, "dynasty", d.parent, year)] });
  }
  if (branches.length > 0) {
    out.push({
      label: "Cadet branches",
      value: linkList(
        world,
        "dynasty",
        branches.map((b) => b.id),
        year,
      ),
    });
  }
  out.push({ label: "Members", value: [`${members.length}, ${living} living`] });
  if (ruling.length > 0)
    out.push({ label: "Rules", value: linkList(world, "realm", ruling, year) });
  return out;
}
