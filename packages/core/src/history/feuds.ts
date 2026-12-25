import type { Way } from "../peoples/ways";
import { strikePlace } from "./places";
import { livingSettlements, type SettlementIndex } from "./settlements";
import type { HistorySystem } from "./simulate";
import { ADULT_AGE, ageAt, type Cause, type Effect } from "./types";

/** What the clans of the hills fight over; the `quarrel` cause has the place in this list. */
export const QUARRELS = [
  "grazing land",
  "a stolen herd",
  "a killing at a feast",
  "a broken betrothal",
  "the water of a spring",
  "an old insult",
] as const;

/** When two clans of a hill people fight, for how long, and what it costs. */
export const FEUD_RULES = {
  /** The yearly chance in a province with two places or more... */
  yearly: 0.0005,
  /** ...times this for so many years after a famine there, and under a ruler who is a child. */
  hungry: { times: 6, years: 3 },
  child: 3,
  /** How many years it lasts. */
  years: [3, 24],
  /** The share of the people of both places who die in it... */
  lost: [0.01, 0.05],
  /** ...and the chance that one of them burns, how much of it, and the people gone for each house. */
  burned: { chance: 0.5, least: 0.15, most: 0.8, cost: 0.5 },
  /** What it adds to the unrest of the province. */
  unrest: 0.25,
} as const;

/** The people who live in clans. */
const CLANS: Way = "hills";

interface Feud {
  province: number;
  /** The two places whose clans fight. */
  places: [number, number];
  start: number;
  end: number;
  causes: Cause[];
}

/**
 * The feuds system, every year after the raids. In a province of hill people with two places or
 * more the clans of two of them fall out with chance 0.0005 a year, 6 times that in the 3 years
 * after a famine there and 3 times under a ruler who is a child. The feud lasts 3 to 24 years and
 * is told when it ends (`feud`; causes the famine, `minor-ruler` and the `quarrel`; settlements the
 * two places, the one that lost last): 1 to 5 % of their people have died, one place in two feuds
 * burned (`damage`), and the province is less quiet. Nothing is told of one whose places are gone
 * by then. Draws come from `ctx.rng("feuds")`. Build one per run.
 */
export function createFeudsSystem(index: SettlementIndex): HistorySystem {
  const R = FEUD_RULES;
  /** Per province, the last famine there, -1 for none, and the events seen so far. */
  let hunger: Int32Array | undefined;
  let scanned = 0;
  let feuds: Feud[] = [];

  return {
    name: "feuds",
    every: 1,
    step(ctx, year) {
      const { state, society } = ctx;
      const { events } = ctx.log;
      const { realms, characters, settlements } = society.history;
      hunger ??= new Int32Array(state.provinceOwner.length).fill(-1);
      for (; scanned < events.length; scanned++) {
        const e = events[scanned]!;
        if (e.type === "famine") for (const p of e.provinces) hunger[p] = e.id;
      }
      const rng = ctx.rng("feuds");

      const clans = society.peoples.map((p) => p.culture.subsistence === CLANS);
      if (feuds.length === 0 && !clans.includes(true)) return;

      for (const f of feuds.filter((x) => x.end === year)) {
        const { province, places, causes } = f;
        const people = state.provincePeople[province]!;
        if (people < 0 || places.some((s) => state.settlementAlive[s] !== 1)) continue;
        const living = places.reduce((sum, s) => sum + state.settlementPopulation[s]!, 0);
        const lost = Math.round(living * rng.range(R.lost[0], R.lost[1]));
        const effects: Effect[] = [];
        const B = R.burned;
        if (rng.chance(B.chance)) {
          const share = B.least + (B.most - B.least) * rng.next();
          const damage = strikePlace(ctx, index, places[1], share, B.cost);
          if (damage !== undefined) effects.push(damage);
        }
        effects.push({ kind: "feud", years: year - f.start, lost });
        state.provincePopulation[province] = Math.max(
          1,
          state.provincePopulation[province]! - lost,
        );
        state.provinceUnrest[province]! += R.unrest;
        const owner = state.provinceOwner[province]!;
        const event = ctx.log.add({
          year,
          type: "feud",
          province,
          cell: settlements[places[1]]!.cell,
          realms: owner >= 0 ? [owner] : [],
          peoples: [people],
          settlements: places.slice(),
          wars: [],
          provinces: [province],
          causes,
          effects,
          notable: false,
        });
        if (effects.length > 1) index.struck[places[1]] = event;
      }
      feuds = feuds.filter((f) => f.end > year);

      for (let p = 0; p < state.provincePeople.length; p++) {
        const people = state.provincePeople[p]!;
        if (people < 0 || !clans[people]) continue;
        const famine = hunger[p]!;
        const hungry = famine >= 0 && year - events[famine]!.year <= R.hungry.years;
        const owner = state.provinceOwner[p]!;
        const ruler = owner < 0 ? undefined : characters[state.realmRuler[owner] ?? -1];
        const child = ruler !== undefined && ageAt(ruler, year) < ADULT_AGE;
        const chance = R.yearly * (hungry ? R.hungry.times : 1) * (child ? R.child : 1);
        if (!rng.chance(chance)) continue;
        const towns = livingSettlements(ctx, index, p);
        if (towns.length < 2 || feuds.some((f) => f.province === p)) continue;
        const one = rng.pick(towns);
        const other = rng.pick(towns.filter((s) => s !== one));

        const causes: Cause[] = [];
        if (hungry) causes.push({ kind: "event", event: famine });
        const about = (code: "minor-ruler" | "quarrel", realm: number, value: number): Cause => ({
          kind: "condition",
          code,
          province: code === "quarrel" ? p : -1,
          realm,
          people: code === "quarrel" ? people : realms[realm]!.people,
          value,
        });
        if (child) causes.push(about("minor-ruler", owner, ageAt(ruler, year)));
        causes.push(about("quarrel", -1, rng.int(0, QUARRELS.length - 1)));
        const end = year + rng.int(R.years[0], R.years[1]);
        feuds.push({ province: p, places: [one, other], start: year, end, causes });
      }
    },
  };
}
