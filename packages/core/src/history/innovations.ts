import { Biome } from "../biomes/biomes";
import { RIVER_MIN_DISCHARGE } from "../hydrology/rivers";
import { touchesSea } from "../land/land";
import type { Prng } from "../rng/prng";
import { haveMet } from "./circles";
import { craftLand, craftOf, madeIn } from "./crafts";
import { eventsThisYear, latestEvent } from "./log";
import { provincesOf } from "./owned";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { TRADE_INTERVAL } from "./trade";
import {
  LANDMARK_STATE,
  REALM_FOUNDINGS,
  warSides,
  type Cause,
  type Effect,
  type EventType,
  type History,
  type HistoryEvent,
} from "./types";

/** The innovations, in catalogue order: an innovation's index is its bit in `realmInnovations`. */
export type InnovationId =
  | "heavy-plough"
  | "watermill"
  | "horse-collar"
  | "three-field"
  | "windmill"
  | "mounted-warfare"
  | "stone-castle"
  | "cog"
  | "lateen-sail"
  | "compass"
  | "astrolabe"
  | "gunpowder"
  | "bastion"
  | "carrack"
  | "treadle-loom"
  | "glassblowing"
  | "silk-weaving"
  | "sugar-refining"
  | "papermaking"
  | "porcelain"
  | "printing-press";

export interface InnovationDef {
  id: InnovationId;
  /** Its name, as a page title. */
  name: string;
  /** Its name in running text, with its article ("the heavy plough", "gunpowder"). */
  phrase: string;
  /** The era year (`eraYear`) from which it can appear or be adopted. */
  era: number;
  /** What a realm must know first. Each comes earlier in the catalogue. */
  requires: InnovationId[];
  /** Its time comes up to so many era years after `era`, another number in each world. */
  late?: number;
  /** Those who know it keep it to themselves, until `SECRET_REALMS` realms do. */
  secret?: true;
}

/**
 * The catalogue, append-only: the order is the bit index. Gunpowder serves siege and ships' guns
 * only; there are no hand firearms.
 */
export const INNOVATIONS: readonly InnovationDef[] = [
  { id: "heavy-plough", name: "Heavy plough", phrase: "the heavy plough", era: 250, requires: [] },
  { id: "watermill", name: "Watermill", phrase: "the watermill", era: 400, requires: [] },
  { id: "horse-collar", name: "Horse collar", phrase: "the horse collar", era: 550, requires: [] },
  {
    id: "three-field",
    name: "Three-field rotation",
    phrase: "the three-field rotation",
    era: 700,
    requires: ["heavy-plough"],
  },
  { id: "windmill", name: "Windmill", phrase: "the windmill", era: 900, requires: ["watermill"] },
  {
    id: "mounted-warfare",
    name: "Mounted warfare",
    phrase: "mounted warfare",
    era: 300,
    requires: [],
  },
  { id: "stone-castle", name: "Stone castle", phrase: "the stone castle", era: 600, requires: [] },
  { id: "cog", name: "Cog", phrase: "the cog", era: 800, requires: [] },
  { id: "lateen-sail", name: "Lateen sail", phrase: "the lateen sail", era: 900, requires: [] },
  { id: "compass", name: "Compass", phrase: "the compass", era: 1100, requires: ["lateen-sail"] },
  { id: "astrolabe", name: "Astrolabe", phrase: "the astrolabe", era: 1250, requires: ["compass"] },
  { id: "gunpowder", name: "Gunpowder", phrase: "gunpowder", era: 1300, requires: [] },
  {
    id: "bastion",
    name: "Bastion",
    phrase: "the bastion",
    era: 1380,
    requires: ["gunpowder", "stone-castle"],
  },
  {
    id: "carrack",
    name: "Carrack",
    phrase: "the carrack",
    era: 1400,
    requires: ["cog", "compass"],
  },
  // What towns make (`crafts.ts`).
  {
    id: "treadle-loom",
    name: "Treadle loom",
    phrase: "the treadle loom",
    era: 200,
    requires: [],
    late: 700,
  },
  {
    id: "glassblowing",
    name: "Glassblowing",
    phrase: "glassblowing",
    era: 100,
    requires: [],
    late: 900,
  },
  {
    id: "silk-weaving",
    name: "Silk weaving",
    phrase: "silk weaving",
    era: 100,
    requires: [],
    late: 1300,
    secret: true,
  },
  {
    id: "sugar-refining",
    name: "Sugar refining",
    phrase: "sugar refining",
    era: 400,
    requires: [],
    late: 1000,
  },
  {
    id: "papermaking",
    name: "Papermaking",
    phrase: "papermaking",
    era: 300,
    requires: [],
    late: 1100,
  },
  {
    id: "porcelain",
    name: "Porcelain",
    phrase: "porcelain",
    era: 500,
    requires: [],
    late: 1000,
    secret: true,
  },
  {
    id: "printing-press",
    name: "Printing press",
    phrase: "the printing press",
    era: 1100,
    requires: ["papermaking"],
    late: 600,
  },
];

/** A secret is one no more once so many living realms know it. */
export const SECRET_REALMS = 4;

/** The index (bit) of each innovation. */
export const INNOVATION = Object.fromEntries(INNOVATIONS.map((d, i) => [d.id, i])) as Record<
  InnovationId,
  number
>;

/** What those who watch the sky are good for. */
const OF_SKY: ReadonlySet<InnovationId> = new Set(["compass", "astrolabe"]);

/** The innovation knobs (docs/CALIBRATION.md). */
export const INNOVATION_RULES = {
  /** Yearly chance that an innovation first appears in a realm that can make it. */
  appear: 0.004,
  /** Yearly chance of adopting it per neighbouring realm that knows it, at most `neighbours` of them... */
  neighbour: 0.02,
  neighbours: 3,
  /** ...plus this times the share of the realm's foreign trade done with realms that know it... */
  trade: 0.03,
  /** ...plus this when its overlord or a vassal knows it. */
  overlord: 0.01,
  /** A realm with a standing school makes one so many times as readily, and adopts it so many times. */
  school: { appear: 2, adopt: 1.5 },
  /** So does one that watches the sky, for the two that steer by it. */
  sky: { appear: 2, adopt: 1.5 },
  /** The first this many adopters of an innovation get a notable event. */
  notableAdopters: 3,
  /** Ships and instruments appear with a seafaring people and a port of this many... */
  seafaring: 0.5,
  port: 5000,
  /** ...gunpowder in a city of this many... */
  city: 10000,
  /** ...mounted warfare among a people this martial in horse country (`horseLand`)... */
  martial: 0.5,
  /** ...castles in a realm that fought a war in the last this many years. */
  warYears: 50,
  /** A bride who comes from a realm that knows a secret tells it in her new home this often. */
  bride: 0.08,
  /** A province is dry below this mean yearly precipitation, mm, or open country from this share. */
  dryMm: 500,
  plains: 0.5,
} as const;

/**
 * The era clock: the year, slowed down for histories longer than 1 500 years so the age of
 * sail still comes near their present (`year x min(1, 1500 / historyYears)`).
 */
export function eraYear(year: number, historyYears: number): number {
  return historyYears > 1500 ? (year * 1500) / historyYears : year;
}

/** True when realm `realm` knows innovation `id` (never for -1). */
export function knows(
  state: { realmInnovations: ArrayLike<number> },
  realm: number,
  id: InnovationId,
): boolean {
  return realm >= 0 && ((state.realmInnovations[realm] ?? 0) & (1 << INNOVATION[id])) !== 0;
}

const has = (bits: number, id: InnovationId): boolean => (bits & (1 << INNOVATION[id])) !== 0;

/** True when `bits` hold everything innovation `i` requires. */
export function requirementsMet(bits: number, i: number): boolean {
  return INNOVATIONS[i]!.requires.every((r) => has(bits, r));
}

/**
 * Per province, what its land offers the innovations: a river; dry or open country (`windy`);
 * open country, half its area grassland, shrubland or savanna (`open`).
 */
interface LandInfo {
  river: Uint8Array;
  windy: Uint8Array;
  open: Uint8Array;
}

const lands = new WeakMap<object, LandInfo>();
const OPEN: readonly number[] = [Biome.TemperateGrassland, Biome.Shrubland, Biome.Savanna];

/** `LandInfo` of a world, worked out once. */
export function landOf(world: Pick<SimContext["world"], "geography" | "provinces">): LandInfo {
  const cached = lands.get(world.provinces);
  if (cached !== undefined) return cached;
  const g = world.geography;
  const pm = world.provinces.provinces;
  const river = new Uint8Array(pm.length);
  const windy = new Uint8Array(pm.length);
  const plains = new Uint8Array(pm.length);
  pm.forEach((p, id) => {
    let area = 0;
    let rain = 0;
    let open = 0;
    for (const c of p.cells) {
      const a = g.mesh.area[c]!;
      area += a;
      rain += a * g.precipitation[c]!;
      if (OPEN.includes(g.biome[c]!)) open += a;
      if (g.hydrology.discharge[c]! >= RIVER_MIN_DISCHARGE) river[id] = 1;
    }
    if (area > 0 && open / area >= INNOVATION_RULES.plains) plains[id] = 1;
    if (area > 0 && (rain / area < INNOVATION_RULES.dryMm || plains[id] === 1)) windy[id] = 1;
  });
  const out = { river, windy, open: plains };
  lands.set(world.provinces, out);
  return out;
}

/**
 * Whether province `p` is horse country: its people herds, or it is open country, whoever lives
 * there.
 */
export function horseLand(
  ctx: Pick<SimContext, "world" | "society" | "state">,
  p: number,
): boolean {
  if (p < 0) return false;
  const people = ctx.state.provincePeople[p]!;
  if (people >= 0 && ctx.society.peoples[people]!.culture.subsistence === "herding") return true;
  return landOf(ctx.world).open[p] === 1;
}

/** The innovations that make land feed more people. */
const CAPACITY_BITS =
  (1 << INNOVATION["heavy-plough"]) |
  (1 << INNOVATION["three-field"]) |
  (1 << INNOVATION["horse-collar"]) |
  (1 << INNOVATION.watermill) |
  (1 << INNOVATION.windmill);

/**
 * How much more province `p` feeds under an owner knowing `bits`: x1.15 the heavy plough, x1.10
 * three-field rotation and x1.05 the horse collar for a farming people; x1.05 the watermill on a
 * river and x1.05 the windmill in dry or open country.
 */
export function capacityFactor(
  world: Pick<SimContext["world"], "geography" | "provinces">,
  p: number,
  subsistence: string,
  bits: number,
): number {
  if ((bits & CAPACITY_BITS) === 0) return 1;
  const land = landOf(world);
  let f = 1;
  if (subsistence === "farming") {
    if (has(bits, "heavy-plough")) f *= 1.15;
    if (has(bits, "three-field")) f *= 1.1;
    if (has(bits, "horse-collar")) f *= 1.05;
  }
  if (has(bits, "watermill") && land.river[p] === 1) f *= 1.05;
  if (has(bits, "windmill") && land.windy[p] === 1) f *= 1.05;
  return f;
}

/**
 * The shift in the attacker's odds of a battle from what the two sides know: +0.1 for an
 * attacker with mounted warfare that rules from horse country; 0.1 toward whichever side holds the province
 * when it has stone castles, only 0.05 against an enemy with gunpowder unless the holder has
 * bastions.
 */
export function innovationEdge(o: {
  mountedAttacker: boolean;
  holderAttacks: boolean;
  castle: boolean;
  enemyGunpowder: boolean;
  bastion: boolean;
}): number {
  let edge = o.mountedAttacker ? 0.1 : 0;
  if (o.castle) {
    const help = o.enemyGunpowder && !o.bastion ? 0.05 : 0.1;
    edge += o.holderAttacks ? help : -help;
  }
  return edge;
}

/** Sea cost per km under `bits`: x0.8 the cog, x0.85 the lateen sail, x0.7 the carrack. */
export function shipFactor(bits: number): number {
  let f = 1;
  if (has(bits, "cog")) f *= 0.8;
  if (has(bits, "lateen-sail")) f *= 0.85;
  if (has(bits, "carrack")) f *= 0.7;
  return f;
}

/** How far a ship may cross the open sea under `bits`: 1 500 km with the compass, 3 000 with the astrolabe. */
export function openSeaKm(bits: number): number {
  return has(bits, "astrolabe") ? 3000 : has(bits, "compass") ? 1500 : 0;
}

/** The working state of the innovations system, per run. */
interface Work {
  /** Per province, its owner at the end of last year. */
  ownerOf: Int32Array;
  /** Per innovation, how many realms adopted it by contact. */
  adopters: number[];
  /** Per innovation, the era year from which it can appear in this world (`InnovationDef.late`). */
  from: number[];
}

const works = new WeakMap<SimState, Work>();

function workOf(ctx: SimContext): Work {
  let w = works.get(ctx.state);
  if (w === undefined) {
    w = {
      ownerOf: Int32Array.from(ctx.state.provinceOwner),
      adopters: INNOVATIONS.map(() => 0),
      from: INNOVATIONS.map(({ era, late }) =>
        late === undefined ? era : era + ctx.rng("innovations").range(0, late),
      ),
    };
    works.set(ctx.state, w);
  }
  return w;
}

/** The innovations that are still secrets, a bit for each (`InnovationRecord.out`). */
export function secretsNow(h: Pick<History, "innovations">): number {
  let out = 0;
  INNOVATIONS.forEach((def, i) => {
    if (def.secret === true && h.innovations[i]!.out < 0) out |= 1 << i;
  });
  return out;
}

/** Of `bits`, the innovations that go with the land of province `p`: a secret only with its masters. */
function withTheLand(ctx: SimContext, bits: number, p: number): number {
  let secrets = bits & secretsNow(ctx.society.history);
  if (secrets === 0) return bits;
  INNOVATIONS.forEach((_, i) => {
    if ((secrets & (1 << i)) !== 0 && madeIn(ctx, i, p)) secrets &= ~(1 << i);
  });
  return bits & ~secrets;
}

/**
 * What a realm founded on `province` knows from the start: whatever its owner until now knew,
 * nothing on land nobody held, and a secret only where a town of the province lives from it.
 */
export function inheritedInnovations(ctx: SimContext, province: number): number {
  const owner = ctx.state.provinceOwner[province] ?? -1;
  return owner >= 0 ? withTheLand(ctx, ctx.state.realmInnovations[owner] ?? 0, province) : 0;
}

/** The `innovation` effects of every bit of `bits`, in catalogue order. */
export function innovationEffects(realm: number, bits: number): Effect[] {
  const out: Effect[] = [];
  INNOVATIONS.forEach((_, i) => {
    if ((bits & (1 << i)) !== 0) out.push({ kind: "innovation", realm, innovation: i });
  });
  return out;
}

const contact = (realm: number, province: number, kind: number): Cause => ({
  kind: "condition",
  code: "contact",
  province,
  realm,
  people: -1,
  value: kind,
});

/** Contact kinds, the `value` of a `contact` cause. */
export const CONTACT = { border: 0, trade: 1, overlord: 2, land: 3 } as const;

/** The seat province of realm `r`, else its first province. */
function seatOf(ctx: SimContext, r: number): number {
  const cap = ctx.society.history.settlements[ctx.state.realmCapital[r] ?? -1];
  if (cap !== undefined) return cap.province;
  return ctx.state.provinceOwner.indexOf(r);
}

function teach(ctx: SimContext, realm: number, i: number): void {
  ctx.state.realmInnovations[realm] = (ctx.state.realmInnovations[realm] ?? 0) | (1 << i);
}

/**
 * A realm that took a province this year learns what the province's owner at the end of last
 * year knew, its craftsmen and farmers with it: no province feeds fewer people for changing hands,
 * and what a fallen realm knew is not lost (`innovation-adopted`, cause `contact` of kind land).
 * A secret comes only with a town that lives from it.
 */
function learnLand(ctx: SimContext, w: Work, year: number): void {
  const { state } = ctx;
  const pm = ctx.world.provinces.provinces;
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const now = state.provinceOwner[p]!;
    const before = w.ownerOf[p]!;
    if (now < 0 || before < 0 || now === before) continue;
    let missing = state.realmInnovations[before]! & ~state.realmInnovations[now]!;
    if (missing !== 0) missing = withTheLand(ctx, missing, p);
    INNOVATIONS.forEach((_, i) => {
      if ((missing & (1 << i)) === 0) return;
      teach(ctx, now, i);
      ctx.log.add({
        year,
        type: "innovation-adopted",
        province: p,
        cell: pm[p]!.seat,
        realms: [now],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: [],
        causes: [contact(before, p, CONTACT.land)],
        effects: [{ kind: "innovation", realm: now, innovation: i }],
        notable: false,
        subjects: [],
        actor: -1,
      });
    });
  }
}

/** Per province, this year: a town or city stands in it, a city of 10 000, a port of 5 000. */
interface Facts {
  town: Uint8Array;
  city: Uint8Array;
  port: Uint8Array;
}

/** Per settlement id, 1 when it stands on the sea, worked out once per run (a site never moves). */
const seaside = new WeakMap<SimState, number[]>();

/** The `Facts` of every province now, from one pass over the settlements. */
function factsOf(ctx: SimContext): Facts {
  const { state } = ctx;
  const g = ctx.world.geography;
  const n = state.provinceOwner.length;
  let coast = seaside.get(state);
  if (coast === undefined) seaside.set(state, (coast = []));
  const settlements = ctx.society.history.settlements;
  for (let i = coast.length; i < settlements.length; i++) {
    coast.push(touchesSea(g, settlements[i]!.cell) ? 1 : 0);
  }
  const out = { town: new Uint8Array(n), city: new Uint8Array(n), port: new Uint8Array(n) };
  for (const s of ctx.society.history.settlements) {
    if (state.settlementAlive[s.id] !== 1) continue;
    const people = state.settlementPopulation[s.id]!;
    if (state.settlementRole[s.id]! >= 1) out.town[s.province] = 1;
    if (people >= INNOVATION_RULES.city) out.city[s.province] = 1;
    if (people >= INNOVATION_RULES.port && coast[s.id] === 1) out.port[s.province] = 1;
  }
  return out;
}

/**
 * Whether innovation `i` can first appear in province `p` (which has people): farming for the
 * ploughs, collar and rotation; a river and a town for the watermill; dry or open country for
 * the windmill; a martial people in horse country for mounted warfare; a city of 10 000 for gunpowder and the
 * printing press; a town on land with what it takes for whatever towns make (`craftLand`); a realm
 * at war in the last 50 years for castles and bastions; a seafaring people and a port of 5 000
 * for ships and instruments.
 */
function suits(ctx: SimContext, i: number, p: number, facts: Facts, warred: Set<number>): boolean {
  const { state, society } = ctx;
  const people = state.provincePeople[p]!;
  const culture = society.peoples[people]!.culture;
  const R = INNOVATION_RULES;
  const craft = craftOf(INNOVATIONS[i]!.id);
  if (craft !== undefined) return facts.town[p] === 1 && craftLand(ctx.world, craft, p);
  switch (INNOVATIONS[i]!.id) {
    case "heavy-plough":
    case "three-field":
    case "horse-collar":
      return culture.subsistence === "farming";
    case "watermill":
      return landOf(ctx.world).river[p] === 1 && facts.town[p] === 1;
    case "windmill":
      return landOf(ctx.world).windy[p] === 1;
    case "mounted-warfare":
      return (
        horseLand(ctx, p) && (state.peopleCulture[people * 3 + 1] ?? culture.martial) >= R.martial
      );
    case "gunpowder":
    case "printing-press":
      return facts.city[p] === 1;
    case "stone-castle":
    case "bastion":
      return warred.has(state.provinceOwner[p]!);
    default:
      return (
        (state.peopleCulture[people * 3] ?? culture.seafaring) >= R.seafaring && facts.port[p] === 1
      );
  }
}

/** The realms that fought a war in the last `warYears` years. */
function warringRealms(ctx: SimContext, year: number): Set<number> {
  const out = new Set<number>();
  for (const w of ctx.society.history.wars) {
    if (w.ended >= 0 && w.ended < year - INNOVATION_RULES.warYears) continue;
    const [a, d] = warSides(w);
    for (const r of [...a, ...d]) out.add(r);
  }
  return out;
}

/**
 * Each innovation whose era has come and that has not appeared yet appears, at most once a year,
 * in the first living realm (by id) that knows what it requires, has a province that suits it
 * (`suits`) and draws `appear` (twice as likely with a school that stands): a notable `innovation-appeared` (cause `suitable-land`, whose
 * value is the innovation).
 */
function appear(ctx: SimContext, w: Work, rng: Prng, year: number, era: number): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const pm = ctx.world.provinces.provinces;
  let facts: Facts | undefined;
  let warred: Set<number> | undefined;
  let schools: Map<number, number> | undefined;
  let skies: Map<number, number> | undefined;
  const R = INNOVATION_RULES;
  INNOVATIONS.forEach((_, i) => {
    if (h.innovations[i]!.year >= 0 || era < w.from[i]!) return;
    facts ??= factsOf(ctx);
    warred ??= warringRealms(ctx, year);
    schools ??= standingIn(ctx, "school");
    skies ??= standingIn(ctx, "observatory");
    const isOfSky = OF_SKY.has(INNOVATIONS[i]!.id);
    // Per realm, its most populous province that suits the innovation.
    const best = new Int32Array(state.realmAlive.length).fill(-1);
    for (let p = 0; p < state.provinceOwner.length; p++) {
      const r = state.provinceOwner[p]!;
      if (r < 0 || state.provincePeople[p]! < 0 || !suits(ctx, i, p, facts, warred)) continue;
      const b = best[r]!;
      if (b < 0 || state.provincePopulation[p]! > state.provincePopulation[b]!) best[r] = p;
    }
    for (let r = 0; r < state.realmAlive.length; r++) {
      const p = best[r]!;
      if (p < 0 || state.realmAlive[r] !== 1) continue;
      const taught = schools.get(r);
      const watched = isOfSky ? skies.get(r) : undefined;
      if (!requirementsMet(state.realmInnovations[r]!, i)) continue;
      const helped =
        (taught === undefined ? 1 : R.school.appear) * (watched === undefined ? 1 : R.sky.appear);
      if (!rng.chance(R.appear * helped)) continue;
      teach(ctx, r, i);
      h.innovations[i] = { innovation: i, year, realm: r, province: p, out: -1 };
      ctx.log.add({
        year,
        type: "innovation-appeared",
        province: p,
        cell: pm[p]!.seat,
        realms: [r],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: [],
        causes: [
          { kind: "condition", code: "suitable-land", province: p, realm: r, people: -1, value: i },
          ...schooling(ctx, r, taught),
          ...schooling(ctx, r, watched, "stargazers"),
        ],
        effects: [{ kind: "innovation", realm: r, innovation: i }],
        notable: true,
        subjects: [],
        actor: -1,
      });
      return;
    }
  });
}

/** The realms with a landmark of `kind` that stands, each with its first one. */
function standingIn(ctx: SimContext, kind: "school" | "observatory"): Map<number, number> {
  const { state, society } = ctx;
  const out = new Map<number, number>();
  for (const l of society.history.landmarks) {
    if (l.kind !== kind || state.landmarkState[l.id] !== LANDMARK_STATE.standing) continue;
    const realm = state.provinceOwner[l.province]!;
    if (realm >= 0 && !out.has(realm)) out.set(realm, l.id);
  }
  return out;
}

/** What a realm's school or observatory had to do with an innovation, when it has one (the value). */
const schooling = (
  ctx: SimContext,
  realm: number,
  school: number | undefined,
  code: "school" | "stargazers" = "school",
): Cause[] =>
  school === undefined
    ? []
    : [
        {
          kind: "condition",
          code,
          province: ctx.society.history.landmarks[school]!.province,
          realm,
          people: -1,
          value: school,
        },
      ];

/** Whether `realm` does not know innovation `i` yet, but knows all that it requires. */
export function canLearn(ctx: SimContext, realm: number, i: number): boolean {
  const bits = ctx.state.realmInnovations[realm]!;
  return (bits & (1 << i)) === 0 && requirementsMet(bits, i);
}

/** Teaches `realm` innovation `i` in `settlement`, for this cause, if it does not know it yet. */
export function learn(
  ctx: SimContext,
  realm: number,
  i: number,
  settlement: number,
  cause: Cause | Cause[],
  year: number,
): void {
  if ((ctx.state.realmInnovations[realm]! & (1 << i)) !== 0) return;
  teach(ctx, realm, i);
  const { province } = ctx.society.history.settlements[settlement]!;
  ctx.log.add({
    year,
    type: "innovation-adopted",
    province,
    cell: ctx.world.provinces.provinces[province]!.seat,
    realms: [realm],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes: Array.isArray(cause) ? cause : [cause],
    effects: [{ kind: "innovation", realm, innovation: i }],
    notable: (secretsNow(ctx.society.history) & (1 << i)) !== 0,
    subjects: [],
    actor: -1,
  });
}

/** What brings an innovation to a realm: it learns it, or is founded where it is known. */
const LEARNING: ReadonlySet<EventType> = new Set([
  "innovation-appeared",
  "innovation-adopted",
  ...REALM_FOUNDINGS,
]);

const FIRST_MADE: ReadonlySet<EventType> = new Set(["innovation-appeared"]);

/** The latest event that brought innovation `i` to `realm`, or to any realm. */
export function latestLearning(ctx: SimContext, i: number, realm = -1): HistoryEvent | undefined {
  return latestEvent(ctx.log, LEARNING, (e) =>
    e.effects.some(
      (f) => f.kind === "innovation" && f.innovation === i && (realm < 0 || f.realm === realm),
    ),
  );
}

/**
 * The event that tells how `realm` came by innovation `i`: it learned it, or if it was founded where
 * that was known already, somebody made it for the first time.
 */
export function storyOfLearning(
  ctx: SimContext,
  i: number,
  realm: number,
): HistoryEvent | undefined {
  const own = latestLearning(ctx, i, realm);
  return own?.type.startsWith("innovation-")
    ? own
    : latestEvent(ctx.log, FIRST_MADE, (e) =>
        e.effects.some((f) => f.kind === "innovation" && f.innovation === i),
      );
}

/**
 * The realms across the land borders and short sea links (at most 400 km) of realm `r`'s
 * provinces, ascending; `stamp` (one entry per realm) marks those seen, with `mark`.
 */
function neighboursOf(
  ctx: SimContext,
  provinces: readonly number[],
  r: number,
  stamp: Int32Array,
  mark: number,
): number[] {
  const pm = ctx.world.provinces;
  const owner = ctx.state.provinceOwner;
  const out: number[] = [];
  const see = (q: number): void => {
    const b = owner[q]!;
    if (b < 0 || b === r || stamp[b] === mark) return;
    stamp[b] = mark;
    out.push(b);
  };
  for (const p of provinces) {
    for (let k = pm.adjacencyStart[p]!; k < pm.adjacencyStart[p + 1]!; k++) see(pm.adjacency[k]!);
    for (let k = pm.seaLinkStart[p]!; k < pm.seaLinkStart[p + 1]!; k++) {
      if (pm.seaKm[k]! <= 400) see(pm.seaLinks[k]!);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * Per realm, the volume of its open routes to each other realm this interval; not of those to lands
 * that it has known for less than 20 years.
 */
function tradeOf(ctx: SimContext, year: number): Map<number, Map<number, number>> {
  const { state } = ctx;
  const h = ctx.society.history;
  const k = Math.floor(year / TRADE_INTERVAL);
  const out = new Map<number, Map<number, number>>();
  const add = (a: number, b: number, v: number): void => {
    let m = out.get(a);
    if (m === undefined) out.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + v);
  };
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k] ?? 0;
    const a = state.provinceOwner[h.settlements[r.from]!.province]!;
    const b = state.provinceOwner[h.settlements[r.to]!.province]!;
    if (!(v > 0) || a < 0 || b < 0 || a === b) continue;
    if (
      !haveMet(
        ctx,
        h.settlements[r.from]!.province,
        h.settlements[r.to]!.province,
        "knowledge",
        year,
      )
    )
      continue;
    add(a, b, v);
    add(b, a, v);
  }
  return out;
}

/**
 * Each living realm that does not know an innovation that has appeared, whose era has come and
 * whose requirements it knows, adopts it with chance `neighbour x min(3, neighbours that know it)
 * + trade x the share of its foreign trade done with knowers + overlord x [its overlord or a
 * vassal knows it]`, 1.5 times that with a school that stands (cause `school`): an `innovation-adopted` (cause `contact`, naming the neighbour, the trading
 * partner or the overlord or vassal it came from), notable for the first 3 adopters. A secret
 * (`secretsNow`) does not spread so. What a realm
 * adopts this year is taught to others only from next year.
 */
function spread(ctx: SimContext, w: Work, rng: Prng, year: number, era: number): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const R = INNOVATION_RULES;
  const known = Array.from(state.realmInnovations);
  // The innovations that have appeared and whose era has come; nothing to do if all know them.
  let open = 0;
  INNOVATIONS.forEach((def, i) => {
    if (h.innovations[i]!.year >= 0 && era >= def.era) open |= 1 << i;
  });
  open &= ~secretsNow(h);
  const learners: number[] = [];
  for (let r = 0; r < state.realmAlive.length; r++) {
    if (state.realmAlive[r] === 1 && (open & ~known[r]!) !== 0) learners.push(r);
  }
  if (learners.length === 0) return;
  const schools = standingIn(ctx, "school");
  const skies = standingIn(ctx, "observatory");
  const stamp = new Int32Array(state.realmAlive.length).fill(-1);
  const trade = tradeOf(ctx, year);
  const vassals = new Map<number, number[]>();
  for (let r = 0; r < state.realmOverlord.length; r++) {
    const o = state.realmOverlord[r]!;
    if (o >= 0 && state.realmAlive[r] === 1) (vassals.get(o) ?? vassals.set(o, []).get(o)!).push(r);
  }
  for (const r of learners) {
    const around = neighboursOf(ctx, provincesOf(state, r), r, stamp, r);
    INNOVATIONS.forEach((_, i) => {
      const bit = 1 << i;
      if ((open & bit) === 0 || (state.realmInnovations[r]! & bit) !== 0) return;
      if (!requirementsMet(state.realmInnovations[r]!, i)) return;
      const knowing = (o: number): boolean => o >= 0 && (known[o]! & bit) !== 0;
      const near = around.filter(knowing);
      const partners = trade.get(r);
      let total = 0;
      let withKnowers = 0;
      let partner = -1;
      for (const [o, v] of partners ?? []) {
        total += v;
        if (!knowing(o)) continue;
        withKnowers += v;
        if (
          partner < 0 ||
          v > partners!.get(partner)! ||
          (v === partners!.get(partner) && o < partner)
        ) {
          partner = o;
        }
      }
      const kin = [state.realmOverlord[r]!, ...(vassals.get(r) ?? [])].filter(knowing);
      const taught = schools.get(r);
      const watched = OF_SKY.has(INNOVATIONS[i]!.id) ? skies.get(r) : undefined;
      const chance =
        (R.neighbour * Math.min(R.neighbours, near.length) +
          (total > 0 ? (R.trade * withKnowers) / total : 0) +
          (kin.length > 0 ? R.overlord : 0)) *
        (taught === undefined ? 1 : R.school.adopt) *
        (watched === undefined ? 1 : R.sky.adopt);
      if (!(chance > 0) || !rng.chance(chance)) return;
      const [source, kind] =
        near.length > 0
          ? [near[0]!, CONTACT.border]
          : partner >= 0
            ? [partner, CONTACT.trade]
            : [kin[0]!, CONTACT.overlord];
      teach(ctx, r, i);
      const p = seatOf(ctx, r);
      ctx.log.add({
        year,
        type: "innovation-adopted",
        province: p,
        cell: p >= 0 ? ctx.world.provinces.provinces[p]!.seat : -1,
        realms: [r],
        peoples: [],
        settlements: [],
        wars: [],
        provinces: [],
        causes: [
          contact(source, p, kind),
          ...schooling(ctx, r, taught),
          ...schooling(ctx, r, watched, "stargazers"),
        ],
        effects: [{ kind: "innovation", realm: r, innovation: i }],
        notable: w.adopters[i]! < R.notableAdopters,
        subjects: [],
        actor: -1,
      });
      w.adopters[i] = w.adopters[i]! + 1;
    });
  }
}

const WEDDINGS: ReadonlySet<EventType> = new Set(["royal-marriage"]);

/**
 * A bride out of a realm that knows a secret may tell it in the one she marries into: an
 * `innovation-adopted` whose causes are the wedding and `secret-married` (its value is the bride).
 */
function brides(ctx: SimContext, rng: Prng, year: number): void {
  const { state } = ctx;
  const secrets = secretsNow(ctx.society.history);
  if (secrets === 0) return;
  for (const id of eventsThisYear(ctx.log, year, WEDDINGS)) {
    const { realms, subjects } = ctx.log.events.get(id)!;
    const [home, hers] = realms as [number, number];
    const told = secrets & state.realmInnovations[hers]! & ~state.realmInnovations[home]!;
    const seat = state.realmAlive[home] === 1 ? state.realmCapital[home]! : -1;
    if (told === 0 || seat < 0) continue;
    INNOVATIONS.forEach((_, i) => {
      if ((told & (1 << i)) === 0 || !rng.chance(INNOVATION_RULES.bride)) return;
      const { province } = ctx.society.history.settlements[seat]!;
      const bride: Cause = {
        kind: "condition",
        code: "secret-married",
        province,
        realm: hers,
        people: -1,
        value: subjects[1]!.id,
      };
      learn(ctx, home, i, seat, [{ kind: "event", event: id }, bride], year);
    });
  }
}

/** What four living realms know is a secret no more (`secret-out`), and spreads like the rest. */
function letOut(ctx: SimContext, year: number): void {
  const { state, society } = ctx;
  const h = society.history;
  const secrets = secretsNow(h);
  INNOVATIONS.forEach((_, i) => {
    if ((secrets & (1 << i)) === 0 || h.innovations[i]!.year < 0) return;
    const knowing = h.realms.filter(
      (r) => state.realmAlive[r.id] === 1 && (state.realmInnovations[r.id]! & (1 << i)) !== 0,
    );
    if (knowing.length < SECRET_REALMS) return;
    h.innovations[i]!.out = year;
    // The last of them to learn it let it out.
    const last = latestLearning(ctx, i)!;
    ctx.log.add({
      year,
      type: "secret-out",
      province: last.province,
      cell: last.cell,
      realms: [last.realms[0]!],
      peoples: [],
      settlements: [],
      wars: [],
      provinces: [],
      causes: [{ kind: "event", event: last.id }],
      effects: [{ kind: "secret", innovation: i }],
      notable: true,
    });
  });
}

/**
 * The innovations system, every year after all the others (it sees the year's conquests and new
 * realms), drawing from `history.innovations`: realms learn the land they took, then innovations
 * appear, brides tell secrets, what four realms know is let out, and what is no secret spreads. The era is `eraYear` of the year.
 */
export function createInnovationSystem(): HistorySystem {
  return {
    name: "innovations",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("innovations");
      const w = workOf(ctx);
      const era = eraYear(year, ctx.world.settings.historyYears);
      learnLand(ctx, w, year);
      appear(ctx, w, rng, year, era);
      brides(ctx, rng, year);
      letOut(ctx, year);
      spread(ctx, w, rng, year, era);
      w.ownerOf.set(ctx.state.provinceOwner);
    },
  };
}
