import { apart2 } from "../geometry/place";
import { cultureNow } from "../peoples/culture";
import { haveMet } from "./circles";
import { warSideOf } from "./diplomacy";
import { setOwner } from "./owned";
import {
  changeGovernment,
  cityStateHolds,
  endRealm,
  foundRealm,
  ownedProvinces,
  reviewGovernment,
  settleForm,
} from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { TRAITS } from "./traits";
import { GOVERNMENT, headChosen, type Cause, type ConditionCode, type Trait } from "./types";

/** Which cities league together, how a league grows, and how it ends. */
export const LEAGUE_RULES = {
  /** Cities of a people at least this mercantile: the yearly chance that one calls the others... */
  mercantile: 0.6,
  calls: 0.00015,
  /** ...within so many km; at least so many must answer, and so many swear at the start. */
  reach: 500,
  least: 3,
  start: 6,
  /**
   * A free city answers once it is so old. Any other wants to be rid of its realm: one at war for
   * this share of the last ten years or so, one whose ruler has one of these traits, or unrest.
   */
  young: 20,
  weary: { share: 0.35, years: 10 },
  rulers: ["greedy", "harsh"] as readonly Trait[],
  unrest: 0.5,
  /** The yearly chance that one more city nearby joins, and the most provinces it has then. */
  joins: 0.03,
  most: 9,
  /** After so many years without a war it parts with this yearly chance... */
  parts: { years: 40, chance: 0.02 },
  /** ...and a first city with this share of the people of so many provinces makes the rest its own. */
  first: { provinces: 4, share: 0.5, chance: 0.01 },
  /** In war: what the walls and militias of its cities add to the odds on its own land. */
  home: 0.08,
  /** ...and the yearly chance that it hires soldiers when it is the weaker (else as `HIRE_RULES`). */
  hires: 0.8,
} as const;

const ROLE_CITY = 2;

/** A city that would swear, and why: `from` is the realm it leaves, -1 for a free city. */
interface Willing {
  city: number;
  province: number;
  owner: number;
  from: number;
  why: Cause | undefined;
}

/**
 * The leagues system, every year after the unrest and before the wars. A city of a people that
 * lives by trade calls the cities within 500 km with a chance of 0.00015 a year. Those that are free
 * (the capital of a city-state) answer, and those that want to be rid of their realm: one that was
 * at war for much of the last ten years, one under a greedy or harsh ruler, or one that is
 * restless; never a realm's capital. Three or more found a league (`league-formed`, over the
 * provinces of its cities, up to 6, the largest its seat; causes: what they left or feared, and
 * `common-trade`), under a head they choose for nine years (`characters.ts`). The city-states among
 * them end with it, and a realm that lost cities may want them back (`war.ts`).
 *
 * One more willing city nearby joins with a chance of 0.03 a year, up to 9 provinces
 * (`league-joined`). A league only goes to war against raiders and whoever wronged it, for one
 * province at the most, and hires soldiers when it is the weaker. After 40 years without a war it
 * parts with a chance of 0.02 a year (`league-parted`, cause `long-peace`): each of its cities
 * is a city-state of its own again. One whose first city holds half of the people of 4 provinces or
 * more can become its kingdom (`government-changed`, cause `hegemony`), and one that is down to a
 * single province is a city-state. Draws come from `ctx.rng("leagues")`. Build one per run.
 */
export function createLeaguesSystem(): HistorySystem {
  const R = LEAGUE_RULES;
  /** Per realm, how much of its last years it was at war (working state, a running mean). */
  const worn: number[] = [];
  /** Per league, the last year it was at war, or its first. */
  const lastWar = new Map<number, number>();

  return {
    name: "leagues",
    every: 1,
    step(ctx, year) {
      const { state, society } = ctx;
      const { realms, settlements } = society.history;
      const rng = ctx.rng("leagues");
      const side = warSideOf(ctx);
      const leagues: number[] = [];
      for (let r = 0; r < realms.length; r++) {
        if (state.realmAlive[r] !== 1) continue;
        const war = side[r]! >= 0;
        worn[r] = (worn[r] ?? 0) * (1 - 1 / R.weary.years) + (war ? 1 / R.weary.years : 0);
        if (state.realmGovernment[r] !== GOVERNMENT.league) continue;
        leagues.push(r);
        if (war || !lastWar.has(r)) lastWar.set(r, year);
      }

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
        people: realm < 0 ? -1 : realms[realm]!.people,
        value,
      });

      /** The city `city` as one that would swear, undefined when it would not. */
      const willing = (city: number): Willing | undefined => {
        const { province } = settlements[city]!;
        const owner = state.provinceOwner[province]!;
        const people = state.provincePeople[province]!;
        if (owner < 0 || people < 0 || state.occupiedBy[province]! >= 0) return undefined;
        const form = state.realmGovernment[owner];
        if (headChosen(form)) return undefined;
        if (cultureNow(ctx, people).mercantile < R.mercantile) return undefined;
        const seat = state.realmCapital[owner]!;
        if (form === GOVERNMENT.cityState) {
          if (city !== seat || side[owner]! >= 0) return undefined;
          if (year - realms[owner]!.founded < R.young) return undefined;
          return { city, province, owner, from: -1, why: undefined };
        }
        if (settlements[seat]?.province === province) return undefined;
        const traits = society.history.characters.get(state.realmRuler[owner]!)?.traits ?? [];
        const trait = R.rulers.find((t) => traits.includes(t));
        const why =
          worn[owner]! >= R.weary.share
            ? about("war-weary", owner, -1, Math.round(worn[owner]! * R.weary.years))
            : trait !== undefined
              ? about("ruler-trait", owner, -1, TRAITS.indexOf(trait))
              : state.provinceUnrest[province]! >= R.unrest
                ? about(
                    "unrest",
                    owner,
                    province,
                    Math.round(state.provinceUnrest[province]! * 100),
                  )
                : undefined;
        return why === undefined ? undefined : { city, province, owner, from: owner, why };
      };

      /** The willing cities within reach of `from`, one a province, the nearest first. */
      const around = (from: number): Willing[] => {
        const { mesh } = ctx.world.geography;
        const home = settlements[from]!.cell;
        const found: { d: number; w: Willing }[] = [];
        for (let s = 0; s < settlements.length; s++) {
          if (state.settlementAlive[s] !== 1 || state.settlementRole[s] !== ROLE_CITY) continue;
          if (s === from) continue;
          const d = apart2(mesh, settlements[s]!.cell, home);
          if (d > R.reach * R.reach) continue;
          if (!haveMet(ctx, settlements[from]!.province, settlements[s]!.province, "war", year))
            continue;
          const w = willing(s);
          if (w !== undefined) found.push({ d, w });
        }
        found.sort((p, q) => p.d - q.d || p.w.city - q.w.city);
        const seen = new Set<number>();
        return found.map((f) => f.w).filter((w) => !seen.has(w.province) && seen.add(w.province));
      };

      /** The provinces that come with `w`: all of a free city's, else the city's own. */
      const comesWith = (w: Willing): number[] =>
        w.from < 0 ? ownedProvinces(ctx, w.owner) : [w.province];

      /** After `event` took their cities: the city-states among them end, the realms go on. */
      const leave = (all: readonly Willing[], league: number, event: number): void => {
        for (const w of all) {
          if (w.from >= 0) continue;
          state.realmWealth[league]! += state.realmWealth[w.owner]!;
          state.realmWealth[w.owner] = 0;
          endRealm(ctx, w.owner, year, event);
        }
        for (const from of new Set(all.map((w) => w.from))) {
          if (from >= 0) reviewGovernment(ctx, from, ownedProvinces(ctx, from), year, event);
        }
      };

      for (const r of leagues) {
        const mine = ownedProvinces(ctx, r);
        const seat = state.realmCapital[r]!;
        const at = settlements[seat]!.province;
        if (mine.length === 0) continue;
        if (mine.length === 1) {
          lastWar.delete(r);
          settleForm(ctx, r, year, [about("decline", r, at, mine.length)]);
          continue;
        }
        if (side[r]! >= 0) continue;

        const calm = year - lastWar.get(r)!;
        if (calm >= R.parts.years && rng.chance(R.parts.chance)) {
          part(ctx, r, mine, year, about("long-peace", r, -1, calm));
          lastWar.delete(r);
          continue;
        }
        if (mine.length >= R.first.provinces && rng.chance(R.first.chance)) {
          let all = 0;
          for (const p of mine) all += state.provincePopulation[p]!;
          const share = state.provincePopulation[at]! / Math.max(1, all);
          if (share >= R.first.share) {
            lastWar.delete(r);
            changeGovernment(ctx, r, GOVERNMENT.kingdom, year, [
              about("hegemony", r, at, Math.round(share * 100)),
            ]);
            continue;
          }
        }
        if (mine.length >= R.most || !rng.chance(R.joins)) continue;
        const w = around(seat).find((c) => side[c.owner]! < 0 || c.from >= 0);
        if (w === undefined || mine.length + comesWith(w).length > R.most) continue;
        const more = comesWith(w);
        const { cell, province } = settlements[w.city]!;
        for (const p of more) {
          setOwner(state, p, r);
          state.provinceUnrest[p] = 0;
        }
        const event = ctx.log.add({
          year,
          type: "league-joined",
          province,
          cell,
          realms: w.from < 0 ? [r] : [r, w.from],
          peoples: [],
          settlements: [w.city],
          wars: [],
          provinces: more,
          causes: [
            ...(w.why === undefined ? [] : [w.why]),
            about("common-trade", r, at, mine.length),
          ],
          effects: more.map((p) => ({ kind: "owner", province: p, realm: r })),
          notable: true,
        });
        leave([w], r, event);
      }

      for (let s = 0; s < settlements.length; s++) {
        if (state.settlementRole[s] !== ROLE_CITY || state.settlementAlive[s] !== 1) continue;
        if (!rng.chance(R.calls)) continue;
        const first = willing(s);
        if (first === undefined) continue;
        const group = [first, ...around(s)].slice(0, R.start);
        if (group.length < R.least) continue;
        group.sort(
          (a, b) =>
            state.settlementPopulation[b.city]! - state.settlementPopulation[a.city]! ||
            a.city - b.city,
        );
        const provinces = group.flatMap(comesWith).sort((a, b) => a - b);
        const left = [...new Set(group.map((w) => w.from))].filter((r) => r >= 0);
        const why = left.slice(0, 2).map((r) => group.find((w) => w.from === r)!.why!);
        const seat = group[0]!;
        const league = foundRealm(
          ctx,
          year,
          provinces,
          seat.city,
          state.provincePeople[seat.province]!,
          [...why, about("common-trade", -1, seat.province, group.length)],
          {
            type: "league-formed",
            form: GOVERNMENT.league,
            settlements: group.slice(1).map((w) => w.city),
            realms: left,
          },
        );
        lastWar.set(league, year);
        leave(group, league, realms[league]!.foundingEvent);
      }
    },
  };
}

/**
 * League `r`, which owns the provinces `mine`, parts in `year`: one `league-parted` event, then
 * each province with a city of its own is a city-state (`realm-founded`, caused by it), and what
 * is left goes on under the first city.
 */
function part(ctx: SimContext, r: number, mine: readonly number[], year: number, why: Cause): void {
  const { state, society } = ctx;
  const { settlements } = society.history;
  const seat = settlements[state.realmCapital[r]!]!;
  const cities: { city: number; province: number; people: number }[] = [];
  for (const s of settlements) {
    if (s.id === seat.id || s.province === seat.province || !mine.includes(s.province)) continue;
    if (state.settlementAlive[s.id] !== 1 || state.settlementRole[s.id] !== ROLE_CITY) continue;
    const people = state.provincePeople[s.province]!;
    if (cities.some((c) => c.province === s.province)) continue;
    if (cityStateHolds(ctx, s.id, 1, people, true))
      cities.push({ city: s.id, province: s.province, people });
  }
  const event = ctx.log.add({
    year,
    type: "league-parted",
    province: seat.province,
    cell: seat.cell,
    realms: [r],
    peoples: [],
    settlements: [seat.id, ...cities.map((c) => c.city)],
    wars: [],
    provinces: [],
    causes: [why],
    effects: [],
    notable: true,
  });
  for (const c of cities) {
    foundRealm(ctx, year, [c.province], c.city, c.people, [{ kind: "event", event }], {
      form: GOVERNMENT.cityState,
    });
  }
  settleForm(ctx, r, year, [{ kind: "event", event }]);
}
