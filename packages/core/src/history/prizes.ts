import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import { asksAt } from "./asks";
import { courtWants, rulesIn } from "./economy";
import { GOOD, GOODS, cargoAt, craftOpen, sourceOpen, suitedLands, type Good } from "./goods";
import type { SimContext } from "./simulate";
import type { Religion } from "./types";

/**
 * What grows or lives in many lands: a neighbour covets it where at least `rich` of the land suits
 * it, and a realm with a land where `some` of it does has its own.
 */
const GROWN: readonly Good[] = ["wine", "horses"];
export const PRIZE_RULES = { rich: 0.5, some: 0.25 } as const;

/** What a court wants and cannot get, and the lands of a neighbour that give it. */
export interface Prize {
  good: number;
  provinces: number[];
}

/** Whether a land grows a good for others, unless the faith of its people forbids that. */
function grows(
  world: Pick<World, "geography" | "land" | "provinces">,
  good: Good,
  province: number,
  share: number,
  faith: Religion | undefined,
  year: number,
): boolean {
  if ((suitedLands(world)[good]?.[province] ?? 0) < share) return false;
  return good !== "wine" || faith === undefined || !asksAt(faith, year).includes("no-wine");
}

/**
 * What the court of `realm` could go to war for among the `lands` of a neighbour: a good it wants
 * (`courtWants`) that no land or town of its own gives and no road brings it. One of them by
 * chance, the more wanted the likelier. Undefined when it lacks nothing that they have.
 */
export function prizeOf(
  ctx: SimContext,
  rng: Prng,
  year: number,
  realm: number,
  lands: Iterable<number>,
): Prize | undefined {
  const { world, state } = ctx;
  const h = ctx.society.history;
  const rules = rulesIn(h.religions, year);
  const wants = GOODS.map((_, g) =>
    g < h.goods ? courtWants({ rules }, state.realmReligion[realm]!, g) : 0,
  );
  const theirs = new Set(lands);
  const has = new Set<number>();
  const found = new Map<number, Set<number>>();
  const see = (g: number, p: number): void => {
    if (state.provinceOwner[p] === realm) has.add(g);
    else if (theirs.has(p) && wants[g]! > 0) {
      if (!found.has(g)) found.set(g, new Set());
      found.get(g)!.add(p);
    }
  };
  for (const s of h.sources)
    if (sourceOpen(s, year)) for (const p of s.provinces) see(GOOD[s.good], p);
  for (const c of h.crafts)
    if (craftOpen(c, year)) see(GOOD[c.good], h.settlements[c.settlement]!.province);
  for (const good of GROWN) {
    const suits = (p: number, share: number): boolean =>
      grows(world, good, p, share, h.religions[state.provinceReligion[p]!], year);
    for (const p of theirs) if (suits(p, PRIZE_RULES.rich)) see(GOOD[good], p);
    for (let p = 0; p < state.provinceOwner.length; p++)
      if (state.provinceOwner[p] === realm && suits(p, PRIZE_RULES.some)) see(GOOD[good], p);
  }
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const isOurs = [r.from, r.to].some(
      (s) => state.provinceOwner[h.settlements[s]!.province] === realm,
    );
    if (isOurs) for (const good of cargoAt(r, year)) has.add(GOOD[good]);
  }
  const goods = [...found.keys()].filter((g) => !has.has(g)).sort((a, b) => a - b);
  if (goods.length === 0) return undefined;
  const good = goods[rng.weightedIndex(goods.map((g) => wants[g]!))]!;
  return { good, provinces: [...found.get(good)!].sort((a, b) => a - b) };
}

/** Whether a land gives a good in a year, by the record: from its sources, its towns or its fields. */
export function landGives(world: World, g: number, province: number, year: number): boolean {
  const h = world.society.history;
  const good = GOODS[g]!;
  return (
    h.sources.some(
      (s) => s.good === good && sourceOpen(s, year) && s.provinces.includes(province),
    ) ||
    h.crafts.some(
      (c) =>
        c.good === good && craftOpen(c, year) && h.settlements[c.settlement]!.province === province,
    ) ||
    (GROWN.includes(good) && (suitedLands(world)[good]?.[province] ?? 0) >= PRIZE_RULES.some)
  );
}
