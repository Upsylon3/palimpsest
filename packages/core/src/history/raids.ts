import { cultureNow } from "../peoples/culture";
import type { Way } from "../peoples/ways";
import type { Prng } from "../rng/prng";
import { actorOf } from "./characters";
import { haveMet, realmsMet } from "./circles";
import { imposeTribute, relationsOf, warSideOf } from "./diplomacy";
import { seaReachKm } from "./demography";
import { WEALTH, supplyOf } from "./economy";
import { GOOD, GOODS } from "./goods";
import { hungerAt } from "./hunger";
import { provincesOf } from "./owned";
import { touchesSea } from "../land/land";
import { isGreat, strikePlace } from "./places";
import { livingSettlements, type SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext } from "./simulate";
import { seaPorts } from "./ports";
import { TRAITS, TRAIT_EFFECTS, traitFactor } from "./traits";
import { alliesOf, treatiesInForce } from "./treaties";
import { GOVERNMENT, type Cause, type Effect } from "./types";

/** What sends raiders out, and what they do. */
export const RAID_RULES = {
  /** The yearly chance that a realm rides out against a neighbour, by the way of life of its people. */
  yearly: { farming: 0, herding: 0.05, fishing: 0.05, hills: 0, forest: 0 } as Readonly<
    Record<Way, number>
  >,
  /** Times this for a horde, and for so many years after hunger at home (`hungerAt`). */
  horde: 3,
  /** Out of a raiders' haven ships sail so many times as often, and so many times as far. */
  haven: { times: 4, reach: 1.5 },
  hungry: { times: 5, years: 3 },
  /** A realm so many times stronger is left alone. */
  dread: 4,
  /** A neighbour so many times weaker is named as such. */
  weak: 1.5,
  /** The share of a province's people who die or are led away. */
  lost: [0.003, 0.03],
  /** The chance that a place there is struck: open, behind a palisade, a stone wall, bastions. */
  struck: { open: 0.45, palisade: 0.25, stone: 0.08, bastion: 0.02 },
  /** ...times this for a place inland, when the raiders come by ship. */
  inland: 0.3,
  /** The least and the most of its houses, and the people gone for each house lost. */
  share: { least: 0.06, most: 0.7, cost: 0.6 },
  /** The booty: what the province pays its realm in so many years, at most this share of its wealth. */
  loot: { years: 3, most: 0.25 },
  /**
   * From this raid on the same realm in `within` years, it buys itself off with this chance: it
   * pays for some of these years, so much of its income.
   */
  tribute: { raids: 2, within: 25, chance: 0.4, years: [15, 45], share: 0.1 },
  /** For so many years a raid is a reason for war. */
  remembered: 15,
} as const;

/** The most places a raid names. */
const NAMED_PLACES = 3;

interface Raid {
  year: number;
  event: number;
}

/** One run's raids, by its event log: per raider and realm raided, in order. */
const raidsOf = new WeakMap<object, Map<number, Raid[]>>();

/** The raids of `raider` on `victim` in this run so far, in order. */
function raidsOn(ctx: SimContext, raider: number, victim: number): Raid[] {
  let all = raidsOf.get(ctx.log);
  if (all === undefined) raidsOf.set(ctx.log, (all = new Map()));
  const key = raider * 1_000_000 + victim;
  let list = all.get(key);
  if (list === undefined) all.set(key, (list = []));
  return list;
}

/** One run's raids by ship, by its event log: per raider, in order. */
const voyages = new WeakMap<object, Map<number, Raid[]>>();

/** The raids by ship of `raider` in this run so far, in order. */
export function voyagesOf(ctx: SimContext, raider: number): Raid[] {
  let all = voyages.get(ctx.log);
  if (all === undefined) voyages.set(ctx.log, (all = new Map()));
  let list = all.get(raider);
  if (list === undefined) all.set(raider, (list = []));
  return list;
}

/** The last raid of `raider` on `victim`, if it is still a reason for war in `year`. */
export function rememberedRaid(
  ctx: SimContext,
  raider: number,
  victim: number,
  year: number,
): Raid | undefined {
  const last = raidsOf
    .get(ctx.log)
    ?.get(raider * 1_000_000 + victim)
    ?.at(-1);
  return last !== undefined && year - last.year <= RAID_RULES.remembered ? last : undefined;
}

/** What raiders carry off besides food: what is worth more than its weight. */
const PLUNDER: ReadonlySet<number> = new Set(
  GOODS.map((_, g) => g).filter((g) => ![GOOD.fish, GOOD.timber, GOOD.stone].includes(g) && g > 2),
);

/** What is worth carrying off: a good for its place in `GOODS`, -1 for captives. */
function lootOf(ctx: SimContext, rng: Prng, province: number, year: number): number {
  const supply = new Float64Array(GOODS.length);
  supplyOf(ctx, province, supply, year);
  const pop = Math.max(1, ctx.state.provincePopulation[province]!);
  const worth: [number, number][] = [
    [GOOD.grain, supply[GOOD.grain]! / pop],
    [GOOD.livestock, (2 * supply[GOOD.livestock]!) / pop],
    // The rest is worth its weight and more: raiders know what sells.
    ...GOODS.map((_, g) => g)
      .filter((g) => PLUNDER.has(g))
      .map((g): [number, number] => [g, Math.min(1.5, (12 * supply[g]!) / pop)]),
    [-1, 0.5],
  ];
  let at = rng.next() * worth.reduce((sum, [, w]) => sum + w, 0);
  for (const [good, w] of worth) {
    at -= w;
    if (at < 0) return good;
  }
  return -1;
}

/** A raid that has been decided: who goes where, and why. */
export interface Raiding {
  raider: number;
  /** The people the raiders are of. */
  people: number;
  province: number;
  /** Whether they come by ship. */
  ships: boolean;
  causes: Cause[];
}

/**
 * Raids `province`: up to 3 % of its people die or are led away, places without walls are often
 * struck, and something is carried off, with a part of the wealth of the realm that holds the land.
 * Logs the `raid`, which that realm remembers (`rememberedRaid`), and returns its event.
 */
export function raidLand(
  ctx: SimContext,
  index: SettlementIndex,
  rng: Prng,
  year: number,
  { raider, people, province, ships, causes }: Raiding,
): number {
  const R = RAID_RULES;
  const { state, society, world } = ctx;
  const victim = state.provinceOwner[province]!;
  const lost = Math.round(state.provincePopulation[province]! * rng.range(R.lost[0], R.lost[1]));
  state.provincePopulation[province]! -= lost;
  const struck: Extract<Effect, { kind: "damage" }>[] = [];
  for (const s of livingSettlements(ctx, index, province)) {
    const far = ships && !touchesSea(world.geography, society.history.settlements[s]!.cell);
    if (!rng.chance(R.struck[index.walls[s]!.kind ?? "open"] * (far ? R.inland : 1))) continue;
    const u = rng.next();
    const share = R.share.least + (R.share.most - R.share.least) * u * u;
    const damage = strikePlace(ctx, index, s, share, R.share.cost);
    if (damage !== undefined) struck.push(damage);
  }
  struck.sort((a, b) => b.share - a.share || a.settlement - b.settlement);
  const good = lootOf(ctx, rng, province, year);
  if (victim >= 0) {
    const booty = Math.min(
      R.loot.most * state.realmWealth[victim]!,
      R.loot.years * WEALTH.perPerson * state.provincePopulation[province]!,
    );
    state.realmWealth[victim]! -= booty;
    state.realmWealth[raider]! += booty;
  }

  const first = society.history.settlements[struck[0]?.settlement ?? -1];
  const landing = ships ? seaPorts(world).port[province]! : -1;
  const event = ctx.log.add({
    year,
    type: "raid",
    province,
    cell: first?.cell ?? (landing >= 0 ? landing : world.provinces.provinces[province]!.seat),
    realms: victim >= 0 ? [raider, victim] : [raider],
    // The people who live there are named by their realm, when they have one.
    peoples: victim >= 0 ? [people] : [people, state.provincePeople[province]!],
    settlements: struck.slice(0, NAMED_PLACES).map((d) => d.settlement),
    wars: [],
    provinces: [province],
    causes,
    effects: [...struck, { kind: "loot", realm: raider, good, lost }],
    notable: struck.some((d) => d.share >= 0.3 && isGreat(state, d.settlement)),
    actor: actorOf(state, raider),
  });
  for (const d of struck) index.struck[d.settlement] = event;
  if (ships) voyagesOf(ctx, raider).push({ year, event });
  if (victim >= 0) raidsOn(ctx, raider, victim).push({ year, event });
  return event;
}

/**
 * The raids system, every year after the wars. A realm whose people lives by its herds rides out
 * against a neighbour, and one that lives by the sea sails out against a coast, with a chance of
 * 0.05 a year, times 3 for a horde, 4 for a raiders' haven, 5 in the 3 years after hunger at home, times its
 * martial culture and its ruler's temper (`raid`; causes: the hunger, a weaker neighbour, the
 * ruler, and `raid-by-sea` for ships or `plunder` when nothing else moved the riders). It picks a
 * province beside its own, or over a sea link as far as its settlers would go (`seaReachKm`), the
 * fuller the likelier, of another people and another realm or of none: no ally, vassal or overlord,
 * nobody at war with it or who pays it tribute, no realm 4 times stronger, and on a planet nobody
 * whose land it has known for less than 60 years (`circles.ts`). Up to 3 % of the
 * people die or are led away; places without walls are often struck (`damage`), walled ones seldom,
 * and those away from the water seldom by ships;
 * and the raiders carry something off (`loot`), with a part of the realm's wealth (`raidLand`). From the second
 * raid in 25 years on, a realm may buy itself off: tribute for 15 to 45 years (`treaty-signed`),
 * during which it is left in peace. Draws come from `ctx.rng("raids")`. Build one per run.
 */
export function createRaidsSystem(index: SettlementIndex): HistorySystem {
  const R = RAID_RULES;
  return {
    name: "raids",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      const { realms, characters, settlements } = society.history;

      const wayOf = (people: number): Way => society.peoples[people]!.culture.subsistence;
      const raiders = realms.filter(
        (r) => state.realmAlive[r.id] === 1 && R.yearly[wayOf(r.people)] > 0,
      );
      if (raiders.length === 0) return;
      const rng = ctx.rng("raids");
      const pm = world.provinces;
      let side: Int32Array | undefined;

      for (const { id: raider, people } of raiders) {
        const mine: number[] = [];
        let hunger = -1;
        for (const p of provincesOf(state, raider)) {
          mine.push(p);
          hunger = Math.max(hunger, hungerAt(ctx, p, year, R.hungry.years));
        }
        const actor = actorOf(state, raider);
        const traits = characters.get(actor)?.traits ?? [];
        const haven = state.realmGovernment[raider] === GOVERNMENT.haven;
        const chance =
          R.yearly[wayOf(people)] *
          (state.realmGovernment[raider] === GOVERNMENT.horde ? R.horde : 1) *
          (haven ? R.haven.times : 1) *
          (hunger >= 0 ? R.hungry.times : 1) *
          (0.5 + cultureNow(ctx, people).martial) *
          traitFactor(traits, "war");
        if (!rng.chance(Math.min(1, chance))) continue;

        // Whom they could ride against, the fullest province the likeliest.
        side ??= warSideOf(ctx);
        const { strength } = relationsOf(ctx, year);
        const spared = new Set([raider, state.realmOverlord[raider] ?? -1]);
        for (const a of alliesOf(ctx, raider)) spared.add(a);
        for (const t of treatiesInForce(ctx, "tribute", raider)) spared.add(t.parties[0]);
        spared.delete(-1);
        const home = settlements[state.realmCapital[raider]!]?.province ?? -1;
        /** Whether they could: against realm `o`, which holds `q`, or whoever lives there under none. */
        const worth = (o: number, q: number): boolean =>
          o < 0
            ? haveMet(ctx, home, q, "war", year)
            : !spared.has(o) &&
              state.realmOverlord[o] !== raider &&
              !(side![raider]! >= 0 && side![raider]! >> 1 === side![o]! >> 1) &&
              strength[o]! <= R.dread * strength[raider]! &&
              realmsMet(ctx, raider, o, "war", year);
        const ships = wayOf(people) === "fishing";
        const start = ships ? pm.seaLinkStart : pm.adjacencyStart;
        const reach = seaReachKm(cultureNow(ctx, people).seafaring) * (haven ? R.haven.reach : 1);
        /** The provinces within reach, each with the one the raiders leave and the km of sea. */
        const targets = new Map<number, { from: number; km: number }>();
        for (const from of mine) {
          for (let i = start[from]!; i < start[from + 1]!; i++) {
            const q = ships ? pm.seaLinks[i]! : pm.adjacency[i]!;
            const km = ships ? pm.seaKm[i]! : 0;
            const living = state.provincePeople[q]!;
            if (living < 0 || living === people || km > reach) continue;
            if ((targets.get(q)?.km ?? Infinity) <= km) continue;
            if (worth(state.provinceOwner[q]!, q)) targets.set(q, { from, km });
          }
        }
        if (targets.size === 0) continue;
        const list = [...targets.keys()].sort((a, b) => a - b);
        let at = rng.next() * list.reduce((sum, q) => sum + state.provincePopulation[q]!, 0);
        const province = list.find((q) => (at -= state.provincePopulation[q]!) < 0) ?? list.at(-1)!;
        const victim = state.provinceOwner[province]!;

        const sea = targets.get(province)!;
        const about = (
          code: "strength-advantage" | "ruler-trait" | "plunder" | "raid-by-sea",
          value: number,
        ): Cause => ({
          kind: "condition",
          code,
          province: code === "plunder" ? province : code === "raid-by-sea" ? sea.from : -1,
          realm: code === "ruler-trait" ? raider : victim,
          people,
          value,
        });
        const causes: Cause[] = [];
        if (hunger >= 0) causes.push({ kind: "event", event: hunger });
        const ratio = victim < 0 ? 0 : strength[raider]! / Math.max(1, strength[victim]!);
        if (ratio >= R.weak) causes.push(about("strength-advantage", ratio));
        const bold = traits.find((t) => (TRAIT_EFFECTS[t].war ?? 1) > 1);
        if (bold !== undefined) causes.push(about("ruler-trait", TRAITS.indexOf(bold)));
        if (ships) causes.push(about("raid-by-sea", sea.km));
        else if (causes.length === 0) causes.push(about("plunder", 0));

        const event = raidLand(ctx, index, rng, year, { raider, people, province, ships, causes });
        if (victim < 0) continue;

        const raids = raidsOn(ctx, raider, victim);
        const T = R.tribute;
        if (raids.filter((r) => year - r.year < T.within).length < T.raids) continue;
        if (strength[victim]! > 2 * strength[raider]! || !rng.chance(T.chance)) continue;
        imposeTribute(ctx, victim, raider, year, -1, event, {
          share: T.share,
          years: rng.int(T.years[0], T.years[1]),
        });
      }
    },
  };
}
