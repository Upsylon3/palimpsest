import {
  chooseRegent,
  isGreat,
  keepRegency,
  realmCondition,
  rngOfReigns,
  strikeDown,
} from "./characters";
import { heirUnder, kinOf } from "./dynasties";
import {
  addRole,
  alive,
  canGovern,
  familyOf,
  realmEvent,
  seatOf,
  spouseOf,
  type Captivity,
  type Family,
  type Fate,
} from "./family";
import { setOwner } from "./owned";
import { ownedProvinces } from "./realms";
import type { SimContext } from "./simulate";
import { incomeOf } from "./trade";
import { ADULT_AGE, ageAt, type Cause, type Effect, type War } from "./types";

/** What may befall a ruler who leads an army: the chance of each at a battle, or on the way to one. */
export const FIELD = {
  /** The beaten ruler falls... */
  falls: 0.06,
  /** ...or is taken prisoner. */
  taken: 0.06,
  /** The victor falls in the hour of victory. */
  victorFalls: 0.008,
  /** The ship that carries a ruler to a war across the sea goes down. */
  drowns: 0.05,
} as const;

/** How captivity ends. The chances are for a year, the sums in years of what the realm earns. */
export const PRISON = {
  /** Nobody is held longer. */
  years: 8,
  dies: 0.07,
  escapes: 0.04,
  /** The ransom asked, the least that is taken, and the chance that a realm that can pays it. */
  ransom: [2, 6],
  least: 1.5,
  pays: 0.4,
  /** A captor may want a province at the border instead, and a realm too poor to pay gives one... */
  wantsLand: 0.05,
  cedes: 0.3,
  /** ...while it keeps so many. */
  keeps: 3,
  /** The terms of a lost war set the ruler free, too. */
  terms: 0.6,
} as const;

const chance = (ctx: SimContext, p: number): boolean => rngOfReigns(ctx).chance(p);
const because = (event: number): Cause => ({ kind: "event", event });

/** The captivity of the ruler of `realm`, undefined when nobody holds them. */
export const captivityOf = (ctx: SimContext, realm: number): Captivity | undefined =>
  familyOf(ctx).captives.get(realm);

/**
 * Who governs `realm` while its grown ruler is held: the heir of age, the consort, or whoever
 * would govern for a child.
 */
function governorFor(ctx: SimContext, fam: Family, realm: number, ruler: number, year: number) {
  const { characters, realms } = ctx.society.history;
  const fit = (id: number): boolean =>
    id >= 0 &&
    alive(characters.get(id)!) &&
    ageAt(characters.get(id)!, year) >= ADULT_AGE &&
    !fam.rules.has(id) &&
    !fam.left.has(id);
  const heir = heirUnder(realms[realm]!.law, ruler, kinOf(ctx, fam), year, () => 0.5);
  if (fit(heir)) return heir;
  const consort = spouseOf(ctx, fam, ruler);
  if (fit(consort)) return consort;
  return chooseRegent(ctx, fam, realm, ruler, fam.lateRuler[realm] ?? -1, year);
}

/**
 * The ruler of `realm` is taken in `battle` of `war` by `captor` (`ruler-captured`). They keep the
 * throne, and a regent of age governs until they are free or dead.
 */
export function takeRuler(
  ctx: SimContext,
  realm: number,
  captor: number,
  year: number,
  battle: number,
  war: number,
): void {
  const { state, society } = ctx;
  const fam = familyOf(ctx);
  const { characters, reigns } = society.history;
  const ruler = state.realmRuler[realm]!;
  const regent = governorFor(ctx, fam, realm, ruler, year);
  const reign = reigns[fam.reignOf[realm]!]!;
  // Whoever governed for the ruler as a child does so no more.
  if (reign.regent >= 0 && reign.regencyEnd < 0) reign.regencyEnd = year;
  state.realmRegent[realm] = regent;
  addRole(characters.get(regent)!, "regent");
  const { province, cell } = ctx.log.events.get(battle)!;
  const event = ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "ruler-captured",
    province,
    cell,
    realms: [realm, captor],
    wars: [war],
    causes: [because(battle)],
    effects: [{ kind: "regent", realm, character: regent }],
    subjects: [ruler, regent].map((id) => ({ kind: "character", id })),
    notable: true,
  });
  fam.regencyEvent[realm] = event;
  fam.captives.set(realm, { ruler, captor, since: year, event });
  // Who governed elsewhere for a child does so no more.
  state.realmRegent.forEach((r, other) => {
    if (r === ruler && other !== realm && !fam.captives.has(other))
      keepRegency(ctx, fam, other, year);
  });
}

/**
 * The one way out of captivity but death: whoever is held of `realm` is free from `year` on, for
 * `causes` (`ruler-freed`). A ruler who still has the throne governs again.
 */
export function freeRuler(ctx: SimContext, realm: number, year: number, causes: Cause[]): void {
  const fam = familyOf(ctx);
  const held = fam.captives.get(realm);
  if (held === undefined) return;
  fam.captives.delete(realm);
  const { state } = ctx;
  const returns = state.realmAlive[realm] === 1 && state.realmRuler[realm] === held.ruler;
  const effects: Effect[] = [];
  const subjects = [held.ruler];
  if (returns) {
    subjects.push(state.realmRegent[realm]!);
    state.realmRegent[realm] = -1;
    effects.push({ kind: "regent", realm, character: -1 });
  }
  const realms = [realm, held.captor].filter((r) => state.realmAlive[r] === 1);
  ctx.log.add({
    ...realmEvent(ctx, returns ? realm : realms.at(-1)!, year),
    type: "ruler-freed",
    realms,
    causes: [...causes, because(held.event)],
    effects,
    subjects: subjects.map((id) => ({ kind: "character", id })),
    notable: returns && isGreat(ctx, realm),
  });
}

/**
 * `realm` fell by `event`: whoever holds its ruler has no more use for them, and those it held
 * itself walk free.
 */
export function fallFrees(ctx: SimContext, realm: number, year: number, event: number): void {
  freeRuler(ctx, realm, year, [because(event)]);
  for (const [other, { captor }] of [...familyOf(ctx).captives]) {
    if (captor === realm) freeRuler(ctx, other, year, [because(event)]);
  }
}

/** `war` ended in `event`: a peace sets the rulers held by either side free, those of the loser not always. */
export function peaceFrees(ctx: SimContext, war: War, year: number, event: number): void {
  const { attacker, defender, outcome } = war;
  const loser = outcome === "attacker" ? defender : outcome === "defender" ? attacker : -1;
  for (const [realm, other] of [
    [attacker, defender],
    [defender, attacker],
  ] as const) {
    if (captivityOf(ctx, realm)?.captor !== other) continue;
    const sworn = ctx.state.realmOverlord[realm] === other;
    if (realm !== loser || sworn || chance(ctx, PRISON.terms))
      freeRuler(ctx, realm, year, [because(event)]);
  }
}

/** Provinces `realm` could give `to` for its ruler: at their border, not its seat, held by no enemy. */
function ransomLands(ctx: SimContext, realm: number, to: number): number[] {
  const { state, world } = ctx;
  const pm = world.provinces;
  const owned = ownedProvinces(ctx, realm);
  if (owned.length <= PRISON.keeps) return [];
  const seat = seatOf(ctx, realm).province;
  return owned.filter((p) => {
    if (p === seat || state.occupiedBy[p]! >= 0) return false;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      if (state.provinceOwner[pm.adjacency[i]!] === to) return true;
    }
    return false;
  });
}

/** `realm` gives `province` for its ruler (`province-transferred`, cause `ransom-land`). */
function cede(ctx: SimContext, realm: number, held: Captivity, province: number, year: number) {
  const { state, world } = ctx;
  setOwner(state, province, held.captor);
  state.provinceUnrest[province] = 0;
  return ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "province-transferred",
    province,
    cell: world.provinces.provinces[province]!.seat,
    realms: [held.captor, realm],
    provinces: [province],
    causes: [because(held.event), realmCondition(ctx, realm, "ransom-land", held.ruler)],
    effects: [{ kind: "owner", province, realm: held.captor }],
    subjects: [{ kind: "character", id: held.ruler }],
    notable: true,
  });
}

/**
 * A year for the ruler of `realm` in the hands of another, who may die there, escape, or be bought
 * free with silver or with land; after eight years they are let go for whatever there is. Returns
 * how the reign ended when they are dead, else null. Whoever governed and died is replaced.
 */
export function yearInPrison(ctx: SimContext, realm: number, year: number): Fate | null {
  const { state, society } = ctx;
  const fam = familyOf(ctx);
  const { characters } = society.history;
  const held = fam.captives.get(realm)!;
  const ruler = characters.get(held.ruler)!;
  if (alive(ruler) && chance(ctx, PRISON.dies)) strikeDown(ctx, ruler.id, year);
  if (!alive(ruler)) {
    fam.captives.delete(realm);
    return { out: "captivity", cause: because(held.event) };
  }
  const bold = ruler.traits.includes("brave") ? 2 : 1;
  if (chance(ctx, PRISON.escapes * bold)) {
    freeRuler(ctx, realm, year, [realmCondition(ctx, realm, "escape", year - held.since)]);
    return null;
  }
  const income = incomeOf(state, realm);
  const asked = rngOfReigns(ctx).int(PRISON.ransom[0], PRISON.ransom[1]);
  const price = Math.min(asked * income, state.realmWealth[realm]!);
  const enough = income > 0 && price >= PRISON.least * income;
  if (enough && chance(ctx, PRISON.pays)) {
    state.realmWealth[realm]! -= price;
    state.realmWealth[held.captor]! += price;
    const worth = Math.round(price / income);
    freeRuler(ctx, realm, year, [realmCondition(ctx, realm, "ransom", worth)]);
    return null;
  }
  const lands = ransomLands(ctx, realm, held.captor);
  if (lands.length > 0 && chance(ctx, enough ? PRISON.wantsLand : PRISON.cedes)) {
    const given = cede(ctx, realm, held, rngOfReigns(ctx).pick(lands), year);
    freeRuler(ctx, realm, year, [because(given)]);
    return null;
  }
  if (year - held.since >= PRISON.years) {
    freeRuler(ctx, realm, year, [realmCondition(ctx, realm, "long-captivity", year - held.since)]);
    return null;
  }
  const regent = state.realmRegent[realm]!;
  if (canGovern(fam, characters.get(regent)!)) return null;
  const next = governorFor(ctx, fam, realm, held.ruler, year);
  addRole(characters.get(next)!, "regent");
  state.realmRegent[realm] = next;
  ctx.log.add({
    ...realmEvent(ctx, realm, year),
    type: "regency",
    causes: [because(held.event)],
    effects: [{ kind: "regent", realm, character: next }],
    subjects: [held.ruler, regent, next].map((id) => ({ kind: "character", id })),
  });
  return null;
}
