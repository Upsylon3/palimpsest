import { Biome } from "../biomes/biomes";
import { kmToNearest } from "../geometry/nearest";
import { kmApart } from "../geometry/place";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { isForest, Resource } from "../land/land";
import { LIFE } from "../peoples/ways";
import type { Prng } from "../rng/prng";
import { voyagesOf } from "./raids";
import { livingSettlements, settlementsNear, type SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { worksIn } from "./standing";
import {
  GOVERNMENT,
  type ConditionCode,
  type Effect,
  type EventType,
  type HistoryEvent,
} from "./types";

/**
 * What strikes a settlement. Shares are of its houses; a cost is the people gone for each house
 * destroyed (they die or leave: 0.85 is 85 people of every 100 whose houses burned).
 */
export const PLACE_RULES = {
  /** The chance that an army that won a battle in enemy land besieges the largest place there, by its role. */
  siege: [0, 0.45, 0.6],
  /** The chance that a besieged place holds out: open, behind a palisade, a stone wall, bastions. */
  holds: { open: 0.25, palisade: 0.35, stone: 0.5, bastion: 0.65 },
  /** The longest siege, months. */
  siegeMonths: 14,
  /** No army besieges a place again within this many years. */
  siegeRest: 3,
  /** The chance that a place is sacked after a siege it lost, and that one no army besieged is raided. */
  sackAfterFall: 0.6,
  raid: 0.12,
  sack: { least: 0.15, most: 0.85, cost: 0.85 },
  /** The same for a raiders' haven that fell, which is always burned. */
  haven: { least: 0.5, most: 0.9, cost: 0.6 },
  /** Great fires a year, by role: the more crowded, the likelier. Only those that take a quarter of a place are told. */
  fire: { yearly: [1 / 4000, 1 / 900, 1 / 800], least: 0.25, most: 0.7, cost: 0.25 },
  /** Among forests houses are built of timber; in deserts and savannas of earth. */
  timber: 1.3,
  earth: 0.6,
  /** Floods a year for a place on a river, on a floodplain and on a coast, and how far one reaches, km. Again from a quarter on. */
  flood: {
    river: 1 / 3400,
    plain: 1 / 1700,
    coast: 1 / 4200,
    reach: 120,
    others: 0.5,
    /** What is left of the chance where a dike stands against the sea. */
    dike: 0.25,
    least: 0.25,
    most: 0.55,
    cost: 0.35,
  },
  /**
   * Earthquakes a year for each place near the edge of a plate, and how far one reaches, km. Near is
   * within `border` cells on a flat map, and `belt` km on a planet with its far larger plates.
   */
  quake: {
    yearly: 1 / 45_000,
    border: 3,
    belt: 150,
    reach: 140,
    least: 0.08,
    most: 0.8,
    cost: 0.45,
  },
  /** The least people a place has for a disaster to be told. */
  people: 40,
} as const;

/** The most places an event names. */
const NAMED_PLACES = 3;

/** One run's raiders' havens that were taken and burned, by its event log: per realm, the event. */
const havensBurned = new WeakMap<object, Map<number, number>>();

/** The event in which the harbour of the haven `realm` was burned, -1 for none. */
export const burnedHaven = (ctx: SimContext, realm: number): number =>
  havensBurned.get(ctx.log)?.get(realm) ?? -1;

/** Told of a battle that an army won in land its enemy held (the event's first realm won it). */
export type AfterBattle = (ctx: SimContext, year: number, battle: number) => void;

/** The kinds of events that strike single places. */
export const PLACE_EVENTS: ReadonlySet<EventType> = new Set([
  "siege",
  "settlement-sacked",
  "fire",
  "flood",
  "earthquake",
  "raid",
  "eruption",
]);

/** Every place an event of `PLACE_EVENTS` struck: its `settlements` name the worst three only. */
export const placesStruck = (e: HistoryEvent): number[] =>
  e.effects.flatMap((f) => (f.kind === "damage" || f.kind === "siege" ? [f.settlement] : []));

/** The river through each cell, -1 for none; at a confluence the one that goes on. */
function riversOf(ctx: SimContext): Int32Array {
  const { rivers } = ctx.world.geography.hydrology;
  const out = new Int32Array(ctx.world.geography.mesh.cellCount).fill(-1);
  for (const river of rivers) {
    const end = river.endsIn === "river" ? river.cells.length - 1 : river.cells.length;
    for (let i = 0; i < end; i++) out[river.cells[i]!] = river.id;
  }
  return out;
}

/** 1 for the cells near the edge of a plate (`PLACE_RULES.quake`). */
function restlessCells(ctx: SimContext): Uint8Array {
  const { mesh, plateOf } = ctx.world.geography;
  const onEdge = (c: number): boolean => {
    for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
      if (plateOf[mesh.neighborList[i]!] !== plateOf[c]) return true;
    }
    return false;
  };
  if (mesh.kind === "round") {
    const km = kmToNearest(mesh, onEdge, { limit: PLACE_RULES.quake.belt });
    return Uint8Array.from(km, (far) => (far <= PLACE_RULES.quake.belt ? 1 : 0));
  }
  const out = new Uint8Array(mesh.cellCount);
  let edge: number[] = [];
  const spread = (cell: number, next: number[]): void => {
    if (out[cell] === 1) return;
    out[cell] = 1;
    next.push(cell);
  };
  for (let c = 0; c < mesh.cellCount; c++) if (onEdge(c)) spread(c, edge);
  for (let step = 1; step < PLACE_RULES.quake.border; step++) {
    const next: number[] = [];
    for (const c of edge) {
      for (let i = mesh.neighborStart[c]!; i < mesh.neighborStart[c + 1]!; i++) {
        spread(mesh.neighborList[i]!, next);
      }
    }
    edge = next;
  }
  return out;
}

/** The sea beside `cell`, -1 for none. */
export function seaBeside(ctx: SimContext, cell: number): number {
  const { mesh, waterBodyOf, waterBodies } = ctx.world.geography;
  for (let i = mesh.neighborStart[cell]!; i < mesh.neighborStart[cell + 1]!; i++) {
    const body = waterBodyOf[mesh.neighborList[i]!]!;
    if (body >= 0 && waterBodies[body]!.kind !== "lake") return body;
  }
  return -1;
}

const isSeat = (state: SimState, settlement: number): boolean =>
  state.realmCapital.some((s, realm) => s === settlement && state.realmAlive[realm] === 1);

/** A city or the seat of a living realm. */
export const isGreat = (state: SimState, settlement: number): boolean =>
  state.settlementRole[settlement] === 2 || isSeat(state, settlement);

const standing = (state: SimState, id: number): boolean =>
  state.settlementAlive[id] === 1 && state.settlementPopulation[id]! >= PLACE_RULES.people;

/**
 * Destroys `share` of the houses of settlement `id` and tells the people it cost, `cost` for each
 * house: the effect for the event that did it, which the caller then notes in `index.struck`.
 * Nothing (undefined) for a place that does not stand or has hardly anyone in it.
 */
export function strikePlace(
  ctx: SimContext,
  index: SettlementIndex,
  id: number,
  share: number,
  cost: number,
): Extract<Effect, { kind: "damage" }> | undefined {
  if (!standing(ctx.state, id)) return undefined;
  const before = Math.round(ctx.state.settlementPopulation[id]!);
  const after = Math.round(before * (1 - share * cost));
  ctx.state.settlementPopulation[id] = after;
  index.vigour[id] = (index.vigour[id]! * after) / before;
  return { kind: "damage", settlement: id, share: Math.round(share * 100) / 100, before, after };
}

/**
 * The places system, every year, before the landmarks: what befalls single settlements. An army
 * that wins a battle in enemy land may besiege the largest place there, and sack it once it falls:
 * the war system calls `afterBattle`, so that these come before any peace of that year, and nothing
 * here changes how the war goes. Fires, floods and earthquakes come of themselves, by how crowded a
 * place is and where it lies. Each event says what share of the houses it destroyed and how many
 * people it cost (effect `damage`); the place's vigour falls with them and is half way back after
 * some forty years (`settlements.ts`).
 */
export function createPlacesSystem(
  index: SettlementIndex,
): HistorySystem & { afterBattle: AfterBattle } {
  const R = PLACE_RULES;
  let lands: { river: Int32Array; restless: Uint8Array } | undefined;
  /**
   * By settlement: the sea beside it, how likely it is to burn and to be flooded by a river and by
   * the sea, whether its ground shakes, and its last siege. Plain lists, since every year asks them.
   */
  const sea: number[] = [];
  const burns: number[] = [];
  const byRiver: number[] = [];
  const bySea: number[] = [];
  const shakes: boolean[] = [];
  const besieged: number[] = [];

  /** Strikes a place that is known to stand. */
  const strike = (ctx: SimContext, id: number, share: number, cost: number): Effect =>
    strikePlace(ctx, index, id, share, cost)!;

  /**
   * Logs an event of these places, the worst struck first, and notes it as the last to strike them.
   * It names three of them at most, since its sentence names all it refers to; the effects have the
   * others. Only a notable one names the realm that holds the worst struck (a siege and a sack name
   * the two at war), so that fires in small places never crowd a realm's page.
   */
  const tell = (
    ctx: SimContext,
    year: number,
    type: EventType,
    places: readonly number[],
    effects: Effect[],
    more: {
      realms?: number[];
      wars?: number[];
      cause: number | { code: ConditionCode; value: number };
      notable: boolean;
      /** The raiders' haven that the place was, -1 for none. */
      nest?: number;
    },
  ): number => {
    const { settlements } = ctx.society.history;
    const { state } = ctx;
    const first = settlements[places[0]!]!;
    const provinces = [...new Set(places.map((s) => settlements[s]!.province))];
    const owner = state.provinceOwner[first.province]!;
    const realms = more.realms ?? (more.notable && owner >= 0 ? [owner] : []);
    const { cause, nest = -1 } = more;
    const event = ctx.log.add({
      year,
      type,
      province: first.province,
      cell: first.cell,
      realms,
      peoples: [],
      settlements: places.slice(0, NAMED_PLACES),
      wars: more.wars ?? [],
      provinces,
      causes: [
        typeof cause === "number"
          ? { kind: "event", event: cause }
          : {
              kind: "condition",
              code: cause.code,
              province: first.province,
              realm: -1,
              people: -1,
              value: cause.value,
            },
        ...(nest < 0
          ? []
          : [
              {
                kind: "condition" as const,
                code: "raiders-nest" as const,
                province: first.province,
                realm: nest,
                people: ctx.society.history.realms[nest]!.people,
                value: voyagesOf(ctx, nest).length,
              },
            ]),
      ],
      effects,
      notable: more.notable,
    });
    for (const e of effects) if (e.kind === "damage") index.struck[e.settlement] = event;
    return event;
  };

  const afterBattle: AfterBattle = (ctx, year, battle) => {
    const { state } = ctx;
    const rng = ctx.rng("places");
    const { province, realms, wars } = ctx.log.events.get(battle)!;
    let town = -1;
    for (const id of livingSettlements(ctx, index, province)) {
      if (!standing(state, id)) continue;
      if (town < 0 || state.settlementPopulation[id]! > state.settlementPopulation[town]!)
        town = id;
    }
    if (town < 0 || year - (besieged[town] ?? -R.siegeRest) < R.siegeRest) return;
    let cause = battle;
    // Nobody spares the harbour of those who lived by robbing them.
    const owner = state.provinceOwner[province] ?? -1;
    const haven =
      state.realmGovernment[owner] === GOVERNMENT.haven && state.realmCapital[owner] === town;
    if (haven || rng.chance(R.siege[state.settlementRole[town]!]!)) {
      const held = rng.chance(R.holds[index.walls[town]!.kind ?? "open"]);
      const months = rng.int(1, R.siegeMonths);
      besieged[town] = year;
      const effects: Effect[] = [{ kind: "siege", settlement: town, held, months }];
      const notable = isSeat(state, town) || (isGreat(state, town) && !held);
      cause = tell(ctx, year, "siege", [town], effects, { realms, wars, cause, notable });
      if (held || !(haven || rng.chance(R.sackAfterFall))) return;
    } else if (!rng.chance(R.raid)) return;
    const { least, most, cost } = haven ? R.haven : R.sack;
    const share = rng.range(least, most);
    const notable = isGreat(state, town) || (state.settlementRole[town] === 1 && share >= 0.6);
    const effects = [strike(ctx, town, share, cost)];
    const event = tell(ctx, year, "settlement-sacked", [town], effects, {
      realms,
      wars,
      cause,
      notable,
      nest: haven ? owner : -1,
    });
    if (!haven) return;
    let burned = havensBurned.get(ctx.log);
    if (burned === undefined) havensBurned.set(ctx.log, (burned = new Map()));
    burned.set(owner, event);
  };

  /** How likely a place is to burn or to be flooded, by where it lies. */
  const lookAt = (
    ctx: SimContext,
    id: number,
    { river, restless }: { river: Int32Array; restless: Uint8Array },
  ): void => {
    const { cell, people } = ctx.society.history.settlements[id]!;
    const { hydrology, biome } = ctx.world.geography;
    const b = biome[cell]!;
    sea[id] = seaBeside(ctx, cell);
    const { burns: built } = LIFE[ctx.society.peoples[people]!.culture.subsistence];
    burns[id] =
      built * (isForest(b) ? R.timber : b === Biome.Desert || b === Biome.Savanna ? R.earth : 1);
    const onRiver = river[cell]! >= 0 && hydrology.discharge[cell]! >= RIVER_MIN_DISCHARGE;
    const plain = (ctx.world.land.resources[cell]! & Resource.Floodplain) !== 0;
    byRiver[id] = onRiver ? (plain ? R.flood.plain : R.flood.river) : 0;
    bySea[id] = sea[id]! >= 0 ? R.flood.coast : 0;
    shakes[id] = restless[cell] === 1;
  };

  /** The other living places within `reach` km of `id` for which `there` holds, ascending by id. */
  const around = (
    ctx: SimContext,
    id: number,
    reach: number,
    there: (other: number) => boolean,
  ): { id: number; near: number }[] => {
    const { mesh } = ctx.world.geography;
    const { settlements } = ctx.society.history;
    const at = settlements[id]!.cell;
    const out: { id: number; near: number }[] = [];
    for (const other of settlementsNear(ctx, index, at)) {
      if (other === id || !standing(ctx.state, other) || !there(other)) continue;
      const km = kmApart(mesh, settlements[other]!.cell, at);
      if (km < reach) out.push({ id: other, near: 1 - km / reach });
    }
    return out;
  };

  const fire = (ctx: SimContext, rng: Prng, year: number, id: number): void => {
    const { state } = ctx;
    const u = rng.next();
    const share = R.fire.least + (R.fire.most - R.fire.least) * u * u;
    const cell = ctx.society.history.settlements[id]!.cell;
    const why = rng.next();
    const cause =
      why < 0.4 && burns[id]! > 1
        ? { code: "timber-houses" as const, value: 0 }
        : why > 0.75 && ctx.world.geography.precipitation[cell]! < 900
          ? { code: "dry-season" as const, value: 0 }
          : {
              code: "crowded-streets" as const,
              value: Math.round(state.settlementPopulation[id]!),
            };
    const notable = isGreat(state, id) && share >= 0.5;
    tell(ctx, year, "fire", [id], [strike(ctx, id, share, R.fire.cost)], { cause, notable });
  };

  /** Strikes several places at once, the worst struck first. */
  const strikeAll = (
    ctx: SimContext,
    struck: { id: number; share: number }[],
    cost: number,
  ): { places: number[]; effects: Effect[] } => {
    const worst = [...struck].sort((a, b) => b.share - a.share || a.id - b.id);
    const effects = worst.map((p) => strike(ctx, p.id, p.share, cost));
    return { places: worst.map((p) => p.id), effects };
  };

  /** How likely the sea is to come into a place, less so behind a dike. */
  const coastOf = (ctx: SimContext, id: number): number =>
    bySea[id] === 0 ? 0 : bySea[id]! * (worksIn(ctx.state, "dike", id) ? R.flood.dike : 1);

  const flood = (ctx: SimContext, rng: Prng, year: number, id: number, river: Int32Array): void => {
    const { state } = ctx;
    const { settlements } = ctx.society.history;
    const ofRiver = rng.next() * (byRiver[id]! + coastOf(ctx, id)) < byRiver[id]!;
    const water = ofRiver ? river[settlements[id]!.cell]! : sea[id]!;
    const share = (): number => rng.range(R.flood.least, R.flood.most);
    const struck = [{ id, share: share() }];
    const same = (s: number): boolean =>
      ofRiver ? river[settlements[s]!.cell]! === water : sea[s] === water;
    for (const other of around(ctx, id, R.flood.reach, same)) {
      const dike = !ofRiver && worksIn(state, "dike", other.id) ? R.flood.dike : 1;
      if (rng.chance(R.flood.others * dike)) struck.push({ id: other.id, share: share() });
    }
    const notable = struck.some((p) => isGreat(state, p.id) && p.share >= 0.45);
    const { places, effects } = strikeAll(ctx, struck, R.flood.cost);
    const cause = { code: ofRiver ? ("high-water" as const) : ("storm" as const), value: water };
    tell(ctx, year, "flood", places, effects, { cause, notable });
  };

  const earthquake = (ctx: SimContext, rng: Prng, year: number, id: number): void => {
    const { state } = ctx;
    const force = rng.range(0.25, R.quake.most);
    const struck = [{ id, share: force }];
    for (const other of around(ctx, id, R.quake.reach, () => true)) {
      const share = force * other.near * rng.range(0.6, 1);
      if (share >= R.quake.least) struck.push({ id: other.id, share });
    }
    const notable = struck.some((p) => state.settlementRole[p.id]! > 0);
    const { places, effects } = strikeAll(ctx, struck, R.quake.cost);
    const cause = { code: "restless-ground" as const, value: 0 };
    tell(ctx, year, "earthquake", places, effects, { cause, notable });
  };

  return {
    name: "places",
    every: 1,
    afterBattle,
    step(ctx, year) {
      const rng = ctx.rng("places");
      const { state } = ctx;
      lands ??= { river: riversOf(ctx), restless: restlessCells(ctx) };
      const { river } = lands;
      const shaky: number[] = [];
      const { settlements } = ctx.society.history;
      for (let id = 0; id < settlements.length; id++) {
        if (!standing(state, id)) continue;
        if (burns[id] === undefined) lookAt(ctx, id, lands);
        if (shakes[id]!) shaky.push(id);
        const u = rng.next();
        const fires = R.fire.yearly[state.settlementRole[id]!]! * burns[id]!;
        if (u < fires) fire(ctx, rng, year, id);
        else if (u < fires + byRiver[id]! + coastOf(ctx, id)) flood(ctx, rng, year, id, river);
      }
      if (shaky.length > 0 && rng.chance(R.quake.yearly * shaky.length)) {
        earthquake(ctx, rng, year, rng.pick(shaky));
      }
    },
  };
}
