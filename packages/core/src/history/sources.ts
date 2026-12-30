import { kmApart } from "../geometry/place";
import type { Prng } from "../rng/prng";
import { firstCircles } from "./circles";
import { GOOD, GOODS, GOOD_DEFS, suitedLands, type Good } from "./goods";
import { eraYear } from "./innovations";
import { mapsWorth } from "./scale";
import type { HistorySystem, SimContext } from "./simulate";

/** Where in a world the rare goods lie, and when people find them. */
export const SOURCE_RULES = {
  /** A planet draws for each of its regions of so many provinces, about one for each continent. */
  region: 2700,
  /** A world whose land suits a rare good has it with this chance, and so many of them at least. */
  there: 0.62,
  least: 3,
  /** It lies in up to so many parts of the world... */
  parts: 3,
  /** ...each reaching so far from its middle, km, with so many provinces at the most... */
  reach: 300,
  provinces: 9,
  /** ...and as far apart as this. */
  apart: 900,
  /** Each part after the first is found so many era years later than the one before. */
  later: [80, 500],
  /** Once its time has come, people who live there find it with this yearly chance. */
  found: 0.03,
  /** What a land has of what runs out lasts so many times its usual years (`GoodDef.rare.lasts`). */
  lasts: [0.5, 1.8],
} as const;

/** A part of the world that gives a rare good, as the world has it before anybody knows. */
interface Lode {
  good: Good;
  provinces: number[];
  /** The era year from which it can be found, and the years it lasts then (Infinity for ever). */
  from: number;
  lasts: number;
}

/**
 * Draws where the rare goods of a world lie: each good with land for it is there with a chance of
 * 0.62 (three at least), in one to three parts of the world, each a middle and the lands near it
 * that suit the good too, on the same side of the sea. A planet draws so for each of its regions.
 */
export function lodesOf(world: SimContext["world"], rng: Prng): Lode[] {
  const R = SOURCE_RULES;
  const { mesh } = world.geography;
  const { provinces } = world.provinces;
  const lands = suitedLands(world);
  const km = (a: number, b: number): number =>
    kmApart(mesh, provinces[a]!.seat, provinces[b]!.seat);
  const possible = GOODS.filter((g) => GOOD_DEFS[g].rare !== undefined).map((good) => ({
    good,
    suits: provinces.map((p) => p.id).filter((p) => (lands[good]?.[p] ?? 0) > 0),
    draw: rng.next(),
  }));
  const able = possible.filter((x) => x.suits.length > 0);
  const least = [...able].sort((a, b) => a.draw - b.draw).slice(0, R.least);
  const out: Lode[] = [];
  const circleOf = firstCircles(world);
  const regions = Math.round(mapsWorth(world, provinces.length, R.region));
  for (const x of able) {
    const rare = GOOD_DEFS[x.good].rare!;
    const middles: number[] = [];
    for (let region = 0; region < regions; region++) {
      const there = region === 0 ? x.draw < R.there || least.includes(x) : rng.chance(R.there);
      if (!there) continue;
      let from = rng.range(rare.from, rare.to);
      const parts = rng.int(1, rare.parts ?? R.parts);
      for (let k = 0; k < parts; k++) {
        const open = x.suits.filter((p) => middles.every((q) => km(p, q) >= R.apart));
        if (open.length === 0) break;
        const middle = open[rng.weightedIndex(open.map((p) => lands[x.good]![p]!))]!;
        middles.push(middle);
        out.push({
          good: x.good,
          provinces: x.suits
            .map((p) => ({ p, d: km(p, middle) }))
            .filter(({ p, d }) => d <= R.reach && circleOf[p] === circleOf[middle])
            .sort((a, b) => a.d - b.d || a.p - b.p)
            .slice(0, R.provinces)
            .map(({ p }) => p)
            .sort((a, b) => a - b),
          from,
          lasts: rare.lasts === undefined ? Infinity : rare.lasts * rng.range(...R.lasts),
        });
        from += rng.range(...(rare.later ?? R.later));
      }
    }
  }
  return out;
}

/**
 * The sources system, every year before trade. The rare goods lie in a few parts of the world
 * (`lodesOf`) that nobody knows of at first. Once the time of one has come and somebody lives there,
 * people find it (3 % a year): a `source-found`, and from then on its lands give the good
 * (`provinceSupply`). What runs out is spent after some centuries: a `source-spent`.
 */
export function createSourcesSystem(): HistorySystem {
  let hidden: Lode[] | undefined;
  /** The sources that run out, by id, and the year they do. */
  const ends = new Map<number, number>();
  return {
    name: "sources",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("sources");
      const { state } = ctx;
      const { sources } = ctx.society.history;
      const { provinces } = ctx.world.provinces;
      const { historyYears } = ctx.world.settings;
      hidden ??= lodesOf(ctx.world, rng);
      const era = eraYear(year, historyYears);
      const tell = (id: number, type: "source-found" | "source-spent", value: number): void => {
        const s = sources[id]!;
        const at = s.provinces.reduce((a, b) =>
          state.provincePopulation[b]! > state.provincePopulation[a]! ? b : a,
        );
        const [owner, people] = [state.provinceOwner[at]!, state.provincePeople[at]!];
        ctx.log.add({
          year,
          type,
          province: at,
          cell: provinces[at]!.seat,
          realms: owner >= 0 ? [owner] : [],
          peoples: people >= 0 ? [people] : [],
          settlements: [],
          wars: [],
          provinces: s.provinces.slice(),
          causes: [
            {
              kind: "condition",
              code: type === "source-found" ? "rare-land" : "worked-out",
              province: at,
              realm: owner,
              people,
              value,
            },
          ],
          effects: [{ kind: "source", source: id }],
          notable: true,
          subjects: [],
          actor: -1,
        });
      };
      hidden = hidden.filter((l) => {
        if (era < l.from || !l.provinces.some((p) => state.provincePeople[p]! >= 0)) return true;
        if (!rng.chance(SOURCE_RULES.found)) return true;
        const id = sources.length;
        sources.push({ id, good: l.good, provinces: l.provinces, found: year, spent: -1 });
        // A longer history has a longer day, and its sources last as much longer.
        const lasts = l.lasts * Math.max(1, historyYears / 1500);
        if (lasts < Infinity) ends.set(id, year + Math.round(lasts));
        tell(id, "source-found", GOOD[l.good]);
        return false;
      });
      for (const [id, end] of ends) {
        if (year < end) continue;
        ends.delete(id);
        sources[id]!.spent = year;
        tell(id, "source-spent", year - sources[id]!.found);
      }
    },
  };
}
