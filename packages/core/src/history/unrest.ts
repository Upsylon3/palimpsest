import { LIFE } from "../peoples/ways";
import { colonyOn, kmOverSea, landHeld } from "./colonies";
import { warSideOf } from "./diplomacy";
import type { HistorySystem, SimContext } from "./simulate";
import { declarationOf } from "./trade";
import { GOVERNMENT, type Cause } from "./types";
import {
  endRealm,
  foundRealm,
  largestLiving,
  ownedProvinces,
  realmWork,
  repairCapital,
  reviewGovernment,
} from "./realms";

/** Yearly chance that a province at full unrest revolts... */
export const REVOLT_CHANCE = 0.1;
/** ...and that a colony breaks away: in peace, and while the realm is at war. */
export const COLONY_CHANCE = { peace: 0.04, war: 0.2 } as const;

/**
 * Unrest: the yearly rises and fall of a province's unrest, and the level at which it can revolt.
 * Tuned (docs/CALIBRATION.md): the turbulence rise from 0.01 to 0.011, and once wars existed the
 * foreign rise from 0.02 to 0.01 and the fall from 0.005 to 0.01.
 */
export const UNREST = {
  /** The province's people is not the realm's: times how restless its way of life is (`LIFE`). */
  foreign: 0.01,
  /** The province is more than `farSteps` province steps from the capital. */
  far: 0.01,
  farSteps: 8,
  /** The land began as a colony of the realm, which rules it from over the sea (`colonyOn`). */
  overseas: 0.01,
  /** Times the world's turbulence. */
  turbulence: 0.011,
  fall: 0.01,
  revolt: 1,
};

/** Province steps (land borders and sea links) from `from` to every province, 255 for no way. */
function stepsFrom(ctx: SimContext, from: number): Uint8Array {
  const pm = ctx.world.provinces;
  const dist = new Uint8Array(pm.provinces.length).fill(255);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!;
    const d = dist[p]! + 1;
    const visit = (q: number): void => {
      if (dist[q] !== 255) return;
      dist[q] = Math.min(254, d);
      queue.push(q);
    };
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) visit(pm.adjacency[i]!);
    for (let i = pm.seaLinkStart[p]!; i < pm.seaLinkStart[p + 1]!; i++) visit(pm.seaLinks[i]!);
  }
  return dist;
}

/**
 * The unrest system, every year. In each owned province unrest rises by 0.01 where the people
 * living there is not the realm's (twice that in the hills, 1.5 times in the cold), by 0.01 more than 8 province steps (land borders and sea links)
 * from the capital, by 0.01 more in a colony, and by 0.011 x turbulence, and falls by 0.01, never
 * below 0. A province at unrest 1 or more revolts with a chance of 0.1 a year: a `revolt` event
 * (causes `foreign-rule` and/or `overextension`, or `rule-over-sea` where no chain of provinces
 * leads there, else `grievance`), and the province with its same-people neighbours of
 * the same realm becomes a new realm (`realm-founded`, caused by the revolt, over a seat that has
 * a living settlement), their unrest reset. The old realm gets a capital if it lost its own, a
 * government review and, with no province left, a `realm-fell`. A revolt that would leave the
 * old realm without a living settlement (when its capital goes) is put off. A colony breaks away
 * whole, all that the realm holds on that land, with a chance of 0.04 a year, 0.2 while the realm is
 * at war: `colony-freed` in place of the `revolt` (causes the founding of the colony,
 * `rule-over-sea` and the war; settlements its largest and the city it was founded from, while the
 * realm still holds that). Unrest and revolts
 * draw from `ctx.rng("unrest")`; the new realm's name from `ctx.rng("realms")`. Build one per run.
 */
export function createUnrestSystem(): HistorySystem {
  const distances = new Map<number, Uint8Array>();

  return {
    name: "unrest",
    every: 1,
    step(ctx, year) {
      const work = realmWork(ctx);
      const rng = ctx.rng("unrest");
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const settlements = society.history.settlements;
      const count = state.provinceOwner.length;
      const turbulence = world.settings.turbulence;
      let side: Int32Array | undefined;

      /** Steps from the realm's capital to `p`. */
      const stepsToCapital = (realm: number, p: number): number => {
        const capital = state.realmCapital[realm]!;
        const from = settlements[capital]?.province ?? -1;
        if (from < 0) return 255;
        let dist = distances.get(from);
        if (dist === undefined) distances.set(from, (dist = stepsFrom(ctx, from)));
        return dist[p]!;
      };

      for (let p = 0; p < count; p++) {
        const realm = state.provinceOwner[p]!;
        if (realm < 0) continue;
        let u = state.provinceUnrest[p]!;
        const living = state.provincePeople[p]!;
        // A province nobody lives in has no foreign people to chafe under, a league no ruling one.
        if (
          living >= 0 &&
          living !== society.history.realms[realm]!.people &&
          state.realmGovernment[realm] !== GOVERNMENT.league
        )
          u += UNREST.foreign * LIFE[society.peoples[living]!.culture.subsistence].restless;
        if (stepsToCapital(realm, p) > UNREST.farSteps) u += UNREST.far;
        if (colonyOn(ctx, realm, p, year) >= 0) u += UNREST.overseas;
        u += UNREST.turbulence * turbulence;
        u -= UNREST.fall;
        state.provinceUnrest[p] = u < 0 ? 0 : u;
      }

      for (let p = 0; p < count; p++) {
        const realm = state.provinceOwner[p]!;
        if (realm < 0 || state.provinceUnrest[p]! < UNREST.revolt) continue;
        const colony = colonyOn(ctx, realm, p, year);
        const war = colony < 0 ? -1 : (side ??= warSideOf(ctx))[realm]! >> 1;
        const chance =
          colony < 0 ? REVOLT_CHANCE : war >= 0 ? COLONY_CHANCE.war : COLONY_CHANCE.peace;
        if (!rng.chance(chance)) continue;

        const people = state.provincePeople[p]!;
        const group = colony < 0 ? [p] : landHeld(ctx, realm, p);
        if (colony < 0) {
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const q = pm.adjacency[i]!;
            if (state.provinceOwner[q] === realm && state.provincePeople[q] === people)
              group.push(q);
          }
        }
        group.sort((a, b) => a - b);
        const capital = largestLiving(ctx, work, group);
        if (capital < 0) continue;

        const owned = ownedProvinces(ctx, realm);
        const rest = owned.filter((q) => !group.includes(q));
        const oldCapital = state.realmCapital[realm]!;
        const losesCapital =
          oldCapital >= 0 && group.includes(settlements[oldCapital]?.province ?? -1);
        if (rest.length > 0 && losesCapital && largestLiving(ctx, work, rest) < 0) continue;
        // A realm of the province's own people has nothing left to break away from if it is all there is.
        if (rest.length === 0 && people === society.history.realms[realm]!.people) continue;

        if (colony >= 0) {
          const mother = ctx.log.events.get(colony)!.settlements.at(-1)!;
          const ruled =
            state.settlementAlive[mother] === 1 &&
            state.provinceOwner[settlements[mother]!.province] === realm;
          const causes: Cause[] = [
            { kind: "event", event: colony },
            {
              kind: "condition",
              code: "rule-over-sea",
              province: p,
              realm,
              people: -1,
              value: kmOverSea(ctx, realm, p),
            },
          ];
          const declared = war < 0 ? -1 : declarationOf(ctx, war);
          if (declared >= 0) causes.push({ kind: "event", event: declared });
          const seat = settlements[capital]!;
          const freed = ctx.log.add({
            year,
            type: "colony-freed",
            province: seat.province,
            cell: seat.cell,
            realms: [realm],
            peoples: [people],
            settlements: ruled ? [capital, mother] : [capital],
            wars: [],
            provinces: group.slice(),
            causes,
            effects: [],
            notable: true,
          });
          foundRealm(ctx, year, group, capital, people, [{ kind: "event", event: freed }]);
          reviewGovernment(ctx, realm, rest, year, freed);
          continue;
        }

        const ruling = society.history.realms[realm]!;
        const causes: Cause[] = [];
        if (people >= 0 && people !== ruling.people) {
          causes.push({
            kind: "condition",
            code: "foreign-rule",
            province: p,
            realm,
            people,
            value: state.provinceUnrest[p]!,
          });
        }
        const steps = stepsToCapital(realm, p);
        if (steps > UNREST.farSteps) {
          // No chain of provinces leads to a land over the open sea.
          const reached = steps < 255;
          causes.push({
            kind: "condition",
            code: reached ? "overextension" : "rule-over-sea",
            province: p,
            realm,
            people,
            value: reached ? steps : kmOverSea(ctx, realm, p),
          });
        }
        if (causes.length === 0) {
          causes.push({
            kind: "condition",
            code: "grievance",
            province: p,
            realm,
            people,
            value: state.provinceUnrest[p]!,
          });
        }
        const revolt = ctx.log.add({
          year,
          type: "revolt",
          province: p,
          cell: pm.provinces[p]!.seat,
          realms: [realm],
          peoples: [people],
          settlements: [],
          wars: [],
          provinces: group.slice(),
          causes,
          effects: [],
          notable: true,
        });

        foundRealm(ctx, year, group, capital, people, [{ kind: "event", event: revolt }]);
        if (rest.length === 0) endRealm(ctx, realm, year, revolt);
        else {
          repairCapital(ctx, work, realm, rest, year, revolt);
          reviewGovernment(ctx, realm, rest, year, revolt);
        }
      }
    },
  };
}
