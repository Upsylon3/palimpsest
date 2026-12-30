import { cultureNow } from "../peoples/culture";
import { MIN_COLONISTS, effectiveCapacity, settleProvince } from "./demography";
import { firstCircles, haveMet, joinCircle, peopledCircles } from "./circles";
import { nameOcean } from "./features";
import { INNOVATION, openSeaKm } from "./innovations";
import { setOwner } from "./owned";
import { seaPorts } from "./ports";
import type { SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext } from "./simulate";
import { GOVERNMENT, type Cause } from "./types";
import { harboursNow, shipFor, shipReach } from "./voyages";

/** Who sends ships to found a colony, how far, and with how many people. */
export const COLONY_RULES = {
  /** Without a compass, only the realm of a people that sails at least this well. */
  seafaring: 0.5,
  /** The yearly chance that a realm with a harbour looks for new land over the sea... */
  yearly: 0.004,
  /** ...times this for a people that lives by the sea, for a city-state, and with the compass. */
  fishers: 3,
  city: 2,
  compass: 2,
  /** The land it goes for feeds at least so many. */
  capacity: 3000,
  /** Nearer land is preferred: what it feeds counts per (this + the km to it). */
  near: 200,
  /** The share of the harbour's province that goes, and the most people. */
  share: 0.04,
  most: 4000,
  /** After so many years under its realm it counts as a part of it, not as a colony. */
  lasts: 300,
} as const;

/** One run's colonies, by its event log: the event that began the first on each landmass, by realm. */
const coloniesOf = new WeakMap<object, Map<number, number>>();

function coloniesIn(ctx: SimContext): Map<number, number> {
  let all = coloniesOf.get(ctx.log);
  if (all === undefined) coloniesOf.set(ctx.log, (all = new Map()));
  return all;
}

const keyOf = (realm: number, landmass: number): number => realm * 100_000 + landmass;

/** The landmass a province lies on. */
const landOf = (ctx: SimContext, province: number): number =>
  ctx.world.geography.landmassOf[ctx.world.provinces.provinces[province]!.seat]!;

/** The province of the seat of `realm`, -1 for none. */
const homeOf = (ctx: SimContext, realm: number): number =>
  ctx.society.history.settlements[ctx.state.realmCapital[realm] ?? -1]?.province ?? -1;

/**
 * The event that began the colony of `realm` on the land of `province`, -1 when it holds that land
 * in another way, rules from there, or has held it for more than 300 years.
 */
export function colonyOn(ctx: SimContext, realm: number, province: number, year: number): number {
  const all = coloniesIn(ctx);
  if (all.size === 0) return -1;
  const land = landOf(ctx, province);
  const founded = all.get(keyOf(realm, land)) ?? -1;
  if (founded < 0 || year - ctx.log.events.year(founded) > COLONY_RULES.lasts) return -1;
  const home = homeOf(ctx, realm);
  return home >= 0 && landOf(ctx, home) === land ? -1 : founded;
}

/** The provinces of `realm` on the landmass of `province`, ascending. */
export const landHeld = (ctx: SimContext, realm: number, province: number): number[] => {
  const land = landOf(ctx, province);
  const out: number[] = [];
  ctx.state.provinceOwner.forEach((owner, p) => {
    if (owner === realm && landOf(ctx, p) === land) out.push(p);
  });
  return out;
};

/** The km of sea from the seat's province of `realm` to `province`, port to port, 0 when either has none. */
export function kmOverSea(ctx: SimContext, realm: number, province: number): number {
  const { port, km } = seaPorts(ctx.world);
  const home = homeOf(ctx, realm);
  return home < 0 || port[home]! < 0 || port[province]! < 0 ? 0 : km(home, province);
}

/**
 * The colonies system, every year. A living realm that owns a harbour, a town or city on the sea,
 * and whose people sails (seafaring of 0.5 or more) or knows the compass, looks for new land with a
 * chance of 0.004 a year: 3 times that for a people that lives by the sea, twice for a city-state,
 * twice with the compass. Its ships leave a harbour, a larger one likelier, for an empty province
 * on another landmass within reach over open water (`shipReach`): 500 km, 900 for a people that lives
 * by the sea, and what the compass and the astrolabe allow; on a planet up to 2,000 for one that is
 * at home at sea, and 6,500 with the carrack. There it has to be a land where nobody lives yet, or
 * one they have known for 40 years. They take the land that feeds the most for its distance. Settlers go (`province-settled`), their town is named after the one they left,
 * and the land is the realm's from the start: a notable `colony-founded` (causes the settling, and
 * the invention without which it would be too far (`shipFor`); settlements the new town and the
 * harbour). What breaks a colony away from its realm is in `unrest.ts`. Draws come from
 * `ctx.rng("colonies")`. Build one per run.
 */
export function createColoniesSystem(index: SettlementIndex): HistorySystem {
  const R = COLONY_RULES;
  /** Per realm and invention, the event that brought it, and the events seen so far. */
  const learned = new Map<number, number>();
  let scanned = 0;

  return {
    name: "colonies",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      const { settlements, realms } = society.history;
      const { events } = ctx.log;
      for (; scanned < events.length; scanned++) {
        const e = events.get(scanned)!;
        if (e.type !== "innovation-appeared" && e.type !== "innovation-adopted") continue;
        for (const f of e.effects)
          if (f.kind === "innovation") learned.set(f.realm * 100 + f.innovation, e.id);
      }

      const rng = ctx.rng("colonies");
      const { port, km, clear } = seaPorts(world);
      let harbours: Map<number, number[]> | undefined;

      for (const { id: realm, people } of realms) {
        if (state.realmAlive[realm] !== 1) continue;
        const open = openSeaKm(state.realmInnovations[realm]!);
        if (open === 0 && cultureNow(ctx, people).seafaring < R.seafaring) continue;
        const fishers = society.peoples[people]!.culture.subsistence === "fishing";
        const chance =
          R.yearly *
          (fishers ? R.fishers : 1) *
          (state.realmGovernment[realm] === GOVERNMENT.cityState ? R.city : 1) *
          (open > 0 ? R.compass : 1);
        if (!rng.chance(chance)) continue;

        // The harbours of the realms, found once a year when one looks for them.
        harbours ??= harboursNow(ctx);
        const from = (harbours.get(realm) ?? []).filter(
          (s) => state.provincePeople[settlements[s]!.province] === people,
        );
        if (from.length === 0) continue;
        let at = rng.next() * from.reduce((sum, s) => sum + state.settlementPopulation[s]!, 0);
        const mother = from.find((s) => (at -= state.settlementPopulation[s]!) < 0) ?? from.at(-1)!;
        const source = settlements[mother]!.province;
        const reach = shipReach(ctx, realm);

        // The best land first, until one can be sailed to.
        const homes = new Set([landOf(ctx, source), landOf(ctx, homeOf(ctx, realm))]);
        const lived = new Set(peopledCircles(ctx));
        const found: { to: number; far: number; score: number }[] = [];
        for (let p = 0; p < port.length; p++) {
          if (port[p]! < 0 || state.provinceSettled[p]! >= 0 || homes.has(landOf(ctx, p))) continue;
          const far = km(source, p);
          if (far > reach) continue;
          // Where people live already they have to know the ships that come.
          if (lived.has(state.circleOf[p]!) && !haveMet(ctx, source, p, "settlers", year)) continue;
          const capacity = effectiveCapacity(p, people, ctx);
          if (capacity >= R.capacity) found.push({ to: p, far, score: capacity / (R.near + far) });
        }
        found.sort((a, b) => b.score - a.score || a.to - b.to);
        const goal = found.find(({ to }) => clear(source, to));
        if (goal === undefined) continue;

        const { to, far } = goal;
        const count = Math.min(
          R.most,
          Math.max(MIN_COLONISTS, R.share * state.provincePopulation[source]!),
          effectiveCapacity(to, people, ctx) / 2,
        );
        // "New Marrow", unless its mother is a new town of that kind herself.
        const after = society.names[state.settlementName[mother]!]!.concepts;
        const named = after.includes("new") ? [] : ["new", after.at(-1)!];
        const { event, settlement } = settleProvince(
          ctx,
          index,
          rng,
          { from: source, to, count, seaKm: far, named },
          year,
        );
        if (!lived.has(state.circleOf[to]!)) joinCircle(ctx, to, source);
        const first = firstCircles(world);
        if (first[to] !== first[source]) nameOcean(ctx, source, to, year, people);
        // No room for a town there: the settlers are on their own.
        if (settlement < 0) continue;
        setOwner(state, to, realm);
        state.provinceUnrest[to] = 0;

        const causes: Cause[] = [{ kind: "event", event }];
        const ship = shipFor(ctx, realm, far);
        const known = ship && learned.get(realm * 100 + INNOVATION[ship]);
        if (known !== undefined) causes.push({ kind: "event", event: known });
        const founded = ctx.log.add({
          year,
          type: "colony-founded",
          province: to,
          cell: settlements[settlement]!.cell,
          realms: [realm],
          peoples: [people],
          settlements: [settlement, mother],
          wars: [],
          provinces: [to, source],
          causes,
          effects: [{ kind: "owner", province: to, realm }],
          notable: true,
        });
        // The first of its provinces on that land is the colony; later ones only add to it.
        if (landHeld(ctx, realm, to).length === 1)
          coloniesIn(ctx).set(keyOf(realm, landOf(ctx, to)), founded);
      }
    },
  };
}
