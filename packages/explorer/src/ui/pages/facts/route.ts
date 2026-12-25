import {
  cargoAt,
  TRADE_INTERVAL,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { grouped } from "../../text.js";
import { joined, LIST_MAX, type Fact } from "./common.js";
import { goodLinks } from "./good.js";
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
    { label: "Goods", value: goodLinks(world, cargoAt(r, year), year) },
    ...(before.length === 0
      ? []
      : [
          {
            label: "Before",
            value: joined(
              before
                .map((c, i) => [
                  ...goodLinks(world, c.goods, year),
                  ` (until Year ${r.cargo[i + 1]!.year})`,
                ])
                .slice(-LIST_MAX),
              "; ",
            ),
          },
        ]),
    { label: "Through", value: linkList(world, "province", r.provinces, year) },
    { label: "Carries", value: [`${grouped.format(carried)} loads a year`] },
  ];
}
