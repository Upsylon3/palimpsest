import type { Prng } from "../rng/prng";
import { actorOf } from "./characters";
import { relationsOf, warSideOf } from "./diplomacy";
import { LEAGUE_RULES } from "./leagues";
import { raidLand } from "./raids";
import { LEVY_SHARE } from "./realms";
import type { SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext } from "./simulate";
import { declarationOf } from "./trade";
import { alliesOf } from "./treaties";
import { GOVERNMENT, warSides, type Cause } from "./types";

/** When a realm at war hires soldiers in the hills, whom, and for how much. */
export const HIRE_RULES = {
  /** The leader of a side so many times weaker than the other, but not lost, looks for some... */
  weaker: [1.2, 3],
  /** ...in the first years of the war, with this chance in each... */
  years: 3,
  yearly: 0.3,
  /** ...among the realms of hill peoples at peace whose seat lies within so many km of its own. */
  reach: 1200,
  /** So much of their levy goes, but no more than so many, each of them worth two others... */
  share: 0.8,
  most: 12_000,
  worth: 2,
  /** ...if they make up for at least so much of what the side is short of. */
  gap: 0.3,
  /** What each costs: half before they march, half when the war is over. */
  pay: 50,
  /** Hired soldiers of so many are news. */
  notable: 3000,
} as const;

interface Hire {
  hirer: number;
  hired: number;
  side: 0 | 1;
  men: number;
  owed: number;
  event: number;
}

/** One run's soldiers in the wars on now, by its event log: per war. */
const hiresOf = new WeakMap<object, Map<number, Hire[]>>();

function hiresIn(ctx: SimContext): Map<number, Hire[]> {
  let all = hiresOf.get(ctx.log);
  if (all === undefined) hiresOf.set(ctx.log, (all = new Map()));
  return all;
}

/** What the soldiers hired by side `side` of war `war` add to its strength. */
export function hiredStrength(ctx: SimContext, war: number, side: 0 | 1): number {
  let total = 0;
  for (const h of hiresOf.get(ctx.log)?.get(war) ?? [])
    if (h.side === side && ctx.state.realmAlive[h.hired] === 1) total += h.men * HIRE_RULES.worth;
  return total;
}

/**
 * The soldiers system, every year after the wars. In the first 3 years of a war the leader of the
 * weaker side (the other 1.2 to 3 times as strong) hires, with chance 0.3 a year (0.8 for a league) and once a war, a
 * realm of hill people: one at peace and not bound to the enemy, its seat within 1 200 km, whose men
 * make up for 0.3 of the gap or more, the best for their number and the way; and only when it can
 * pay the first half of their price (`soldiers-hired`, causes the declaration and
 * `strength-advantage`; effect `hired`). 0.8 of that realm's levy, 12 000 at most, fights on its
 * side, each worth two (`hiredStrength`), until the war is over or their own land is at war.
 * Then they want the other half. A realm that cannot pay it is plundered: they raid one of its
 * provinces (`raidLand`, causes the hiring and `debt`). Draws come from `ctx.rng("soldiers")`.
 * Build one per run.
 */
export function createSoldiersSystem(index: SettlementIndex): HistorySystem {
  const R = HIRE_RULES;

  /** The squared distance between two cells. */
  const apart2 = (ctx: SimContext, a: number, b: number): number => {
    const { x, y } = ctx.world.geography.mesh;
    const dx = x[a]! - x[b]!;
    const dy = y[a]! - y[b]!;
    return dx * dx + dy * dy;
  };
  const seatOf = (ctx: SimContext, realm: number): number =>
    ctx.society.history.settlements[ctx.state.realmCapital[realm] ?? -1]?.cell ?? -1;

  /** Pays the soldiers of a war that is over, or lets them take what they are owed. */
  const settle = (ctx: SimContext, rng: Prng, year: number, h: Hire): void => {
    const { state, society, world } = ctx;
    if (state.realmAlive[h.hirer] !== 1) return;
    const paid = Math.min(h.owed, state.realmWealth[h.hirer]!);
    state.realmWealth[h.hirer]! -= paid;
    state.realmWealth[h.hired]! += paid;
    if (paid >= h.owed) return;
    // The land near their way home, the fuller the better.
    const { people } = society.history.realms[h.hired]!;
    const home = seatOf(ctx, h.hired);
    let province = -1;
    let best = 0;
    for (const { id, seat } of world.provinces.provinces) {
      const living = state.provincePeople[id]!;
      if (state.provinceOwner[id] !== h.hirer || living < 0 || living === people) continue;
      const km = home < 0 ? 0 : Math.sqrt(apart2(ctx, home, seat));
      const worth = state.provincePopulation[id]! / (200 + km);
      if (worth > best) {
        best = worth;
        province = id;
      }
    }
    if (province < 0) return;
    const causes: Cause[] = [
      { kind: "event", event: h.event },
      { kind: "condition", code: "debt", province: -1, realm: h.hirer, people, value: 0 },
    ];
    raidLand(ctx, index, rng, year, { raider: h.hired, people, province, ships: false, causes });
  };

  return {
    name: "soldiers",
    every: 1,
    step(ctx, year) {
      const { state, society } = ctx;
      const { realms, wars } = society.history;
      const book = hiresIn(ctx);
      const rng = ctx.rng("soldiers");
      const at = warSideOf(ctx);

      for (const [war, hires] of book) {
        const over = state.warActive[war] !== 1;
        const stay = hires.filter((h) => {
          // Their own land comes first.
          if (state.realmAlive[h.hired] !== 1 || at[h.hired]! >= 0) return false;
          if (over) settle(ctx, rng, year, h);
          return !over;
        });
        if (stay.length > 0) book.set(war, stay);
        else book.delete(war);
      }

      let hills: { realm: number; men: number }[] | undefined;
      for (const war of wars) {
        if (state.warActive[war.id] !== 1 || year - war.started >= R.years) continue;
        const { strength } = relationsOf(ctx, year);
        const sides = warSides(war);
        const force = (i: 0 | 1): number =>
          sides[i].reduce(
            (sum, r) => sum + (state.realmAlive[r] === 1 ? strength[r]! : 0),
            hiredStrength(ctx, war.id, i),
          );
        for (const i of [0, 1] as const) {
          const leader = sides[i][0]!;
          const others = sides[1 - i]!;
          if (state.realmAlive[leader] !== 1 || book.get(war.id)?.some((h) => h.side === i))
            continue;
          const [mine, theirs] = [force(i), force((1 - i) as 0 | 1)];
          const ratio = theirs / Math.max(1, mine);
          const league = state.realmGovernment[leader] === GOVERNMENT.league;
          if (ratio < R.weaker[0] || ratio > R.weaker[1]) continue;
          if (!rng.chance(league ? LEAGUE_RULES.hires : R.yearly)) continue;

          // Whom it could ask: found once a year.
          if (hills === undefined) {
            const people = new Float64Array(realms.length);
            state.provinceOwner.forEach((o, p) => {
              if (o >= 0) people[o]! += state.provincePopulation[p]!;
            });
            hills = realms
              .filter(
                (r) =>
                  state.realmAlive[r.id] === 1 &&
                  at[r.id]! < 0 &&
                  society.peoples[r.people]!.culture.subsistence === "hills",
              )
              .map((r) => ({
                realm: r.id,
                men: Math.round(Math.min(R.most, LEVY_SHARE * R.share * people[r.id]!)),
              }));
          }
          const serving = new Set([...book.values()].flat().map((h) => h.hired));
          const seat = seatOf(ctx, leader);
          const bound = (r: number): boolean => {
            const allies = alliesOf(ctx, r);
            return others.some(
              (o) =>
                state.realmOverlord[r] === o || state.realmOverlord[o] === r || allies.includes(o),
            );
          };
          let best: { realm: number; men: number } | undefined;
          let score = 0;
          for (const h of hills) {
            if (h.men * R.worth < R.gap * (theirs - mine)) continue;
            if (serving.has(h.realm) || bound(h.realm)) continue;
            if (state.realmWealth[leader]! < (R.pay * h.men) / 2) continue;
            const km = Math.sqrt(apart2(ctx, seat, seatOf(ctx, h.realm)));
            if (km > R.reach || h.men / (300 + km) <= score) continue;
            score = h.men / (300 + km);
            best = h;
          }
          if (best === undefined) continue;

          const { realm: hired, men } = best;
          const owed = (R.pay * men) / 2;
          state.realmWealth[leader]! -= owed;
          state.realmWealth[hired]! += owed;
          const { people } = realms[hired]!;
          const home = society.history.settlements[state.realmCapital[hired]!]!;
          const event = ctx.log.add({
            year,
            type: "soldiers-hired",
            province: home.province,
            cell: home.cell,
            realms: [leader, hired],
            peoples: [people],
            settlements: [],
            wars: [war.id],
            provinces: [],
            causes: [
              { kind: "event", event: declarationOf(ctx, war.id) },
              {
                kind: "condition",
                code: "strength-advantage",
                province: -1,
                realm: leader,
                people: realms[others[0]!]!.people,
                value: ratio,
              },
            ],
            effects: [{ kind: "hired", realm: hired, men }],
            notable: men >= R.notable,
            actor: actorOf(state, leader),
          });
          const hires = book.get(war.id) ?? [];
          hires.push({ hirer: leader, hired, side: i, men, owed, event });
          book.set(war.id, hires);
        }
      }
    },
  };
}
