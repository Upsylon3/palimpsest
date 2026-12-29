import { LIFE } from "../peoples/ways";
import { fallFrees } from "./captivity";
import { wealthFactor } from "./economy";
import { cultureNow } from "../peoples/culture";
import { horseLand, inheritedInnovations, innovationEffects } from "./innovations";
import { coinName } from "../language/names";
import { peopleTuples } from "../peoples/peoples";
import type { HistorySystem, SimContext } from "./simulate";
import {
  actorOf,
  chooseHead,
  crownFounder,
  endReign,
  headFoundsHouse,
  houseOfFounder,
} from "./characters";
import { lawFor } from "./dynasties";
import { provincesOf, setCapital, setOwner, setRealmAlive } from "./owned";
import { fallTreaties, freeVassal, vassalsOf } from "./treaties";
import {
  GOVERNMENT,
  SUCCESSION_LAWS,
  headChosen,
  type Cause,
  type EventType,
  type GovernmentForm,
  type Realm,
  type Subject,
} from "./types";

export { GOVERNMENT } from "./types";

/** Yearly chance, before the turbulence factor `1 + turbulence`, that such a province founds a realm. Calibrated: docs/CALIBRATION.md. */
export const REALM_FOUNDING_CHANCE = 0.01;
/** Yearly chance that an unowned settled neighbour of the same people joins a realm. Calibrated: docs/CALIBRATION.md. */
export const JOIN_CHANCE = 0.03;
/** ...and with these yearly chances a horde: a neighbour of its own people, and other herders. */
export const HORDE_JOIN_CHANCE = { kin: 0.25, herders: 0.08 } as const;
/** The levy: the share of the population of its provinces a realm can raise, where they farm (`LIFE`). */
export const LEVY_SHARE = 0.02;
/** ...and how many more of its riders a horde takes along. */
export const HORDE_LEVY = 1.5;

/** The thresholds of the government forms. */
export const GOVERNMENT_RULES = {
  kingdomProvinces: 4,
  kingdomPopulation: 300_000,
  empireProvinces: 25,
  empirePeoples: 2,
  /** An empire below this many provinces is a kingdom again. */
  empireFloor: 15,
  /** Or a kingdom with this many vassals and this many provinces, its vassals' included. */
  empireVassals: 3,
  empireWithVassals: 30,
  cityStateProvinces: 2,
  /** A city-state stays one at the second of these, away from the coast too. */
  cityStateMercantile: [0.6, 0.5],
};

const ROLE_CITY = 2;

/**
 * Working state shared by the systems that read where settlements stand and what settled each
 * province (realms, unrest, war): one per run, kept with the run's event log (`realmWork`), and
 * brought up to date by `refreshWork` before each use.
 */
export interface RealmWork {
  settlementsScanned: number;
  /** Per province, the ids of the settlements ever founded there, ascending. */
  byProvince: number[][];
  eventsScanned: number;
  /** Per province, the event that settled it (`people-founded`, `province-settled`), -1 for none. */
  foundedBy: Int32Array;
}

function createRealmWork(): RealmWork {
  return { settlementsScanned: 0, byProvince: [], eventsScanned: 0, foundedBy: new Int32Array(0) };
}

/** One run's work, by its event log: a run's systems scan the settlements and events once. */
const shared = new WeakMap<object, RealmWork>();

/** The run's shared `RealmWork`, brought up to date. */
export function realmWork(ctx: SimContext): RealmWork {
  let work = shared.get(ctx.log);
  if (work === undefined) {
    work = createRealmWork();
    shared.set(ctx.log, work);
  }
  refreshWork(ctx, work);
  return work;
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

/** Whether herders live in province `p`. */
export function herdersLive(ctx: SimContext, p: number): boolean {
  const people = ctx.state.provincePeople[p]!;
  return people >= 0 && ctx.society.peoples[people]!.culture.subsistence === "herding";
}

/** The living settlement of `provinces` with the most people (ties: the lower id), -1 for none. */
export function largestLiving(
  ctx: SimContext,
  work: RealmWork,
  provinces: readonly number[],
): number {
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
 * How many of the people of province `p` its owner can raise: `LEVY_SHARE` (2 %) of them, times
 * what their way of life makes of it (twice as many where they ride), and `HORDE_LEVY` times that
 * of the riders of a horde.
 */
export function levyOf(ctx: SimContext, p: number): number {
  const { state } = ctx;
  const people = state.provincePeople[p]!;
  let ride = people < 0 ? 1 : LIFE[ctx.society.peoples[people]!.culture.subsistence].levy;
  if (ride > 1 && state.realmGovernment[state.provinceOwner[p]!] === GOVERNMENT.horde)
    ride *= HORDE_LEVY;
  return LEVY_SHARE * ride * state.provincePopulation[p]!;
}

/**
 * A realm's strength in a war: the levies of the provinces it owns (`levyOf`), times what its
 * wealth adds (`wealthFactor`, up to x1.3). Reads the run's state (ownership, populations and
 * wealth).
 */
export function strengthOf(realm: number | Pick<Realm, "id">, ctx: SimContext): number {
  const id = typeof realm === "number" ? realm : realm.id;
  const { provincePopulation } = ctx.state;
  let people = 0;
  let levy = 0;
  for (const p of provincesOf(ctx.state, id)) {
    people += provincePopulation[p]!;
    levy += levyOf(ctx, p);
  }
  return levy * wealthFactor(ctx.state.realmWealth[id] ?? 0, people);
}

/** What a government form depends on. */
export interface GovernmentFacts {
  provinces: number;
  population: number;
  /** Distinct peoples living in the realm's provinces. */
  peoples: number;
  /** The city-state conditions hold: few provinces, a coastal city as capital, a mercantile ruling people. */
  cityState: boolean;
  /** Its ruling people herds and its seat is no city: however wide, it is not a kingdom yet. */
  roams: boolean;
  /** Its vassals, and the provinces it and they hold together. */
  vassals: number;
  withVassals: number;
}

/**
 * The form a realm of `current` form takes given `facts`. A city-state is a realm with at most 2
 * provinces whose capital is a coastal city and whose ruling people is at least 0.6 mercantile;
 * it ends when its capital is no city any more, it grows beyond that or its people falls below 0.5, becoming a kingdom if it meets the kingdom rule, else a
 * chiefdom. A chiefdom becomes a kingdom at 4 provinces or 300 000 people, a kingdom an empire
 * at 25 provinces holding 2 peoples or with 3 vassals and 30 provinces with theirs, an empire a
 * kingdom below 15 provinces unless it still has those vassals. A kingdom never
 * falls back to a chiefdom. One step a year at most (a chiefdom that qualifies for both
 * becomes a kingdom, then an empire the next year). A chiefdom of herders waits for a city; what
 * becomes a horde, and of a horde, the hordes system decides (`hordes.ts`), as the leagues, the
 * temples and the havens systems do for theirs.
 */
export function governmentFor(current: GovernmentForm, facts: GovernmentFacts): GovernmentForm {
  const r = GOVERNMENT_RULES;
  if (current === GOVERNMENT.horde || current === GOVERNMENT.haven || headChosen(current))
    return current;
  if (facts.cityState) return GOVERNMENT.cityState;
  const kingdom = facts.provinces >= r.kingdomProvinces || facts.population >= r.kingdomPopulation;
  const overlordship = facts.vassals >= r.empireVassals && facts.withVassals >= r.empireWithVassals;
  switch (current) {
    case GOVERNMENT.cityState:
    case GOVERNMENT.chiefdom:
      return kingdom && !facts.roams ? GOVERNMENT.kingdom : GOVERNMENT.chiefdom;
    case GOVERNMENT.kingdom:
      return (facts.provinces >= r.empireProvinces && facts.peoples >= r.empirePeoples) ||
        overlordship
        ? GOVERNMENT.empire
        : GOVERNMENT.kingdom;
    default:
      return facts.provinces < r.empireFloor && !overlordship
        ? GOVERNMENT.kingdom
        : GOVERNMENT.empire;
  }
}

/**
 * Whether a change of form is growth (else decline): chiefdom to anything else, kingdom to empire,
 * city-state to kingdom or empire and horde, league, temple state or haven to kingdom are growth; empire to
 * kingdom, city-state or horde to chiefdom and kingdom or empire to city-state are decline.
 */
export function governmentGrew(before: GovernmentForm, after: GovernmentForm): boolean {
  switch (before) {
    case GOVERNMENT.chiefdom:
      return true;
    case GOVERNMENT.kingdom:
      return after === GOVERNMENT.empire;
    case GOVERNMENT.cityState:
      return after !== GOVERNMENT.chiefdom;
    case GOVERNMENT.horde:
    case GOVERNMENT.league:
    case GOVERNMENT.temple:
    case GOVERNMENT.haven:
      return after === GOVERNMENT.kingdom;
    default:
      return false;
  }
}

/**
 * The city-state conditions for a realm of `people` with `provinces` provinces and `capital`; for
 * one that is `free` already (a city-state, or what is left of a league) they are milder.
 */
export function cityStateHolds(
  ctx: SimContext,
  capital: number,
  provinces: number,
  people: number,
  free = false,
): boolean {
  if (provinces > GOVERNMENT_RULES.cityStateProvinces || capital < 0) return false;
  if (ctx.state.settlementRole[capital] !== ROLE_CITY) return false;
  const culture = cultureNow(ctx, people);
  if (culture.mercantile < GOVERNMENT_RULES.cityStateMercantile[free ? 1 : 0]!) return false;
  return free || coastalCell(ctx, ctx.society.history.settlements[capital]!.cell);
}

/**
 * Founds a realm over `provinces` (all of one people, `people`) with `capital` as its seat: one
 * notable `realm-founded` event with the given causes and the effects `realm-alive`, `owner`
 * (each province), `capital` and `government` (a city-state when its conditions hold, else a
 * chiefdom), `law`, `realm-religion`, an `innovation` for each innovation the owner of its capital's
 * province knew (`inheritedInnovations`), and `ruler` for its founding ruler (`crownFounder`, who is the event's
 * subject). With `opts`, a share of a partible realm: a `realm-partitioned` event that also
 * names the realm it came `from`, ruled by the younger son `ruler`; or a league or a temple state,
 * of the given `form` and under a chosen head, whose event also names other `settlements`, `realms`
 * and `subjects`. The name is coined in the people's language from the capital's concepts, then the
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
  opts: {
    type?: Extract<
      EventType,
      "realm-founded" | "realm-partitioned" | "league-formed" | "temple-founded"
    >;
    ruler?: number;
    from?: number;
    form?: GovernmentForm;
    settlements?: readonly number[];
    realms?: readonly number[];
    subjects?: readonly Subject[];
  } = {},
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
  const form =
    opts.form ??
    (cityStateHolds(ctx, capital, provinces.length, people)
      ? GOVERNMENT.cityState
      : GOVERNMENT.chiefdom);
  const law = lawFor(cultureNow(ctx, people), form, 0);
  society.history.realms.push({
    id,
    nameId: name.id,
    founded: year,
    ended: -1,
    people,
    foundingEvent: eventId,
    law,
  });
  setRealmAlive(state, id, true);
  setCapital(state, id, capital);
  state.realmGovernment.push(form);
  state.realmRuler.push(-1);
  state.realmRegent.push(-1);
  state.realmLaw.push(SUCCESSION_LAWS.indexOf(law));
  state.realmWealth.push(0);
  state.realmOverlord.push(-1);
  // A realm keeps the faith of its capital's province, and knows what its owner knew.
  const faith = state.provinceReligion[seat.province]!;
  state.realmReligion.push(faith);
  const learned = inheritedInnovations(ctx, seat.province);
  state.realmInnovations.push(learned);
  for (const p of provinces) {
    setOwner(state, p, id);
    state.provinceUnrest[p] = 0;
  }
  const founder = crownFounder(ctx, id, year, opts.ruler ?? -1);

  ctx.log.add({
    year,
    type: opts.type ?? "realm-founded",
    province: seat.province,
    cell: seat.cell,
    realms: [id, ...(opts.from === undefined ? [] : [opts.from]), ...(opts.realms ?? [])],
    peoples: [people],
    settlements: [capital, ...(opts.settlements ?? [])],
    wars: [],
    provinces: provinces.slice(),
    causes,
    effects: [
      { kind: "realm-alive", realm: id, alive: true },
      ...provinces.map((province) => ({ kind: "owner" as const, province, realm: id })),
      { kind: "capital", realm: id, settlement: capital },
      { kind: "government", realm: id, form },
      { kind: "law", realm: id, law },
      { kind: "realm-religion", realm: id, religion: faith },
      ...founder.effects,
      ...innovationEffects(id, learned),
    ],
    notable: true,
    subjects: [...founder.subjects, ...(opts.subjects ?? [])],
  });
  houseOfFounder(ctx, id, year);
  return id;
}

/**
 * Ends `realm`, which owns no province any more: one notable `realm-fell` event caused by
 * `causeEvent` (what took its last province), else by `decline`. Its reign ends with it, and its
 * ruler and regent are cleared (`endReign`); so do its treaties and its own overlord
 * (`fallTreaties`), and each of its vassals is freed after it, in a `vassal-freed` event caused
 * by the fall.
 */
export function endRealm(ctx: SimContext, realm: number, year: number, causeEvent: number): void {
  const { state, society } = ctx;
  const r = society.history.realms[realm]!;
  r.ended = year;
  setRealmAlive(state, realm, false);
  const cap = society.history.settlements[state.realmCapital[realm]!];
  const cause: Cause =
    causeEvent >= 0
      ? { kind: "event", event: causeEvent }
      : { kind: "condition", code: "decline", province: -1, realm, people: r.people, value: 0 };
  const ended = fallTreaties(ctx, realm, year);
  const fell = ctx.log.add({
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
    effects: [
      { kind: "realm-alive", realm, alive: false },
      ...endReign(ctx, realm, year),
      ...ended.effects,
    ],
    notable: true,
  });
  for (const v of ended.vassals) freeVassal(ctx, v, year, [{ kind: "event", event: fell }]);
  fallFrees(ctx, realm, year, fell);
}

/** The latest event that ended settlement `capital` or took its province from `realm`, -1 for none. */
function endedCapitalEvent(ctx: SimContext, realm: number, capital: number): number {
  const province = ctx.society.history.settlements[capital]!.province;
  const events = ctx.log.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type === "settlement-abandoned" && e.settlements.includes(capital)) return e.id;
    if (
      e.type === "province-conquered" &&
      e.provinces.includes(province) &&
      e.realms.includes(realm)
    )
      return e.id;
  }
  return -1;
}

/**
 * Gives `realm` a capital if its own is gone, dead or outside its provinces: the largest living
 * settlement in the provinces it owns, in one `capital-moved` event with the cause `lost-capital`
 * and the event that removed the old capital.
 *
 * Contract: whoever removes a capital (a revolt now, a conquest in the war system) calls this
 * right away and passes that event as `causeEvent`. With `causeEvent` -1 (the realms system's
 * yearly check, for a capital lost some other way) the event is looked up: the latest
 * `settlement-abandoned` of the old capital or `province-conquered` of its province that concerns
 * the realm; if there is none the only cause is the `lost-capital` condition, never a guess.
 * When the realm has no living settlement the capital stays as it was, which is only ever
 * transient: callers avoid taking a realm's last settled province, and the realms system tries
 * again each year.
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
  if (causeEvent < 0 && old >= 0) causeEvent = endedCapitalEvent(ctx, realm, old);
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
  moveCapital(ctx, realm, best, year, causes);
}

/** Moves the capital of `realm` to `settlement`: one `capital-moved` event. */
export function moveCapital(
  ctx: SimContext,
  realm: number,
  settlement: number,
  year: number,
  causes: Cause[],
): void {
  const { state, society } = ctx;
  const seat = society.history.settlements[settlement]!;
  setCapital(state, realm, settlement);
  ctx.log.add({
    year,
    type: "capital-moved",
    province: seat.province,
    cell: seat.cell,
    realms: [realm],
    peoples: [society.history.realms[realm]!.people],
    settlements: [settlement],
    wars: [],
    provinces: [seat.province],
    causes,
    effects: [{ kind: "capital", realm, settlement }],
    notable: false,
    actor: actorOf(state, realm),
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
  const before = state.realmGovernment[realm] as GovernmentForm;
  const after = governmentFor(before, factsOf(ctx, realm, owned));
  if (after === before) return;

  const grew = governmentGrew(before, after);
  const seat = society.history.settlements[state.realmCapital[realm]!];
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
  changeGovernment(ctx, realm, after, year, [cause]);
}

/**
 * Gives a league or a temple state that is over the form that its land and its people ask for, as if
 * it were a chiefdom now. Returns the event.
 */
export function settleForm(ctx: SimContext, realm: number, year: number, causes: Cause[]): number {
  const facts = factsOf(ctx, realm, ownedProvinces(ctx, realm));
  return changeGovernment(ctx, realm, governmentFor(GOVERNMENT.chiefdom, facts), year, causes);
}

/** What the government form of `realm`, which owns the provinces `owned`, depends on. */
function factsOf(ctx: SimContext, realm: number, owned: readonly number[]): GovernmentFacts {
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
  const form = state.realmGovernment[realm];
  const free = form === GOVERNMENT.cityState || form === GOVERNMENT.league;
  const vassals = vassalsOf(state, realm);
  let withVassals = owned.length;
  if (vassals.length >= GOVERNMENT_RULES.empireVassals) {
    const set = new Set(vassals);
    for (const o of state.provinceOwner) if (set.has(o)) withVassals++;
  }
  return {
    provinces: owned.length,
    population,
    peoples: peoples.size,
    cityState: cityStateHolds(ctx, capital, owned.length, r.people, free),
    roams:
      society.peoples[r.people]!.culture.subsistence === "herding" &&
      state.settlementRole[capital] !== ROLE_CITY,
    vassals: vassals.length,
    withVassals,
  };
}

/**
 * Gives `realm` the government `form`: one notable `government-changed` event at its capital, and
 * the law of succession that goes with it. The head of a league or a temple state founds a house
 * when its rule becomes a ruler's; where it becomes theirs, the priests choose a head. Returns the
 * event.
 */
export function changeGovernment(
  ctx: SimContext,
  realm: number,
  form: GovernmentForm,
  year: number,
  causes: Cause[],
): number {
  const { state, society } = ctx;
  const seat = society.history.settlements[state.realmCapital[realm]!];
  const chosen = headChosen(state.realmGovernment[realm]);
  state.realmGovernment[realm] = form;
  const event = ctx.log.add({
    year,
    type: "government-changed",
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms: [realm],
    peoples: [society.history.realms[realm]!.people],
    settlements: seat === undefined ? [] : [seat.id],
    wars: [],
    provinces: [],
    causes,
    effects: [{ kind: "government", realm, form }],
    notable: true,
    actor: actorOf(state, realm),
  });
  reviewLaw(ctx, realm, year, event);
  if (chosen && !headChosen(form)) headFoundsHouse(ctx, realm, year, event);
  else if (!chosen && headChosen(form))
    chooseHead(ctx, realm, year, [{ kind: "event", event: event }]);
  return event;
}

/**
 * The law of `realm` after its government changed (`changeEvent`): `lawFor` its people's culture
 * and new form; a different law is a `law-changed` event caused by the change, with a `law`
 * effect.
 */
function reviewLaw(ctx: SimContext, realm: number, year: number, changeEvent: number): void {
  const { state, society } = ctx;
  const r = society.history.realms[realm]!;
  const form = state.realmGovernment[realm] as GovernmentForm;
  const capital = state.realmCapital[realm]!;
  const horse = capital >= 0 && horseLand(ctx, society.history.settlements[capital]!.province);
  const law = lawFor(cultureNow(ctx, r.people), form, vassalsOf(state, realm).length, horse);
  if (law === r.law) return;
  r.law = law;
  state.realmLaw[realm] = SUCCESSION_LAWS.indexOf(law);
  const seat = society.history.settlements[state.realmCapital[realm]!];
  ctx.log.add({
    year,
    type: "law-changed",
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms: [realm],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes: [{ kind: "event", event: changeEvent }],
    effects: [{ kind: "law", realm, law }],
    notable: false,
    actor: actorOf(state, realm),
  });
}

/**
 * The realms system, every year. In province order, a settled unowned province with enough
 * people (40 000 where they farm) whose largest settlement is a town or bigger, or any at all
 * where people live without towns (`LIFE`), founds a chiefdom (or a city-state)
 * with a chance of 0.01 x (1 + turbulence) (`realm-founded`, causes `growth` and the event that
 * settled the province). Then, realm by realm, each unowned settled land neighbour of one of its
 * provinces that has the same people as that province joins with a chance of 0.03
 * (`province-joined`, cause `kinship`); a horde draws them with 0.25, and herders of other peoples
 * with 0.08 (cause `protection`). A realm whose capital is gone gets the largest living
 * settlement it owns, and every realm's government form is re-evaluated (see `governmentFor`).
 * Draws come from `ctx.rng("realms")`. Build one per run: it keeps working state.
 */
export function createRealmsSystem(): HistorySystem {
  return {
    name: "realms",
    every: 1,
    step(ctx, year) {
      const work = realmWork(ctx);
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
        const life = LIFE[society.peoples[state.provincePeople[p]!]!.culture.subsistence];
        if (state.provinceSettled[p]! < 0 || state.provincePopulation[p]! < life.realmFrom)
          continue;
        const capital = largestLiving(ctx, work, [p]);
        if (capital < 0 || (life.realmNeedsTown && state.settlementRole[capital]! < 1)) continue;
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
        const horde = state.realmGovernment[realm] === GOVERNMENT.horde;
        /** The neighbours that may join, and whether they are kin of the province beside them. */
        const candidates = new Map<number, boolean>();
        for (const p of mine) {
          const people = state.provincePeople[p]!;
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const q = pm.adjacency[i]!;
            if (state.provinceOwner[q]! >= 0 || state.provinceSettled[q]! < 0) continue;
            const living = state.provincePeople[q]!;
            if (living === people) candidates.set(q, true);
            else if (horde && !candidates.has(q) && herdersLive(ctx, q)) candidates.set(q, false);
          }
        }
        for (const [q, kin] of [...candidates].sort((a, b) => a[0] - b[0])) {
          const joins = !horde
            ? JOIN_CHANCE
            : kin
              ? HORDE_JOIN_CHANCE.kin
              : HORDE_JOIN_CHANCE.herders;
          if (state.provinceOwner[q]! >= 0 || !rng.chance(joins)) continue;
          setOwner(state, q, realm);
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
                code: kin ? "kinship" : "protection",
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
        repairCapital(ctx, work, realm, mine, year, -1);
        reviewGovernment(ctx, realm, mine, year, -1);
      }
    },
  };
}
