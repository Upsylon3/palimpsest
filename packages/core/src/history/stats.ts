import { INNOVATIONS } from "./innovations";
import type { LandmarkKind } from "./types";
import { cradleLandmassIds } from "../peoples/peoples";
import type { World } from "../world/types";
import {
  WAR_GOAL_KINDS,
  type ReignEnd,
  type RouteMode,
  type Snapshot,
  type SuccessionLaw,
  type WarGoalKind,
} from "./types";

/** What a finished history comes to at the present, for the CLI and the calibration tests. */
export interface HistoryStats {
  /** Settlements standing at the present. */
  settlements: number;
  /** Population of the largest of them, 0 when there are none. */
  largestSettlement: number;
  /** Peoples alive at the present. */
  peoplesAlive: number;
  /** Peoples that ever lived: the founders and every daughter. */
  peoplesTotal: number;
  /** Provinces on cradle-sized landmasses (the continents). */
  cradleProvinces: number;
  /** Of those, the provinces whose people live there at the present. */
  settledProvinces: number;
  /** Realms that ever existed. */
  realmsEver: number;
  /** Realms standing at the present. */
  realmsAlive: number;
  /**
   * The median lifespan of the realms that ever existed, in years: a realm still standing counts
   * up to the present (censored at `historyYears`). 0 when there were none.
   */
  medianRealmLifespan: number;
  /** Wars that ever were. */
  wars: number;
  /** Battles fought. */
  battles: number;
  /** Wars per realm per century: the wars over the realm-years lived (a realm standing counts up to the present). */
  warsPerRealmCentury: number;
  /** The share of wars with at least one battle, 0 to 1 (1 when there were no wars). */
  warsWithBattle: number;
  /** The median length of a war in years (a war still on counts up to the present), 0 when there were none. */
  medianWarLength: number;
  /** Characters that ever lived. */
  characters: number;
  /** Of those, the ones alive at the present. */
  charactersAlive: number;
  /** Reigns, ended or not. */
  reigns: number;
  /** The median length of a reign in years (one still on counts up to the present), 0 when there were none. */
  medianReign: number;
  /** Dynasties founded, and of them the ones extinct by the present. */
  dynasties: number;
  dynastiesExtinct: number;
  /** The share of reigns that began with a usurpation, 0 when there were none. */
  usurpationShare: number;
  /** How many of the reigns that are over ended in each way. */
  reignEnds: Partial<Record<ReignEnd, number>>;
  /** How many realms that ever stood had each law of succession last. */
  laws: Record<SuccessionLaw, number>;
  /** Marriages, of them royal ones (two ruling houses), crowns joined, and realms partitioned off. */
  marriages: number;
  royalMarriages: number;
  unions: number;
  partitions: number;
  /** Trade routes ever opened, those open at the present, and those by mode. */
  routes: number;
  routesOpen: number;
  routesByMode: Record<RouteMode, number>;
  /** At the present, the wealth per person of the richest living realm over the median one's (0 with no realm). */
  wealthSpread: number;
  /** Treaties ever made of each lasting kind, and the sales and marriages made at a peace. */
  alliances: number;
  vassalages: number;
  tributes: number;
  sales: number;
  peaceMarriages: number;
  /** Living realms with an overlord at the present. */
  vassalsNow: number;
  /** Wars that allies or vassals joined, and the wars of each goal kind. */
  warsWithAllies: number;
  goalKinds: Record<WarGoalKind, number>;
  /** Religions ever and living at the present, by origin; schisms; conversions of provinces and realms. */
  religions: number;
  religionsNow: number;
  prophetic: number;
  schisms: number;
  provinceConversions: number;
  realmConversions: number;
  /** Great and lesser epidemics, and the people the great ones killed. */
  greatEpidemics: number;
  lesserEpidemics: number;
  plagueDeaths: number;
  /** Culture shifts, assimilated provinces, peoples assimilated away and renamed settlements. */
  cultureShifts: number;
  assimilations: number;
  peoplesAssimilated: number;
  renamedSettlements: number;
  /** Per innovation that appeared, its id, the year and how many realms knew it at the present. */
  innovations: { id: string; year: number; knownBy: number }[];
  /** Landmarks ever begun, and at the present those standing, damaged and in ruins; per kind, how many. */
  landmarks: number;
  landmarksStanding: number;
  landmarksDamaged: number;
  landmarksRuined: number;
  landmarksByKind: Partial<Record<LandmarkKind, number>>;
  /** Mountain ranges, and how many have a name. */
  ranges: number;
  rangesNamed: number;
}

const noGoals = (): Record<WarGoalKind, number> =>
  Object.fromEntries(WAR_GOAL_KINDS.map((k) => [k, 0])) as Record<WarGoalKind, number>;

const noLaws = (): Record<SuccessionLaw, number> => ({
  "agnatic-seniority": 0,
  "agnatic-primogeniture": 0,
  "male-preference": 0,
  partible: 0,
  elective: 0,
});

/** The present-day settlement count, the largest settlement, the peoples and how much of the continents is settled. */
export function historyStats(world: World): HistoryStats {
  const last = world.society.history.snapshots.at(-1);
  if (last === undefined) {
    return {
      settlements: 0,
      largestSettlement: 0,
      peoplesAlive: 0,
      peoplesTotal: world.society.peoples.length,
      cradleProvinces: 0,
      settledProvinces: 0,
      realmsEver: 0,
      realmsAlive: 0,
      medianRealmLifespan: 0,
      wars: 0,
      battles: 0,
      warsPerRealmCentury: 0,
      warsWithBattle: 1,
      medianWarLength: 0,
      characters: 0,
      charactersAlive: 0,
      reigns: 0,
      medianReign: 0,
      dynasties: 0,
      dynastiesExtinct: 0,
      usurpationShare: 0,
      reignEnds: {},
      laws: noLaws(),
      marriages: 0,
      royalMarriages: 0,
      unions: 0,
      partitions: 0,
      routes: 0,
      routesOpen: 0,
      routesByMode: { land: 0, river: 0, sea: 0 },
      wealthSpread: 0,
      alliances: 0,
      vassalages: 0,
      tributes: 0,
      sales: 0,
      peaceMarriages: 0,
      vassalsNow: 0,
      warsWithAllies: 0,
      goalKinds: noGoals(),
      religions: 0,
      religionsNow: 0,
      prophetic: 0,
      schisms: 0,
      provinceConversions: 0,
      realmConversions: 0,
      greatEpidemics: 0,
      lesserEpidemics: 0,
      plagueDeaths: 0,
      cultureShifts: 0,
      assimilations: 0,
      peoplesAssimilated: 0,
      renamedSettlements: 0,
      innovations: [],
      landmarks: 0,
      landmarksStanding: 0,
      landmarksDamaged: 0,
      landmarksRuined: 0,
      landmarksByKind: {},
      ranges: 0,
      rangesNamed: 0,
    };
  }
  let settlements = 0;
  let largest = 0;
  for (let i = 0; i < last.settlementAlive.length; i++) {
    if (last.settlementAlive[i] !== 1) continue;
    settlements++;
    largest = Math.max(largest, last.settlementPopulation[i]!);
  }

  let peoplesAlive = 0;
  for (const alive of last.peopleAlive) if (alive === 1) peoplesAlive++;

  const continent = cradleLandmassIds(world);
  let cradleProvinces = 0;
  let settledProvinces = 0;
  for (const p of world.provinces.provinces) {
    if (!continent.has(p.landmass)) continue;
    cradleProvinces++;
    if (last.provincePeople[p.id]! >= 0) settledProvinces++;
  }
  const history = world.society.history;
  let realmsAlive = 0;
  for (const alive of last.realmAlive) if (alive === 1) realmsAlive++;
  const lifespans = history.realms
    .map((r) => (r.ended >= 0 ? r.ended : history.years) - r.founded)
    .sort((a, b) => a - b);
  const medianRealmLifespan = lifespans.length === 0 ? 0 : lifespans[lifespans.length >> 1]!;

  const fought = new Set<number>();
  let battles = 0;
  for (const e of history.events) {
    if (e.type !== "battle") continue;
    battles++;
    for (const w of e.wars) fought.add(w);
  }
  const realmYears = lifespans.reduce((sum, years) => sum + years, 0);
  const lengths = history.wars
    .map((w) => (w.ended >= 0 ? w.ended : history.years) - w.started)
    .sort((a, b) => a - b);

  const reignLengths = history.reigns
    .map((r) => (r.end >= 0 ? r.end : history.years) - r.start)
    .sort((a, b) => a - b);

  return {
    settlements,
    largestSettlement: largest,
    peoplesAlive,
    peoplesTotal: world.society.peoples.length,
    cradleProvinces,
    settledProvinces,
    realmsEver: history.realms.length,
    realmsAlive,
    medianRealmLifespan,
    wars: history.wars.length,
    battles,
    warsPerRealmCentury: realmYears === 0 ? 0 : history.wars.length / (realmYears / 100),
    warsWithBattle: history.wars.length === 0 ? 1 : fought.size / history.wars.length,
    medianWarLength: lengths.length === 0 ? 0 : lengths[lengths.length >> 1]!,
    characters: history.characters.length,
    charactersAlive: history.characters.filter((c) => c.died < 0).length,
    reigns: history.reigns.length,
    medianReign: reignLengths.length === 0 ? 0 : reignLengths[reignLengths.length >> 1]!,
    dynasties: history.dynasties.length,
    dynastiesExtinct: history.dynasties.filter((d) => d.extinct >= 0).length,
    usurpationShare:
      history.reigns.length === 0
        ? 0
        : history.reigns.filter((r) => r.how === "usurpation").length / history.reigns.length,
    reignEnds: history.reigns.reduce<Partial<Record<ReignEnd, number>>>((ends, r) => {
      if (r.out !== "") ends[r.out] = (ends[r.out] ?? 0) + 1;
      return ends;
    }, {}),
    laws: history.realms.reduce((laws, r) => {
      laws[r.law]++;
      return laws;
    }, noLaws()),
    marriages: history.marriages.length,
    royalMarriages: history.events.filter((e) => e.type === "royal-marriage").length,
    unions: history.events.filter((e) => e.type === "realm-inherited").length,
    partitions: history.events.filter((e) => e.type === "realm-partitioned").length,
    routes: history.routes.length,
    routesOpen: history.routes.filter((r) => r.closed < 0).length,
    routesByMode: history.routes
      .filter((r) => r.closed < 0)
      .reduce((by, r) => ((by[r.mode] += 1), by), { land: 0, river: 0, sea: 0 }),
    wealthSpread: wealthSpread(last),
    alliances: history.treaties.filter((t) => t.kind === "alliance").length,
    vassalages: history.treaties.filter((t) => t.kind === "vassalage").length,
    tributes: history.treaties.filter((t) => t.kind === "tribute").length,
    sales: history.treaties.filter((t) => t.kind === "sale").length,
    peaceMarriages: history.treaties.filter((t) => t.kind === "marriage" && t.war >= 0).length,
    vassalsNow: [...last.realmOverlord].filter((o, r) => o >= 0 && last.realmAlive[r] === 1).length,
    warsWithAllies: history.wars.filter(
      (w) => w.attackerAllies.length + w.defenderAllies.length > 0,
    ).length,
    goalKinds: history.wars.reduce((by, w) => ((by[w.goalKind] += 1), by), noGoals()),
    religions: history.religions.length,
    religionsNow: history.religions.filter((r) => r.ended < 0).length,
    prophetic: history.religions.filter((r) => r.origin === "prophet").length,
    schisms: history.religions.filter((r) => r.origin === "schism").length,
    provinceConversions: history.events.filter((e) => e.type === "province-converted").length,
    realmConversions: history.events.filter((e) => e.type === "realm-converted").length,
    greatEpidemics: history.epidemics.filter((e) => e.kind === "great").length,
    lesserEpidemics: history.epidemics.filter((e) => e.kind === "lesser").length,
    plagueDeaths: history.epidemics.reduce((n, e) => n + (e.kind === "great" ? e.deaths : 0), 0),
    cultureShifts: history.events.filter((e) => e.type === "culture-shifted").length,
    assimilations: history.events.filter((e) => e.type === "province-assimilated").length,
    peoplesAssimilated: history.events.filter(
      (e) =>
        e.type === "province-assimilated" &&
        e.effects.some((f) => f.kind === "people-alive" && !f.alive),
    ).length,
    renamedSettlements: history.settlements.filter((s) => s.names.length > 1).length,
    innovations: history.innovations
      .filter((r) => r.year >= 0)
      .map((r) => ({
        id: INNOVATIONS[r.innovation]!.id,
        year: r.year,
        knownBy: Array.from(last.realmInnovations).filter(
          (bits, realm) => last.realmAlive[realm] === 1 && (bits & (1 << r.innovation)) !== 0,
        ).length,
      })),
    landmarks: history.landmarks.length,
    landmarksStanding: Array.from(last.landmarkState).filter((s) => s === 2).length,
    landmarksDamaged: Array.from(last.landmarkState).filter((s) => s === 3).length,
    landmarksRuined: Array.from(last.landmarkState).filter((s) => s === 4).length,
    landmarksByKind: history.landmarks.reduce<Partial<Record<LandmarkKind, number>>>((m, l) => {
      m[l.kind] = (m[l.kind] ?? 0) + 1;
      return m;
    }, {}),
    ranges: world.society.features.range.length,
    rangesNamed: Array.from(world.society.features.range).filter((n) => n >= 0).length,
  };
}

/** The wealth per person of the richest living realm over the median one's, at snapshot `s`. */
function wealthSpread(s: Snapshot): number {
  const people = new Float64Array(s.realmAlive.length);
  s.provinceOwner.forEach((o, p) => {
    if (o >= 0) people[o]! += s.provincePopulation[p]!;
  });
  const per: number[] = [];
  s.realmAlive.forEach((alive, r) => {
    if (alive === 1 && people[r]! > 0) per.push(s.realmWealth[r]! / people[r]!);
  });
  per.sort((a, b) => a - b);
  const median = per[per.length >> 1] ?? 0;
  return median > 0 ? per.at(-1)! / median : 0;
}
