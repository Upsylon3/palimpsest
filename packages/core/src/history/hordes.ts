import { cultureNow } from "../peoples/culture";
import { warSideOf } from "./diplomacy";
import { alive, familyOf, isHeld } from "./family";
import { hungerAt } from "./hunger";
import {
  changeGovernment,
  herdersLive,
  largestLiving,
  levyOf,
  moveCapital,
  realmWork,
} from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { TRAITS } from "./traits";
import { isAbove, logSworn, swear } from "./treaties";
import { ADULT_AGE, GOVERNMENT, ageAt, type Cause, type Trait } from "./types";

/** How herders gather into a horde, what it does, and how it ends. */
export const HORDE_RULES = {
  /** A chiefdom of a people at least this martial, with so many provinces, may gather... */
  martial: 0.4,
  provinces: 4,
  /** ...with this yearly chance, while an adult with one of these traits rules it. */
  gather: 0.04,
  /** Times this for so many years after hunger in one of its provinces (`hungerAt`). */
  hungry: { times: 3, years: 3 },
  leaders: ["ambitious", "brave"] as readonly Trait[],
  /** A chiefdom of herders beside it with less than `share` of its riders swears to it, with this yearly chance. */
  sworn: { share: 0.7, chance: 0.08 },
  /**
   * When its ruler dies: the chance that the clans hold together under an heir whom clans follow,
   * and under any other; the most shares it breaks into besides the heir's, the chance that one is
   * held under him, and the chance that a clan that had sworn goes its own way.
   */
  holds: { strong: 0.75, weak: 0.35 },
  shares: 3,
  appanage: 0.15,
  leaves: 0.6,
  /** With fewer provinces it is a chiefdom again. */
  floor: 2,
  /** One that has held a city for so many years, three generations, is a kingdom. */
  settled: 75,
  /**
   * In war: how often it declares one, the provinces it goes for, the years a peace lasts it, the
   * battles its riders fight in a year. It does not stop before all it went for is taken...
   */
  war: 5,
  goal: 8,
  peaceYears: 3,
  battles: 3,
  /** ...and what its riders add to the odds of a battle on open land. */
  open: 0.12,
} as const;

const ROLE_CITY = 2;

/** The first of the traits that clans follow in the ruler of `realm`, if one of age rules it. */
export function leaderTrait(ctx: SimContext, realm: number, year: number): Trait | undefined {
  const ruler = ctx.society.history.characters.get(ctx.state.realmRuler[realm] ?? -1);
  if (ruler === undefined || !alive(ruler) || ageAt(ruler, year) < ADULT_AGE) return undefined;
  if (isHeld(familyOf(ctx), ruler.id)) return undefined;
  return HORDE_RULES.leaders.find((t) => ruler.traits.includes(t));
}

/**
 * The hordes system, every year after the realms and before anyone dies. A chiefdom of herders, at
 * least 0.4 martial and with 4 provinces or more, that is nobody's vassal becomes a horde under an
 * ambitious or brave ruler with a chance of 0.04 a year (`government-changed`, causes `clan-leader`
 * and `ruler-trait`): clans that belong to no realm join it fast (`realms.ts`), and weaker
 * chiefdoms of herders beside it swear to it (`vassal-sworn`, cause `protection`). It goes to war
 * more often, for more, and its riders are strong on open land (`war.ts`). Few outlive the leader
 * by much: his sons share it, and under a weak heir it falls apart (`divideHorde` in
 * `characters.ts`). With fewer than 2 provinces left it is a chiefdom again; one that has held a
 * city for 75 years becomes a kingdom (cause `long-rule`) and moves its seat there. Draws come from
 * `ctx.rng("hordes")`. Build one per run.
 */
export function createHordesSystem(): HistorySystem {
  const R = HORDE_RULES;
  /** Per horde, the year from which it has always held some city. */
  const city = new Map<number, number>();

  return {
    name: "hordes",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const { realms, settlements } = society.history;
      const herds = (r: number): boolean =>
        society.peoples[realms[r]!.people]!.culture.subsistence === "herding";
      const riders: number[] = [];
      for (let r = 0; r < realms.length; r++) {
        if (state.realmAlive[r] === 1 && herds(r)) riders.push(r);
        else if (state.realmGovernment[r] === GOVERNMENT.horde) city.delete(r);
      }
      if (riders.length === 0) return;

      const rng = ctx.rng("hordes");
      const work = realmWork(ctx);
      const side = warSideOf(ctx);
      const owned = new Map<number, number[]>(riders.map((r) => [r, []]));
      const levy = new Map<number, number>();
      for (let p = 0; p < state.provinceOwner.length; p++) {
        const owner = state.provinceOwner[p]!;
        const mine = owned.get(owner);
        if (mine === undefined) continue;
        mine.push(p);
        levy.set(owner, (levy.get(owner) ?? 0) + levyOf(ctx, p));
      }

      const about = (
        realm: number,
        code: "clan-leader" | "ruler-trait" | "protection" | "long-rule" | "decline",
        value: number,
        province = -1,
      ): Cause => ({
        kind: "condition",
        code,
        province,
        realm,
        people: realms[realm]!.people,
        value,
      });

      for (const r of riders) {
        const mine = owned.get(r)!;
        const seat = state.realmCapital[r]!;
        const form = state.realmGovernment[r];
        if (form === GOVERNMENT.chiefdom) {
          if (mine.length < R.provinces || (state.realmOverlord[r] ?? -1) >= 0) continue;
          if (state.settlementRole[seat] === ROLE_CITY) continue;
          if (cultureNow(ctx, realms[r]!.people).martial < R.martial) continue;
          const trait = leaderTrait(ctx, r, year);
          if (trait === undefined) continue;
          const hunger = Math.max(...mine.map((p) => hungerAt(ctx, p, year, R.hungry.years)));
          if (!rng.chance(R.gather * (hunger >= 0 ? R.hungry.times : 1))) continue;
          changeGovernment(ctx, r, GOVERNMENT.horde, year, [
            ...(hunger >= 0 ? [{ kind: "event" as const, event: hunger }] : []),
            about(r, "clan-leader", state.realmRuler[r]!),
            about(r, "ruler-trait", TRAITS.indexOf(trait)),
          ]);
          continue;
        }
        if (form !== GOVERNMENT.horde) continue;

        if (mine.length < R.floor) {
          city.delete(r);
          changeGovernment(ctx, r, GOVERNMENT.chiefdom, year, [about(r, "decline", mine.length)]);
          continue;
        }
        const largest = largestLiving(ctx, work, mine);
        if (largest < 0 || state.settlementRole[largest] !== ROLE_CITY) city.delete(r);
        else if (!city.has(r)) city.set(r, year);
        else if (year - city.get(r)! >= R.settled) {
          const { province } = settlements[largest]!;
          const event = changeGovernment(ctx, r, GOVERNMENT.kingdom, year, [
            about(r, "long-rule", year - city.get(r)!, province),
          ]);
          city.delete(r);
          if (seat !== largest) moveCapital(ctx, r, largest, year, [{ kind: "event", event }]);
          continue;
        }

        // The clans beside it, in realm order.
        const near = new Set<number>();
        for (const p of mine) {
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const o = state.provinceOwner[pm.adjacency[i]!]!;
            if (o >= 0 && o !== r && owned.has(o)) near.add(o);
          }
        }
        for (const clan of [...near].sort((a, b) => a - b)) {
          if (state.realmGovernment[clan] !== GOVERNMENT.chiefdom) continue;
          if ((state.realmOverlord[clan] ?? -1) >= 0 || isAbove(state, clan, r)) continue;
          if (side[r]! >= 0 && side[r]! >> 1 === side[clan]! >> 1) continue;
          const home = settlements[state.realmCapital[clan]!]?.province ?? -1;
          if (home < 0 || !herdersLive(ctx, home)) continue;
          const share = (levy.get(clan) ?? 0) / Math.max(1, levy.get(r) ?? 0);
          if (share >= R.sworn.share || !rng.chance(R.sworn.chance)) continue;
          logSworn(ctx, swear(ctx, clan, r, year), year, [
            about(r, "protection", Math.round(1 / Math.max(share, 0.001))),
          ]);
        }
      }
    },
  };
}
