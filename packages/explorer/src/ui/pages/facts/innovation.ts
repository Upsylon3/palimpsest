import {
  CRAFTS,
  INNOVATIONS,
  craftOpen,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { plural } from "../../text.js";
import { andList, eventsOfType, joined, LIST_MAX, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

export function innovationFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  s: YearState,
): Fact[] {
  const h = world.society.history;
  const first = h.innovations[ref.id]!;
  const def = INNOVATIONS[ref.id]!;
  const year = s.year;
  const adopters: { realm: number; year: number }[] = [];
  for (const e of eventsOfType(world, index, ref, "innovation-adopted", year)) {
    for (const r of e.realms) {
      if (r !== first.realm && !adopters.some((a) => a.realm === r)) {
        adopters.push({ realm: r, year: e.year });
      }
    }
  }
  const known = h.realms
    .map((_, i) => i)
    .filter((i) => s.realmAlive[i] === 1 && ((s.realmInnovations[i]! >>> ref.id) & 1) === 1);
  const out: Fact[] = [
    {
      label: "First known",
      value: [
        `Year ${first.year}, in `,
        link(world, "realm", first.realm, first.year),
        ...(first.province >= 0 ? [" (", link(world, "province", first.province, year), ")"] : []),
      ],
    },
  ];
  if (def.secret === true) {
    const kept = first.out < 0 || first.out > year;
    const years = (kept ? year : first.out) - first.year;
    out.push({
      label: "Secret",
      value: [
        kept
          ? `Kept for ${plural(years, "year", "years")} so far`
          : `Until Year ${first.out}, for ${plural(years, "year", "years")}`,
      ],
    });
  }
  if (def.requires.length > 0) {
    const names = def.requires.map((id) => INNOVATIONS.find((x) => x.id === id)?.phrase ?? id);
    out.push({ label: "Needs", value: [andList(names)] });
  }
  if (adopters.length > 0) {
    const shown = adopters.slice(0, LIST_MAX);
    out.push({
      label: "Adopted by",
      value: [
        ...joined(
          shown.map((a) => [link(world, "realm", a.realm, a.year), ` (Year ${a.year})`]),
          ", ",
        ),
        adopters.length > shown.length ? ` and ${adopters.length - shown.length} more` : "",
      ],
    });
  }
  out.push({
    label: "Known in",
    value: [plural(known.length, "realm", "realms")],
  });
  // The towns that live from it.
  const good = CRAFTS.find((c) => c.takes === def.id)?.good;
  const made = h.crafts.filter((c) => c.good === good && craftOpen(c, year));
  if (made.length > 0) {
    const towns = made
      .map((c) => c.settlement)
      .sort((a, b) => s.settlementPopulation[b]! - s.settlementPopulation[a]!);
    const label = `${good![0]!.toUpperCase()}${good!.slice(1)} from`;
    out.push({ label, value: linkList(world, "settlement", towns, year) });
  }
  return out;
}
