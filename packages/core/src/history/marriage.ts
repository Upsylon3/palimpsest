import { kmApart } from "../geometry/place";
import { marryNewcomer } from "./characters";
import { haveHeard, haveMet } from "./circles";
import { heirUnder, kinOf } from "./dynasties";
import {
  addRole,
  alive,
  circleOf,
  closeKin,
  familyOf,
  isHeld,
  marry,
  seatOf,
  spouseOf,
  widowed,
  type Family,
} from "./family";
import { setOwner } from "./owned";
import { ownedProvinces } from "./realms";
import { recordTreaty } from "./treaties";
import type { Prng } from "../rng/prng";
import type { HistorySystem, SimContext } from "./simulate";
import { ADULT_AGE, ageAt, type Cause } from "./types";

/** The marriage market and the dowry. */
export const MARKET = {
  /** Yearly chance that an unmarried adult under `maxAge` of the circle marries. */
  chance: 0.3,
  /** The same for one whose spouse died. */
  widowedChance: 0.2,
  maxAge: 55,
  /** A candidate is at most this many years older or younger. */
  ageGap: 15,
  /** Candidates sampled per match. */
  sample: 12,
  /** Score for two ruling houses whose realms share a border. */
  neighbour: 2,
  /** Score for two ruling houses whose realms hold the same faith. */
  sameFaith: 1,
  /** The score falls by one for each this many km between the two capitals. */
  kmPerPoint: 1000,
  /** Chance that a ruler's daughter brings a province as her dowry in a royal marriage. */
  dowryChance: 0.2,
  /** The giver keeps at least this many provinces. */
  dowryKeep: 6,
} as const;

/** What a year's market reads of the world, worked out once and only when needed. */
interface Year {
  /** Per dynasty ruling a realm now, the realm (the lowest id when it rules several). */
  ruled: Map<number, number>;
  borders(a: number, b: number): boolean;
  heirs(): Set<number>;
}

function yearOf(ctx: SimContext, fam: Family, year: number): Year {
  const { state, world } = ctx;
  const chars = ctx.society.history.characters;
  const ruled = new Map<number, number>();
  for (let realm = 0; realm < state.realmAlive.length; realm++) {
    if (state.realmAlive[realm] !== 1) continue;
    const d = chars.get(state.realmRuler[realm]!)?.dynasty ?? -1;
    if (d >= 0 && !ruled.has(d)) ruled.set(d, realm);
  }
  let pairs: Set<number> | undefined;
  let heirs: Set<number> | undefined;
  const R = state.realmAlive.length;
  return {
    ruled,
    borders(a, b) {
      if (pairs === undefined) {
        pairs = new Set();
        const pm = world.provinces;
        const owner = state.provinceOwner;
        for (let p = 0; p < owner.length; p++) {
          const x = owner[p]!;
          if (x < 0) continue;
          for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
            const y = owner[pm.adjacency[i]!]!;
            if (y >= 0 && y !== x) pairs.add(x * R + y);
          }
        }
      }
      return pairs.has(a * R + b);
    },
    heirs() {
      if (heirs === undefined) {
        heirs = new Set();
        const kin = kinOf(ctx, fam);
        for (let realm = 0; realm < R; realm++) {
          if (state.realmAlive[realm] !== 1) continue;
          const law = ctx.society.history.realms[realm]!.law;
          const heir = heirUnder(law, state.realmRuler[realm]!, kin, year, () => 0.5);
          if (heir >= 0) heirs.add(heir);
        }
      }
      return heirs;
    },
  };
}

/** The km between the capitals of two realms (0 when one has none). */
function capitalKm(ctx: SimContext, a: number, b: number): number {
  const mesh = ctx.world.geography.mesh;
  const ca = seatOf(ctx, a).cell;
  const cb = seatOf(ctx, b).cell;
  if (ca < 0 || cb < 0) return 0;
  return kmApart(mesh, ca, cb);
}

/**
 * How good a match `a` and `b` are for their houses: with each ruling a realm, 2 when the realms
 * share a border, 1 when they hold the same faith, minus the km between their capitals / 1000;
 * 0 when either house rules none.
 */
function matchScore(ctx: SimContext, y: Year, a: number, b: number): number {
  const chars = ctx.society.history.characters;
  const ra = y.ruled.get(chars.get(a)!.dynasty);
  const rb = y.ruled.get(chars.get(b)!.dynasty);
  if (ra === undefined || rb === undefined || ra === rb) return 0;
  const fa = ctx.state.realmReligion[ra] ?? -1;
  const faith = fa >= 0 && fa === ctx.state.realmReligion[rb] ? MARKET.sameFaith : 0;
  return (
    (y.borders(ra, rb) ? MARKET.neighbour : 0) + faith - capitalKm(ctx, ra, rb) / MARKET.kmPerPoint
  );
}

/**
 * A royal marriage: both houses rule a realm, and either partner rules or is an heir, or it seals
 * a peace; the matches of their kin are no matter between realms. A `royal-marriage` event at the
 * husband's realm's capital, notable but for a peace that weds others; its subjects are the
 * husband, the wife, their two houses, then the `marriage` treaty it records between the two
 * realms (made at a peace, it cites the peace first and has its war). A ruler's daughter then
 * brings, with chance 0.2, a province of her parent's realm bordering the husband's as her
 * dowry, when that realm keeps at least 6 provinces and the province is not its capital's
 * (`province-transferred`, causes the marriage and `dowry`).
 */
function royalMarriage(
  ctx: SimContext,
  fam: Family,
  y: Year,
  husband: number,
  wife: number,
  year: number,
  marriage: number,
  peace?: { event: number; war: number },
): void {
  const chars = ctx.society.history.characters;
  const rh = y.ruled.get(chars.get(husband)!.dynasty)!;
  const rw = y.ruled.get(chars.get(wife)!.dynasty)!;
  const seat = seatOf(ctx, rh);
  const neighbours = y.borders(rh, rw);
  const notable =
    fam.rules.has(husband) || fam.rules.has(wife) || y.heirs().has(husband) || y.heirs().has(wife);
  if (!notable && peace === undefined) return;
  const cause: Cause = {
    kind: "condition",
    code: "royal-marriage",
    province: seat.province,
    realm: rh,
    people: ctx.society.history.realms[rh]!.people,
    value: neighbours ? 1 : 0,
  };
  const treaty = recordTreaty(ctx, "marriage", year, [rh, rw], { war: peace?.war ?? -1 });
  ctx.society.history.marriages[marriage]!.treaty = treaty.id;
  const event = ctx.log.add({
    year,
    type: "royal-marriage",
    province: seat.province,
    cell: seat.cell,
    realms: [rh, rw],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes: peace === undefined ? [cause] : [{ kind: "event", event: peace.event }, cause],
    effects: [],
    notable,
    subjects: [
      { kind: "character", id: husband },
      { kind: "character", id: wife },
      { kind: "dynasty", id: chars.get(husband)!.dynasty },
      { kind: "dynasty", id: chars.get(wife)!.dynasty },
      { kind: "treaty", id: treaty.id },
    ],
  });

  const w = chars.get(wife)!;
  const giver = fam.rules.get(w.father) ?? fam.rules.get(w.mother);
  if (giver === undefined || giver === rh || !neighbours) return;
  const rng = ctx.rng("marriage");
  if (!rng.chance(MARKET.dowryChance)) return;
  const owned = ownedProvinces(ctx, giver);
  if (owned.length - 1 < MARKET.dowryKeep) return;
  const { state, world } = ctx;
  const pm = world.provinces;
  const capital = seatOf(ctx, giver).province;
  const options = owned.filter((p) => {
    if (p === capital || state.occupiedBy[p]! >= 0) return false;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      if (state.provinceOwner[pm.adjacency[i]!] === rh) return true;
    }
    return false;
  });
  if (options.length === 0) return;
  const province = rng.pick(options);
  setOwner(state, province, rh);
  state.provinceUnrest[province] = 0;
  ctx.log.add({
    year,
    type: "province-transferred",
    province,
    cell: pm.provinces[province]!.seat,
    realms: [rh, giver],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [province],
    causes: [
      { kind: "event", event },
      {
        kind: "condition",
        code: "dowry",
        province,
        realm: giver,
        people: ctx.society.history.realms[giver]!.people,
        value: wife,
      },
    ],
    effects: [{ kind: "owner", province, realm: rh }],
    notable: true,
    subjects: [
      { kind: "character", id: wife },
      { kind: "character", id: husband },
    ],
  });
}

/** Alive, unmarried and in nobody's prison; who has laid down a crown marries no more. */
const free = (ctx: SimContext, fam: Family, id: number): boolean =>
  alive(ctx.society.history.characters.get(id)!) &&
  spouseOf(ctx, fam, id) < 0 &&
  !fam.left.has(id) &&
  !isHeld(fam, id);

/**
 * The marriage system, every year after the characters: in the circle's order, each unmarried
 * adult under 55 marries with chance 0.3 (0.2 after a spouse's death). The candidates are the
 * circle's unmarried adults of the other sex and of a dynasty other than theirs, at most 15
 * years apart in age, of a land that theirs has known for a century (`haveHeard`) and not their
 * `closeKin` (who can be of another house: a brother who
 * founded a cadet branch, the children of a queen's second husband); the best `matchScore` of up
 * to 12 of them, drawn at random, is taken (the first on a tie), else a spouse new to the history
 * (`marryNewcomer`). A match between two ruling houses is a royal marriage (`royalMarriage`).
 * Draws from the "marriage" stream.
 */
export function createMarriageSystem(): HistorySystem {
  return {
    name: "marriage",
    every: 1,
    step(ctx, year) {
      const fam = familyOf(ctx);
      const rng = ctx.rng("marriage");
      const chars = ctx.society.history.characters;
      const circle = circleOf(ctx, fam);
      const single = (id: number): boolean => {
        const c = chars.get(id)!;
        return free(ctx, fam, id) && ageAt(c, year) >= ADULT_AGE;
      };
      const pool = circle
        .map((m) => m.id)
        .filter((id) => chars.get(id)!.dynasty >= 0 && single(id));
      const wed = new Set<number>();
      let y: Year | undefined;
      for (const { id, home } of circle) {
        if (wed.has(id) || !single(id) || ageAt(chars.get(id)!, year) >= MARKET.maxAge) continue;
        const chance = widowed(ctx, fam, id) ? MARKET.widowedChance : MARKET.chance;
        if (!rng.chance(chance)) continue;
        const c = chars.get(id)!;
        const age = ageAt(c, year);
        const options = pool.filter((o) => {
          const x = chars.get(o)!;
          return (
            !wed.has(o) &&
            x.sex !== c.sex &&
            x.dynasty !== c.dynasty &&
            Math.abs(ageAt(x, year) - age) <= MARKET.ageGap &&
            !closeKin(x, c) &&
            haveHeard(ctx, c.birthProvince, x.birthProvince, "marriage", year)
          );
        });
        wed.add(id);
        if (options.length === 0) {
          marryNewcomer(ctx, id, home, year);
          continue;
        }
        for (let i = 0; i < Math.min(MARKET.sample, options.length); i++) {
          const j = rng.int(i, options.length - 1);
          [options[i], options[j]] = [options[j]!, options[i]!];
        }
        y ??= yearOf(ctx, fam, year);
        let best = options[0]!;
        let bestScore = -Infinity;
        for (const o of options.slice(0, MARKET.sample)) {
          const score = matchScore(ctx, y, id, o);
          if (score > bestScore) {
            best = o;
            bestScore = score;
          }
        }
        wed.add(best);
        const marriage = marry(ctx, fam, id, best, year);
        for (const [a, b] of [
          [id, best],
          [best, id],
        ] as const) {
          if (fam.rules.has(a)) addRole(chars.get(b)!, "consort");
        }
        const [husband, wife] = c.sex === "male" ? [id, best] : [best, id];
        if (y.ruled.has(chars.get(husband)!.dynasty) && y.ruled.has(chars.get(wife)!.dynasty)) {
          royalMarriage(ctx, fam, y, husband, wife, year, marriage);
        }
      }
    },
  };
}

/** The chance that a peace between two ruling houses with partners to offer seals it with a marriage. */
export const PEACE_MARRIAGE_CHANCE = 0.2;

/**
 * At the peace `event` that ended war `war` between realms `a` and `b` (both alive): with chance
 * 0.2 (from `rng`, the war's stream), an unmarried adult of each realm's ruling house under 55,
 * of opposite sexes, at most 15 years apart, not close kin and of lands that have known each other
 * for a century (the closest in age, then the lowest ids), marry at once in a royal marriage caused by the peace, whose treaty has the war.
 * Nothing when either house has no such partner.
 */
export function peaceMarriage(
  ctx: SimContext,
  a: number,
  b: number,
  year: number,
  event: number,
  war: number,
  rng: Prng,
): void {
  const chars = ctx.society.history.characters;
  const fam = familyOf(ctx);
  const da = chars.get(ctx.state.realmRuler[a]!)?.dynasty ?? -1;
  const db = chars.get(ctx.state.realmRuler[b]!)?.dynasty ?? -1;
  if (da < 0 || db < 0 || da === db) return;
  const unmarried = (d: number): number[] =>
    [...(fam.members.get(d) ?? [])]
      .filter((id) => {
        const c = chars.get(id)!;
        const age = ageAt(c, year);
        return free(ctx, fam, id) && age >= ADULT_AGE && age < MARKET.maxAge;
      })
      .sort((x, y) => x - y);
  const ours = unmarried(da);
  const theirs = unmarried(db);
  if (ours.length === 0 || theirs.length === 0 || !rng.chance(PEACE_MARRIAGE_CHANCE)) return;
  let pair: [number, number] | undefined;
  let gap = Infinity;
  for (const x of ours) {
    for (const z of theirs) {
      const [cx, cz] = [chars.get(x)!, chars.get(z)!];
      if (cx.sex === cz.sex || closeKin(cx, cz)) continue;
      if (!haveMet(ctx, cx.birthProvince, cz.birthProvince, "marriage", year)) continue;
      const d = Math.abs(cx.born - cz.born);
      if (d <= MARKET.ageGap && d < gap) {
        gap = d;
        pair = [x, z];
      }
    }
  }
  if (pair === undefined) return;
  const [x, z] = pair;
  const marriage = marry(ctx, fam, x, z, year);
  for (const [p, q] of [
    [x, z],
    [z, x],
  ] as const) {
    if (fam.rules.has(p)) addRole(chars.get(q)!, "consort");
  }
  const [husband, wife] = chars.get(x)!.sex === "male" ? [x, z] : [z, x];
  royalMarriage(ctx, fam, yearOf(ctx, fam, year), husband, wife, year, marriage, { event, war });
}
