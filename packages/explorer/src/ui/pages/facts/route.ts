import {
  cargoAt,
  TRADE_INTERVAL,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { capitalise, grouped } from "../../text.js";
import { andList, LIST_MAX, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

const MODE_WORDS = { land: "Land", river: "River", sea: "Sea" } as const;

export function routeFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const r = world.society.history.routes[ref.id]!;
  const year = s.year;
  const carried = r.volume[Math.floor(year / TRADE_INTERVAL)] ?? 0;
  // What it carried before what it carries in `year`, each until the year that changed.
  const before = r.cargo.filter((_, i) => (r.cargo[i + 1]?.year ?? Infinity) <= year);
  return [
    {
      label: "Between",
      value: [
        link(world, "settlement", r.from, year),
        " and ",
        link(world, "settlement", r.to, year),
      ],
    },
    { label: "By", value: [MODE_WORDS[r.mode]] },
    { label: "Goods", value: [capitalise(andList(cargoAt(r, year)))] },
    ...(before.length === 0
      ? []
      : [
          {
            label: "Before",
            value: [
              before
                .map((c, i) => `${andList(c.goods)} (until Year ${r.cargo[i + 1]!.year})`)
                .slice(-LIST_MAX)
                .join("; "),
            ],
          },
        ]),
    { label: "Through", value: linkList(world, "province", r.provinces, year) },
    { label: "Carries", value: [`${grouped.format(carried)} loads a year`] },
  ];
}
