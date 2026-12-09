import { coinName } from "../language/names";
import { peopleTuples } from "../peoples/peoples";
import type { HistorySystem, SimContext } from "./simulate";
import type { Cause, GovernmentForm, Realm } from "./types";

/** A settled, unowned province founds a realm only from this many people (and a town as its largest settlement). */
export const REALM_MIN_POPULATION = 40_000;
/** Yearly chance, before the turbulence factor `1 + turbulence`, that such a province founds a realm. Calibrated: docs/CALIBRATION.md. */
export const REALM_FOUNDING_CHANCE = 0.01;
/** Yearly chance that an unowned settled neighbour of the same people joins a realm. */
export const JOIN_CHANCE = 0.03;
/** The levy: the share of the population of its provinces a realm can raise. */
export const LEVY_SHARE = 0.02;
/** Yearly chance that a province at full unrest revolts. */
export const REVOLT_CHANCE = 0.1;

/** The government forms by name (the numbers of `GovernmentForm`). */
export const GOVERNMENT = { chiefdom: 0, kingdom: 1, empire: 2, cityState: 3 } as const;

/** The thresholds of the government forms. */
export const GOVERNMENT_RULES = {
  kingdomProvinces: 4,
  kingdomPopulation: 300_000,
  empireProvinces: 25,
  empirePeoples: 2,
  /** An empire below this many provinces is a kingdom again. */
  empireFloor: 15,
  cityStateProvinces: 2,
  cityStateMercantile: 0.6,
};

/**
 * Unrest: the yearly rises and fall of a province's unrest, and the level at which it can revolt.
 * The turbulence rise was tuned from 0.01 to 0.011 (docs/CALIBRATION.md).
 */
export const UNREST = {
  /** The province's people is not the realm's. */
  foreign: 0.02,
  /** The province is more than `farSteps` province steps from the capital. */
  far: 0.01,
  farSteps: 8,
  /** Times the world's turbulence. */
  turbulence: 0.011,
  fall: 0.005,
  revolt: 1,
};

const ROLE_CITY = 2;

/**
 * Working state of a system that reads where settlements stand and what settled each province,
 * built per run by the system's factory (never module-level) and kept in step by `refreshWork`.
 */
export interface RealmWork {
  settlementsScanned: number;
  /** Per province, the ids of the settlements ever founded there, ascending. */
  byProvince: number[][];
  eventsScanned: number;
  /** Per province, the event that settled it (`people-founded`, `province-settled`), -1 for none. */
  foundedBy: Int32Array;
}

export function createRealmWork(): RealmWork {
  return { settlementsScanned: 0, byProvince: [], eventsScanned: 0, foundedBy: new Int32Array(0) };
}

function refreshWork(ctx: SimContext, work: RealmWork): void {
  const n = ctx.world.provinces.provinces.length;
  if (work.byProvince.length !== n) {
    work.byProvince = Array.from({ length: n }, () => []);
    work.foundedBy = new Int32Array(n).fill(-1);
    work.settlementsScanned = 0;
    work.eventsScanned = 0;
  }
  const settlements = ctx.society.history.settlements;
  for (; work.settlementsScanned < settlements.length; work.settlementsScanned++) {
    const s = settlements[work.settlementsScanned]!;
    work.byProvince[s.province]!.push(s.id);
  }
  const events = ctx.log.events;
  for (; work.eventsScanned < events.length; work.eventsScanned++) {
    const e = events[work.eventsScanned]!;
    if ((e.type === "people-founded" || e.type === "province-settled") && e.province >= 0) {
      if (work.foundedBy[e.province]! < 0) work.foundedBy[e.province] = e.id;
    }
  }
}

/** The living settlement of `provinces` with the most people (ties: the lower id), -1 for none. */
function largestLiving(ctx: SimContext, work: RealmWork, provinces: readonly number[]): number {
  const { state } = ctx;
  let best = -1;
  for (const p of provinces) {
    for (const id of work.byProvince[p]!) {
      if (state.settlementAlive[id] !== 1) continue;
      if (
        best < 0 ||
        state.settlementPopulation[id]! > state.settlementPopulation[best]! ||
        (state.settlementPopulation[id] === state.settlementPopulation[best] && id < best)
      )
        best = id;
    }
  }
  return best;
}

/** True when a sea cell borders `cell`. */
function coastalCell(ctx: SimContext, cell: number): boolean {
  const g = ctx.world.geography;
  const mesh = g.mesh;
  for (let i = mesh.neighborStart[cell]!; i < mesh.neighborStart[cell + 1]!; i++) {
    const nb = mesh.neighborList[i]!;
    if (g.isLand[nb] !== 1 && g.elevation[nb]! < 0) return true;
  }
  return false;
}

/** The provinces `realm` owns, ascending. */
export function ownedProvinces(ctx: SimContext, realm: number): number[] {
  const owner = ctx.state.provinceOwner;
  const out: number[] = [];
  for (let p = 0; p < owner.length; p++) if (owner[p] === realm) out.push(p);
  return out;
}

/**
 * A realm's strength in a war: its levy, `LEVY_SHARE` (2 %) of the people living in the provinces
 * it owns. Reads the run's state (ownership and populations).
 */
export function strengthOf(realm: number | Pick<Realm, "id">, ctx: SimContext): number {
  const id = typeof realm === "number" ? realm : realm.id;
  const { provinceOwner, provincePopulation } = ctx.state;
  let people = 0;
  for (let p = 0; p < provinceOwner.length; p++) {
    if (provinceOwner[p] === id) people += provincePopulation[p]!;
  }
  return LEVY_SHARE * people;
}

/** What a government form depends on. */
export interface GovernmentFacts {
  provinces: number;
  population: number;
  /** Distinct peoples living in the realm's provinces. */
  peoples: number;
  /** The city-state conditions hold: few provinces, a coastal city as capital, a mercantile ruling people. */
  cityState: boolean;
}

/**
 * The form a realm of `current` form takes given `facts`. A city-state is a realm with at most 2
 * provinces whose capital is a coastal city and whose ruling people is at least 0.6 mercantile;
 * it ends when that stops holding, becoming a kingdom if it meets the kingdom rule, else a
 * chiefdom. A chiefdom becomes a kingdom at 4 provinces or 300 000 people, a kingdom an empire
 * at 25 provinces holding 2 peoples, an empire a kingdom below 15 provinces. A kingdom never
 * falls back to a chiefdom. One step a year at most (a chiefdom that qualifies for both
 * becomes a kingdom, then an empire the next year).
 */
export function governmentFor(current: GovernmentForm, facts: GovernmentFacts): GovernmentForm {
  const r = GOVERNMENT_RULES;
  if (facts.cityState) return GOVERNMENT.cityState;
  const kingdom = facts.provinces >= r.kingdomProvinces || facts.population >= r.kingdomPopulation;
  switch (current) {
    case GOVERNMENT.cityState:
    case GOVERNMENT.chiefdom:
      return kingdom ? GOVERNMENT.kingdom : GOVERNMENT.chiefdom;
    case GOVERNMENT.kingdom:
      return facts.provinces >= r.empireProvinces && facts.peoples >= r.empirePeoples
        ? GOVERNMENT.empire
        : GOVERNMENT.kingdom;
    default:
      return facts.provinces < r.empireFloor ? GOVERNMENT.kingdom : GOVERNMENT.empire;
  }
}

/** The city-state conditions for a realm of `people` with `provinces` provinces and `capital`. */
function cityStateHolds(
  ctx: SimContext,
  capital: number,
  provinces: number,
  people: number,
): boolean {
  if (provinces > GOVERNMENT_RULES.cityStateProvinces || capital < 0) return false;
  if (ctx.state.settlementRole[capital] !== ROLE_CITY) return false;
  const culture = ctx.society.peoples[people]!.culture;
  if (culture.mercantile < GOVERNMENT_RULES.cityStateMercantile) return false;
  return coastalCell(ctx, ctx.society.history.settlements[capital]!.cell);
}

/** The latest event of `types` that concerns `realm`, within the current and the previous year; -1 for none. */
function recentEvent(ctx: SimContext, realm: number, year: number, types: string[]): number {
  const events = ctx.log.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.year < year - 1) break;
    if (types.includes(e.type) && e.realms.includes(realm)) return e.id;
  }
  return -1;
}

/**
 * Founds a realm over `provinces` (all of one people, `people`) with `capital` as its seat: one
 * notable `realm-founded` event with the given causes and the effects `realm-alive`, `owner`
 * (each province), `capital` and `government` (a city-state when its conditions hold, else a
 * chiefdom). The name is coined in the people's language from the capital's concepts, then the
 * people's, from the "realms" stream, and so differs from every other name in the world. The
 * provinces' unrest is reset. Returns the new realm's id.
 */
export function foundRealm(
  ctx: SimContext,
  year: number,
  provinces: readonly number[],
  capital: number,
  people: number,
  causes: Cause[],
): number {
  const { state, society, book } = ctx;
  const rng = ctx.rng("realms");
  const seat = society.history.settlements[capital]!;
  const ruling = society.peoples[people]!;
  const tuples = [
    society.names[seat.nameId]?.concepts ?? [],
    society.names[ruling.nameId]?.concepts ?? [],
  ].filter((t) => t.length > 0);
  const name = coinName(
    book,
    society.languages[ruling.languageId]!,
    "realm",
    tuples.length > 0 ? tuples : peopleTuples(rng),
    year,
    people,
    rng,
  );

  const id = society.history.realms.length;
  const eventId = ctx.log.events.length;
  const form = cityStateHolds(ctx, capital, provinces.length, people)
    ? GOVERNMENT.cityState
    : GOVERNMENT.chiefdom;
  society.history.realms.push({
    id,
    nameId: name.id,
    founded: year,
    ended: -1,
    people,
    foundingEvent: eventId,
  });
  state.realmAlive.push(1);
  state.realmCapital.push(capital);
  state.realmGovernment.push(form);
  for (const p of provinces) {
    state.provinceOwner[p] = id;
    state.provinceUnrest[p] = 0;
  }

  ctx.log.add({
    year,
    type: "realm-founded",
    province: seat.province,
    cell: seat.cell,
    realms: [id],
    peoples: [people],
    settlements: [capital],
    wars: [],
    provinces: provinces.slice(),
    causes,
    effects: [
      { kind: "realm-alive", realm: id, alive: true },
      ...provinces.map((province) => ({ kind: "owner" as const, province, realm: id })),
      { kind: "capital", realm: id, settlement: capital },
      { kind: "government", realm: id, form },
    ],
    notable: true,
  });
  return id;
}

/**
 * Ends `realm`, which owns no province any more: one notable `realm-fell` event caused by
 * `causeEvent` (what took its last province), else by `decline`.
 */
export function endRealm(ctx: SimContext, realm: number, year: number, causeEvent: number): void {
  const { state, society } = ctx;
  const r = society.history.realms[realm]!;
  r.ended = year;
  state.realmAlive[realm] = 0;
  const cap = society.history.settlements[state.realmCapital[realm]!];
  const cause: Cause =
    causeEvent >= 0
      ? { kind: "event", event: causeEvent }
      : { kind: "condition", code: "decline", province: -1, realm, people: r.people, value: 0 };
  ctx.log.add({
    year,
    type: "realm-fell",
    province: cap?.province ?? -1,
    cell: cap?.cell ?? -1,
    realms: [realm],
    peoples: [r.people],
    settlements: cap === undefined ? [] : [cap.id],
    wars: [],
    provinces: [],
    causes: [cause],
    effects: [{ kind: "realm-alive", realm, alive: false }],
    notable: true,
  });
}

/**
 * Gives `realm` a capital if its own is gone, dead or outside its provinces: the largest living
 * settlement in the provinces it owns, in one `capital-moved` event (causes `lost-capital` and
 * `causeEvent`, the conquest or revolt that took the old one, when there is one). When the realm
 * has no living settlement the capital stays as it was, which is only ever transient: callers
 * avoid taking a realm's last settled province, and the realms system tries again each year.
 */
export function repairCapital(
  ctx: SimContext,
  work: RealmWork,
  realm: number,
  owned: readonly number[],
  year: number,
  causeEvent: number,
): void {
  const { state, society } = ctx;
  const settlements = society.history.settlements;
  const old = state.realmCapital[realm]!;
  if (
    old >= 0 &&
    state.settlementAlive[old] === 1 &&
    state.provinceOwner[settlements[old]!.province] === realm
  )
    return;
  const best = largestLiving(ctx, work, owned);
  if (best < 0) return;
  const seat = settlements[best]!;
  const people = society.history.realms[realm]!.people;
  const causes: Cause[] = [
    {
      kind: "condition",
      code: "lost-capital",
      province: old >= 0 ? settlements[old]!.province : -1,
      realm,
      people,
      value: old,
    },
  ];
  if (causeEvent >= 0) causes.push({ kind: "event", event: causeEvent });
  state.realmCapital[realm] = best;
  ctx.log.add({
    year,
    type: "capital-moved",
    province: seat.province,
    cell: seat.cell,
    realms: [realm],
    peoples: [people],
    settlements: [best],
    wars: [],
    provinces: [seat.province],
    causes,
    effects: [{ kind: "capital", realm, settlement: best }],
    notable: false,
  });
}

/**
 * Re-evaluates the form of `realm` (which owns `owned`): a `government-changed` event with the
 * cause `growth` or `decline`, or `causeEvent` (the conquest or revolt) when there is one.
 */
export function reviewGovernment(
  ctx: SimContext,
  realm: number,
  owned: readonly number[],
  year: number,
  causeEvent: number,
): void {
  const { state, society } = ctx;
  const r = society.history.realms[realm]!;
  const peoples = new Set<number>();
  let population = 0;
  for (const p of owned) {
    population += state.provincePopulation[p]!;
    const people = state.provincePeople[p]!;
    if (people >= 0) peoples.add(people);
  }
  const capital = state.realmCapital[realm]!;
  const before = state.realmGovernment[realm] as GovernmentForm;
  const after = governmentFor(before, {
    provinces: owned.length,
    population,
    peoples: peoples.size,
    cityState: cityStateHolds(ctx, capital, owned.length, r.people),
  });
  if (after === before) return;

  const grew =
    (before === GOVERNMENT.chiefdom && after !== GOVERNMENT.chiefdom) ||
    (before === GOVERNMENT.kingdom && after === GOVERNMENT.empire);
  const seat = society.history.settlements[capital];
  const cause: Cause =
    causeEvent >= 0
      ? { kind: "event", event: causeEvent }
      : {
          kind: "condition",
          code: grew ? "growth" : "decline",
          province: seat?.province ?? -1,
          realm,
          people: r.people,
          value: owned.length,
        };
  state.realmGovernment[realm] = after;
  ctx.log.add({
    year,
    type: "government-changed",
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms: [realm],
    peoples: [r.people],
    settlements: seat === undefined ? [] : [seat.id],
    wars: [],
    provinces: [],
    causes: [cause],
    effects: [{ kind: "government", realm, form: after }],
    notable: true,
  });
}

/**
 * The realms system, every year. In province order, a settled unowned province with at least
 * 40 000 people whose largest settlement is a town or bigger founds a chiefdom (or a city-state)
 * with a chance of 0.01 x (1 + turbulence) (`realm-founded`, causes `growth` and the event that
 * settled the province). Then, realm by realm, each unowned settled land neighbour of one of its
 * provinces that has the same people as that province joins with a chance of 0.03
 * (`province-joined`, cause `kinship`). A realm whose capital is gone gets the largest living
 * settlement it owns, and every realm's government form is re-evaluated (see `governmentFor`).
 * Draws come from `ctx.rng("realms")`. Build one per run: it keeps working state.
 */
export function createRealmsSystem(): HistorySystem {
  const work = createRealmWork();
  return {
    name: "realms",
    every: 1,
    step(ctx, year) {
      refreshWork(ctx, work);
      const rng = ctx.rng("realms");
      const { state, society, world } = ctx;
      const pm = world.provinces;
      const count = state.provinceOwner.length;

      const owned: number[][] = society.history.realms.map(() => []);
      for (let p = 0; p < count; p++) {
        const owner = state.provinceOwner[p]!;
        if (owner >= 0) owned[owner]!.push(p);
      }

      // Founding.
      const chance = REALM_FOUNDING_CHANCE * (1 + world.settings.turbulence);
      for (let p = 0; p < count; p++) {
        if (state.provinceOwner[p]! >= 0 || state.provincePeople[p]! < 0) continue;
        if (state.provinceSettled[p]! < 0 || state.provincePopulation[p]! < REALM_MIN_POPULATION)
          continue;
        const capital = largestLiving(ctx, work, [p]);
        if (capital < 0 || state.settlementRole[capital]! < 1) continue;
        if (!rng.chance(chance)) continue;
        const causes: Cause[] = [
          {
            kind: "condition",
            code: "growth",
            province: p,
            realm: -1,
            people: state.provincePeople[p]!,
            value: state.provincePopulation[p]!,
          },
        ];
        const founding = work.foundedBy[p]!;
        if (founding >= 0) causes.push({ kind: "event", event: founding });
        const id = foundRealm(ctx, year, [p], capital, state.provincePeople[p]!, causes);
        owned[id] = [p];
      }

      // Joining.
      for (let realm = 0; realm < owned.length; realm++) {
        if (state.realmAlive[realm] !== 1) continue;
        const mine = owned[realm]!;
        const candidates = new Set<number>();
        for (const p of mine) {
          const people = state.provincePeople[p]!;
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const q = pm.adjacency[i]!;
            if (state.provinceOwner[q]! >= 0 || state.provinceSettled[q]! < 0) continue;
            if (state.provincePeople[q] === people) candidates.add(q);
          }
        }
        for (const q of [...candidates].sort((a, b) => a - b)) {
          if (state.provinceOwner[q]! >= 0 || !rng.chance(JOIN_CHANCE)) continue;
          state.provinceOwner[q] = realm;
          state.provinceUnrest[q] = 0;
          mine.push(q);
          const seat = pm.provinces[q]!.seat;
          ctx.log.add({
            year,
            type: "province-joined",
            province: q,
            cell: seat,
            realms: [realm],
            peoples: [state.provincePeople[q]!],
            settlements: [],
            wars: [],
            provinces: [q],
            causes: [
              {
                kind: "condition",
                code: "kinship",
                province: q,
                realm,
                people: state.provincePeople[q]!,
                value: mine.length,
              },
            ],
            effects: [{ kind: "owner", province: q, realm }],
            notable: false,
          });
        }
      }

      // Capitals and government forms.
      for (let realm = 0; realm < owned.length; realm++) {
        if (state.realmAlive[realm] !== 1) continue;
        const mine = owned[realm]!.sort((a, b) => a - b);
        repairCapital(ctx, work, realm, mine, year, recentEvent(ctx, realm, year, ["revolt"]));
        reviewGovernment(ctx, realm, mine, year, -1);
      }
    },
  };
}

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
 * The unrest system, every year. In each owned province unrest rises by 0.02 where the people
 * living there is not the realm's, by 0.01 more than 8 province steps (land borders and sea links)
 * from the capital, and by 0.01 x turbulence, and falls by 0.005, never below 0. A province at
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
        if (state.provincePeople[p] !== society.history.realms[realm]!.people) u += UNREST.foreign;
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
        if (people !== ruling.people) {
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
