import { GOODS, type EntityRef, type World } from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { subjectEvents } from "../subject-events.js";
import type { Fact } from "./common.js";
import { goodLinks } from "./good.js";
import { link, linkList } from "./names.js";

const OUTCOME_TEXT = {
  attacker: "Won by the attacker",
  defender: "Won by the defender",
  "white-peace": "A white peace",
  ongoing: "Ongoing",
} as const;

export function warFacts(world: World, index: WorldIndex, ref: EntityRef, year: number): Fact[] {
  const w = world.society.history.wars[ref.id]!;
  const events = subjectEvents(index, ref)
    .map((id) => world.society.history.events.get(id)!)
    .filter((e) => e.year <= year);
  const battles = events.filter((e) => e.type === "battle").length;
  const taken = [
    ...new Set(events.filter((e) => e.type === "province-conquered").map((e) => e.province)),
  ];
  const won = w.goal.filter((p) => taken.includes(p));
  const over = w.ended >= 0 && w.ended <= year;
  return [
    {
      label: "Belligerents",
      value: [
        link(world, "realm", w.attacker, year),
        " against ",
        link(world, "realm", w.defender, year),
      ],
    },
    {
      label: "Years",
      value: [over ? `Year ${w.started} to Year ${w.ended}` : `Since Year ${w.started}`],
    },
    ...(w.good < 0
      ? []
      : [
          {
            label: "Fought for",
            value: [
              ...goodLinks(world, [GOODS[w.good]!], year),
              " of ",
              ...linkList(world, "province", w.goal, year),
              ...(!over
                ? []
                : won.length === 0
                  ? [", which the attacker did not get"]
                  : won.length === w.goal.length
                    ? [", which the attacker took"]
                    : [", of which the attacker took ", ...linkList(world, "province", won, year)]),
            ],
          },
        ]),
    { label: "Battles", value: [`${battles}`] },
    { label: "Outcome", value: [over ? OUTCOME_TEXT[w.outcome] : "Ongoing"] },
    { label: "Provinces transferred", value: linkList(world, "province", taken, year) },
  ];
}
