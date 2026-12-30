/**
 * Ships that find lands nobody they know has seen. Only on a planet: on a flat map all lands know
 * each other (`circles.ts`).
 */
import { touchesSea } from "../land/land";
import { cultureNow } from "../peoples/culture";
import { MAX_SEA_LINK_KM } from "../provinces/provinces";
import { firstCircles, meet, peopledCircles } from "./circles";
import { nameContinents, nameOcean } from "./features";
import { INNOVATION, knows, openSeaKm, storyOfLearning, type InnovationId } from "./innovations";
import { coastFinder, LONGEST_CROSSING_KM, landfall, seaPorts, type Crossing } from "./ports";
import type { HistorySystem, SimContext } from "./simulate";
import { PATH } from "./trade-graph";
import type { Cause } from "./types";

export const VOYAGE_RULES = {
  /** The yearly chance that a realm finds a shore next to its harbours; none at the end of its reach. */
  yearly: 0.02,
  /**
   * How far ships go over the open sea without a compass, km. A people that lives by the sea goes
   * farther than others, and on a planet one that is wholly at home there (seafaring of 1) the farthest.
   */
  coast: { others: 500, fishers: 900, atHome: 2000 },
  /** So far, km, they follow the coast before they leave it, and again once they have found another. */
  along: 3000,
  /** How far they go with a carrack; with a compass or an astrolabe it is `openSeaKm`. */
  carrack: LONGEST_CROSSING_KM,
} as const;

/** On a tiny planet all ways are as much shorter as the straits that join its lands. */
const scaleOf = ({ settings }: SimContext["world"]): number =>
  settings.size === "tiny-planet" ? MAX_SEA_LINK_KM["tiny-planet"] / MAX_SEA_LINK_KM.planet : 1;

/** How far the ships of a realm go over the open sea without any invention, km. */
export function coastReach(ctx: SimContext, realm: number): number {
  const { society, world } = ctx;
  const { subsistence, seafaring } = cultureNow(ctx, society.history.realms[realm]!.people);
  const { others, fishers, atHome } = VOYAGE_RULES.coast;
  const least = subsistence === "fishing" ? fishers : others;
  if (world.geography.mesh.kind === "flat") return least;
  const share = Math.max(0, seafaring - PATH.seafaring) / (1 - PATH.seafaring);
  return Math.max(least, others + (atHome - others) * share) * scaleOf(world);
}

/**
 * How far the ships of a realm go over the open sea, km: 500, or 900 for a people that lives by the
 * sea, 1,500 with the compass and 3,000 with the astrolabe. On a planet up to 2,000 without any of
 * them, by how much its people is at home at sea, and 6,500 with the carrack.
 */
export function shipReach(ctx: SimContext, realm: number): number {
  const { state, world } = ctx;
  const far =
    world.geography.mesh.kind === "round" && knows(state, realm, "carrack")
      ? VOYAGE_RULES.carrack
      : openSeaKm(state.realmInnovations[realm] ?? 0);
  return Math.max(coastReach(ctx, realm), far * scaleOf(world));
}

/** The invention without which the ships of a realm could not go so far, if there is one. */
export function shipFor(ctx: SimContext, realm: number, km: number): InnovationId | undefined {
  if (km <= coastReach(ctx, realm)) return undefined;
  const far = km / scaleOf(ctx.world);
  if (far <= 1500) return "compass";
  return far <= 3000 && knows(ctx.state, realm, "astrolabe") ? "astrolabe" : "carrack";
}

/** The harbours of every realm now: its towns and cities on the sea, ascending. */
export function harboursNow({ state, society, world }: SimContext): Map<number, number[]> {
  const { port } = seaPorts(world);
  const out = new Map<number, number[]>();
  for (const s of society.history.settlements) {
    const owner = state.provinceOwner[s.province]!;
    if (owner < 0 || state.settlementAlive[s.id] !== 1 || state.settlementRole[s.id]! < 1) continue;
    if (port[s.province]! < 0 || !touchesSea(world.geography, s.cell)) continue;
    const list = out.get(owner);
    if (list === undefined) out.set(owner, [s.id]);
    else list.push(s.id);
  }
  return out;
}

/** A land beyond the sea, as the ships of a harbour may find it. */
interface LandBeyond {
  /** The first circle it is (`firstCircles`), and one of its provinces. */
  land: number;
  shore: number;
  /** The provinces along the harbour's coast from where they can cross, the least open sea first. */
  leave: Int32Array;
  /** That least open sea, km. */
  km: number;
}

/** A voyage from a harbour (a settlement): along the coast to `from`, over the sea to `to`, on to `met`. */
interface Voyage extends Crossing {
  harbour: number;
  from: number;
  /** The nearest province there where somebody lives. */
  met: number;
}

/** How long a shore without anybody near it is left alone, years. */
const ASK_AGAIN = 10;

/** Knows where the sea of a planet is narrowest, and how far from a shore the next people live. */
function createPilot(world: SimContext["world"]) {
  const alongCoast = coastFinder(world, VOYAGE_RULES.along * scaleOf(world));
  const landOf = firstCircles(world);
  /** Per first circle, its provinces on the sea. */
  const shores: number[][] = [];
  seaPorts(world).port.forEach((cell, p) => {
    const list = (shores[landOf[p]!] ??= []);
    if (cell >= 0) list.push(p);
  });
  const crossings = new Map<number, Crossing | undefined>();
  const lands = new Map<number, LandBeyond[]>();
  const lonelyTill = new Map<number, number>();

  /** The way over open water from the coast of a province to the nearest shore of another land. */
  const crossing = (from: number, land: number): Crossing | undefined => {
    const key = from * shores.length + land;
    if (!crossings.has(key))
      crossings.set(key, landfall(world, from, shores[land]!, LONGEST_CROSSING_KM));
    return crossings.get(key);
  };

  return {
    crossing,
    /** The lands beyond the sea from the harbour of a province, the one with the least open sea first. */
    landsBeyond(harbour: number): readonly LandBeyond[] {
      const known = lands.get(harbour);
      if (known !== undefined) return known;
      const out: LandBeyond[] = [];
      shores.forEach(([shore], land) => {
        if (shore === undefined || land === landOf[harbour]) return;
        const openKm = (p: number): number => crossing(p, land)?.km ?? Infinity;
        const leave = alongCoast(harbour)
          .filter((p) => openKm(p) < Infinity)
          .sort((a, b) => openKm(a) - openKm(b) || a - b);
        if (leave.length > 0) out.push({ land, shore, leave, km: openKm(leave[0]!) });
      });
      out.sort((a, b) => a.km - b.km || a.land - b.land);
      lands.set(harbour, out);
      return out;
    },
    /** The nearest province along the coast from `shore` where somebody lives; -1 for none near it. */
    dwellerNear({ provincePeople }: SimContext["state"], shore: number, year: number): number {
      if (year < (lonelyTill.get(shore) ?? 0)) return -1;
      const near = alongCoast(shore).find((p) => provincePeople[p]! >= 0) ?? -1;
      if (near < 0) lonelyTill.set(shore, year + ASK_AGAIN);
      return near;
    },
  };
}

/**
 * The voyages, every year before the year's trade. A living realm with a harbour whose people sails
 * (seafaring of 0.3 or more) or that knows the compass may find a land where people live that have
 * not met its own. Its ships follow the coast to where the open sea is narrowest, up to 3,000 km
 * away, cross it if they go so far (`shipReach`), and follow the other coast as far until they meet
 * somebody. A year brings that with a chance of 0.02, less the wider the sea is, 0 at the end of
 * their reach. From then on all who know the one know the other (`meet`), and the first ship over
 * an ocean names it. A `lands-met` event tells of it: realms the finder and whoever holds the
 * shore, peoples those who live there, settlements the harbour, provinces the harbour's and the
 * shore, causes the crossing (from the province where they left the coast) and the invention without
 * which it would have been too far. The first realm with the astrolabe to know of a continent names
 * that. Draws come from `ctx.rng("voyages")`. Build one per run.
 */
export function createVoyagesSystem(): HistorySystem {
  let pilot: ReturnType<typeof createPilot> | undefined;

  return {
    name: "voyages",
    every: 1,
    step(ctx, year) {
      const { state, society, world } = ctx;
      if (world.geography.mesh.kind === "flat") return;
      nameContinents(ctx, year);
      const { circleOf, metSince } = state;
      const known = (a: number, b: number): boolean => a === b || metSince[a]![b]! >= 0;
      const lived = peopledCircles(ctx);
      if (lived.every((a) => lived.every((b) => known(a, b)))) return;

      pilot ??= createPilot(world);
      const rng = ctx.rng("voyages");
      const { settlements, realms } = society.history;
      for (const [realm, harbours] of [...harboursNow(ctx)].sort((a, b) => a[0] - b[0])) {
        const sails = cultureNow(ctx, realms[realm]!.people).seafaring >= PATH.seafaring;
        if (!sails && !knows(state, realm, "compass")) continue;
        const reach = shipReach(ctx, realm);
        /** Per circle they do not know, the voyage there with the least open sea. */
        const best = new Map<number, Voyage>();
        for (const harbour of harbours) {
          const home = settlements[harbour]!.province;
          for (const { land, shore, leave, km: least } of pilot.landsBeyond(home)) {
            if (least > reach) break;
            const circle = circleOf[shore]!;
            if (!lived.includes(circle) || known(circleOf[home]!, circle)) continue;
            for (const from of leave) {
              const { to, km } = pilot.crossing(from, land)!;
              if (km > reach || km >= (best.get(circle)?.km ?? Infinity)) break;
              const met = pilot.dwellerNear(state, to, year);
              if (met < 0) continue;
              best.set(circle, { harbour, from, to, km, met });
              break;
            }
          }
        }
        for (const [circle, voyage] of [...best].sort((a, b) => a[0] - b[0])) {
          if (!rng.chance(VOYAGE_RULES.yearly * (1 - voyage.km / reach))) continue;
          if (!known(circleOf[settlements[voyage.harbour]!.province]!, circle))
            arrive(ctx, realm, voyage, year);
        }
      }
    },
  };
}

/** Ships of `realm` come ashore: two circles have met, and the record says how. */
function arrive(
  ctx: SimContext,
  realm: number,
  { harbour, from: left, to: found, km, met: to }: Voyage,
  year: number,
): void {
  const { state, society, world } = ctx;
  const { settlements, realms } = society.history;
  const from = settlements[harbour]!.province;
  const { people } = realms[realm]!;
  meet(ctx, from, to, year);
  nameOcean(ctx, left, found, year, people);
  const causes: Cause[] = [
    {
      kind: "condition",
      code: "sea-crossing",
      province: left,
      realm,
      people,
      value: Math.round(km),
    },
  ];
  const ship = shipFor(ctx, realm, km);
  const made = ship && storyOfLearning(ctx, INNOVATION[ship], realm);
  if (made) causes.unshift({ kind: "event", event: made.id });
  const holder = state.provinceOwner[to]!;
  ctx.log.add({
    year,
    type: "lands-met",
    province: to,
    cell: seaPorts(world).port[to]!,
    realms: holder >= 0 ? [realm, holder] : [realm],
    peoples: [state.provincePeople[to]!],
    settlements: [harbour],
    wars: [],
    provinces: [from, to],
    causes,
    effects: [],
    notable: true,
  });
}
