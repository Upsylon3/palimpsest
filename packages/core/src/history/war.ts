import { Biome } from "../biomes/biomes";
import { isForest } from "../land/land";
import { dpow } from "../math/dmath";
import type { Prng } from "../rng/prng";
import type { World } from "../world/types";
import {
  LEVY_SHARE,
  endRealm,
  largestLiving,
  ownedProvinces,
  realmWork,
  repairCapital,
  reviewGovernment,
  strengthOf,
} from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { actorOf } from "./characters";
import type { Cause, War } from "./types";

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
 * A side with no strength never wins; two with none are even.
 */
export function battleOdds(a: number, d: number, t: number): number {
  const attack = a > 0 ? dpow(a, WAR_RULES.strengthPower) : 0;
  const defence = d > 0 ? dpow(d, WAR_RULES.strengthPower) * t : 0;
  if (attack + defence === 0) return 0.5;
  return attack / (attack + defence);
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

export interface WarOptions {
  /** The base declaration chance, `DECLARE_CHANCE` by default; tests raise it. */
  declareChance?: number;
}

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
}

/** A strength ratio is recorded at most this (a target with no levy has an infinite one). */
const RATIO_CAP = 1000;

/** The key of "`loser` lost to `winner`". */
const defeatKey = (loser: number, winner: number): number => loser * 1_000_000 + winner;

/** An ordered pair of realms as one number. */
const pairKey = (a: number, b: number): number => (a < b ? a * 1_000_000 + b : b * 1_000_000 + a);

/** The squared distance between the sites of two cells. */
function distance2(ctx: SimContext, a: number, b: number): number {
  const m = ctx.world.geography.mesh;
  const dx = m.x[a]! - m.x[b]!;
  const dy = m.y[a]! - m.y[b]!;
  return dx * dx + dy * dy;
}

/**
 * The war system, every year. It keeps per-run working state (the wars on, their score and
 * exhaustion, who made peace when, and who lost to whom) and draws only from `ctx.rng("war")`.
 * Build one per run.
 *
 * Declaring. After the year's battles, each alive realm in id order that is not at war considers
 * each neighbouring realm in id order (a land border, or a sea link when its people has
 * seafaring of at least 0.4) that is not at war and made no peace with it in the last 20 years.
 * The motives are `claim-on-kin` (weight 3: the target holds a province of the attacker's
 * people), `grievance` (2: the attacker lost to the target within 100 years, citing that
 * `peace`), `strength-advantage` (2: levy ratio at least 1.5) and `border-dispute` (1: a land
 * border). The chance is `DECLARE_CHANCE x (0.5 + turbulence) x (0.5 + martial) x sum / 3`, with `DECLARE_CHANCE`
 * 0.01 (the plan said 0.02; see CALIBRATION.md). The goal is the
 * claimed provinces, else up to 3 of the target's provinces next to the attacker. A realm is in
 * at most one war at a time. A realm founded less than 30 years ago (`YOUNG_REALM_YEARS`) is
 * never a target.
 *
 * Fighting. Each year of a war has one battle (two when both levies exceed 50 000) in a goal
 * province the defender still holds or an attacker province the defender occupies, at the cell
 * of the province nearest the other side. The attacker wins with `battleOdds`. The loser loses
 * 2 % of its levy as people of the province, the winner 1 %; the winner occupies the province
 * (`state.occupiedBy`, working state). The score moves 0.25 a battle towards the winner;
 * exhaustion rises by 0.1 a year plus the losses as a share of both levies.
 *
 * Ending. At the end of a year's fighting the war ends when the attacker occupies every goal
 * province it still can (attacker outcome), the score reaches 1 (attacker) or -1 (defender), or
 * after 15 years or at exhaustion 1 (white peace). A `peace` event records it and lifts every
 * occupation of the war. On an attacker outcome each occupied goal province passes to the
 * attacker in a `province-conquered` event (causes: the peace and the battles there); a
 * capital taken is repaired, both governments are reviewed citing the conquest and a defender
 * left with nothing falls (`realm-fell` caused by the last conquest). A war whose realm died
 * (a revolt took its last province) ends that year in a white peace caused by the fall.
 */
export function createWarSystem(options: WarOptions = {}): HistorySystem {
  const declareChance = options.declareChance ?? DECLARE_CHANCE;
  /** The wars on, in id order. */
  let active: WarWork[] = [];
  /** The war each realm is in. */
  const warOf = new Map<number, WarWork>();
  /** When two realms last made peace. */
  const lastPeace = new Map<number, number>();
  /** Who last lost to whom (`defeatKey`): the year and the peace event. */
  const defeats = new Map<number, { year: number; event: number }>();

  /** The latest `realm-fell` event of `realm`, -1 for none. */
  const fallOf = (ctx: SimContext, realm: number): number => {
    const events = ctx.log.events;
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]!;
      if (e.type === "realm-fell" && e.realms[0] === realm) return e.id;
    }
    return -1;
  };

  /** Drops occupations that no longer make sense: the owner changed or a party is gone. */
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
  };

  /** Ends war `w`: the peace event, the occupations lifted, the state, and the conquests. */
  const endWar = (
    ctx: SimContext,
    w: WarWork,
    year: number,
    outcome: "attacker" | "defender" | "white-peace",
    causes: Cause[],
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
    warOf.delete(war.attacker);
    warOf.delete(war.defender);

    const parties = [war.attacker, war.defender].filter((r) => state.realmAlive[r] === 1);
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
      actor: actorOf(state, outcome === "attacker" ? war.defender : war.attacker),
    });
    lastPeace.set(pairKey(war.attacker, war.defender), year);
    if (outcome === "attacker") {
      defeats.set(defeatKey(war.defender, war.attacker), { year, event: peace });
    } else if (outcome === "defender") {
      defeats.set(defeatKey(war.attacker, war.defender), { year, event: peace });
    }

    if (outcome !== "attacker" || taken.length === 0) return;
    conquer(ctx, w, year, peace, taken);
  };

  /** Passes the occupied goal provinces `taken` from the defender to the attacker. */
  const conquer = (
    ctx: SimContext,
    w: WarWork,
    year: number,
    peace: number,
    taken: number[],
  ): void => {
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
      state.provinceOwner[p] = attacker;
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
    if (last < 0) return;

    const left = ownedProvinces(ctx, defender);
    if (left.length === 0) endRealm(ctx, defender, year, last);
    else {
      repairCapital(ctx, work, defender, left, year, capitalEvent);
      reviewGovernment(ctx, defender, left, year, last);
    }
    reviewGovernment(ctx, attacker, ownedProvinces(ctx, attacker), year, last);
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
      const d = distance2(ctx, seat, pm.provinces[p]!.seat);
      if (d < best) {
        best = d;
        target = pm.provinces[p]!.seat;
      }
    }
    const cells = pm.provinces[province]!.cells;
    if (target < 0) return seat;
    let cell = cells[0]!;
    let nearest = Infinity;
    for (const c of cells) {
      const d = distance2(ctx, c, target);
      if (d < nearest) {
        nearest = d;
        cell = c;
      }
    }
    return cell;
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

    const a = strengthOf(attacker, ctx);
    const d = strengthOf(defender, ctx);
    const attackerWins = rng.chance(battleOdds(a, d, terrainFactor(ctx.world, cell)));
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
    });
    w.lastBattle = id;
    const here = w.battles.get(province);
    if (here === undefined) w.battles.set(province, [id]);
    else here.push(id);
    return true;
  };

  /** The outcome of war `w` after this year's fighting, undefined while it goes on. */
  const verdict = (
    ctx: SimContext,
    w: WarWork,
    year: number,
  ): "attacker" | "defender" | "white-peace" | undefined => {
    const { state } = ctx;
    const { war } = w;
    const goals = war.goal.filter((p) => state.provinceOwner[p] === war.defender);
    if (goals.length === 0) return "white-peace";
    if (goals.every((p) => state.occupiedBy[p] === war.attacker)) return "attacker";
    if (w.score >= 1) return "attacker";
    if (w.score <= -1) return "defender";
    if (year - war.started >= WAR_RULES.maxYears || w.exhaustion >= 1) return "white-peace";
    return undefined;
  };

  return {
    name: "war",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("war");
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const history = society.history;

      // A war whose realm died ends in a white peace caused by the fall that ended it.
      for (const w of [...active]) {
        const dead = [w.war.attacker, w.war.defender].filter((r) => state.realmAlive[r] !== 1);
        if (dead.length === 0) continue;
        const falls = dead.map((r) => fallOf(ctx, r));
        const unfallen = dead.find((_, i) => falls[i]! < 0);
        if (unfallen !== undefined) {
          throw new Error(
            `war: realm ${unfallen} is dead but has no realm-fell event, so war ${w.war.id} cannot end on its fall`,
          );
        }
        const fall = Math.max(...falls);
        endWar(ctx, w, year, "white-peace", [{ kind: "event", event: fall }]);
      }

      // The year's fighting.
      for (const w of [...active]) {
        sanitize(ctx, w);
        w.exhaustion += WAR_RULES.exhaustionPerYear;
        const a = strengthOf(w.war.attacker, ctx);
        const d = strengthOf(w.war.defender, ctx);
        const battles = a > WAR_RULES.twoBattles && d > WAR_RULES.twoBattles ? 2 : 1;
        for (let i = 0; i < battles; i++) if (!fight(ctx, w, year, rng)) break;
        const outcome = verdict(ctx, w, year);
        if (outcome === undefined) continue;
        const causes: Cause[] = [{ kind: "event", event: w.declared }];
        if (w.lastBattle >= 0) causes.push({ kind: "event", event: w.lastBattle });
        endWar(ctx, w, year, outcome, causes);
      }

      // Declarations.
      const realmCount = history.realms.length;
      const provinceCount = state.provinceOwner.length;
      const owned: number[][] = Array.from({ length: realmCount }, () => []);
      const levy = new Float64Array(realmCount);
      for (let p = 0; p < provinceCount; p++) {
        const owner = state.provinceOwner[p]!;
        if (owner < 0) continue;
        owned[owner]!.push(p);
        levy[owner]! += LEVY_SHARE * state.provincePopulation[p]!;
      }

      for (let attacker = 0; attacker < realmCount; attacker++) {
        if (state.realmAlive[attacker] !== 1 || warOf.has(attacker)) continue;
        const people = history.realms[attacker]!.people;
        const culture = society.peoples[people]!.culture;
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

        for (const target of [...contacts.keys()].sort((x, y) => x - y)) {
          if (warOf.has(target)) continue;
          if (year - history.realms[target]!.founded < YOUNG_REALM_YEARS) continue;
          const peace = lastPeace.get(pairKey(attacker, target));
          if (peace !== undefined && year - peace < WAR_RULES.peaceYears) continue;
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

          const sum =
            (claimed.length > 0 ? MOTIVES.claimOnKin : 0) +
            (grievance ? MOTIVES.grievance : 0) +
            (stronger ? MOTIVES.strengthAdvantage : 0) +
            (border ? MOTIVES.borderDispute : 0);
          if (sum === 0) continue;
          const chance =
            (declareChance * (0.5 + world.settings.turbulence) * (0.5 + culture.martial) * sum) /
            MOTIVES.scale;
          if (!rng.chance(chance)) continue;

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

          let goal = claimed;
          if (goal.length === 0) {
            const near = [...contact.provinces].sort((x, y) => x - y);
            goal = [];
            while (goal.length < WAR_RULES.goalProvinces && near.length > 0) {
              goal.push(near.splice(rng.int(0, near.length - 1), 1)[0]!);
            }
            goal.sort((x, y) => x - y);
          }

          const war: War = {
            id: history.wars.length,
            attacker,
            defender: target,
            started: year,
            ended: -1,
            goal: goal.slice(),
            outcome: "ongoing",
          };
          history.wars.push(war);
          state.warActive.push(1);
          const declared = ctx.log.add({
            year,
            type: "war-declared",
            province: goal[0]!,
            cell: pm.provinces[goal[0]!]!.seat,
            realms: [attacker, target],
            peoples: [people, history.realms[target]!.people],
            settlements: [],
            wars: [war.id],
            provinces: goal.slice(),
            causes,
            effects: [{ kind: "war-active", war: war.id, active: true }],
            notable: true,
            actor: actorOf(state, attacker),
          });
          const w: WarWork = {
            war,
            declared,
            score: 0,
            exhaustion: 0,
            lastBattle: -1,
            battles: new Map(),
            occupied: new Set(),
          };
          active.push(w);
          warOf.set(attacker, w);
          warOf.set(target, w);
          break;
        }
      }
    },
  };
}
