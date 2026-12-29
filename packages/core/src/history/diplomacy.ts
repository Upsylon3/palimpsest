import type { WorldSize } from "../world/settings";
import type { World } from "../world/types";
import { WEALTH, wealthFactor } from "./economy";
import { setOwner } from "./owned";
import { levyOf } from "./realms";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { TRADE_INTERVAL, routeMin } from "./trade";
import {
  alliesOf,
  closeTreaty,
  isAbove,
  logSworn,
  pairKey,
  recordTreaty,
  startEffect,
  swear,
  treatiesInForce,
} from "./treaties";
import {
  warSides,
  type Cause,
  type DriverCode,
  type History,
  type Relation,
  type Trait,
} from "./types";

/** The weights of the relation drivers. */
export const RELATION = {
  border: -1,
  claim: -2,
  /** Trade adds the ties' volume over what makes so many routes (`routeMin`)... */
  tradeRoutes: 2.5,
  /** ...at most this. */
  tradeMax: 2,
  /** Per living marriage between the two ruling dynasties. */
  marriage: 1.5,
  /** At the end of a war one lost to the other, rising back to 0 over `grievanceYears`. */
  grievance: -2,
  grievanceYears: 100,
  /** When both rulers are ambitious. */
  ambitious: -1,
  /** For each ruler who is just or generous. */
  good: 0.5,
  /** For each harsh ruler. */
  harsh: -0.5,
  /** Between a vassal and its overlord. */
  overlord: 1,
  /** Two realms of one faith, of two, and of two where either seeks converts. */
  sameFaith: 1,
  otherFaith: -1,
  zealousFaith: -2,
} as const;

/** The alliance rules. */
export const ALLIANCE = {
  /** Two realms ally only from this score, with a common rival at `rival` or less with both. */
  score: 2.5,
  rival: -2,
  /** Yearly chance for a pair that qualifies. Calibrated: docs/CALIBRATION.md. */
  chance: 0.05,
  /** Allies per realm at most. */
  most: 2,
  /** An alliance ends below this score... */
  end: 0.5,
  /** ...and with this chance when a ruler of either side dies. */
  endOnDeath: 0.5,
  /** An ally joins a defensive war from this score with the defender (or when it tips the balance)... */
  defend: 3,
  /** ...and an offensive one only from this score with the attacker. */
  attack: 4,
} as const;

/** The vassalage rules. */
export const VASSALAGE = {
  /** In a peace the attacker wins, the defender becomes its vassal instead with this chance... */
  instead: 0.55,
  /** ...when it has this many provinces or fewer, or the attacker is this many times stronger. */
  fewProvinces: 3,
  strengthRatio: 4,
  /** A realm of this many provinces or fewer seeks protection... */
  small: 5,
  /** ...from a neighbour this many times stronger at `threatScore` or less... */
  threatRatio: 5,
  threatScore: -1,
  /** ...by swearing to a stronger realm at `protectorScore` or more, with this yearly chance. */
  protectorScore: 2,
  protection: 0.02,
  /** A vassal declares for independence when its overlord is weaker than this many times its strength... */
  independenceRatio: 2,
  /** ...and the score is below 0, with this yearly chance. */
  independence: 0.01,
} as const;

/** A peace that passes fewer than half the goal provinces makes the loser pay this share of its income for this many years. */
export const TRIBUTE = { share: 0.15, years: 20 } as const;

/** A realm so many times stronger than the raiders it pays stops paying them, with this yearly chance. */
export const REFUSAL = { ratio: 2, chance: 0.1 } as const;

/** A realm with no wealth sells a border province to a neighbour at `score` or more that has `incomeYears` of the province's income, with this yearly chance. */
export const SALE = { score: 1, incomeYears: 20, chance: 0.005 } as const;

/** What a relation is worked out from. */
export interface PairFacts {
  /** The two realms share a land border. */
  border: boolean;
  /** Either holds a province whose people is the other's ruling people. */
  claim: boolean;
  /** The volume a year of the open routes with one end in each. */
  ties: number;
  /** Living marriages between their two ruling dynasties. */
  marriages: number;
  /** Years since a war between them ended with a loser, Infinity for none. */
  sinceLoss: number;
  /** The two rulers' traits. */
  traits: [readonly Trait[], readonly Trait[]];
  /** One is the other's overlord. */
  overlord: boolean;
  /** The two realms' religions (-1 for none), and whether either seeks converts. */
  faiths: [number, number];
  proselytizing: boolean;
}

/**
 * The score of a relation from its facts, the drivers' sum (`RELATION`); each nonzero driver is
 * pushed to `drivers` when it is given.
 */
export function relationScore(
  f: PairFacts,
  tie: number,
  drivers?: { code: DriverCode; value: number }[],
): number {
  let score = 0;
  const add = (code: DriverCode, value: number): void => {
    if (value === 0) return;
    score += value;
    drivers?.push({ code, value });
  };
  add("border", f.border ? RELATION.border : 0);
  add("claim", f.claim ? RELATION.claim : 0);
  add("trade", Math.min(RELATION.tradeMax, f.ties / tie));
  add("marriage", RELATION.marriage * f.marriages);
  const g = RELATION.grievanceYears;
  add("grievance", f.sinceLoss < g ? RELATION.grievance * (1 - f.sinceLoss / g) : 0);
  const [ta, tb] = f.traits;
  let personality = 0;
  if (ta.includes("ambitious") && tb.includes("ambitious")) personality += RELATION.ambitious;
  for (const t of [ta, tb]) {
    if (t.includes("just") || t.includes("generous")) personality += RELATION.good;
    if (t.includes("harsh")) personality += RELATION.harsh;
  }
  add("personality", personality);
  add("overlord", f.overlord ? RELATION.overlord : 0);
  const [fa, fb] = f.faiths;
  add(
    "religion",
    fa < 0 || fb < 0
      ? 0
      : fa === fb
        ? RELATION.sameFaith
        : f.proselytizing
          ? RELATION.zealousFaith
          : RELATION.otherFaith,
  );
  return score;
}

/** What `relationOf` reads of a year: a `YearState`, or the simulation's state with its year. */
export interface RelationState {
  year: number;
  provincePopulation: ArrayLike<number>;
  provinceOwner: ArrayLike<number>;
  provincePeople: ArrayLike<number>;
  realmRuler: ArrayLike<number>;
  realmOverlord: ArrayLike<number>;
  routeActive: ArrayLike<number>;
  realmReligion: ArrayLike<number>;
}

const NONE: readonly Trait[] = [];

/** Worlds made before 1.3.0 knew eight goods, and what a tie of trade was worth went by their size. */
const OLD_GOODS = 8;
const OLD_TIE: Readonly<Record<WorldSize, number>> = {
  tiny: 5_000,
  standard: 35_000,
  deep: 26_250,
};

/** The faith facts of a pair: their religions and whether either seeks converts. */
function faithsOf(
  religions: History["religions"],
  state: Pick<RelationState, "realmReligion">,
  a: number,
  b: number,
): Pick<PairFacts, "faiths" | "proselytizing"> {
  const fa = state.realmReligion[a] ?? -1;
  const fb = state.realmReligion[b] ?? -1;
  return {
    faiths: [fa, fb],
    proselytizing: religions[fa]?.proselytizing === true || religions[fb]?.proselytizing === true,
  };
}

/**
 * How realms `a` and `b` stand towards each other in `state`'s year: the drivers of
 * `relationScore`, from the provinces, the open routes, the marriages and wars of `history` up
 * to that year and the two rulers. Pure; the explorer uses it too.
 */
export function relationOf(
  world: Pick<World, "settings" | "provinces">,
  history: Pick<
    History,
    | "realms"
    | "characters"
    | "marriages"
    | "wars"
    | "routes"
    | "settlements"
    | "dynasties"
    | "religions"
    | "goods"
  >,
  state: RelationState,
  a: number,
  b: number,
): Relation {
  const pm = world.provinces;
  const year = state.year;
  const pa = history.realms[a]!.people;
  const pb = history.realms[b]!.people;
  let border = false;
  let claim = false;
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const o = state.provinceOwner[p]!;
    if (o !== a && o !== b) continue;
    if (state.provincePeople[p] === (o === a ? pb : pa)) claim = true;
    if (o !== a || border) continue;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      if (state.provinceOwner[pm.adjacency[i]!] === b) border = true;
    }
  }
  const k = Math.floor(year / TRADE_INTERVAL);
  let ties = 0;
  for (const r of history.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const x = state.provinceOwner[history.settlements[r.from]!.province];
    const y = state.provinceOwner[history.settlements[r.to]!.province];
    if ((x === a && y === b) || (x === b && y === a)) ties += r.volume[k] ?? 0;
  }
  const chars = history.characters;
  // A person's house in `year`: a line moved into a cadet branch belonged to the senior house
  // before the branch was founded.
  const houseAt = (id: number): number => {
    let d = chars.get(id)?.dynasty ?? -1;
    while (d >= 0 && history.dynasties[d]!.founded > year) d = history.dynasties[d]!.parent;
    return d;
  };
  const ra = chars.get(state.realmRuler[a] ?? -1);
  const rb = chars.get(state.realmRuler[b] ?? -1);
  const da = ra === undefined ? -1 : houseAt(ra.id);
  const db = rb === undefined ? -1 : houseAt(rb.id);
  let marriages = 0;
  if (da >= 0 && db >= 0 && da !== db) {
    for (const m of history.marriages) {
      if (m.year > year || (m.ended >= 0 && m.ended <= year)) continue;
      if (pairKey(houseAt(m.husband), houseAt(m.wife)) === pairKey(da, db)) marriages++;
    }
  }
  let lost = -Infinity;
  for (const w of history.wars) {
    if (w.ended < 0 || w.ended > year) continue;
    if (w.outcome !== "attacker" && w.outcome !== "defender") continue;
    if (pairKey(w.attacker, w.defender) === pairKey(a, b)) lost = Math.max(lost, w.ended);
  }
  const drivers: { code: DriverCode; value: number }[] = [];
  const score = relationScore(
    {
      border,
      claim,
      ties,
      marriages,
      sinceLoss: year - lost,
      traits: [ra?.traits ?? NONE, rb?.traits ?? NONE],
      overlord: state.realmOverlord[a] === b || state.realmOverlord[b] === a,
      ...faithsOf(history.religions, state, a, b),
    },
    history.goods > OLD_GOODS
      ? RELATION.tradeRoutes * routeMin(state.provincePopulation)
      : OLD_TIE[world.settings.size],
    drivers,
  );
  return { score, drivers };
}

/** The relations of one year in the simulation, worked out once from the state when first asked. */
export interface YearRelations {
  year: number;
  /** The living realms, ascending. */
  alive: number[];
  /** Per realm, its provinces, people and strength (`strengthOf`). */
  provinces: Int32Array;
  population: Float64Array;
  strength: Float64Array;
  /** Per realm, the realms it shares a land border with, ascending. */
  neighbours: number[][];
  /** The score between two realms (cached). */
  score(a: number, b: number): number;
  /** The relation with its drivers. */
  relation(a: number, b: number): Relation;
  /** Realm pairs with something to draw them together: trade, a marriage or a vassalage. */
  friendly(): [number, number][];
  /** Whether one of the two has lost a war to the other in the last `grievanceYears`. */
  feud(a: number, b: number): boolean;
  /** Whether either holds a province of the other's ruling people. */
  claims(a: number, b: number): boolean;
}

/** What the relations keep from one year to the next: the decisive wars and the living marriages. */
interface RelationRun {
  current: YearRelations | undefined;
  /** Per pair of realms, the year a war between them last ended with a loser. */
  lastLoss: Map<number, number>;
  warsSeen: number;
  openWars: number[];
  marriagesSeen: number;
  livingMarriages: number[];
}

const runs = new WeakMap<SimState, RelationRun>();

/** `year`'s relations in the simulation of `ctx` (built on the first call of the year). */
export function relationsOf(ctx: SimContext, year: number): YearRelations {
  let run = runs.get(ctx.state);
  if (run === undefined) {
    run = {
      current: undefined,
      lastLoss: new Map(),
      warsSeen: 0,
      openWars: [],
      marriagesSeen: 0,
      livingMarriages: [],
    };
    runs.set(ctx.state, run);
  }
  if (run.current?.year !== year) run.current = buildYear(ctx, run, year);
  return run.current;
}

function buildYear(ctx: SimContext, run: RelationRun, year: number): YearRelations {
  const { state } = ctx;
  const h = ctx.society.history;
  const pm = ctx.world.provinces;
  const R = state.realmAlive.length;

  for (; run.warsSeen < h.wars.length; run.warsSeen++) run.openWars.push(run.warsSeen);
  run.openWars = run.openWars.filter((id) => {
    const w = h.wars[id]!;
    if (w.ended < 0) return true;
    if (w.outcome === "attacker" || w.outcome === "defender") {
      run.lastLoss.set(pairKey(w.attacker, w.defender), w.ended);
    }
    return false;
  });
  for (; run.marriagesSeen < h.marriages.length; run.marriagesSeen++) {
    run.livingMarriages.push(run.marriagesSeen);
  }
  run.livingMarriages = run.livingMarriages.filter((id) => h.marriages[id]!.ended < 0);
  const chars = h.characters;
  const marriages = new Map<number, number>();
  for (const id of run.livingMarriages) {
    const m = h.marriages[id]!;
    const dh = chars.get(m.husband)!.dynasty;
    const dw = chars.get(m.wife)!.dynasty;
    if (dh < 0 || dw < 0 || dh === dw) continue;
    const key = pairKey(dh, dw);
    marriages.set(key, (marriages.get(key) ?? 0) + 1);
  }

  const alive: number[] = [];
  for (let r = 0; r < R; r++) if (state.realmAlive[r] === 1) alive.push(r);
  const provinces = new Int32Array(R);
  const population = new Float64Array(R);
  const strength = new Float64Array(R);
  const peoples: Set<number>[] = Array.from({ length: R }, () => new Set());
  const borders = new Set<number>();
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const o = state.provinceOwner[p]!;
    if (o < 0) continue;
    provinces[o]!++;
    population[o]! += state.provincePopulation[p]!;
    strength[o]! += levyOf(ctx, p);
    const people = state.provincePeople[p]!;
    if (people >= 0) peoples[o]!.add(people);
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      const q = state.provinceOwner[pm.adjacency[i]!]!;
      if (q >= 0 && q !== o) borders.add(pairKey(o, q));
    }
  }
  for (const r of alive) strength[r]! *= wealthFactor(state.realmWealth[r] ?? 0, population[r]!);
  const neighbours: number[][] = Array.from({ length: R }, () => []);
  for (const key of [...borders].sort((x, y) => x - y)) {
    const a = Math.floor(key / 1_000_000);
    const b = key % 1_000_000;
    neighbours[a]!.push(b);
    neighbours[b]!.push(a);
  }
  for (const list of neighbours) list.sort((x, y) => x - y);

  // In a trade year the diplomacy and war systems run before trade records the new interval,
  // so the volumes in force are the last interval's.
  const k = Math.floor(year / TRADE_INTERVAL) - (year % TRADE_INTERVAL === 0 ? 1 : 0);
  const ties = new Map<number, number>();
  for (const route of h.routes) {
    if (state.routeActive[route.id] !== 1) continue;
    const x = state.provinceOwner[h.settlements[route.from]!.province]!;
    const y = state.provinceOwner[h.settlements[route.to]!.province]!;
    if (x < 0 || y < 0 || x === y) continue;
    const key = pairKey(x, y);
    ties.set(key, (ties.get(key) ?? 0) + (route.volume[k] ?? 0));
  }

  const tie = RELATION.tradeRoutes * routeMin(state.provincePopulation);
  const ruler = (r: number) => chars.get(state.realmRuler[r] ?? -1);
  const factsOf = (a: number, b: number): PairFacts => {
    const ra = ruler(a);
    const rb = ruler(b);
    const da = ra?.dynasty ?? -1;
    const db = rb?.dynasty ?? -1;
    const lost = run.lastLoss.get(pairKey(a, b));
    return {
      border: borders.has(pairKey(a, b)),
      claim: claims(a, b),
      ties: ties.get(pairKey(a, b)) ?? 0,
      marriages: da >= 0 && db >= 0 && da !== db ? (marriages.get(pairKey(da, db)) ?? 0) : 0,
      sinceLoss: lost === undefined ? Infinity : year - lost,
      traits: [ra?.traits ?? NONE, rb?.traits ?? NONE],
      overlord: state.realmOverlord[a] === b || state.realmOverlord[b] === a,
      ...faithsOf(h.religions, state, a, b),
    };
  };
  const cache = new Map<number, number>();
  function claims(a: number, b: number): boolean {
    return peoples[a]!.has(h.realms[b]!.people) || peoples[b]!.has(h.realms[a]!.people);
  }

  return {
    year,
    alive,
    provinces,
    population,
    strength,
    neighbours,
    score(a, b) {
      const key = pairKey(a, b);
      let s = cache.get(key);
      if (s === undefined) cache.set(key, (s = relationScore(factsOf(a, b), tie)));
      return s;
    },
    relation(a, b) {
      const drivers: { code: DriverCode; value: number }[] = [];
      return { score: relationScore(factsOf(a, b), tie, drivers), drivers };
    },
    friendly() {
      const keys = new Set<number>(ties.keys());
      const ruled = new Map<number, number[]>();
      for (const r of alive) {
        const d = ruler(r)?.dynasty ?? -1;
        if (d < 0) continue;
        const list = ruled.get(d);
        if (list === undefined) ruled.set(d, [r]);
        else list.push(r);
      }
      for (const key of marriages.keys()) {
        const da = Math.floor(key / 1_000_000);
        const db = key % 1_000_000;
        for (const a of ruled.get(da) ?? []) {
          for (const b of ruled.get(db) ?? []) keys.add(pairKey(a, b));
        }
      }
      for (const r of alive) {
        const o = state.realmOverlord[r] ?? -1;
        if (o >= 0) keys.add(pairKey(r, o));
      }
      return [...keys]
        .sort((x, y) => x - y)
        .map((key) => [Math.floor(key / 1_000_000), key % 1_000_000] as [number, number])
        .filter(([a, b]) => state.realmAlive[a] === 1 && state.realmAlive[b] === 1);
    },
    feud(a, b) {
      const lost = run.lastLoss.get(pairKey(a, b));
      return lost !== undefined && year - lost < RELATION.grievanceYears;
    },
    claims,
  };
}

/** Per realm, the war it fights in and on which side (`war * 2 + side`), -1 for none. */
export function warSideOf(ctx: SimContext): Int32Array {
  const side = new Int32Array(ctx.state.realmAlive.length).fill(-1);
  for (const w of ctx.society.history.wars) {
    if (ctx.state.warActive[w.id] !== 1) continue;
    warSides(w).forEach((list, i) => {
      for (const r of list) side[r] = w.id * 2 + i;
    });
  }
  return side;
}

/** Whether `a` and `b` fight on opposite sides of one war. */
const enemies = (side: Int32Array, a: number, b: number): boolean =>
  side[a]! >= 0 && side[b]! >= 0 && side[a]! >> 1 === side[b]! >> 1 && side[a] !== side[b];

/** A condition about realm `realm` seen from realm `from`, at `from`'s capital. */
function about(
  ctx: SimContext,
  code: "alliance" | "protection" | "tribute" | "debt",
  realm: number,
  value: number,
): Cause {
  return {
    kind: "condition",
    code,
    province: -1,
    realm,
    people: ctx.society.history.realms[realm]!.people,
    value,
  };
}

/** A relation score as a condition's value: tenths, rounded. */
const tenths = (score: number): number => Math.round(score * 10);

/** Logs a treaty event between `realms` at the first realm's capital. */
function logTreaty(
  ctx: SimContext,
  type: "alliance-formed" | "alliance-ended" | "treaty-signed" | "treaty-ended",
  year: number,
  realms: number[],
  causes: Cause[],
  effects: ReturnType<typeof startEffect>[],
  treaty: number,
  notable: boolean,
): number {
  const h = ctx.society.history;
  const seat = h.settlements[ctx.state.realmCapital[realms[0]!]!];
  return ctx.log.add({
    year,
    type,
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms,
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes,
    effects,
    notable,
    subjects: [{ kind: "treaty", id: treaty }],
  });
}

/** Per run, the years a tribute lasts when they are not `TRIBUTE.years`, by treaty. */
const terms = new WeakMap<SimState, Map<number, number>>();

/**
 * Records a tribute of `payer` to `receiver` and logs its `treaty-signed` event, caused by `cause`:
 * the peace of war `war`, or a raid (`war` -1), for `term.years` and that share of its income.
 */
export function imposeTribute(
  ctx: SimContext,
  payer: number,
  receiver: number,
  year: number,
  war: number,
  cause: number,
  term: { share: number; years: number } = TRIBUTE,
): void {
  const t = recordTreaty(ctx, "tribute", year, [payer, receiver], { war, tribute: term.share });
  let mine = terms.get(ctx.state);
  if (mine === undefined) terms.set(ctx.state, (mine = new Map()));
  mine.set(t.id, term.years);
  logTreaty(
    ctx,
    "treaty-signed",
    year,
    [payer, receiver],
    [{ kind: "event", event: cause }, about(ctx, "tribute", payer, term.years)],
    [startEffect(t)],
    t.id,
    false,
  );
}

/**
 * The diplomacy system, every year after the wars (before trade, so payments follow the year's
 * treaties). It draws only from `ctx.rng("diplomacy")`. In order:
 *
 * - a tribute ends after 20 years, or those agreed on with raiders (`treaty-ended`, cause
 *   `tribute`), or once the payer is twice as strong as the raiders, with chance 0.1 (cause
 *   `strength-advantage`);
 * - an alliance ends when the score drops below 0.5 (cause `alliance`), or with chance 0.5 when a
 *   ruler of either side has died since the last year (cause `ruler-died`);
 * - a pair with a reason to be friends (`friendly`: trade, a marriage or a vassalage), allies of
 *   neither and on no opposite sides of a war, each with fewer than 2 allies, at a score of 2.5
 *   or more, allies with chance 0.05 when it has a common rival at -2 or less with both, sought
 *   among the neighbours of either, the realms with a claim on either and their recent enemies
 *   (`alliance-formed`, causes `alliance` for the score and for the rival);
 * - a realm of 5 provinces or fewer, with no overlord and at peace, and a neighbour 5 times
 *   stronger at -1 or less, swears to the realm stronger than itself with the best score of 2 or
 *   more, with chance 0.02 (`vassal-sworn`, causes `protection` and `alliance`);
 * - a realm with no wealth after its first year, at peace, sells a border province that is not its capital's to the
 *   neighbour with the best score of 1 or more that can pay 20 years of the province's income,
 *   with chance 0.005 (`saleChance`; `province-transferred`, causes `debt` and `alliance` for
 *   the buyer's score, treaty `sale`).
 */
export function createDiplomacySystem(opts: { saleChance?: number } = {}): HistorySystem {
  const saleChance = opts.saleChance ?? SALE.chance;
  /** Per alliance in force, its two rulers when last seen. */
  const rulersOf = new Map<number, [number, number]>();

  return {
    name: "diplomacy",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("diplomacy");
      const { state } = ctx;
      const h = ctx.society.history;
      const y = relationsOf(ctx, year);
      const side = warSideOf(ctx);

      for (const t of treatiesInForce(ctx, "tribute")) {
        const [payer, receiver] = t.parties;
        const ratio = y.strength[payer]! / Math.max(1, y.strength[receiver]!);
        const refuses = t.war < 0 && ratio >= REFUSAL.ratio && rng.chance(REFUSAL.chance);
        if (!refuses && year - t.year < (terms.get(state)?.get(t.id) ?? TRIBUTE.years)) continue;
        const cause: Cause = refuses
          ? {
              kind: "condition",
              code: "strength-advantage",
              province: -1,
              realm: receiver,
              people: h.realms[payer]!.people,
              value: ratio,
            }
          : about(ctx, "tribute", payer, year - t.year);
        logTreaty(
          ctx,
          "treaty-ended",
          year,
          [payer, receiver],
          [cause],
          [closeTreaty(ctx, t.id, year)],
          t.id,
          false,
        );
      }

      for (const t of treatiesInForce(ctx, "alliance")) {
        const [a, b] = t.parties;
        const now: [number, number] = [state.realmRuler[a]!, state.realmRuler[b]!];
        const before = rulersOf.get(t.id) ?? now;
        rulersOf.set(t.id, now);
        const score = y.score(a, b);
        let cause: Cause | undefined;
        if (score < ALLIANCE.end) cause = about(ctx, "alliance", b, tenths(score));
        else {
          for (let i = 0; i < 2 && cause === undefined; i++) {
            const late = h.characters.get(before[i]!);
            if (late === undefined || late.id === now[i] || late.died < 0) continue;
            if (!rng.chance(ALLIANCE.endOnDeath)) continue;
            const realm = t.parties[i]!;
            cause = {
              kind: "condition",
              code: "ruler-died",
              province: -1,
              realm,
              people: h.realms[realm]!.people,
              value: late.id,
            };
          }
        }
        if (cause === undefined) continue;
        rulersOf.delete(t.id);
        logTreaty(
          ctx,
          "alliance-ended",
          year,
          [a, b],
          [cause],
          [closeTreaty(ctx, t.id, year)],
          t.id,
          true,
        );
      }

      const allyCount = new Map<number, number>();
      const allies = (r: number): number => {
        let n = allyCount.get(r);
        if (n === undefined) allyCount.set(r, (n = alliesOf(ctx, r).length));
        return n;
      };
      for (const [a, b] of y.friendly()) {
        if (allies(a) >= ALLIANCE.most || allies(b) >= ALLIANCE.most) continue;
        if (enemies(side, a, b) || alliesOf(ctx, a).includes(b)) continue;
        if (isAbove(state, a, b) || isAbove(state, b, a)) continue;
        const score = y.score(a, b);
        if (score < ALLIANCE.score || !rng.chance(ALLIANCE.chance)) continue;
        const near = new Set<number>([...y.neighbours[a]!, ...y.neighbours[b]!]);
        let rival = -1;
        let worst = Infinity;
        for (const c of y.alive) {
          if (c === a || c === b) continue;
          const reason =
            near.has(c) || y.feud(a, c) || y.feud(b, c) || y.claims(a, c) || y.claims(b, c);
          if (!reason) continue;
          const sa = y.score(a, c);
          const sb = y.score(b, c);
          if (sa > ALLIANCE.rival || sb > ALLIANCE.rival || sa + sb >= worst) continue;
          worst = sa + sb;
          rival = c;
        }
        if (rival < 0) continue;
        const t = recordTreaty(ctx, "alliance", year, [a, b]);
        rulersOf.set(t.id, [state.realmRuler[a]!, state.realmRuler[b]!]);
        allyCount.set(a, allies(a) + 1);
        allyCount.set(b, allies(b) + 1);
        logTreaty(
          ctx,
          "alliance-formed",
          year,
          [a, b],
          [
            about(ctx, "alliance", b, tenths(score)),
            about(ctx, "alliance", rival, tenths(worst / 2)),
          ],
          [startEffect(t)],
          t.id,
          true,
        );
      }

      for (const v of y.alive) {
        if ((state.realmOverlord[v] ?? -1) >= 0 || side[v]! >= 0) continue;
        if (y.provinces[v]! > VASSALAGE.small || !rng.chance(VASSALAGE.protection)) continue;
        const sv = y.strength[v]!;
        const threat = y.neighbours[v]!.find(
          (n) =>
            y.strength[n]! >= VASSALAGE.threatRatio * sv && y.score(v, n) <= VASSALAGE.threatScore,
        );
        if (threat === undefined) continue;
        let protector = -1;
        let best = -Infinity;
        for (const p of y.alive) {
          if (p === v || p === threat || y.strength[p]! <= sv || isAbove(state, v, p)) continue;
          if (enemies(side, v, p)) continue;
          const s = y.score(v, p);
          if (s >= VASSALAGE.protectorScore && s > best) {
            best = s;
            protector = p;
          }
        }
        if (protector < 0) continue;
        logSworn(ctx, swear(ctx, v, protector, year), year, [
          about(ctx, "protection", threat, Math.round(y.strength[threat]! / Math.max(sv, 1))),
          about(ctx, "alliance", protector, tenths(best)),
        ]);
      }

      const pm = ctx.world.provinces;
      for (const s of y.alive) {
        // A realm founded this year has not yet earned anything: that is no debt.
        if (state.realmWealth[s]! > 0 || h.realms[s]!.founded >= year || side[s]! >= 0) continue;
        if (!rng.chance(saleChance)) continue;
        const capital = h.settlements[state.realmCapital[s]!]?.province ?? -1;
        let buyer = -1;
        let best = -Infinity;
        let province = -1;
        for (const b of y.neighbours[s]!) {
          if (state.realmAlive[b] !== 1 || side[b]! >= 0) continue;
          const score = y.score(s, b);
          if (score < SALE.score || score <= best) continue;
          const options: number[] = [];
          for (let p = 0; p < state.provinceOwner.length; p++) {
            if (state.provinceOwner[p] !== s || p === capital || state.occupiedBy[p]! >= 0)
              continue;
            const price = SALE.incomeYears * WEALTH.perPerson * state.provincePopulation[p]!;
            if (price > state.realmWealth[b]!) continue;
            for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
              if (state.provinceOwner[pm.adjacency[i]!] === b) {
                options.push(p);
                break;
              }
            }
          }
          if (options.length === 0) continue;
          best = score;
          buyer = b;
          province = options[0]!;
        }
        if (buyer < 0) continue;
        const price = SALE.incomeYears * WEALTH.perPerson * state.provincePopulation[province]!;
        state.realmWealth[buyer] = state.realmWealth[buyer]! - price;
        state.realmWealth[s] = state.realmWealth[s]! + price;
        setOwner(state, province, buyer);
        state.provinceUnrest[province] = 0;
        const t = recordTreaty(ctx, "sale", year, [s, buyer], { provinces: [province] });
        ctx.log.add({
          year,
          type: "province-transferred",
          province,
          cell: pm.provinces[province]!.seat,
          realms: [buyer, s],
          peoples: [],
          settlements: [],
          wars: [],
          provinces: [province],
          causes: [
            about(ctx, "debt", s, Math.round(price)),
            about(ctx, "alliance", buyer, tenths(best)),
          ],
          effects: [{ kind: "owner", province, realm: buyer }],
          notable: true,
          subjects: [{ kind: "treaty", id: t.id }],
        });
      }
    },
  };
}
