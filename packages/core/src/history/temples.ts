import { captivityOf } from "./captivity";
import { warSideOf } from "./diplomacy";
import {
  changeGovernment,
  foundRealm,
  ownedProvinces,
  reviewGovernment,
  settleForm,
} from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { TRAITS } from "./traits";
import {
  GOVERNMENT,
  headChosen,
  type Cause,
  type ConditionCode,
  type HistoryEvent,
  type Trait,
} from "./types";

/** When priests take their holy city for themselves, and what they have from it. */
export const TEMPLE_RULES = {
  /** A faith that so many provinces hold, whose first holy city still stands, a town at the least. */
  believers: 6,
  /** The yearly chance that its priests break with a realm of another faith... */
  breaks: 0.02,
  /** ...and with one of their own faith while a child or a ruler with one of these traits rules it. */
  weak: 0.012,
  rulers: ["worldly", "idle"] as readonly Trait[],
  /** The chance that they take over a realm of so few provinces whose line died out in their city. */
  heirless: { provinces: 3, chance: 0.6 },
  /** The most provinces of their faith beside the city that come with it. */
  beside: 2,
  /** So many years pass before a faith that lost its temple state may have another. */
  again: 80,
  /** What pilgrims bring: this share of what the lands of the faith elsewhere pay their realms. */
  pilgrims: 0.04,
  /**
   * In war: how much more a holy war is worth to a pious ruler, how far a realm of the faith comes
   * to defend the city, in km, with which chance, and how many come at the most.
   */
  zeal: 3,
  defenders: { reach: 1200, chance: 0.6, most: 3 },
} as const;

const ROLE_TOWN = 1;

/** Whether `realm` is a temple state now. */
export const isTemple = (ctx: Pick<SimContext, "state">, realm: number): boolean =>
  ctx.state.realmGovernment[realm] === GOVERNMENT.temple;

/**
 * The temples system, every year after the leagues and before the wars. An organised religion that
 * 6 provinces or more hold may get a state of its own at the settlement where it began, one a
 * faith at a time: its priests break with a realm of another faith with a chance of 0.02 a year
 * (`temple-founded`, causes `holy-site` and `other-faith`), with one of their own under a child or
 * a worldly or idle ruler with 0.012 (cause `minor-ruler` or `ruler-trait`), and take the city with
 * at most 2 provinces of the faith beside it; the seat of a realm is safe from them, but one of 3
 * provinces or fewer passes to them with a chance of 0.6 when its line dies out
 * (`government-changed`, caused by that succession).
 *
 * The priests choose their head for life (`characters.ts`). Pilgrims from every land of the faith
 * pay them (`trade.ts`), only a worldly ruler of the faith makes war on them, pious ones of another
 * do so more readily, and the realms of the faith come to defend them (`war.ts`); their provinces keep the faith
 * (`religion.ts`). A temple state whose city holds the faith no more is a realm like any other.
 * Draws come from `ctx.rng("temples")`. Build one per run.
 */
export function createTemplesSystem(): HistorySystem {
  const R = TEMPLE_RULES;
  /** Per religion, the last year it had a temple state. */
  const last = new Map<number, number>();
  let scanned = 0;

  return {
    name: "temples",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      const { realms, settlements, religions, characters } = society.history;
      const { events } = ctx.log;
      /** Per realm, this year's succession of a ruler who left no heir. */
      const heirless = new Map<number, HistoryEvent>();
      for (; scanned < events.length; scanned++) {
        const e = events.get(scanned)!;
        if (e.type === "succession" && e.year === year)
          if (e.causes.some((c) => c.kind === "condition" && c.code === "no-heir"))
            heirless.set(e.realms[0]!, e);
      }
      if (religions.every((r) => r.origin === "folk")) return;

      const rng = ctx.rng("temples");
      const about = (
        code: ConditionCode,
        realm: number,
        province: number,
        value: number,
      ): Cause => ({
        kind: "condition",
        code,
        province,
        realm,
        people: realms[realm]!.people,
        value,
      });
      const temples = new Set<number>();
      for (let r = 0; r < realms.length; r++) {
        if (state.realmAlive[r] !== 1 || !isTemple(ctx, r)) continue;
        const faith = state.realmReligion[r]!;
        const at = settlements[state.realmCapital[r]!]!.province;
        if (state.provinceOwner[at] === r && state.provinceReligion[at] !== faith) {
          settleForm(ctx, r, year, [about("decline", r, at, ownedProvinces(ctx, r).length)]);
          continue;
        }
        temples.add(faith);
        last.set(faith, year);
      }

      const believers = new Map<number, number>();
      for (const f of state.provinceReligion)
        if (f >= 0) believers.set(f, (believers.get(f) ?? 0) + 1);
      const side = warSideOf(ctx);
      for (const faith of religions) {
        if (faith.origin === "folk" || faith.ended >= 0 || temples.has(faith.id)) continue;
        if ((believers.get(faith.id) ?? 0) < R.believers) continue;
        if (year - (last.get(faith.id) ?? -R.again) < R.again) continue;
        const city = settlements[faith.holySites[0] ?? -1];
        if (city === undefined || state.settlementAlive[city.id] !== 1) continue;
        if (state.settlementRole[city.id]! < ROLE_TOWN) continue;
        const { province } = city;
        const owner = state.provinceOwner[province]!;
        if (owner < 0 || state.provinceReligion[province] !== faith.id) continue;
        if (headChosen(state.realmGovernment[owner]) || side[owner]! >= 0) continue;
        const holy = about("holy-site", owner, province, faith.id);
        const own = state.realmReligion[owner] === faith.id;
        const seat = state.realmCapital[owner]!;

        if (settlements[seat]?.province === province) {
          const e = heirless.get(owner);
          if (e === undefined || !own || seat !== city.id) continue;
          if (ownedProvinces(ctx, owner).length > R.heirless.provinces) continue;
          if (!rng.chance(R.heirless.chance)) continue;
          changeGovernment(ctx, owner, GOVERNMENT.temple, year, [
            { kind: "event", event: e.id },
            holy,
          ]);
          continue;
        }

        // A regent who governs for a prisoner makes no realm weak.
        const child =
          (state.realmRegent[owner] ?? -1) >= 0 && captivityOf(ctx, owner) === undefined;
        const traits = characters.get(state.realmRuler[owner]!)?.traits ?? [];
        const trait = R.rulers.find((t) => traits.includes(t));
        if (own && !child && trait === undefined) continue;
        if (!rng.chance(own ? R.weak : R.breaks)) continue;
        const why = !own
          ? about("other-faith", owner, -1, state.realmReligion[owner]!)
          : child
            ? about("minor-ruler", owner, -1, year - characters.get(state.realmRuler[owner]!)!.born)
            : about("ruler-trait", owner, -1, TRAITS.indexOf(trait!));
        const provinces = [province];
        const pm = world.provinces;
        const home = settlements[seat]?.province;
        for (let i = pm.adjacencyStart[province]!; i < pm.adjacencyStart[province + 1]!; i++) {
          const q = pm.adjacency[i]!;
          if (provinces.length > R.beside) break;
          if (state.provinceOwner[q] !== owner || q === home || state.occupiedBy[q]! >= 0) continue;
          if (state.provinceReligion[q] === faith.id) provinces.push(q);
        }
        provinces.sort((a, b) => a - b);
        const temple = foundRealm(
          ctx,
          year,
          provinces,
          city.id,
          state.provincePeople[province]!,
          [holy, why],
          {
            type: "temple-founded",
            form: GOVERNMENT.temple,
            realms: [owner],
            subjects: [{ kind: "religion", id: faith.id }],
          },
        );
        last.set(faith.id, year);
        const { foundingEvent } = realms[temple]!;
        reviewGovernment(ctx, owner, ownedProvinces(ctx, owner), year, foundingEvent);
      }
    },
  };
}
