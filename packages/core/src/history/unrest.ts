import type { Cause } from "./types";
import type { HistorySystem, SimContext } from "./simulate";
import {
  createRealmWork,
  endRealm,
  foundRealm,
  largestLiving,
  ownedProvinces,
  refreshWork,
  repairCapital,
  reviewGovernment,
} from "./realms";

/** Yearly chance that a province at full unrest revolts. */
export const REVOLT_CHANCE = 0.1;

/**
 * Unrest: the yearly rises and fall of a province's unrest, and the level at which it can revolt.
 * Tuned (docs/CALIBRATION.md): the turbulence rise from 0.01 to 0.011, and once wars existed the
 * foreign rise from 0.02 to 0.01, the far rise from 0.01 to 0.005 and the fall from 0.005 to 0.01.
 */
export const UNREST = {
  /** The province's people is not the realm's. */
  foreign: 0.01,
  /** The province is more than `farSteps` province steps from the capital. */
  far: 0.005,
  farSteps: 8,
  /** Times the world's turbulence. */
  turbulence: 0.011,
  fall: 0.01,
  revolt: 1,
};

/** Province steps (land borders and sea links) from `from` to every province, 255 for none. */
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
 * living there is not the realm's, by 0.005 more than 8 province steps (land borders and sea links)
 * from the capital, and by 0.011 x turbulence, and falls by 0.01, never below 0. A province at
 * unrest 1 or more revolts with a chance of 0.1 a year: a `revolt` event (causes `foreign-rule`
 * and/or `overextension`, else `grievance`), and the province with its same-people neighbours of
 * the same realm becomes a new realm (`realm-founded`, caused by the revolt, over a seat that has
 * a living settlement), their unrest reset. The old realm gets a capital if it lost its own, a
 * government review and, with no province left, a `realm-fell`. A revolt that would leave the
 * old realm without a living settlement (when its capital goes) is put off. Unrest and revolts
 * draw from `ctx.rng("unrest")`; the new realm's name from `ctx.rng("realms")`. Build one per run.
 */
export function createUnrestSystem(): HistorySystem {
  const work = createRealmWork();
  const distances = new Map<number, Uint8Array>();

  return {
    name: "unrest",
    every: 1,
    step(ctx, year) {
      refreshWork(ctx, work);
      const rng = ctx.rng("unrest");
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const settlements = society.history.settlements;
      const count = state.provinceOwner.length;
      const turbulence = world.settings.turbulence;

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
        // A province nobody lives in has no foreign people to chafe under.
        if (living >= 0 && living !== society.history.realms[realm]!.people) u += UNREST.foreign;
        if (stepsToCapital(realm, p) > UNREST.farSteps) u += UNREST.far;
        u += UNREST.turbulence * turbulence;
        u -= UNREST.fall;
        state.provinceUnrest[p] = u < 0 ? 0 : u;
      }

      for (let p = 0; p < count; p++) {
        const realm = state.provinceOwner[p]!;
        if (realm < 0 || state.provinceUnrest[p]! < UNREST.revolt) continue;
        if (!rng.chance(REVOLT_CHANCE)) continue;

        const people = state.provincePeople[p]!;
        const group = [p];
        for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
          const q = pm.adjacency[i]!;
          if (state.provinceOwner[q] === realm && state.provincePeople[q] === people) group.push(q);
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
          causes.push({
            kind: "condition",
            code: "overextension",
            province: p,
            realm,
            people,
            value: steps,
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
