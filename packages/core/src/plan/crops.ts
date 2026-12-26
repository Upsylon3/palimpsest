import { askedOf } from "../history/asks";
import { GOOD, suitedLands, type Good } from "../history/goods";
import type { World } from "../world/types";
import type { Field } from "./country";
import { middleOf, span } from "./geometry";
import type { Ground } from "./ground";
import type { Habits } from "./habits";

/** What grows round a place for others to buy. A kept plan points into this list, so it only grows. */
export const CROPS = ["vines", "olives", "tea", "cane", "mulberries", "dyes", "flax"] as const;
export type CropKind = (typeof CROPS)[number];

/** A crop of a place, and the years in which its fields bear it. */
export interface Crop {
  kind: CropKind;
  from: number;
  until: number;
}

/** What of the land each crop takes at the most, and how much it keeps to the slopes. */
const RULES: Readonly<Record<CropKind, { share: number; slopes: number }>> = {
  vines: { share: 0.3, slopes: 1.6 },
  olives: { share: 0.26, slopes: 0.8 },
  tea: { share: 0.24, slopes: 1.2 },
  cane: { share: 0.3, slopes: -1 },
  mulberries: { share: 0.16, slopes: 0 },
  dyes: { share: 0.14, slopes: 0 },
  flax: { share: 0.14, slopes: -0.4 },
};

/** How much of their land people work for the market, by what they live from; the rest hardly do. */
const WORKS: Partial<Record<Habits["way"], number>> = { farming: 1, fishing: 0.8, hills: 0.8 };

/**
 * What a place grows besides its food: vines and olives where the land suits them, though no vines
 * while its faith forbids wine; tea and dyes while its province is a source of them; and cane,
 * mulberries and flax while a town of its province boils sugar, weaves silk or weaves cloth.
 * Nothing in a world made before such goods.
 */
export function cropsOf(
  world: World,
  settlement: number,
  end: number,
  way: Habits["way"],
): (Crop & { share: number })[] {
  const h = world.society.history;
  const s = h.settlements[settlement]!;
  const works = WORKS[way] ?? 0;
  if (h.goods <= GOOD.honey || works === 0) return [];
  const out: (Crop & { share: number })[] = [];
  const add = (kind: CropKind, from: number, until: number, suits = 1): void => {
    const crop = { kind, from: Math.max(from, s.founded), until: until < 0 ? end : until };
    const share = RULES[kind].share * works * suits;
    if (share < 0.02 || crop.from >= Math.min(crop.until, end)) return;
    // Another town that takes up the craft soon after keeps the same fields in use. Vines that were
    // pulled up have to grow anew.
    const isKept = (c: Crop): boolean => c.kind === kind && c.until >= crop.from - 30;
    const last = kind === "vines" ? undefined : out.find(isKept);
    if (last === undefined) out.push({ ...crop, share });
    else last.until = Math.max(last.until, crop.until);
  };
  const suited = suitedLands(world);
  const suits = (good: Good): number => suited[good]?.[s.province] ?? 0;
  // A faith that forbids wine has the vines pulled up.
  let since = s.founded;
  for (const { from, until, asks } of askedOf(h, s.province, s.founded, end)) {
    if (!asks.includes("no-wine")) continue;
    add("vines", since, from, suits("wine"));
    since = until;
  }
  add("vines", since, -1, suits("wine"));
  add("olives", s.founded, -1, suits("oil"));
  for (const x of h.sources) {
    if (!x.provinces.includes(s.province)) continue;
    if (x.good === "tea" || x.good === "dyes") add(x.good, x.found, x.spent);
  }
  // One town of the province is enough: the villages round it grow what it works.
  const feeds: [Good, CropKind][] = [
    ["sugar", "cane"],
    ["silk", "mulberries"],
    ["cloth", "flax"],
  ];
  for (const [good, kind] of feeds)
    for (const c of h.crafts)
      if (c.good === good && h.settlements[c.settlement]!.province === s.province)
        add(kind, c.since, c.until);
  return out;
}

/**
 * Per field, the crop it bears: 1 + its place among `crops`, 0 for food. Each crop lies together in
 * a few stretches, vines and tea on the slopes, cane on the level.
 */
export function cropsIn(
  ground: Ground,
  fields: readonly Field[],
  crops: readonly { kind: CropKind; share: number }[],
): Uint8Array {
  const out = new Uint8Array(fields.length);
  const [n1, n2] = ground.noise;
  crops.forEach(({ kind, share }, k) => {
    const rank = fields.map(({ corners }, i) => {
      const [x, y] = middleOf(corners);
      const lie = n1(x / 260 + 31 * k, y / 260) + 0.35 * n2(x / 70, y / 70 + 31 * k);
      return { i, at: lie + RULES[kind].slopes * Math.min(0.4, span(...ground.slope(x, y))) };
    });
    rank.sort((a, b) => b.at - a.at || a.i - b.i);
    for (const { i } of rank.slice(0, Math.round(share * fields.length)))
      if (out[i] === 0) out[i] = k + 1;
  });
  return out;
}
