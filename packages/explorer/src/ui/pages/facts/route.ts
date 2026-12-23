import { TRADE_INTERVAL, type EntityRef, type World, type YearState } from "@palimpsest/core";
import { grouped } from "../../text.js";
import { andList, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

const MODE_WORDS = { land: "Land", river: "River", sea: "Sea" } as const;

export function routeFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const r = world.society.history.routes[ref.id]!;
  const year = s.year;
  const carried = r.volume[Math.floor(year / TRADE_INTERVAL)] ?? 0;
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
    { label: "Goods", value: [andList(r.goods)] },
    { label: "Through", value: linkList(world, "province", r.provinces, year) },
    { label: "Carries", value: [`${grouped.format(carried)} loads a year`] },
  ];
}
