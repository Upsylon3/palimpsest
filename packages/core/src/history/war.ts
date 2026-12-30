import { Biome } from "../biomes/biomes";
import { apart2 } from "../geometry/place";
import { cultureNow } from "../peoples/culture";
import { LIFE, type LifeOf } from "../peoples/ways";
import { habitsOf } from "./habits";
import { HORDE_RULES } from "./hordes";
import { HAVEN_RULES, isHaven } from "./havens";
import { LEAGUE_RULES } from "./leagues";
import { horseLand, innovationEdge, knows } from "./innovations";
import { isForest } from "../land/land";
import { dpow } from "../math/dmath";
import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import { FIELD, captivityOf, peaceFrees, takeRuler } from "./captivity";
import {
  VETERAN_BATTLES,
  actorOf,
  addVeteran,
  drown,
  follow,
  makeGeneral,
  rngOfReigns,
  strikeDown,
} from "./characters";
import { realmsMet } from "./circles";
import { ALLIANCE, VASSALAGE, imposeTribute, relationsOf } from "./diplomacy";
import { isBloodRelative, kinOf } from "./dynasties";
import { alive, familyOf, seatOf, type Fate } from "./family";
import { latestEvent } from "./log";
import { peaceMarriage } from "./marriage";
import { setOwner } from "./owned";
import type { AfterBattle } from "./places";
import { prizeOf } from "./prizes";
import { rememberedRaid } from "./raids";
import {
  endRealm,
  largestLiving,
  levyOf,
  ownedProvinces,
  realmWork,
  repairCapital,
  reviewGovernment,
  strengthOf,
} from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { hiredStrength } from "./soldiers";
import { TEMPLE_RULES, isTemple } from "./temples";
import { TRAITS, TRAIT_EFFECTS, traitFactor } from "./traits";
import {
  alliesOf,
  freeVassal,
  isAbove,
  logSworn,
  pairKey,
  recordTreaty,
  swear,
  vassalsOf,
} from "./treaties";
import {
  ADULT_AGE,
  GOVERNMENT,
  ageAt,
  headChosen,
  isUprising,
  type Cause,
  type EventType,
  type War,
  type WarGoalKind,
} from "./types";

/** A realm founded less than this many years ago (by any founding, a revolt included) cannot be the target of a war. */
export const YOUNG_REALM_YEARS = 30;

/** The yearly base chance of declaring war on one neighbour. Calibrated: docs/CALIBRATION.md. */
export const DECLARE_CHANCE = 0.01;

/** The weights of the motives for a war. */
export const MOTIVES = {
  claimOnKin: 3,
  grievance: 2,
  strengthAdvantage: 2,
  borderDispute: 1,
  /** A pious ruler of a proselytizing faith against a realm of another. */
  holyWar: 2,
  /** Against raiders, for as long as the last raid is remembered (`RAID_RULES`). */
  raided: 2,
  /** Against a league or a temple state that took cities from it (`grievanceYears`). */
  citiesLost: 2,
  /**
   * Against whoever has what the court lacks (`prizeOf`), times the habit of the world, the ruler's
   * traits and what the court dares: all of it against an equal, nothing against thrice its strength.
   */
  prize: 7,
  /** The weights are summed and divided by this. */
  scale: 3,
};

/** The numbers of the war rules. */
export const WAR_RULES = {
  /** Years after a peace with a realm before declaring on it again. */
  peaceYears: 20,
  /** The attacker lost to the target within this many years. */
  grievanceYears: 100,
  /** The attacker's strength over the target's. */
  strengthRatio: 1.5,
  /** A people at least this seafaring reaches neighbours over sea links. */
  seafaring: 0.4,
  /** Both levies above this make two battles a year. */
  twoBattles: 50_000,
  /** The most target provinces a war with no claim aims at. */
  goalProvinces: 3,
  /** A war ends after this many years. */
  maxYears: 15,
  /** Exhaustion rises by this a year, plus the losses as a share of the two levies. */
  exhaustionPerYear: 0.1,
  /** The score of a battle won by the attacker (minus for the defender). */
  scorePerBattle: 0.25,
  /** The loser's and the winner's loss as a share of their levy. */
  loserLoss: 0.02,
  winnerLoss: 0.01,
  /** A battle takes at most this share of a province's people. */
  lossCap: 0.5,
  /** Strengths are raised to this power in a battle. */
  strengthPower: 1.2,
};

/** Terrain factors of the defender and the thresholds they apply from. */
export const TERRAIN = {
  mountain: 1.5,
  hills: 1.2,
  forest: 1.1,
  river: 1.2,
  mountainMetres: 1500,
  hillsMetres: 800,
  riverDischarge: 100,
};

/**
 * The attacker's chance of winning a battle: `a^1.2 / (a^1.2 + d^1.2 x t)` for the strengths
 * `a` and `d` and the terrain factor `t` (1 on a plain, more where the defender is helped).
 * A side with no strength never wins; two with none are even. `edge`, what the two sides know
 * (`innovationEdge`), is added to the result, which stays in [0, 1].
 */
export function battleOdds(a: number, d: number, t: number, edge = 0): number {
  const attack = a > 0 ? dpow(a, WAR_RULES.strengthPower) : 0;
  const defence = d > 0 ? dpow(d, WAR_RULES.strengthPower) * t : 0;
  const odds = attack + defence === 0 ? 0.5 : attack / (attack + defence);
  if (edge === 0) return odds;
  return Math.min(1, Math.max(0, odds + edge));
}

/**
 * How much a cell helps its defender: 1.5 in the Alpine biome or above 1 500 m, else 1.2 above
 * 800 m, else 1.1 in forest, else 1; times 1.2 where a river of at least 100 m³/s runs.
 */
export function terrainFactor(world: Pick<World, "geography">, cell: number): number {
  const g = world.geography;
  const height = g.elevation[cell]!;
  let t = 1;
  if (g.biome[cell] === Biome.Alpine || height > TERRAIN.mountainMetres) t = TERRAIN.mountain;
  else if (height > TERRAIN.hillsMetres) t = TERRAIN.hills;
  else if (isForest(g.biome[cell]!)) t = TERRAIN.forest;
  if (g.hydrology.discharge[cell]! >= TERRAIN.riverDischarge) t *= TERRAIN.river;
  return t;
}

/** How often wars start in a world this restless: ten times as often in the wildest as in the calmest. */
export const warsIn = (turbulence: number): number => 0.2 + 1.9 * turbulence * turbulence;

/** ...and on the side of a people this martial. */
export const warsOf = (martial: number): number => 0.3 + 1.4 * martial;

export interface WarOptions {
  /** The base declaration chance, `DECLARE_CHANCE` by default; tests raise it. */
  declareChance?: number;
  /** Told of each battle an army won in land its enemy held: what the army does to the towns there. */
  afterBattle?: AfterBattle;
}

/**
 * How close a ruler's kinship to another realm's ruler must be for a claim on the throne: steps
 * through parents and children, so siblings, children and grandchildren, nephews, uncles and
 * first cousins.
 */
export const CLAIM_STEPS = 4;

/** Who leads a side in battle: the ruler when adult and brave, or of a people this martial. */
export const COMMAND = { martial: 0.5 } as const;

/** What a realm's neighbour is to it. */
interface Contact {
  /** The neighbour's provinces next to the realm's (by land, or by sea for a seafaring people), ascending. */
  provinces: Set<number>;
  /** Total length of the shared land border, km. */
  landKm: number;
  /** The realm's province at the longest land border, -1 for none. */
  landProvince: number;
}

/** The working state of one war, built by the factory and never snapshotted. */
interface WarWork {
  war: War;
  declared: number;
  score: number;
  exhaustion: number;
  lastBattle: number;
  /** Per province, the battles fought there. */
  battles: Map<number, number[]>;
  /** The provinces this war has under occupation (`state.occupiedBy`). */
  occupied: Set<number>;
  /** Each side's realms still in the war, the leader first. */
  sides: [number[], number[]];
  /** Each side's commander, -1 before the first battle. */
  commanders: [number, number];
  /** Per general, the battles led in this war. */
  led: Map<number, number>;
}

/** A strength ratio is recorded at most this (a target with no levy has an infinite one). */
const RATIO_CAP = 1000;

/** The key of "`loser` lost to `winner`". */
const defeatKey = (loser: number, winner: number): number => loser * 1_000_000 + winner;

/** `traitFactor` of `actor`'s traits for `decision`, 1 for nobody. */
function factorOf(ctx: SimContext, actor: number, decision: "war" | "peace" | "covet"): number {
  const c = ctx.society.history.characters.get(actor);
  return c === undefined ? 1 : traitFactor(c.traits, decision);
}

/** Each trait of `actor` that moves `decision`, as a `ruler-trait` cause about `realm`. */
function traitCauses(
  ctx: SimContext,
  actor: number,
  realm: number,
  decision: "war" | "peace" | "covet",
): Cause[] {
  const c = ctx.society.history.characters.get(actor);
  if (c === undefined) return [];
  const people = ctx.society.history.realms[realm]!.people;
  return c.traits
    .filter((t) => (TRAIT_EFFECTS[t][decision] ?? 1) !== 1)
    .map((t) => ({
      kind: "condition",
      code: "ruler-trait",
      province: -1,
      realm,
      people,
      value: TRAITS.indexOf(t),
    }));
}

/** Whether `realm` is a horde now. */
const isHorde = (ctx: SimContext, realm: number): boolean =>
  ctx.state.realmGovernment[realm] === GOVERNMENT.horde;

/** Whether `realm` is a league or a temple state now: it goes to war only when it was wronged. */
const isPeaceful = (ctx: SimContext, realm: number): boolean =>
  headChosen(ctx.state.realmGovernment[realm]);

/** What the way of life of people `people` makes of its wars. */
const lifeOf = (ctx: SimContext, people: number): LifeOf =>
  LIFE[ctx.society.peoples[people]!.culture.subsistence];

/** The most provinces a war of `realm` on `target` aims at. */
const mostGoals = (ctx: SimContext, realm: number, target: number): number =>
  Math.min(
    isHorde(ctx, realm) ? HORDE_RULES.goal : isPeaceful(ctx, realm) ? 1 : WAR_RULES.goalProvinces,
    lifeOf(ctx, ctx.society.history.realms[target]!.people).yields,
  );

/** Whether the peace that `realm` made in `then` still holds it back in `year`. */
const atPeace = (ctx: SimContext, realm: number, then: number | undefined, year: number) =>
  then !== undefined &&
  year - then < (isHorde(ctx, realm) ? HORDE_RULES.peaceYears : WAR_RULES.peaceYears);

/**
 * The provinces of `list` nearest the provinces `own` (by the squared distance between seats,
 * ties the lower id), at most `most`, ascending.
 */
function nearest(
  ctx: SimContext,
  list: readonly number[],
  own: readonly number[],
  most: number,
): number[] {
  const pm = ctx.world.provinces;
  const d = new Map<number, number>();
  for (const p of list) {
    let best = Infinity;
    for (const q of own) {
      best = Math.min(
        best,
        apart2(ctx.world.geography.mesh, pm.provinces[p]!.seat, pm.provinces[q]!.seat),
      );
    }
    d.set(p, best);
  }
  return [...list]
    .sort((a, b) => d.get(a)! - d.get(b)! || a - b)
    .slice(0, most)
    .sort((a, b) => a - b);
}

const REALM_FELL: ReadonlySet<EventType> = new Set(["realm-fell"]);

interface Revolt {
  event: number;
  from: number[];
}

/** The uprising `target` was founded by, with the realms it broke away from; undefined for none. */
function revoltOf(ctx: SimContext, target: number): Revolt | undefined {
  const events = ctx.log.events;
  const founding = events.get(ctx.society.history.realms[target]!.foundingEvent);
  if (founding?.type === "league-formed" || founding?.type === "temple-founded")
    return { event: founding.id, from: founding.realms.slice(1) };
  for (const c of founding?.causes ?? []) {
    if (c.kind !== "event") continue;
    const e = events.get(c.event);
    if (e !== undefined && isUprising(e)) return { event: e.id, from: e.realms.slice(0, 1) };
  }
  return undefined;
}

/**
 * The war system, every year. It keeps per-run working state (the wars on, their sides, score
 * and exhaustion, who made peace when, and who lost to whom) and draws only from
 * `ctx.rng("war")` (the generals it appoints are drawn by the characters stream, like every
 * character). Build one per run.
 *
 * Declaring. After the year's battles, each alive realm in id order that is not at war considers
 * each neighbouring realm in id order (a land border, or a sea link when its people has
 * seafaring of at least 0.4) that is not at war, made no peace with it in the last 20 years, and
 * is neither its ally nor below it among its vassals. The motives are `claim-on-kin` (weight 3:
 * the target holds a province of the attacker's people), `grievance` (2: the attacker lost to
 * the target within 100 years, citing that `peace`), `strength-advantage` (2: levy ratio at
 * least 1.5), `border-dispute` (1: a land border), the target's last raid (2: within 15 years)
 * and the cities that a league or a temple state took from it (2: within 100 years). Leagues and
 * temple states declare war themselves only for a raid or a defeat, for one province. The chance is `DECLARE_CHANCE x warsIn(turbulence) x warsOf(martial) x sum / 3 x
 * traitFactor(actor, "war")`, with `DECLARE_CHANCE` 0.01 (the plan said 0.02; see
 * CALIBRATION.md); each trait that moved it is a `ruler-trait` cause. The goal is the claimed provinces nearest the attacker (`claim`), else up to 3 of the
 * target's provinces next to the attacker (`conquest`), never more than 3. A war on a realm that
 * broke away from the attacker by revolt is a `revolt` war, and one whose attacker's ruler is a
 * close blood relative of the target's (`isBloodRelative` within `CLAIM_STEPS`) a `succession` war with that ruler as
 * claimant (cause `succession-claim`). A vassal declares only on its overlord, for
 * independence: when the overlord's levy is under twice its own and their score is below 0, with
 * chance 0.01 x `traitFactor(actor, "war")` (cause `alliance`). A realm founded less than 30
 * years ago (`YOUNG_REALM_YEARS`) is never a target, and a realm is in at most one war at a time.
 * A horde declares 5 times as often, 3 years after a peace, on up to 8 provinces, all of which it
 * means to take, in 3 battles a year; its riders add 0.12 to the odds on open land (`HORDE_RULES`).
 * Whoever holds land of a league has 0.08 more there (`LEAGUE_RULES`).
 * Who fights for land of his own people has 0.2 more in the hills and 0.12 in the woods of the
 * cold, where others start half as many wars; a war on a forest people takes one province at the
 * most, and mostly makes a vassal of it (`LIFE`).
 *
 * Joining. At the declaration the attacker's vassals and its allies at a score of 4 or more join
 * its side; the target's vassals, its overlord and its allies at a score of 3 or more (or whose
 * strength makes the defenders stronger than the attackers) join the other; up to 3 realms of its
 * faith come to defend a temple state (`TEMPLE_RULES`), on which only a worldly ruler of that faith
 * makes war. Never a realm
 * already at war, nor one allied to a realm of the other side or the vassal or overlord of one.
 *
 * Fighting. Each year of a war has one battle (two when both sides' levies exceed 50 000) in a
 * goal province the defender still holds or an attacker province the defender occupies, at the
 * cell of the province nearest the other side. The attacker wins with `battleOdds` of the two
 * sides' summed strengths, soldiers hired in the hills among them (`soldiers.ts`). Each side's commander (the leader's ruler when adult and brave or of
 * a people at least 0.5 martial, else a general made for the war) is named in the battle, the
 * winner's first; a general who leads 3 battles may later seize the throne. The loser loses
 * 2 % of its side's levy as people of the province, the winner 1 %; the winner occupies the
 * province (`state.occupiedBy`, working state). The score moves 0.25 a battle towards the winner;
 * exhaustion rises by 0.1 a year plus the losses as a share of both sides' levies.
 *
 * Ending. At the end of a year's fighting the war ends when the attacker occupies every goal
 * province it still can (attacker outcome), the score reaches 1 (attacker) or -1 (defender),
 * after 15 years, or when exhaustion times the attacker's `traitFactor(actor, "peace")` reaches
 * 1 (white peace, citing the traits). A `peace` event records it (with a `peace` treaty) and lifts
 * every occupation of the war. On an attacker outcome a war of independence frees the attacker;
 * else the defender becomes the attacker's vassal with chance 0.5 when it has 3 provinces or
 * fewer or the attacker is 4 times stronger; else each occupied goal province passes in a
 * `province-conquered` event (causes: the peace and the battles there). A capital taken is
 * repaired, both governments are reviewed citing the conquest and a defender left with nothing
 * falls. A loser that kept more than half the goal provinces pays tribute (`imposeTribute`),
 * except in a war of independence. Then, with chance 0.2, the two ruling houses marry
 * (`peaceMarriage`). A war whose leader died ends that year in a white peace caused by the fall.
 */
export function createWarSystem(options: WarOptions = {}): HistorySystem {
  const declareChance = options.declareChance ?? DECLARE_CHANCE;
  const { afterBattle } = options;
  /** The wars on, in id order. */
  let active: WarWork[] = [];
  /** The war each realm is in. */
  const warOf = new Map<number, WarWork>();
  /** When two realms last made peace. */
  const lastPeace = new Map<number, number>();
  /** Who last lost to whom (`defeatKey`): the year and the peace event. */
  const defeats = new Map<number, { year: number; event: number }>();

  /** The uprising each realm was founded by (`revoltOf`), which never changes. */
  const revolts = new Map<number, Revolt | undefined>();

  /** The rulers whom this year's wars killed, until somebody follows them (`settleThrones`). */
  const fallen: { realm: number; ruler: number; fate: Fate }[] = [];

  /** The latest `realm-fell` event of `realm`, -1 for none. */
  const fallOf = (ctx: SimContext, realm: number): number =>
    latestEvent(ctx.log, REALM_FELL, (e) => e.realms[0] === realm)?.id ?? -1;

  /** Drops occupations that no longer make sense, and allies that fell. */
  const sanitize = (ctx: SimContext, w: WarWork): void => {
    const { state } = ctx;
    const { attacker, defender } = w.war;
    for (const p of [...w.occupied]) {
      const occupier = state.occupiedBy[p]!;
      const owner = state.provinceOwner[p]!;
      const ok =
        (occupier === attacker && owner === defender) ||
        (occupier === defender && owner === attacker);
      if (!ok) {
        if (state.occupiedBy[p] === occupier) state.occupiedBy[p] = -1;
        w.occupied.delete(p);
      }
    }
    for (const side of w.sides) {
      for (let i = side.length - 1; i > 0; i--) {
        if (state.realmAlive[side[i]!] === 1) continue;
        if (warOf.get(side[i]!) === w) warOf.delete(side[i]!);
        side.splice(i, 1);
      }
    }
  };

  /** The summed strength of side `i`'s living realms, with the soldiers they hired. */
  const strengthOfSide = (ctx: SimContext, w: WarWork, i: 0 | 1): number => {
    let total = hiredStrength(ctx, w.war.id, i);
    for (const r of w.sides[i]) if (ctx.state.realmAlive[r] === 1) total += strengthOf(r, ctx);
    return total;
  };

  /** Ends war `w`: the peace event, the occupations lifted, the state, and the terms. */
  const endWar = (
    ctx: SimContext,
    w: WarWork,
    year: number,
    outcome: "attacker" | "defender" | "white-peace",
    causes: Cause[],
    rng: Prng,
  ): void => {
    const { state, society } = ctx;
    const pm = ctx.world.provinces;
    const { war } = w;
    // What the attacker occupies in a goal province is what passes on an attacker outcome.
    const taken = [...w.occupied]
      .filter(
        (p) =>
          war.goal.includes(p) &&
          state.provinceOwner[p] === war.defender &&
          state.occupiedBy[p] === war.attacker,
      )
      .sort((a, b) => a - b);
    for (const p of w.occupied) {
      if (state.occupiedBy[p] === war.attacker || state.occupiedBy[p] === war.defender) {
        state.occupiedBy[p] = -1;
      }
    }
    w.occupied.clear();

    war.ended = year;
    war.outcome = outcome;
    state.warActive[war.id] = 0;
    active = active.filter((x) => x !== w);
    for (const r of [war.attacker, war.defender, ...w.sides[0], ...w.sides[1]]) {
      if (warOf.get(r) === w) warOf.delete(r);
    }

    const { attacker, defender } = war;
    const parties = [attacker, defender].filter((r) => state.realmAlive[r] === 1);
    const treaty = recordTreaty(ctx, "peace", year, [attacker, defender], { war: war.id });
    const first = war.goal[0];
    const peace = ctx.log.add({
      year,
      type: "peace",
      province: first ?? -1,
      cell: first === undefined ? -1 : pm.provinces[first]!.seat,
      realms: parties,
      peoples: parties.map((r) => society.history.realms[r]!.people),
      settlements: [],
      wars: [war.id],
      provinces: [],
      causes,
      effects: [{ kind: "war-active", war: war.id, active: false }],
      notable: true,
      // The side that gave in decides the peace: the loser, or the attacker in a white peace.
      actor: actorOf(state, outcome === "attacker" ? defender : attacker),
      subjects: [{ kind: "treaty", id: treaty.id }],
    });
    lastPeace.set(pairKey(attacker, defender), year);
    if (outcome === "attacker") {
      defeats.set(defeatKey(defender, attacker), { year, event: peace });
    } else if (outcome === "defender") {
      defeats.set(defeatKey(attacker, defender), { year, event: peace });
    }
    if (parties.length < 2) return;

    const cause: Cause[] = [{ kind: "event", event: peace }];
    if (outcome === "attacker" && war.goalKind === "independence") {
      if (state.realmOverlord[attacker] === defender) freeVassal(ctx, attacker, year, cause);
    } else if (outcome === "attacker") {
      const { swears } = lifeOf(ctx, society.history.realms[defender]!.people);
      // Whoever came for silver is not content with an oath.
      const vassal =
        war.goalKind !== "goods" &&
        (state.realmOverlord[defender] ?? -1) < 0 &&
        !isAbove(state, defender, attacker) &&
        (swears > 0 ||
          ownedProvinces(ctx, defender).length <= VASSALAGE.fewProvinces ||
          strengthOf(attacker, ctx) >= VASSALAGE.strengthRatio * strengthOf(defender, ctx));
      if (vassal && rng.chance(Math.max(VASSALAGE.instead, swears))) {
        logSworn(ctx, swear(ctx, defender, attacker, year, war.id), year, cause);
      } else {
        treaty.provinces = taken.length > 0 ? conquer(ctx, w, year, peace, taken) : [];
        if (state.realmAlive[defender] === 1 && treaty.provinces.length * 2 < war.goal.length) {
          imposeTribute(ctx, defender, attacker, year, war.id, peace);
        }
      }
    } else if (outcome === "defender" && war.goalKind !== "independence") {
      imposeTribute(ctx, attacker, defender, year, war.id, peace);
    }
    peaceFrees(ctx, war, year, peace);
    if (state.realmAlive[attacker] === 1 && state.realmAlive[defender] === 1) {
      peaceMarriage(ctx, attacker, defender, year, peace, war.id, rng);
    }
  };

  /** Passes the occupied goal provinces `taken` from the defender to the attacker; returns those passed. */
  const conquer = (
    ctx: SimContext,
    w: WarWork,
    year: number,
    peace: number,
    taken: number[],
  ): number[] => {
    const { state, society } = ctx;
    const pm = ctx.world.provinces;
    const settlements = society.history.settlements;
    const { attacker, defender } = w.war;
    const work = realmWork(ctx);

    // A realm is never left with provinces but no living settlement to be its capital: if taking
    // the capital's province would do that, that province stays with the defender.
    let list = taken;
    const capital = state.realmCapital[defender]!;
    const capitalProvince = capital >= 0 ? (settlements[capital]?.province ?? -1) : -1;
    if (capitalProvince >= 0 && list.includes(capitalProvince)) {
      const rest = ownedProvinces(ctx, defender).filter((p) => !list.includes(p));
      if (rest.length > 0 && largestLiving(ctx, work, rest) < 0) {
        list = list.filter((p) => p !== capitalProvince);
      }
    }

    let last = -1;
    let capitalEvent = -1;
    for (const p of list) {
      setOwner(state, p, attacker);
      state.provinceUnrest[p] = 0;
      const causes: Cause[] = [{ kind: "event", event: peace }];
      for (const b of w.battles.get(p) ?? []) causes.push({ kind: "event", event: b });
      const living = state.provincePeople[p]!;
      last = ctx.log.add({
        year,
        type: "province-conquered",
        province: p,
        cell: pm.provinces[p]!.seat,
        realms: [attacker, defender],
        peoples: living >= 0 ? [living] : [],
        settlements: [],
        wars: [w.war.id],
        provinces: [p],
        causes,
        effects: [{ kind: "owner", province: p, realm: attacker }],
        // Of the provinces one peace passes on, the first and the one with the capital are told.
        notable: last < 0 || p === capitalProvince,
      });
      if (p === capitalProvince) capitalEvent = last;
    }
    if (last < 0) return list;

    const left = ownedProvinces(ctx, defender);
    if (left.length === 0) endRealm(ctx, defender, year, last);
    else {
      repairCapital(ctx, work, defender, left, year, capitalEvent);
      reviewGovernment(ctx, defender, left, year, last);
    }
    reviewGovernment(ctx, attacker, ownedProvinces(ctx, attacker), year, last);
    return list;
  };

  /** The province's cell nearest to the other side's provinces. */
  const battleCell = (ctx: SimContext, province: number, enemy: number): number => {
    const pm = ctx.world.provinces;
    const { state } = ctx;
    const seat = pm.provinces[province]!.seat;
    let target = -1;
    let best = Infinity;
    for (let p = 0; p < state.provinceOwner.length; p++) {
      if (state.provinceOwner[p] !== enemy) continue;
      const d = apart2(ctx.world.geography.mesh, seat, pm.provinces[p]!.seat);
      if (d < best) {
        best = d;
        target = pm.provinces[p]!.seat;
      }
    }
    const cells = pm.provinces[province]!.cells;
    if (target < 0) return seat;
    let cell = cells[0]!;
    let closest = Infinity;
    for (const c of cells) {
      const d = apart2(ctx.world.geography.mesh, c, target);
      if (d < closest) {
        closest = d;
        cell = c;
      }
    }
    return cell;
  };

  /** The ruler of `realm` if they lead its army themselves, else undefined: of age, free, and brave or of a martial people. */
  const leadingRuler = (ctx: SimContext, realm: number, year: number) => {
    const { state, society } = ctx;
    const ruler = society.history.characters.get(state.realmRuler[realm] ?? -1);
    if (ruler === undefined || !alive(ruler) || ageAt(ruler, year) < ADULT_AGE) return undefined;
    if (captivityOf(ctx, realm) !== undefined) return undefined;
    const { martial } = cultureNow(ctx, society.history.realms[realm]!.people);
    return ruler.traits.includes("brave") || martial >= COMMAND.martial ? ruler : undefined;
  };

  /** Side `i`'s commander for a battle this year, appointing one when there is none fit. */
  const commander = (ctx: SimContext, w: WarWork, i: 0 | 1, year: number): number => {
    const { state, society } = ctx;
    const chars = society.history.characters;
    const realm = w.sides[i][0]!;
    const now = chars.get(w.commanders[i]);
    if (now !== undefined && alive(now)) {
      const rules = state.realmRuler[realm] === now.id;
      if (rules ? captivityOf(ctx, realm) === undefined : !now.roles.includes("ruler"))
        return now.id;
    }
    w.commanders[i] = leadingRuler(ctx, realm, year)?.id ?? makeGeneral(ctx, realm, year);
    return w.commanders[i];
  };

  /**
   * What `battle` did to the rulers who led it, of the realms `[winner, loser]`: the beaten one
   * falls or is taken prisoner, and now and then the victor falls. The head of a league or a temple
   * state is never taken: his people would choose another before anybody named a price.
   */
  const hurtLeaders = (
    ctx: SimContext,
    w: WarWork,
    year: number,
    battle: number,
    [winner, loser]: readonly [number, number],
    [victor, beaten]: readonly [number, number],
  ): void => {
    const { state } = ctx;
    const rng = rngOfReigns(ctx);
    const fall = (realm: number, ruler: number): void => {
      strikeDown(ctx, ruler, year);
      fallen.push({
        realm,
        ruler,
        fate: { out: "battle", cause: { kind: "event", event: battle } },
      });
    };
    if (state.realmRuler[winner] === victor && rng.chance(FIELD.victorFalls)) fall(winner, victor);
    if (state.realmRuler[loser] !== beaten) return;
    const habits = habitsOf(ctx);
    const falls = FIELD.falls * habits.falls;
    const roll = rng.next();
    if (roll < falls) fall(loser, beaten);
    else if (roll < falls + FIELD.taken * habits.taken && !headChosen(state.realmGovernment[loser]))
      takeRuler(ctx, loser, winner, year, battle, w.war.id);
  };

  /** One battle of war `w`; false when there is nowhere to fight. */
  const fight = (ctx: SimContext, w: WarWork, year: number, rng: Prng): boolean => {
    const { state, society } = ctx;
    const { attacker, defender } = w.war;
    const places = new Set<number>();
    for (const p of w.war.goal) {
      if (state.provinceOwner[p] === defender && state.occupiedBy[p] !== attacker) places.add(p);
    }
    for (const p of w.occupied) {
      if (state.provinceOwner[p] === attacker && state.occupiedBy[p] === defender) places.add(p);
    }
    if (places.size === 0) return false;
    const province = rng.pick([...places].sort((a, b) => a - b));
    const owner = state.provinceOwner[province]!;
    const cell = battleCell(ctx, province, owner === defender ? attacker : defender);

    const a = strengthOfSide(ctx, w, 0);
    const d = strengthOfSide(ctx, w, 1);
    const holder = owner === attacker ? attacker : defender;
    const enemy = holder === attacker ? defender : attacker;
    const edge = innovationEdge({
      // Horse lords: a realm that knows mounted warfare and rules from horse country.
      mountedAttacker:
        knows(state, attacker, "mounted-warfare") &&
        horseLand(ctx, society.history.settlements[state.realmCapital[attacker]!]?.province ?? -1),
      holderAttacks: holder === attacker,
      castle: knows(state, holder, "stone-castle"),
      enemyGunpowder: knows(state, enemy, "gunpowder"),
      bastion: knows(state, holder, "bastion"),
    });
    // The riders of a horde are strong where nothing stands in their way.
    const terrain = terrainFactor(ctx.world, cell);
    const open = terrain === 1 ? HORDE_RULES.open : 0;
    const riders = (isHorde(ctx, attacker) ? open : 0) - (isHorde(ctx, defender) ? open : 0);
    // Whoever fights for hills or woods of his own people knows every path there.
    const living = state.provincePeople[province]!;
    const own = living >= 0 && living === society.history.realms[holder]!.people;
    // The cities of a league have walls and men of their own to hold them.
    const league = state.realmGovernment[holder] === GOVERNMENT.league ? LEAGUE_RULES.home : 0;
    const home = ((own ? lifeOf(ctx, living).home : 0) + league) * (holder === attacker ? 1 : -1);
    const attackerWins = rng.chance(battleOdds(a, d, terrain, edge + riders + home));
    const winner = attackerWins ? attacker : defender;
    const loser = attackerWins ? defender : attacker;
    const lossLoser = WAR_RULES.loserLoss * (attackerWins ? d : a);
    const lossWinner = WAR_RULES.winnerLoss * (attackerWins ? a : d);
    const lost = Math.min(
      lossLoser + lossWinner,
      WAR_RULES.lossCap * state.provincePopulation[province]!,
    );
    state.provincePopulation[province] = state.provincePopulation[province]! - lost;

    w.score += attackerWins ? WAR_RULES.scorePerBattle : -WAR_RULES.scorePerBattle;
    if (a + d > 0) w.exhaustion += (lossLoser + lossWinner) / (a + d);
    // The winner holds the province: the owner's own men hold nothing.
    if (winner === owner) {
      state.occupiedBy[province] = -1;
      w.occupied.delete(province);
    } else {
      state.occupiedBy[province] = winner;
      w.occupied.add(province);
    }

    const leaders = [commander(ctx, w, 0, year), commander(ctx, w, 1, year)];
    const chars = society.history.characters;
    for (let i = 0; i < 2; i++) {
      const c = chars.get(leaders[i]!)!;
      const realm = w.sides[i]![0]!;
      if (!c.roles.includes("general") || state.realmRuler[realm] === c.id) continue;
      const n = (w.led.get(c.id) ?? 0) + 1;
      w.led.set(c.id, n);
      if (n === VETERAN_BATTLES) addVeteran(ctx, realm, c.id);
    }
    const order = attackerWins ? leaders : [leaders[1]!, leaders[0]!];

    const realms = society.history.realms;
    const id = ctx.log.add({
      year,
      type: "battle",
      province,
      cell,
      realms: [winner, loser],
      peoples: [realms[winner]!.people, realms[loser]!.people],
      settlements: [],
      wars: [w.war.id],
      provinces: [province],
      causes: [{ kind: "event", event: w.declared }],
      effects: [],
      notable: false,
      subjects: order.map((c) => ({ kind: "character", id: c })),
    });
    w.lastBattle = id;
    if (winner !== owner) afterBattle?.(ctx, year, id);
    hurtLeaders(ctx, w, year, id, [winner, loser], [order[0]!, order[1]!]);
    const here = w.battles.get(province);
    if (here === undefined) w.battles.set(province, [id]);
    else here.push(id);
    return true;
  };

  /** The outcome of war `w` after this year's fighting, undefined while it goes on; `tired` when a trait hastened a white peace. */
  const verdict = (
    ctx: SimContext,
    w: WarWork,
    year: number,
  ): { outcome: "attacker" | "defender" | "white-peace"; tired: boolean } | undefined => {
    const { state } = ctx;
    const { war } = w;
    const goals = war.goal.filter((p) => state.provinceOwner[p] === war.defender);
    if (goals.length === 0) return { outcome: "white-peace", tired: false };
    if (goals.every((p) => state.occupiedBy[p] === war.attacker)) {
      return { outcome: "attacker", tired: false };
    }
    if (w.score >= 1 && !isHorde(ctx, war.attacker)) return { outcome: "attacker", tired: false };
    if (w.score <= -1) return { outcome: "defender", tired: false };
    if (year - war.started >= WAR_RULES.maxYears) return { outcome: "white-peace", tired: false };
    const willing = factorOf(ctx, actorOf(state, war.attacker), "peace");
    if (w.exhaustion * willing >= 1) return { outcome: "white-peace", tired: willing !== 1 };
    return undefined;
  };

  /** Adds to `w`'s sides the realms that join it at its declaration, and marks every realm at war. */
  const join = (ctx: SimContext, w: WarWork, year: number): void => {
    const { state } = ctx;
    const y = relationsOf(ctx, year);
    const [att, def] = w.sides;
    const sum = (side: readonly number[]): number => side.reduce((t, r) => t + y.strength[r]!, 0);
    const tied = (r: number, others: readonly number[]): boolean => {
      const allies = alliesOf(ctx, r);
      return others.some(
        (x) => state.realmOverlord[r] === x || state.realmOverlord[x] === r || allies.includes(x),
      );
    };
    const add = (i: 0 | 1, r: number): void => {
      if (state.realmAlive[r] !== 1 || warOf.has(r) || att.includes(r) || def.includes(r)) return;
      if (tied(r, w.sides[1 - i]!)) return;
      w.sides[i].push(r);
    };
    for (const v of vassalsOf(state, att[0]!)) add(0, v);
    for (const a of alliesOf(ctx, att[0]!)) if (y.score(a, att[0]!) >= ALLIANCE.attack) add(0, a);
    for (const v of vassalsOf(state, def[0]!)) add(1, v);
    const overlord = state.realmOverlord[def[0]!] ?? -1;
    if (overlord >= 0) add(1, overlord);
    for (const a of alliesOf(ctx, def[0]!)) {
      if (y.score(a, def[0]!) >= ALLIANCE.defend || sum(def) + y.strength[a]! > sum(att)) {
        add(1, a);
      }
    }
    if (isTemple(ctx, def[0]!)) defendTemple(ctx, def[0]!, (r) => add(1, r));
    w.war.attackerAllies = att.slice(1);
    w.war.defenderAllies = def.slice(1);
    for (const r of [...att, ...def]) warOf.set(r, w);
  };

  /** Calls the realms of its faith around temple state `temple` to its defence, the strongest first. */
  const defendTemple = (ctx: SimContext, temple: number, add: (realm: number) => void): void => {
    const { state } = ctx;
    const R = TEMPLE_RULES.defenders;
    const seat = seatOf(ctx, temple).cell;
    const near: { realm: number; strength: number }[] = [];
    for (let r = 0; r < state.realmAlive.length; r++) {
      if (state.realmAlive[r] !== 1 || r === temple || warOf.has(r)) continue;
      if (state.realmReligion[r] !== state.realmReligion[temple]) continue;
      if (apart2(ctx.world.geography.mesh, seat, seatOf(ctx, r).cell) > R.reach * R.reach) continue;
      if (ctx.rng("war").chance(R.chance)) near.push({ realm: r, strength: strengthOf(r, ctx) });
    }
    near.sort((a, b) => b.strength - a.strength || a.realm - b.realm);
    for (const { realm } of near.slice(0, R.most)) add(realm);
  };

  /** Declares a war of `attacker` on `target` and lets the allies join. */
  const declare = (
    ctx: SimContext,
    year: number,
    attacker: number,
    target: number,
    goal: number[],
    goalKind: WarGoalKind,
    claimant: number,
    causes: Cause[],
    good = -1,
  ): WarWork => {
    const { state } = ctx;
    const history = ctx.society.history;
    const pm = ctx.world.provinces;
    const war: War = {
      id: history.wars.length,
      attacker,
      defender: target,
      started: year,
      ended: -1,
      goal: goal.slice(),
      outcome: "ongoing",
      goalKind,
      attackerAllies: [],
      defenderAllies: [],
      claimant,
      good,
    };
    history.wars.push(war);
    state.warActive.push(1);
    const w: WarWork = {
      war,
      declared: -1,
      score: 0,
      exhaustion: 0,
      lastBattle: -1,
      battles: new Map(),
      occupied: new Set(),
      sides: [[attacker], [target]],
      commanders: [-1, -1],
      led: new Map(),
    };
    join(ctx, w, year);
    w.declared = ctx.log.add({
      year,
      type: "war-declared",
      province: goal[0]!,
      cell: pm.provinces[goal[0]!]!.seat,
      realms: [attacker, target],
      peoples: [history.realms[attacker]!.people, history.realms[target]!.people],
      settlements: [],
      wars: [war.id],
      provinces: goal.slice(),
      causes,
      effects: [{ kind: "war-active", war: war.id, active: true }],
      notable: true,
      actor: actorOf(state, attacker),
    });
    active.push(w);
    return w;
  };

  /** A war whose leader died ends in a white peace caused by the fall that ended it. */
  const endFallenWars = (ctx: SimContext, year: number, rng: Prng): void => {
    for (const w of [...active]) {
      const dead = [w.war.attacker, w.war.defender].filter((r) => ctx.state.realmAlive[r] !== 1);
      if (dead.length === 0) continue;
      const falls = dead.map((r) => fallOf(ctx, r));
      const unfallen = dead.find((_, i) => falls[i]! < 0);
      if (unfallen !== undefined) {
        throw new Error(
          `war: realm ${unfallen} is dead but has no realm-fell event, so war ${w.war.id} cannot end on its fall`,
        );
      }
      const fall = Math.max(...falls);
      endWar(ctx, w, year, "white-peace", [{ kind: "event", event: fall }], rng);
    }
  };

  /**
   * Whoever follows the rulers killed this year does so before anybody decides in their name. A
   * crown may be joined to another by it, and a realm at war fall or be divided.
   */
  const settleThrones = (ctx: SimContext, year: number, rng: Prng): void => {
    if (fallen.length === 0) return;
    for (const { realm, ruler, fate } of fallen.splice(0)) {
      if (ctx.state.realmAlive[realm] === 1 && ctx.state.realmRuler[realm] === ruler)
        follow(ctx, realm, year, fate);
    }
    endFallenWars(ctx, year, rng);
    for (const w of active) sanitize(ctx, w);
  };

  return {
    name: "war",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("war");
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const history = society.history;

      endFallenWars(ctx, year, rng);

      // The year's fighting.
      for (const w of [...active]) {
        sanitize(ctx, w);
        w.exhaustion += WAR_RULES.exhaustionPerYear;
        const a = strengthOfSide(ctx, w, 0);
        const d = strengthOfSide(ctx, w, 1);
        const many = a > WAR_RULES.twoBattles && d > WAR_RULES.twoBattles ? 2 : 1;
        const battles = isHorde(ctx, w.war.attacker) ? HORDE_RULES.battles : many;
        for (let i = 0; i < battles; i++) if (!fight(ctx, w, year, rng)) break;
        // With a leader dead and nobody in his place yet, nobody can make peace.
        if (fallen.some((f) => f.realm === w.war.attacker || f.realm === w.war.defender)) continue;
        const v = verdict(ctx, w, year);
        if (v === undefined) continue;
        const causes: Cause[] = [{ kind: "event", event: w.declared }];
        if (w.lastBattle >= 0) causes.push({ kind: "event", event: w.lastBattle });
        if (v.tired) {
          causes.push(...traitCauses(ctx, actorOf(state, w.war.attacker), w.war.attacker, "peace"));
        }
        endWar(ctx, w, year, v.outcome, causes, rng);
      }
      settleThrones(ctx, year, rng);

      // Declarations.
      const realmCount = history.realms.length;
      const provinceCount = state.provinceOwner.length;
      const owned: number[][] = Array.from({ length: realmCount }, () => []);
      const levy = new Float64Array(realmCount);
      for (let p = 0; p < provinceCount; p++) {
        const owner = state.provinceOwner[p]!;
        if (owner < 0) continue;
        owned[owner]!.push(p);
        levy[owner]! += levyOf(ctx, p);
      }

      const prizes = ctx.rng("prizes");
      for (let attacker = 0; attacker < realmCount; attacker++) {
        if (state.realmAlive[attacker] !== 1 || warOf.has(attacker)) continue;
        const people = history.realms[attacker]!.people;
        const culture = cultureNow(ctx, people);
        const seafaring = culture.seafaring >= WAR_RULES.seafaring;

        const contacts = new Map<number, Contact>();
        const touch = (target: number, from: number, to: number, km: number): void => {
          let c = contacts.get(target);
          if (c === undefined)
            contacts.set(target, (c = { provinces: new Set(), landKm: 0, landProvince: -1 }));
          c.provinces.add(to);
          if (km > 0) {
            if (km > c.landKm) c.landProvince = from;
            c.landKm += km;
          }
        };
        for (const p of owned[attacker]!) {
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const q = pm.adjacency[i]!;
            const t = state.provinceOwner[q]!;
            if (t >= 0 && t !== attacker) touch(t, p, q, Math.max(pm.borderKm[i]!, 1e-9));
          }
          if (!seafaring) continue;
          for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) {
            const q = pm.seaLinks[i]!;
            const t = state.provinceOwner[q]!;
            if (t >= 0 && t !== attacker) touch(t, p, q, 0);
          }
        }

        const actor = actorOf(state, attacker);
        const temper = factorOf(ctx, actor, "war");
        const faith = state.realmReligion[attacker] ?? -1;
        const zealous =
          faith >= 0 &&
          history.religions[faith]!.proselytizing &&
          history.characters.get(actor)?.traits.includes("pious") === true;

        // A vassal declares only on its overlord, for independence.
        const overlord = state.realmOverlord[attacker] ?? -1;
        if (overlord >= 0) {
          const contact = contacts.get(overlord);
          if (contact === undefined || warOf.has(overlord)) continue;
          if (atPeace(ctx, attacker, lastPeace.get(pairKey(attacker, overlord)), year)) continue;
          if (levy[overlord]! >= VASSALAGE.independenceRatio * levy[attacker]!) continue;
          const score = relationsOf(ctx, year).score(attacker, overlord);
          if (score >= 0 || !rng.chance(VASSALAGE.independence * temper)) continue;
          const causes: Cause[] = [
            {
              kind: "condition",
              code: "alliance",
              province: -1,
              realm: overlord,
              people: history.realms[overlord]!.people,
              value: Math.round(score * 10),
            },
            ...traitCauses(ctx, actor, attacker, "war"),
          ];
          const most = mostGoals(ctx, attacker, overlord);
          const goal = nearest(ctx, [...contact.provinces], owned[attacker]!, most);
          declare(ctx, year, attacker, overlord, goal, "independence", -1, causes);
          continue;
        }
        const allies = alliesOf(ctx, attacker);

        for (const target of [...contacts.keys()].sort((x, y) => x - y)) {
          if (warOf.has(target)) continue;
          if (year - history.realms[target]!.founded < YOUNG_REALM_YEARS) continue;
          if (atPeace(ctx, attacker, lastPeace.get(pairKey(attacker, target)), year)) continue;
          if (allies.includes(target) || isAbove(state, attacker, target)) continue;
          // A colony's neighbours across the sea are left alone until they are known well.
          if (!realmsMet(ctx, attacker, target, "war", year)) continue;
          const contact = contacts.get(target)!;

          const claimed = owned[target]!.filter((p) => state.provincePeople[p] === people);
          const defeat = defeats.get(defeatKey(attacker, target));
          const grievance = defeat !== undefined && year - defeat.year <= WAR_RULES.grievanceYears;
          const ratio =
            levy[target]! > 0
              ? levy[attacker]! / levy[target]!
              : levy[attacker]! > 0
                ? Infinity
                : 0;
          const stronger = ratio >= WAR_RULES.strengthRatio;
          const border = contact.landKm > 0;
          const targetFaith = state.realmReligion[target] ?? -1;
          const holy = zealous && targetFaith >= 0 && targetFaith !== faith;
          const temple = isTemple(ctx, target);
          const worldly = history.characters.get(actor)?.traits.includes("worldly") === true;
          if (temple && targetFaith === faith && !worldly) continue;
          const raid = rememberedRaid(ctx, target, attacker, year);
          if (isPeaceful(ctx, attacker) && raid === undefined && !grievance) continue;
          if (!revolts.has(target)) revolts.set(target, revoltOf(ctx, target));
          const revolt = revolts.get(target);
          const lost =
            revolt !== undefined &&
            revolt.from.includes(attacker) &&
            isPeaceful(ctx, target) &&
            year - history.realms[target]!.founded <= WAR_RULES.grievanceYears;

          const sum =
            (claimed.length > 0 ? MOTIVES.claimOnKin : 0) +
            (grievance ? MOTIVES.grievance : 0) +
            (stronger ? MOTIVES.strengthAdvantage : 0) +
            (border ? MOTIVES.borderDispute : 0) +
            (holy ? MOTIVES.holyWar * (temple ? TEMPLE_RULES.zeal : 1) : 0) +
            (raid !== undefined
              ? MOTIVES.raided * (isHaven(ctx, target) ? HAVEN_RULES.hunted : 1)
              : 0) +
            (lost ? MOTIVES.citiesLost : 0);
          const covets =
            isPeaceful(ctx, attacker) || isHorde(ctx, attacker)
              ? 0
              : MOTIVES.prize *
                Math.min(1, Math.max(0, (3 * ratio - 1) / 2)) *
                habitsOf(ctx).prizes *
                factorOf(ctx, actor, "covet");
          if (sum + covets === 0) continue;
          const perMotive =
            (declareChance *
              (isHorde(ctx, attacker) ? HORDE_RULES.war : 1) *
              warsIn(world.settings.turbulence) *
              warsOf(culture.martial) *
              lifeOf(ctx, history.realms[target]!.people).attacked *
              temper) /
            MOTIVES.scale;
          const roll = rng.next();
          if (roll >= perMotive * (sum + covets)) continue;

          const hasRisen = revolt?.from.includes(attacker) === true;
          const mine = state.realmRuler[attacker]!;
          const theirs = state.realmRuler[target]!;
          const isHeir =
            mine >= 0 &&
            theirs >= 0 &&
            captivityOf(ctx, attacker) === undefined &&
            isBloodRelative(kinOf(ctx, familyOf(ctx)), theirs, mine, CLAIM_STEPS);
          // With no other cause than land, a court takes the land that has what it lacks.
          const prize =
            covets > 0 && claimed.length === 0 && !holy && !hasRisen && !isHeir
              ? prizeOf(ctx, prizes, year, attacker, contact.provinces)
              : undefined;
          if (prize === undefined && roll >= perMotive * sum) continue;

          const causes: Cause[] = [];
          if (claimed.length > 0) {
            causes.push({
              kind: "condition",
              code: "claim-on-kin",
              province: claimed[0]!,
              realm: target,
              people,
              value: claimed.length,
            });
          }
          if (grievance) {
            causes.push({
              kind: "condition",
              code: "grievance",
              province: -1,
              realm: target,
              people,
              value: year - defeat.year,
            });
            causes.push({ kind: "event", event: defeat.event });
          }
          if (stronger) {
            causes.push({
              kind: "condition",
              code: "strength-advantage",
              province: -1,
              realm: target,
              people,
              value: Math.min(ratio, RATIO_CAP),
            });
          }
          if (border) {
            causes.push({
              kind: "condition",
              code: "border-dispute",
              province: contact.landProvince,
              realm: target,
              people,
              value: contact.landKm,
            });
          }
          if (raid !== undefined) causes.push({ kind: "event", event: raid.event });
          causes.push(...traitCauses(ctx, actor, attacker, "war"));
          if (temple && targetFaith === faith) {
            causes.push({
              kind: "condition",
              code: "ruler-trait",
              province: -1,
              realm: attacker,
              people,
              value: TRAITS.indexOf("worldly"),
            });
          }

          const most = mostGoals(ctx, attacker, target);
          let goal: number[];
          if (claimed.length > 0) goal = nearest(ctx, claimed, owned[attacker]!, most);
          else if (prize !== undefined) {
            goal = nearest(ctx, prize.provinces, owned[attacker]!, most);
            const { good } = prize;
            causes.push({
              kind: "condition",
              code: "good-wanted",
              province: goal[0]!,
              realm: attacker,
              people,
              value: good,
            });
            causes.push(...traitCauses(ctx, actor, attacker, "covet"));
          } else {
            const near = [...contact.provinces].sort((x, y) => x - y);
            goal = [];
            while (goal.length < most && near.length > 0) {
              goal.push(near.splice(rng.int(0, near.length - 1), 1)[0]!);
            }
            goal.sort((x, y) => x - y);
          }

          let goalKind: WarGoalKind =
            claimed.length > 0 ? "claim" : prize !== undefined ? "goods" : "conquest";
          let claimant = -1;
          if (holy) {
            goalKind = "holy-war";
            causes.push({
              kind: "condition",
              code: "zeal",
              province: -1,
              realm: attacker,
              people,
              value: faith,
            });
          }
          if (hasRisen) {
            goalKind = "revolt";
            causes.push({ kind: "event", event: revolt.event });
          }
          if (isHeir) {
            goalKind = "succession";
            claimant = mine;
            causes.push({
              kind: "condition",
              code: "succession-claim",
              province: -1,
              realm: target,
              people,
              value: mine,
            });
          }
          const w = declare(
            ctx,
            year,
            attacker,
            target,
            goal,
            goalKind,
            claimant,
            causes,
            prize?.good,
          );
          const sails = border ? undefined : leadingRuler(ctx, attacker, year);
          if (sails !== undefined && rngOfReigns(ctx).chance(FIELD.drowns)) {
            const fate = drown(ctx, attacker, year, w.declared);
            fallen.push({ realm: attacker, ruler: sails.id, fate });
          }
          break;
        }
      }
      settleThrones(ctx, year, rng);
    },
  };
}
