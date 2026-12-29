import { burnedHaven } from "./places";
import { voyagesOf } from "./raids";
import { changeGovernment, settleForm } from "./realms";
import type { HistorySystem, SimContext } from "./simulate";
import { seaPorts } from "./trade-graph";
import { GOVERNMENT, type Cause, type ConditionCode } from "./types";

/** When a realm lives from plunder alone, what its ships take, and when that is over. */
export const HAVEN_RULES = {
  /**
   * A realm with a harbour whose ships raided so many times in so many years, of so many provinces
   * at the most, lives from it from then on, with this yearly chance.
   */
  raids: 4,
  within: 40,
  provinces: 5,
  chance: 0.3,
  /** Raiders gather in one place: there is no other within so many km. */
  apart: 1200,
  /** One that was burned out does not become one again for so many years. */
  rest: 60,
  /** After so many years without a raid, or with more provinces than this, it is over. */
  quiet: 50,
  most: 8,
  /** A route by sea that calls so many km from its harbour is given up with this yearly chance. */
  waters: 300,
  takes: 0.03,
  /** Those whom it raided want a war with it so many times as much as with other raiders. */
  hunted: 5,
} as const;

/** One run's routes that merchants gave up this year for fear of a haven, by its event log. */
const feared = new WeakMap<object, Map<number, number>>();

/** The haven whose ships closed `route` this year, -1 for none. */
export const pirateOf = (ctx: SimContext, route: number): number =>
  feared.get(ctx.log)?.get(route) ?? -1;

/** Whether `realm` is a raiders' haven now. */
export const isHaven = (ctx: SimContext, realm: number): boolean =>
  ctx.state.realmGovernment[realm] === GOVERNMENT.haven;

/**
 * The raiders' havens, every year after the raids and before the trade. A realm of a seafaring
 * people with a harbour as its seat, 5 provinces at the most and 4 raids by ship in 40 years becomes
 * one after a raid, with a chance of 0.3 (`government-changed`, causes that raid and
 * `lives-by-plunder`), unless there is one within 1 200 km or it was burned out in the last 60 years. Its ships sail out 4 times as often and half as far again (`RAID_RULES.haven`), and a
 * route by sea that calls within 300 km of its harbour, at a port of others, is given up with a
 * chance of 0.03 a year (`pirateOf`, for the trade system). Those it raided are 5 times as ready to
 * go to war for it (`war.ts`), and whoever takes its harbour burns it (`haven-burned`, `places.ts`).
 * It is over when that has happened, after 50 years without a raid (cause `raids-over`), or when it
 * has grown to 9 provinces (`growth`). Draws come from `ctx.rng("havens")`. Build one per run.
 */
export function createHavensSystem(): HistorySystem {
  const R = HAVEN_RULES;
  /** Per realm, the year it last became a haven. */
  const since = new Map<number, number>();
  return {
    name: "havens",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      const { realms, routes, settlements } = society.history;
      const rng = ctx.rng("havens");
      const { port, km } = seaPorts(world);
      const taken = new Map<number, number>();
      feared.set(ctx.log, taken);
      let sizes: Int32Array | undefined;

      for (let r = 0; r < state.realmAlive.length; r++) {
        const last = voyagesOf(ctx, r).at(-1);
        if (state.realmAlive[r] !== 1 || last === undefined) continue;
        const { people } = realms[r]!;
        const seat = settlements[state.realmCapital[r]!];
        const harbour = seat !== undefined && port[seat.province]! >= 0;
        if (sizes === undefined) {
          sizes = new Int32Array(state.realmAlive.length);
          for (const o of state.provinceOwner) if (o >= 0) sizes[o]!++;
        }
        const about = (code: ConditionCode, value: number): Cause => ({
          kind: "condition",
          code,
          province: seat?.province ?? -1,
          realm: r,
          people,
          value,
        });

        if (!isHaven(ctx, r)) {
          const form = state.realmGovernment[r];
          const settled =
            form === GOVERNMENT.chiefdom ||
            form === GOVERNMENT.kingdom ||
            form === GOVERNMENT.cityState;
          if (!settled || !harbour || sizes[r]! > R.provinces || last.year !== year) continue;
          const raids = voyagesOf(ctx, r).filter((x) => year - x.year < R.within);
          if (raids.length < R.raids) continue;
          const burned = ctx.log.events.get(burnedHaven(ctx, r));
          if (burned !== undefined && year - burned.year < R.rest) continue;
          const beside = state.realmCapital.some(
            (s, o) =>
              isHaven(ctx, o) &&
              state.realmAlive[o] === 1 &&
              s >= 0 &&
              km(seat.province, settlements[s]!.province) <= R.apart,
          );
          if (beside || !rng.chance(R.chance)) continue;
          const { event } = raids.at(-1)!;
          changeGovernment(ctx, r, GOVERNMENT.haven, year, [
            { kind: "event", event },
            about("lives-by-plunder", raids.length),
          ]);
          since.set(r, year);
          continue;
        }

        const burned = burnedHaven(ctx, r);
        if (burned >= 0 && ctx.log.events.year(burned) >= since.get(r)!) {
          settleForm(ctx, r, year, [{ kind: "event", event: burned }]);
          continue;
        }
        if (!harbour || year - last.year >= R.quiet) {
          settleForm(ctx, r, year, [about("raids-over", year - last.year)]);
          continue;
        }
        if (sizes[r]! > R.most) {
          settleForm(ctx, r, year, [about("growth", sizes[r]!)]);
          continue;
        }

        // The merchants who sail past it.
        for (const route of routes) {
          if (state.routeActive[route.id] !== 1 || route.mode !== "sea") continue;
          const near = route.provinces.some(
            (p) =>
              port[p]! >= 0 && state.provinceOwner[p] !== r && km(seat.province, p) <= R.waters,
          );
          const own = route.provinces.some((p) => state.provinceOwner[p] === r);
          if (near && !own && !taken.has(route.id) && rng.chance(R.takes)) taken.set(route.id, r);
        }
      }
    },
  };
}
