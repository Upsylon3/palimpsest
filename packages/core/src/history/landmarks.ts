import { placeOf } from "../geometry/place";
import { conceptsOf } from "../language/concepts";
import type { Concept } from "../language/concepts";
import { coinName } from "../language/names";
import { isForest, touchesSea } from "../land/land";
import type { Prng } from "../rng/prng";
import { asksAt } from "./asks";
import { captivityOf } from "./captivity";
import { actorOf } from "./characters";
import { familyOf } from "./family";
import { nameRemainingHeights } from "./features";
import { habitsOf, type Habits } from "./habits";
import { eraYear, knows, landOf } from "./innovations";
import { eventsThisYear } from "./log";
import { canalCourse } from "./canals";
import { ASPECT_CONCEPT } from "./religion";
import { legsIn, roadCourse, roadOpen } from "./roads";
import { livingSettlements, type SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext, SimState } from "./simulate";
import { noteWork } from "./standing";
import { incomeOf, routeMin } from "./trade";
import { traitFactor } from "./traits";
import { ASKS, GOVERNMENT, LANDMARK_STATE, type Ask } from "./types";
import type {
  Cause,
  ConditionCode,
  Effect,
  EventType,
  HistoryEvent,
  Landmark,
  LandmarkKind,
  LandmarkStateCode,
  Reign,
  Subject,
} from "./types";

/** Every kind of landmark, in a fixed order (stats, tests). */
export const LANDMARK_KINDS: readonly LandmarkKind[] = [
  "standing-stones",
  "shrine",
  "temple",
  "monastery",
  "hillfort",
  "castle",
  "palace",
  "walls",
  "bridge",
  "lighthouse",
  "tomb",
  "school",
  "statue",
  "arena",
  "observatory",
  "inn",
  "dike",
  "aqueduct",
  "canal",
];

/** Per kind, its cost as a multiple of the builder's yearly income, and the years the work takes. */
export const LANDMARK_COST: Readonly<Record<LandmarkKind, { wealth: number; years: number }>> = {
  shrine: { wealth: 0.5, years: 2 },
  "standing-stones": { wealth: 0.5, years: 2 },
  hillfort: { wealth: 1, years: 3 },
  bridge: { wealth: 2, years: 5 },
  monastery: { wealth: 2, years: 8 },
  lighthouse: { wealth: 2, years: 6 },
  castle: { wealth: 4, years: 10 },
  walls: { wealth: 4, years: 12 },
  temple: { wealth: 5, years: 20 },
  tomb: { wealth: 3, years: 6 },
  palace: { wealth: 6, years: 15 },
  school: { wealth: 3, years: 6 },
  inn: { wealth: 0.5, years: 2 },
  statue: { wealth: 1, years: 3 },
  observatory: { wealth: 3, years: 5 },
  arena: { wealth: 4, years: 8 },
  dike: { wealth: 1.5, years: 4 },
  aqueduct: { wealth: 5, years: 10 },
  canal: { wealth: 6, years: 14 },
};

/**
 * The kinds that came later: how often a realm thinks of one, against `LANDMARK_RULES.start`, and
 * the habit of the world that goes with it. They come on top of the others, which are drawn apart,
 * so that no school or temple is lost to an inn.
 */
const LATER: readonly (readonly [LandmarkKind, number, keyof Habits])[] = [
  ["statue", 0.3, "statues"],
  ["arena", 0.12, "games"],
  ["observatory", 0.18, "sky"],
  ["inn", 0.35, "inns"],
  // Whoever saw the sea in the streets does not wait long.
  ["dike", 1.5, "dikes"],
  ["aqueduct", 0.14, "aqueducts"],
  ["canal", 1.2, "canals"],
];

export const LANDMARK_RULES = {
  /** The yearly chance that a realm starts a project, times `traitFactor(ruler, "build")` and the habit... */
  start: 0.008,
  /** ...and times this for a temple state, which spends what the pilgrims bring. */
  priests: 3,
  /** Walls and forts answer wars against the realm in the last this many years. */
  threatYears: 30,
  /** Walls go up around a city of at least this many people. */
  wallsCity: 10000,
  /** A lighthouse goes up at a port among this share of the busiest (by route volume). */
  portShare: 0.1,
  /** A bridge goes up where open routes carry so many times what makes one (`routeMin`). */
  bridgeTrade: 8,
  /** A city of at least so many people can pay the teachers of a realm, from this era on (`eraYear`). */
  schoolCity: 15000,
  /** Where the faith asks everybody to read, so few will do, and a realm has up to two. */
  schoolTown: 6000,
  schoolsOfReaders: 2,
  schoolEra: 300,
  /** An arena goes up in a city of at least so many people. */
  arenaCity: 20000,
  /** A tower to watch the sky from goes up beside a school that stands, from this era on (`eraYear`). */
  skyEra: 700,
  /**
   * A statue shows a ruler who won a war in the last so many years, or one who seeks glory and has
   * reigned so long, in a town of so many people at least...
   */
  statueWar: 5,
  statueReign: 10,
  statueTown: 1500,
  /** ...and is pulled down when another realm takes the town, or when somebody of another house takes the throne by force. */
  pulled: 0.7,
  toppled: 0.6,
  /** An inn is left empty when merchants no longer go the great road that it stands on. */
  emptied: 0.6,
  /**
   * A dike goes up where the sea came into a town of so many people at least within living memory,
   * and an aqueduct for a city of so many, from this era on (`eraYear`), from land so much higher (m)
   * near by. Besiegers cut one with this chance.
   */
  dikeYears: 50,
  dikeTown: 1000,
  waterCity: 18000,
  /**
   * A canal is dug from this era on, where open routes carry so many times what makes one
   * (`routeMin`).
   */
  canalEra: 250,
  canalTrade: 2,
  waterEra: 300,
  waterRise: 40,
  cut: 0.35,
  /** A faith without images has its courts pull down the statues of their rulers with this chance. */
  broken: 0.8,
  /**
   * A tomb honours a ruler who reigned at least this many years, fewer where people raise mounds
   * over their dead, more where they burn them. Where the birds have them there is none...
   */
  tombReign: 30,
  tombOfMounds: 20,
  tombOfAshes: 40,
  /** ...and is begun within this many years of the death. */
  tombYears: 20,
  /** Standing stones are raised only before this era (`eraYear`). */
  stonesEra: 300,
  /** The chance a standing landmark is damaged when its settlement is sacked... */
  sacked: 0.7,
  /** ...and for castles and walls, which a siege that breaks through can damage too. */
  sackedFort: 0.9,
  breached: 0.4,
  /** The chance one in open country is damaged when its province is taken in battle, and a fort there. */
  overrun: 0.3,
  overrunFort: 0.5,
  /** The chance a great fire damages one, as a factor of the share of the houses it burns: they are of stone. */
  burnt: 0.5,
  /** The chance a flood carries off a bridge in a province it strikes. */
  bridge: 0.3,
  /** The yearly chance a standing landmark whose builder realm has ended is damaged. */
  neglect: 0.002,
  /**
   * The yearly chance the owner rebuilds a damaged landmark it can pay for and cares for (`cares`;
   * x2 for a temple under a pious ruler).
   */
  rebuild: 0.05,
  /** A landmark damaged this many years is ruined, for good. */
  ruinYears: 100,
  /** A province is rugged (monasteries) when at least this share of its area is hills (800 m) or forest. */
  rugged: 0.5,
  hillMetres: 800,
} as const;

/**
 * The chance a standing landmark of `kind` is damaged when its settlement is sacked, or, one in
 * open country, when its province is taken in battle.
 */
export function sackChance(kind: LandmarkKind, inSettlement = true): number {
  const R = LANDMARK_RULES;
  const fort = kind === "castle" || kind === "walls";
  if (inSettlement) return fort ? R.sackedFort : R.sacked;
  return fort ? R.overrunFort : R.overrun;
}

/** The kinds whose building, and ruin, the chronicle tells as notable: those of 3 incomes or more. */
function notableKind(kind: LandmarkKind): boolean {
  return LANDMARK_COST[kind].wealth >= 3;
}

/** How a landmark of `kind` reads in English: "Temple", "Standing Stones". */
export const LANDMARK_TITLE: Readonly<Record<LandmarkKind, string>> = {
  "standing-stones": "Standing Stones",
  shrine: "Shrine",
  temple: "Temple",
  monastery: "Monastery",
  hillfort: "Hillfort",
  castle: "Castle",
  palace: "Palace",
  walls: "Walls",
  bridge: "Bridge",
  lighthouse: "Lighthouse",
  tomb: "Tomb",
  school: "School",
  statue: "Statue",
  arena: "Arena",
  observatory: "Observatory",
  inn: "Inn",
  dike: "Dike",
  aqueduct: "Aqueduct",
  canal: "Canal",
};

/** Per province, whether its land is rugged (hills or forest), worked out once per world. */
const ruggedness = new WeakMap<object, Uint8Array>();

function ruggedOf(world: SimContext["world"]): Uint8Array {
  const known = ruggedness.get(world.provinces);
  if (known !== undefined) return known;
  const g = world.geography;
  const out = new Uint8Array(world.provinces.provinces.length);
  world.provinces.provinces.forEach((p, id) => {
    let area = 0;
    let rough = 0;
    for (const c of p.cells) {
      const a = g.mesh.area[c]!;
      area += a;
      if (g.elevation[c]! >= LANDMARK_RULES.hillMetres || isForest(g.biome[c]!)) rough += a;
    }
    if (area > 0 && rough / area >= LANDMARK_RULES.rugged) out[id] = 1;
  });
  ruggedness.set(world.provinces, out);
  return out;
}

/** The highest land cell of a province (a hillfort's hill, a monastery's retreat) but for a volcano. */
function highestCell(world: SimContext["world"], province: number): number {
  const g = world.geography;
  let best = world.provinces.provinces[province]!.seat;
  for (const c of world.provinces.provinces[province]!.cells) {
    if (g.elevation[c]! > g.elevation[best]! && !g.volcanoes.includes(c)) best = c;
  }
  return best;
}

/** The cell of a province where its river runs strongest (a bridge's crossing). */
function riverCell(world: SimContext["world"], province: number): number {
  const d = world.geography.hydrology.discharge;
  let best = world.provinces.provinces[province]!.seat;
  for (const c of world.provinces.provinces[province]!.cells) if (d[c]! > d[best]!) best = c;
  return best;
}

/** Per cell, the river through it with the most water at its end (-1 for none), worked out once per world. */
const riverCells = new WeakMap<object, Int32Array>();

export function riverOfCell(world: SimContext["world"]): Int32Array {
  const g = world.geography;
  const known = riverCells.get(g);
  if (known !== undefined) return known;
  const out = new Int32Array(g.elevation.length).fill(-1);
  const rivers = g.hydrology.rivers;
  for (const r of rivers) {
    for (const c of r.cells) {
      const was = out[c]!;
      if (was < 0 || r.dischargeAtEnd > rivers[was]!.dischargeAtEnd) out[c] = r.id;
    }
  }
  riverCells.set(g, out);
  return out;
}

/** The working state of the landmarks system, per run. */
interface Work {
  /** Per province, its owner at the end of last year. */
  ownerOf: Int32Array;
  /** Per landmark, the year it was last damaged, and the event that did it. */
  damagedIn: number[];
  damageEvent: number[];
  /** Per landmark, the event that began it. */
  begunEvent: number[];
  /** The rulers already honoured with a tomb, and with a statue. */
  entombed: Set<number>;
  shown: Set<number>;
  /** Per realm, the last war it won: the peace, its year and who ruled then. */
  won: Map<number, { event: number; year: number; ruler: number }>;
  /** Per settlement, the last flood that came in from the sea. */
  drowned: Map<number, { event: number; year: number }>;
}

const works = new WeakMap<SimState, Work>();

function workOf(ctx: SimContext): Work {
  let w = works.get(ctx.state);
  if (w === undefined) {
    w = {
      ownerOf: Int32Array.from(ctx.state.provinceOwner),
      damagedIn: [],
      damageEvent: [],
      begunEvent: [],
      entombed: new Set(),
      shown: new Set(),
      won: new Map(),
      drowned: new Map(),
    };
    works.set(ctx.state, w);
  }
  return w;
}

/** True while a landmark is there to be used or mended (building, standing or damaged). */
function present(state: SimState, id: number): boolean {
  const s = state.landmarkState[id]!;
  return s >= LANDMARK_STATE.building && s <= LANDMARK_STATE.damaged;
}

/** A project a realm could begin: what, where, why. */
interface Project {
  kind: LandmarkKind;
  province: number;
  settlement: number;
  cell: number;
  religion: number;
  code: ConditionCode;
  /** The condition's realm and value. */
  realm: number;
  value: number;
  causes: Cause[];
  subjects: Subject[];
  /** For a tomb or a statue, the ruler it honours. */
  ruler: number;
  /** For a canal, the cells it runs through. */
  course: number[];
}

const because = (code: ConditionCode, province: number, realm: number, value: number): Cause => ({
  kind: "condition",
  code,
  province,
  realm,
  people: -1,
  value,
});

/** A project with nothing but a condition for its reason. */
const project = (
  kind: LandmarkKind,
  province: number,
  settlement: number,
  cell: number,
  code: ConditionCode,
  realm: number,
  value: number,
): Project => ({
  kind,
  province,
  settlement,
  cell,
  religion: -1,
  code,
  realm,
  value,
  causes: [because(code, province, realm, value)],
  subjects: [],
  ruler: -1,
  course: [],
});

const ABANDONED: ReadonlySet<EventType> = new Set(["settlement-abandoned"]);
const PEACE: ReadonlySet<EventType> = new Set(["peace"]);
const SILENT: ReadonlySet<EventType> = new Set(["road-fell"]);
/** After these a statue may be pulled down: new lords in its province, or a new house on the throne. */
const UPSETS: ReadonlySet<EventType> = new Set(["province-conquered", "revolt", "usurpation"]);
/** And after these, when a court comes to a faith that forbids images. */
const TURNS: ReadonlySet<EventType> = new Set([
  "realm-converted",
  "religion-schism",
  "council-held",
]);

/** What the faith of a realm's court asks. */
const courtAsks = (ctx: SimContext, realm: number, year: number): readonly Ask[] => {
  const faith = ctx.society.history.religions[ctx.state.realmReligion[realm]!];
  return faith === undefined ? [] : asksAt(faith, year);
};
const BATTLES: ReadonlySet<EventType> = new Set(["battle"]);
const BLOWS: ReadonlySet<EventType> = new Set([
  "siege",
  "settlement-sacked",
  "raid",
  "fire",
  "flood",
  "earthquake",
  "eruption",
]);

/**
 * The chance that `e`, which struck settlement `s` this year (the one of its `effects`), damages a
 * standing landmark of `kind` there: a sack most things, a siege that broke through the walls, an
 * earthquake, an eruption or a raid as much as it destroyed of the place, a fire half as much. Water
 * leaves them standing, but for the dike it broke through. Besiegers cut an aqueduct, even if the
 * town holds.
 */
function blowChance(e: HistoryEvent, effect: Effect, kind: LandmarkKind): number {
  if (effect.kind === "siege") {
    if (kind === "aqueduct") return LANDMARK_RULES.cut;
    const fort = kind === "castle" || kind === "walls";
    return fort && !effect.held ? LANDMARK_RULES.breached : 0;
  }
  if (effect.kind !== "damage" || kind === "standing-stones") return 0;
  if (e.type === "flood") return kind === "dike" && isStorm(e) ? 1 : 0;
  // A bank of earth falls to the sea or with the ground, not to men; arches do not burn.
  if (kind === "dike" && e.type !== "earthquake" && e.type !== "eruption") return 0;
  if (kind === "aqueduct" && e.type === "fire") return 0;
  if (e.type === "settlement-sacked") return sackChance(kind);
  return e.type === "fire" ? effect.share * LANDMARK_RULES.burnt : effect.share;
}

/** Whether a flood came in from the sea. */
const isStorm = (e: HistoryEvent): boolean =>
  e.causes.some((c) => c.kind === "condition" && c.code === "storm");

/** The province of a landmark, and for a canal also the one it leads to. */
const endsOf = (ctx: SimContext, { province, course }: Landmark): number[] =>
  course.length === 0 ? [province] : [province, ctx.world.provinces.provinceOf[course.at(-1)!]!];

/** Sets landmark `id` to `to` and logs it. */
function change(
  ctx: SimContext,
  year: number,
  id: number,
  to: LandmarkStateCode,
  type: EventType,
  causes: Cause[],
  realms: number[],
  notable: boolean,
): number {
  const l = ctx.society.history.landmarks[id]!;
  ctx.state.landmarkState[id] = to;
  if (l.settlement >= 0) noteWork(ctx.state, l.kind, l.settlement, to === LANDMARK_STATE.standing);
  if (to === LANDMARK_STATE.ruined) l.ruined = year;
  return ctx.log.add({
    year,
    type,
    province: l.province,
    cell: l.cell,
    realms: realms.filter((r) => r >= 0 && ctx.state.realmAlive[r] === 1),
    peoples: [],
    settlements: l.settlement >= 0 ? [l.settlement] : [],
    wars: [],
    provinces: endsOf(ctx, l),
    causes,
    effects: [{ kind: "landmark", landmark: id, state: to }],
    notable,
    subjects: [{ kind: "landmark", id }],
  });
}

/** The ruin and damage of the year: abandonment, occupation, neglect and long disrepair. */
function decay(ctx: SimContext, rng: Prng, year: number): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const w = workOf(ctx);
  const R = LANDMARK_RULES;
  const at = new Map<number, number[]>();
  const inSettlement = new Map<number, number[]>();
  h.landmarks.forEach((l, id) => {
    if (!present(state, id)) return;
    (at.get(l.province) ?? at.set(l.province, []).get(l.province)!).push(id);
    if (l.settlement >= 0) {
      (
        inSettlement.get(l.settlement) ?? inSettlement.set(l.settlement, []).get(l.settlement)!
      ).push(id);
    }
  });

  for (const event of eventsThisYear(ctx.log, year, PEACE)) {
    const war = h.wars[ctx.log.events.get(event)!.wars[0]!]!;
    const winner =
      war.outcome === "attacker" ? war.attacker : war.outcome === "defender" ? war.defender : -1;
    if (winner >= 0) w.won.set(winner, { event, year, ruler: state.realmRuler[winner]! });
  }

  // An abandoned settlement leaves its landmarks to ruin.
  for (const e of eventsThisYear(ctx.log, year, ABANDONED)) {
    for (const s of ctx.log.events.get(e)!.settlements) {
      for (const id of inSettlement.get(s) ?? []) {
        if (!present(state, id)) continue;
        const l = h.landmarks[id]!;
        change(
          ctx,
          year,
          id,
          4,
          "landmark-ruined",
          [{ kind: "event", event: e }],
          [],
          notableKind(l.kind),
        );
      }
    }
  }

  const damage = (id: number, causes: Cause[], realms: number[]): void => {
    w.damagedIn[id] = year;
    w.damageEvent[id] = change(ctx, year, id, 3, "landmark-damaged", causes, realms, false);
  };

  // A statue falls with the rule of whoever it shows.
  for (const event of eventsThisYear(ctx.log, year, UPSETS)) {
    const e = ctx.log.events.get(event)!;
    const houseOf = (c: number): number => h.characters.get(c)?.dynasty ?? -1;
    const [usurper, deposed] = e.subjects.map((s) => s.id);
    h.landmarks.forEach((l, id) => {
      if (l.kind !== "statue" || !present(state, id)) return;
      const owner = state.provinceOwner[l.province]!;
      const isToppled =
        e.type === "usurpation"
          ? l.builder === e.realms[0] &&
            owner === l.builder &&
            houseOf(l.builderCharacter) === houseOf(deposed!) &&
            houseOf(l.builderCharacter) !== houseOf(usurper!) &&
            rng.chance(R.toppled)
          : e.provinces.includes(l.province) &&
            owner >= 0 &&
            owner !== l.builder &&
            rng.chance(R.pulled);
      if (!isToppled) return;
      change(ctx, year, id, 4, "landmark-ruined", [{ kind: "event", event }], [owner], true);
    });
  }

  // Nor does it stand where the court has come to a faith without images.
  for (const event of eventsThisYear(ctx.log, year, TURNS)) {
    const e = ctx.log.events.get(event)!;
    h.landmarks.forEach((l, id) => {
      if (l.kind !== "statue" || !present(state, id)) return;
      const owner = state.provinceOwner[l.province]!;
      if (owner < 0) return;
      const isTheirs =
        e.type === "council-held"
          ? state.realmReligion[owner] === e.subjects[0]!.id
          : owner === e.realms[0];
      if (!isTheirs || !courtAsks(ctx, owner, year).includes("no-images")) return;
      if (!rng.chance(R.broken)) return;
      const rule = because("faith-asks", l.province, owner, ASKS.indexOf("no-images"));
      change(ctx, year, id, 4, "landmark-ruined", [{ kind: "event", event }, rule], [owner], true);
    });
  }

  // Nobody stops at the inns of a great road that merchants no longer go.
  for (const event of eventsThisYear(ctx.log, year, SILENT)) {
    const road = ctx.log.events.get(event)!.effects.find((f) => f.kind === "road")?.road;
    h.landmarks.forEach((l, id) => {
      if (l.kind !== "inn" || state.landmarkState[id] !== LANDMARK_STATE.standing) return;
      const why = ctx.log.events.get(w.begunEvent[id]!)!.causes[0]!;
      if (why.kind !== "condition" || why.value !== road || !rng.chance(R.emptied)) return;
      damage(id, [{ kind: "event", event }], []);
    });
  }

  // What struck a settlement this year strikes the landmarks in it, and a flood the bridges near by.
  for (const event of eventsThisYear(ctx.log, year, BLOWS)) {
    const e = ctx.log.events.get(event)!;
    const realms = e.wars.length > 0 ? [e.realms[0]!] : [];
    const cause: Cause = { kind: "event", event };
    const standing = (id: number): boolean => state.landmarkState[id] === LANDMARK_STATE.standing;
    for (const effect of e.effects) {
      if (effect.kind !== "damage" && effect.kind !== "siege") continue;
      for (const id of inSettlement.get(effect.settlement) ?? []) {
        const chance = blowChance(e, effect, h.landmarks[id]!.kind);
        if (standing(id) && chance > 0 && rng.chance(chance)) damage(id, [cause], realms);
      }
    }
    if (e.type !== "flood") continue;
    if (isStorm(e)) for (const s of e.settlements) w.drowned.set(s, { event, year });
    for (const p of e.provinces) {
      for (const id of at.get(p) ?? []) {
        if (h.landmarks[id]!.kind === "bridge" && standing(id) && rng.chance(R.bridge))
          damage(id, [cause], []);
      }
    }
  }

  // Those in open country suffer when their province is taken in battle (the winner is not its owner).
  const sacked = new Set<number>();
  for (const e of eventsThisYear(ctx.log, year, BATTLES)) {
    const b = ctx.log.events.get(e)!;
    const p = b.province;
    const winner = b.realms[0]!;
    if (sacked.has(p) || winner === w.ownerOf[p]) continue;
    sacked.add(p);
    for (const id of at.get(p) ?? []) {
      const l = h.landmarks[id]!;
      if (l.settlement >= 0 || state.landmarkState[id] !== LANDMARK_STATE.standing) continue;
      if (!rng.chance(sackChance(l.kind, false))) continue;
      damage(
        id,
        [
          { kind: "condition", code: "sacked", province: p, realm: winner, people: -1, value: 0 },
          { kind: "event", event: e },
        ],
        [winner],
      );
    }
  }

  h.landmarks.forEach((l, id) => {
    const s = state.landmarkState[id]!;
    // Standing work of a realm that has ended falls into neglect.
    if (s === LANDMARK_STATE.standing && state.realmAlive[l.builder] !== 1) {
      if (!rng.chance(R.neglect)) return;
      const value = year - l.built;
      damage(
        id,
        [
          {
            kind: "condition",
            code: "neglect",
            province: l.province,
            realm: l.builder,
            people: -1,
            value,
          },
        ],
        [],
      );
      return;
    }
    // Damaged a hundred years, it is a ruin for good.
    if (s === LANDMARK_STATE.damaged && year - w.damagedIn[id]! >= R.ruinYears) {
      change(
        ctx,
        year,
        id,
        4,
        "landmark-ruined",
        [
          {
            kind: "condition",
            code: "neglect",
            province: l.province,
            realm: -1,
            people: -1,
            value: year - w.damagedIn[id]!,
          },
          { kind: "event", event: w.damageEvent[id]! },
        ],
        [],
        notableKind(l.kind),
      );
    }
  });
}

/**
 * Whether realm `owner` would mend landmark `l`: a work of faith only for a realm of that faith,
 * a palace, a tomb or a statue only for the realm that built it, a hillfort only for a realm that
 * does not build castles, a bridge, an inn or a canal only while a trade route leads there
 * (`routed`), anything else (castles, walls, lighthouses, arenas) for whoever holds it.
 */
function cares(state: SimState, l: Landmark, owner: number, routed: () => Uint8Array): boolean {
  if (l.religion >= 0) return state.realmReligion[owner] === l.religion;
  if (l.kind === "palace" || l.kind === "tomb" || l.kind === "statue") return owner === l.builder;
  if (l.kind === "hillfort") return !knows(state, owner, "stone-castle");
  if (l.kind === "bridge" || l.kind === "inn" || l.kind === "canal")
    return routed()[l.province] === 1;
  return true;
}

/** Per province, 1 when an open trade route runs through it. */
function routedProvinces(ctx: SimContext): Uint8Array {
  const out = new Uint8Array(ctx.state.provinceOwner.length);
  for (const r of ctx.society.history.routes) {
    if (ctx.state.routeActive[r.id] !== 1) continue;
    for (const p of r.provinces) out[p] = 1;
  }
  return out;
}

/** The cost of a landmark of `kind` to realm `r` now; Infinity for a realm with no income. */
function costOf(ctx: SimContext, kind: LandmarkKind, r: number): number {
  const income = incomeOf(ctx.state, r);
  return income > 0 ? LANDMARK_COST[kind].wealth * income : Infinity;
}

/** Works finished this year, and damaged landmarks their owners mend. */
function mend(ctx: SimContext, rng: Prng, year: number): void {
  const { state } = ctx;
  const h = ctx.society.history;
  const w = workOf(ctx);
  let routes: Uint8Array | undefined;
  const routed = (): Uint8Array => (routes ??= routedProvinces(ctx));
  h.landmarks.forEach((l, id) => {
    const s = state.landmarkState[id]!;
    if (s === LANDMARK_STATE.building && year - l.begun >= LANDMARK_COST[l.kind].years) {
      l.built = year;
      change(
        ctx,
        year,
        id,
        2,
        "landmark-built",
        [{ kind: "event", event: w.begunEvent[id]! }],
        [l.builder],
        notableKind(l.kind),
      );
      // A shrine, temple or ring of stones makes its town a holy site of its faith.
      if (l.religion >= 0 && l.settlement >= 0 && l.kind !== "monastery") {
        const faith = h.religions[l.religion]!;
        if (!faith.holySites.includes(l.settlement)) faith.holySites.push(l.settlement);
      }
      return;
    }
    if (s !== LANDMARK_STATE.damaged || w.damagedIn[id] === year) return;
    const owner = state.provinceOwner[l.province]!;
    if (owner < 0 || state.realmAlive[owner] !== 1 || !cares(state, l, owner, routed)) return;
    const cost = costOf(ctx, l.kind, owner);
    if (!(state.realmWealth[owner]! >= cost)) return;
    const ruler = state.realmRuler[owner]!;
    const pious =
      l.kind === "temple" && ruler >= 0 && h.characters.get(ruler)!.traits.includes("pious");
    if (!rng.chance(LANDMARK_RULES.rebuild * (pious ? 2 : 1))) return;
    state.realmWealth[owner] = state.realmWealth[owner]! - cost;
    change(
      ctx,
      year,
      id,
      2,
      "landmark-rebuilt",
      [{ kind: "event", event: w.damageEvent[id]! }],
      [owner],
      false,
    );
  });
}

/** The provinces of each realm now, ascending. */
function provincesOf(state: SimState): number[][] {
  const out: number[][] = state.realmAlive.map(() => []) as unknown as number[][];
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const o = state.provinceOwner[p]!;
    if (o >= 0) out[o]!.push(p);
  }
  return out;
}

/** What each province and settlement already has (landmarks building, standing or damaged), by kind. */
interface Sites {
  inProvince: Map<number, Set<LandmarkKind>>;
  inSettlement: Map<number, Set<LandmarkKind>>;
}

function sitesOf(ctx: SimContext): Sites {
  const out: Sites = { inProvince: new Map(), inSettlement: new Map() };
  ctx.society.history.landmarks.forEach((l, id) => {
    if (!present(ctx.state, id)) return;
    (
      out.inProvince.get(l.province) ?? out.inProvince.set(l.province, new Set()).get(l.province)!
    ).add(l.kind);
    if (l.settlement >= 0) {
      (
        out.inSettlement.get(l.settlement) ??
        out.inSettlement.set(l.settlement, new Set()).get(l.settlement)!
      ).add(l.kind);
    }
  });
  return out;
}

/** Facts of the world this year that several realms' projects read. */
interface Year {
  sites: Sites;
  owned: number[][];
  /** Per realm, the wars against it begun in the last `threatYears` years, and the latest foe. */
  threats: Map<number, { wars: number; foe: number }>;
  /** Per province, the volume of the open routes through it; and the ports among the busiest. */
  routeVolume: Float64Array;
  busyPorts: Set<number>;
  /** What the usual trade route carries (`routeMin`). */
  usualTrade: number;
  /** Per realm, the reigns that ended in the last `tombYears` years, the latest first. */
  pastReigns: Map<number, Reign[]>;
  /** The schools that stand. */
  schools: Landmark[];
  /** Per realm, its provinces on the way of a great road between two markets, road by road. */
  roadside(): Map<number, { province: number; road: number }[]>;
  /** Per realm, what is carried from one of its provinces to the next (both in one number). */
  carried(): Map<number, Map<number, number>>;
  /** The standing settlements of some provinces, by people, the most first (ties to the lower id). */
  settlementsOf(provinces: readonly number[]): number[];
}

function yearOf(ctx: SimContext, index: SettlementIndex, year: number): Year {
  const { state } = ctx;
  const h = ctx.society.history;
  const threats = new Map<number, { wars: number; foe: number }>();
  for (const war of h.wars) {
    if (year - war.started > LANDMARK_RULES.threatYears) continue;
    const t = threats.get(war.defender) ?? { wars: 0, foe: -1 };
    t.wars++;
    t.foe = war.attacker;
    threats.set(war.defender, t);
  }
  const k = Math.floor(year / 10);
  const routeVolume = new Float64Array(state.provinceOwner.length);
  const portVolume = new Map<number, number>();
  for (const r of h.routes) {
    if (state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k] ?? r.volume[k - 1] ?? 0;
    for (const p of r.provinces) routeVolume[p] = routeVolume[p]! + v;
    for (const s of [r.from, r.to]) portVolume.set(s, (portVolume.get(s) ?? 0) + v);
  }
  const g = ctx.world.geography;
  const ports = [...portVolume]
    .filter(
      ([s, v]) => v > 0 && state.settlementAlive[s] === 1 && touchesSea(g, h.settlements[s]!.cell),
    )
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const top = Math.ceil(ports.length * LANDMARK_RULES.portShare);
  const pastReigns = new Map<number, Reign[]>();
  for (let i = h.reigns.length - 1; i >= 0; i--) {
    const reign = h.reigns[i]!;
    if (reign.end < 0 || year - reign.end > LANDMARK_RULES.tombYears) continue;
    const list = pastReigns.get(reign.realm);
    if (list === undefined) pastReigns.set(reign.realm, [reign]);
    else list.push(reign);
  }
  let roadside: Map<number, { province: number; road: number }[]> | undefined;
  let carried: Map<number, Map<number, number>> | undefined;
  return {
    roadside: () => (roadside ??= roadsideIn(ctx, year)),
    carried: () => (carried ??= carriedIn(ctx, year)),
    usualTrade: routeMin(ctx.world, state.provincePopulation),
    pastReigns,
    schools: h.landmarks.filter(
      (l) => l.kind === "school" && state.landmarkState[l.id] === LANDMARK_STATE.standing,
    ),
    sites: sitesOf(ctx),
    owned: provincesOf(state),
    threats,
    routeVolume,
    busyPorts: new Set(ports.slice(0, top).map(([s]) => s)),
    settlementsOf: (provinces) =>
      provinces
        .flatMap((p) => livingSettlements(ctx, index, p))
        .sort((a, b) => state.settlementPopulation[b]! - state.settlementPopulation[a]! || a - b),
  };
}

/** The provinces between two markets on the great roads that are open, by the realm that holds them. */
function roadsideIn(
  { state, society }: SimContext,
  year: number,
): Map<number, { province: number; road: number }[]> {
  const h = society.history;
  const out = new Map<number, { province: number; road: number }[]>();
  for (const road of h.roads) {
    if (!roadOpen(road, year)) continue;
    for (const leg of legsIn(h, roadCourse(road, year).stops, year)) {
      if (leg.mode === "sea") continue;
      const ends = [leg.from, leg.to].map((s) => h.settlements[s]!.province);
      for (const province of leg.provinces) {
        if (ends.includes(province)) continue;
        const owner = state.provinceOwner[province]!;
        const list = out.get(owner);
        if (list === undefined) out.set(owner, [{ province, road: road.id }]);
        else list.push({ province, road: road.id });
      }
    }
  }
  return out;
}

/** What the open routes carry between two neighbouring provinces of one realm, by that realm. */
function carriedIn(
  { state, society, world }: SimContext,
  year: number,
): Map<number, Map<number, number>> {
  const out = new Map<number, Map<number, number>>();
  const P = world.provinces.provinces.length;
  const k = Math.floor(year / 10);
  for (const { id, provinces, volume } of society.history.routes) {
    if (state.routeActive[id] !== 1) continue;
    const v = volume[k] ?? volume[k - 1] ?? 0;
    for (let i = 1; i < provinces.length; i++) {
      const [a, b] = [provinces[i - 1]!, provinces[i]!];
      const owner = state.provinceOwner[a]!;
      if (state.provinceOwner[b] !== owner) continue;
      let legs = out.get(owner);
      if (legs === undefined) out.set(owner, (legs = new Map()));
      const leg = Math.min(a, b) * P + Math.max(a, b);
      legs.set(leg, (legs.get(leg) ?? 0) + v);
    }
  }
  return out;
}

/** Every project realm `r` could begin this year, one per kind at most: the best site of each. */
function projectsFor(ctx: SimContext, r: number, year: number, y: Year): Project[] {
  const { state, world } = ctx;
  const h = ctx.society.history;
  const R = LANDMARK_RULES;
  const out: Project[] = [];
  const provinces = y.owned[r]!;
  if (provinces.length === 0) return out;
  const has = (where: Map<number, Set<LandmarkKind>>, id: number, ...kinds: LandmarkKind[]) =>
    kinds.some((k) => where.get(id)?.has(k) === true);
  const towns = y.settlementsOf(provinces);
  const capital = state.realmCapital[r]!;
  const faith = state.realmReligion[r]!;
  const religion = faith >= 0 ? h.religions[faith] : undefined;

  // Holy sites: a temple at a holy site of an organised faith; for a folk faith, standing stones
  // (before era 300) or a shrine at the capital.
  if (religion !== undefined) {
    if (religion.origin !== "folk") {
      for (const s of religion.holySites) {
        const site = h.settlements[s]!;
        if (state.settlementAlive[s] !== 1 || state.provinceOwner[site.province] !== r) continue;
        if (has(y.sites.inSettlement, s, "temple")) continue;
        const p = project("temple", site.province, s, site.cell, "holy-site", r, faith);
        p.religion = faith;
        out.push(p);
        break;
      }
    } else if (capital >= 0 && state.settlementAlive[capital] === 1) {
      const site = h.settlements[capital]!;
      if (!has(y.sites.inSettlement, capital, "shrine", "standing-stones")) {
        const early = eraYear(year, world.settings.historyYears) < R.stonesEra;
        const kind: LandmarkKind = early ? "standing-stones" : "shrine";
        const p = project(kind, site.province, capital, site.cell, "holy-site", r, faith);
        p.religion = faith;
        out.push(p);
      }
    }
    // Remote piety: a monastery of an organised faith in rugged country of that faith.
    if (religion.origin !== "folk") {
      const rugged = ruggedOf(world);
      let best = -1;
      for (const q of provinces) {
        if (
          rugged[q] !== 1 ||
          state.provinceReligion[q] !== faith ||
          state.provincePeople[q]! < 0
        ) {
          continue;
        }
        if (has(y.sites.inProvince, q, "monastery")) continue;
        if (best < 0 || state.provincePopulation[q]! > state.provincePopulation[best]!) best = q;
      }
      if (best >= 0) {
        const p = project(
          "monastery",
          best,
          -1,
          highestCell(world, best),
          "remote-piety",
          r,
          faith,
        );
        p.religion = faith;
        out.push(p);
      }
    }
  }

  // Wars against it: a castle (with stone castles) or a hillfort on the border facing the foe,
  // and walls around its largest city.
  const threat = y.threats.get(r);
  if (threat !== undefined) {
    const fort: LandmarkKind = knows(state, r, "stone-castle") ? "castle" : "hillfort";
    const pm = world.provinces;
    let best = -1;
    let bestFacing = false;
    for (const q of provinces) {
      if (has(y.sites.inProvince, q, "castle", "hillfort")) continue;
      let border = false;
      let facing = false;
      for (let k = pm.adjacencyStart[q]!; k < pm.adjacencyStart[q + 1]!; k++) {
        const o = state.provinceOwner[pm.adjacency[k]!]!;
        if (o >= 0 && o !== r) border = true;
        if (o === threat.foe) facing = true;
      }
      if (!border) continue;
      const better =
        best < 0 ||
        (facing && !bestFacing) ||
        (facing === bestFacing && state.provincePopulation[q]! > state.provincePopulation[best]!);
      if (better) {
        best = q;
        bestFacing = facing;
      }
    }
    if (best >= 0) {
      out.push(
        project(fort, best, -1, highestCell(world, best), "border-threat", threat.foe, threat.wars),
      );
    }
    const city = towns.find(
      (s) =>
        state.settlementPopulation[s]! >= R.wallsCity && !has(y.sites.inSettlement, s, "walls"),
    );
    if (city !== undefined) {
      const site = h.settlements[city]!;
      out.push(
        project("walls", site.province, city, site.cell, "border-threat", threat.foe, threat.wars),
      );
    }
  }

  // Prestige: a palace at the capital, by an ambitious ruler (or regent) of a kingdom or an empire.
  // Prestige is sought by whoever decides (a regent for a child).
  const ruler = actorOf(state, r);
  const government = state.realmGovernment[r]!;
  if (
    ruler >= 0 &&
    h.characters.get(ruler)!.traits.includes("ambitious") &&
    (government === GOVERNMENT.kingdom || government === GOVERNMENT.empire) &&
    capital >= 0 &&
    state.settlementAlive[capital] === 1 &&
    !has(y.sites.inSettlement, capital, "palace")
  ) {
    const site = h.settlements[capital]!;
    const p = project("palace", site.province, capital, site.cell, "prestige", r, government);
    p.subjects = [{ kind: "character", id: ruler }];
    out.push(p);
  }

  // River crossing: a bridge where busy routes cross a river, the busiest such province.
  const river = landOf(world).river;
  const busy = LANDMARK_RULES.bridgeTrade * y.usualTrade;
  let crossing = -1;
  for (const q of provinces) {
    if (river[q] !== 1 || !(y.routeVolume[q]! >= busy) || has(y.sites.inProvince, q, "bridge"))
      continue;
    if (crossing < 0 || y.routeVolume[q]! > y.routeVolume[crossing]!) crossing = q;
  }
  if (crossing >= 0) {
    out.push(
      project(
        "bridge",
        crossing,
        -1,
        riverCell(world, crossing),
        "river-crossing",
        r,
        Math.round(y.routeVolume[crossing]!),
      ),
    );
  }

  // Port traffic: a lighthouse at one of the world's busiest ports.
  const port = towns.find((s) => y.busyPorts.has(s) && !has(y.sites.inSettlement, s, "lighthouse"));
  if (port !== undefined) {
    const site = h.settlements[port]!;
    out.push(project("lighthouse", site.province, port, site.cell, "port-traffic", r, 0));
  }

  // A rich city: a school in the largest of a realm that has none. Where the faith asks everybody
  // to read, a town will do.
  const asks = courtAsks(ctx, r, year);
  const reads = asks.includes("reading");
  const schools = towns.filter((s) => has(y.sites.inSettlement, s, "school")).length;
  if (
    eraYear(year, world.settings.historyYears) >= R.schoolEra &&
    schools < (reads ? R.schoolsOfReaders : 1)
  ) {
    const most = reads ? R.schoolTown : R.schoolCity;
    const city = towns.find(
      (s) => state.settlementPopulation[s]! >= most && !has(y.sites.inSettlement, s, "school"),
    );
    if (city !== undefined) {
      const site = h.settlements[city]!;
      const people = Math.round(state.settlementPopulation[city]!);
      const [code, value] =
        schools === 0 && people >= R.schoolCity
          ? (["rich-city", people] as const)
          : (["faith-asks", ASKS.indexOf("reading")] as const);
      out.push(project("school", site.province, city, site.cell, code, r, value));
    }
  }

  // A great reign: a tomb at the capital for a ruler of 30 years or more, ambitious or pious, who
  // died in the last 20 years.
  const least = asks.includes("mounds")
    ? R.tombOfMounds
    : asks.includes("burned")
      ? R.tombOfAshes
      : R.tombReign;
  if (capital >= 0 && state.settlementAlive[capital] === 1 && !asks.includes("birds")) {
    for (const reign of y.pastReigns.get(r) ?? []) {
      if (reign.end - reign.start < least) continue;
      const dead = h.characters.get(reign.ruler)!;
      if (dead.died !== reign.end || workOf(ctx).entombed.has(dead.id)) continue;
      if (!dead.traits.includes("ambitious") && !dead.traits.includes("pious")) continue;
      const site = h.settlements[capital]!;
      const p = project(
        "tomb",
        site.province,
        capital,
        site.cell,
        "great-reign",
        r,
        reign.end - reign.start,
      );
      p.subjects = [{ kind: "character", id: dead.id }];
      p.ruler = dead.id;
      out.push(p);
      break;
    }
  }
  return out;
}

/** The work of one of the later kinds that realm `r` has reason for this year, if any. */
function laterProject(
  ctx: SimContext,
  kind: LandmarkKind,
  r: number,
  year: number,
  y: Year,
): Project | undefined {
  const { state, world } = ctx;
  const h = ctx.society.history;
  const R = LANDMARK_RULES;
  const era = eraYear(year, world.settings.historyYears);
  const has = (s: number): boolean => y.sites.inSettlement.get(s)?.has(kind) === true;
  const inTown = (s: number, code: ConditionCode, value: number): Project => {
    const { province, cell } = h.settlements[s]!;
    return project(kind, province, s, cell, code, r, value);
  };
  switch (kind) {
    // Rulers have themselves shown once, after a war they won or because they love glory.
    case "statue": {
      const ruler = state.realmRuler[r]!;
      const w = workOf(ctx);
      if (courtAsks(ctx, r, year).includes("no-images")) return undefined;
      if (ruler < 0 || actorOf(state, r) !== ruler || w.shown.has(ruler)) return undefined;
      const won = w.won.get(r);
      const isVictor = won?.ruler === ruler && year - won.year <= R.statueWar;
      const reign = h.reigns[familyOf(ctx).reignOf[r] ?? -1];
      const isVain =
        h.characters.get(ruler)!.traits.includes("ambitious") &&
        reign !== undefined &&
        year - reign.start >= R.statueReign;
      if (!isVictor && !isVain) return undefined;
      const capital = state.realmCapital[r]!;
      const at = [capital, ...y.settlementsOf(y.owned[r]!)].find(
        (s) => s >= 0 && state.settlementPopulation[s]! >= R.statueTown && !has(s),
      );
      if (at === undefined) return undefined;
      const p = inTown(at, "prestige", state.realmGovernment[r]!);
      if (isVictor) p.causes = [{ kind: "event", event: won.event }];
      return { ...p, subjects: [{ kind: "character", id: ruler }], ruler };
    }
    // The crowd of a great city wants games.
    case "arena": {
      const city = y
        .settlementsOf(y.owned[r]!)
        .find((s) => state.settlementPopulation[s]! >= R.arenaCity && !has(s));
      return city === undefined
        ? undefined
        : inTown(city, "crowds", Math.round(state.settlementPopulation[city]!));
    }
    // Where there is a school there are people who count the stars.
    case "observatory": {
      if (era < R.skyEra) return undefined;
      const school = y.schools.find(
        (l) => state.provinceOwner[l.province] === r && !has(l.settlement),
      );
      return school && inTown(school.settlement, "school", school.id);
    }
    // Merchants on a great road sleep between two markets, in the busiest province that has no inn.
    case "inn": {
      let best: { province: number; road: number } | undefined;
      for (const at of y.roadside().get(r) ?? []) {
        if (y.sites.inProvince.get(at.province)?.has(kind) === true) continue;
        if (best === undefined || y.routeVolume[at.province]! > y.routeVolume[best.province]!)
          best = at;
      }
      if (best === undefined) return undefined;
      const { province, road } = best;
      const { seat } = world.provinces.provinces[province]!;
      return project(kind, province, -1, seat, "great-road", r, road);
    }
    // The biggest town that the sea came into, as long as people remember.
    case "dike": {
      const w = workOf(ctx);
      let at = -1;
      for (const [s, flood] of w.drowned) {
        if (year - flood.year > R.dikeYears) w.drowned.delete(s);
        else if (
          state.settlementAlive[s] === 1 &&
          state.provinceOwner[h.settlements[s]!.province] === r &&
          state.settlementPopulation[s]! >=
            Math.max(R.dikeTown, state.settlementPopulation[at] ?? 0) &&
          !has(s)
        )
          at = s;
      }
      if (at < 0) return undefined;
      const flood: Cause = { kind: "event", event: w.drowned.get(at)!.event };
      return { ...inTown(at, "storm", 0), causes: [flood] };
    }
    // The wells of a great city run dry, and there are springs in the hills.
    case "aqueduct": {
      if (era < R.waterEra) return undefined;
      const city = y
        .settlementsOf(y.owned[r]!)
        .find(
          (s) =>
            state.settlementPopulation[s]! >= R.waterCity &&
            !has(s) &&
            hasSprings(world, h.settlements[s]!.cell),
        );
      return city === undefined
        ? undefined
        : inTown(city, "dry-wells", Math.round(state.settlementPopulation[city]!));
    }
    // Where most goods are carried over low land from one water to another, boats could go.
    case "canal": {
      if (era < R.canalEra) return undefined;
      const P = world.provinces.provinces.length;
      const { provinceOf } = world.provinces;
      const isDug = (a: number, b: number): boolean =>
        h.landmarks.some(
          ({ id, province, course }) =>
            province === a &&
            provinceOf[course.at(-1) ?? -1] === b &&
            state.landmarkState[id] !== LANDMARK_STATE.ruined,
        );
      let best: Project | undefined;
      let most = R.canalTrade * y.usualTrade;
      for (const [leg, volume] of y.carried().get(r) ?? []) {
        const [a, b] = [Math.floor(leg / P), leg % P];
        if (volume <= most || isDug(a, b)) continue;
        const course = canalCourse(world, a, b);
        if (course === null) continue;
        most = volume;
        best = { ...project(kind, a, -1, course[course.length >> 1]!, "portage", r, b), course };
      }
      return best;
    }
    default:
      return undefined;
  }
}

/** Whether water can run down to a cell: the land beside it lies higher and is no desert. */
function hasSprings(world: SimContext["world"], cell: number): boolean {
  const { mesh, elevation, isLand, precipitation } = world.geography;
  for (let i = mesh.neighborStart[cell]!; i < mesh.neighborStart[cell + 1]!; i++) {
    const c = mesh.neighborList[i]!;
    const rises = elevation[c]! >= elevation[cell]! + LANDMARK_RULES.waterRise;
    if (isLand[c] === 1 && rises && precipitation[c]! >= 250) return true;
  }
  return false;
}

const STONE: readonly string[] = ["stone"];
const ANIMALS = conceptsOf("noun", ["animal"]);
const COLOURS = conceptsOf("adjective", ["colour"]);
const LIGHTS = ["star", "moon", "sky", "sun"] as const;
const BEASTS = ["bear", "boar", "wolf", "stag", "horse", "hound"] as const;
const QUALITIES = conceptsOf("adjective", ["quality"]);
const COLOURS_AND_QUALITIES = conceptsOf("adjective", ["colour", "quality"]);
const LANDFORMS = conceptsOf("noun", ["landform"]);
const FORT_HEADS = ["fort", "hold", "tower"] as const;

/** Up to three `[modifier, head]` tuples over distinct modifiers, for `coinName` to try in order. */
function tuples(head: string, modifiers: readonly (Concept | string)[], rng: Prng): string[][] {
  const ids = modifiers.map((m) => (typeof m === "string" ? m : m.id)).filter((m) => m !== head);
  const out: string[][] = [];
  while (out.length < Math.min(3, ids.length)) {
    const m = rng.pick(ids);
    if (!out.some((t) => t[0] === m)) out.push([m, head]);
  }
  return out;
}

/** The concepts a landmark's name is coined from, by kind (see the plan's naming rules). */
function conceptsFor(ctx: SimContext, p: Project, rng: Prng): string[][] {
  const h = ctx.society.history;
  switch (p.kind) {
    case "temple":
    case "shrine": {
      const aspects = h.religions[p.religion]!.aspects.map((a) => ASPECT_CONCEPT[a]);
      return tuples(rng.pick(aspects), ["sacred", "bright"], rng);
    }
    case "standing-stones":
      return tuples(STONE[0]!, COLOURS_AND_QUALITIES, rng);
    case "monastery": {
      const aspects = h.religions[p.religion]!.aspects.map((a) => ASPECT_CONCEPT[a]);
      return tuples("hall", aspects, rng);
    }
    case "castle":
    case "hillfort":
      return tuples(rng.pick(FORT_HEADS), [...LANDFORMS, ...QUALITIES], rng);
    case "bridge": {
      const river = riverOfCell(ctx.world)[p.cell]!;
      const named = river >= 0 ? ctx.society.features.river[river]! : -1;
      const first = named >= 0 ? ctx.society.names[named]!.concepts[0] : undefined;
      return first !== undefined
        ? [[first, "bridge"]]
        : tuples("bridge", COLOURS_AND_QUALITIES, rng);
    }
    case "palace":
      return tuples("hall", COLOURS_AND_QUALITIES, rng);
    case "walls":
      return tuples("gate", QUALITIES, rng);
    case "lighthouse":
      return tuples("tower", COLOURS_AND_QUALITIES, rng);
    case "tomb":
      return tuples("hill", QUALITIES, rng);
    case "school":
      return tuples("hall", [...QUALITIES, "bright"], rng);
    // The Red Stag, the White Swan.
    case "inn":
      return tuples(rng.pick(ANIMALS).id, COLOURS, rng);
    case "arena":
      return tuples("field", BEASTS, rng);
    case "observatory":
      return tuples("tower", LIGHTS, rng);
    case "dike":
      return tuples("shore", QUALITIES, rng);
    case "aqueduct":
      return tuples("spring", QUALITIES, rng);
    case "canal":
      return tuples("river", COLOURS_AND_QUALITIES, rng);
    // It has the name of the ruler it shows.
    case "statue":
      return [];
  }
}

/** Begins project `p` for realm `r`: the landmark, its name, the cost and the `landmark-begun` event. */
function begin(
  ctx: SimContext,
  rng: Prng,
  year: number,
  r: number,
  p: Project,
  cost: number,
): void {
  const { state, society, book } = ctx;
  const h = society.history;
  const people = h.realms[r]!.people;
  const language = society.languages[society.peoples[people]!.languageId]!;
  const at = placeOf(ctx.world.geography.mesh, p.cell);
  const nameId =
    p.kind === "statue"
      ? h.characters.get(p.ruler)!.nameId
      : coinName(book, language, "landmark", conceptsFor(ctx, p, rng), year, people, rng, at).id;
  const id = h.landmarks.length;
  const landmark: Landmark = {
    id,
    kind: p.kind,
    nameId,
    province: p.province,
    cell: p.cell,
    settlement: p.settlement,
    builder: r,
    builderCharacter: state.realmRuler[r]!,
    religion: p.religion,
    begun: year,
    built: -1,
    ruined: -1,
    course: p.course,
  };
  h.landmarks.push(landmark);
  state.landmarkState.push(LANDMARK_STATE.none);
  state.realmWealth[r] = state.realmWealth[r]! - cost;
  const w = workOf(ctx);
  if (p.ruler >= 0) (p.kind === "statue" ? w.shown : w.entombed).add(p.ruler);
  w.damagedIn[id] = -1;
  w.damageEvent[id] = -1;
  state.landmarkState[id] = LANDMARK_STATE.building;
  w.begunEvent[id] = ctx.log.add({
    year,
    type: "landmark-begun",
    province: p.province,
    cell: p.cell,
    realms: [r],
    peoples: [],
    settlements: p.settlement >= 0 ? [p.settlement] : [],
    wars: [],
    provinces: endsOf(ctx, landmark),
    causes: p.causes,
    effects: [{ kind: "landmark", landmark: id, state: LANDMARK_STATE.building }],
    notable: false,
    subjects: [{ kind: "landmark", id }, ...p.subjects],
    actor: actorOf(state, r),
  });
}

/**
 * Each realm that can afford it may begin one project a year, its kind drawn among those it has
 * reason for; when it begins none of them, perhaps one of the later kinds (`LATER`).
 */
function build(ctx: SimContext, index: SettlementIndex, rng: Prng, year: number): void {
  const { state } = ctx;
  const h = ctx.society.history;
  let y: Year | undefined;
  for (let r = 0; r < state.realmAlive.length; r++) {
    if (state.realmAlive[r] !== 1 || !(incomeOf(state, r) > 0)) continue;
    // Nobody builds while the ruler, in whose name it would be, sits in a prison.
    if (captivityOf(ctx, r) !== undefined) continue;
    // Whoever decides for the realm (a regent for a child) decides to build.
    const actor = actorOf(state, r);
    const traits = actor >= 0 ? h.characters.get(actor)!.traits : [];
    const keen = state.realmGovernment[r] === GOVERNMENT.temple ? LANDMARK_RULES.priests : 1;
    const start = LANDMARK_RULES.start * traitFactor(traits, "build") * habitsOf(ctx).works;
    const isAffordable = (p: Project | undefined): p is Project =>
      p !== undefined && state.realmWealth[r]! >= costOf(ctx, p.kind, r);
    let p: Project | undefined;
    if (rng.chance(start * keen)) {
      y ??= yearOf(ctx, index, year);
      const projects = projectsFor(ctx, r, year, y).filter(isAffordable);
      if (projects.length > 0) p = rng.pick(projects);
    } else {
      let roll = rng.next() / start;
      for (const [kind, often, habit] of LATER) {
        roll -= often * habitsOf(ctx)[habit];
        if (roll >= 0) continue;
        y ??= yearOf(ctx, index, year);
        p = laterProject(ctx, kind, r, year, y);
        break;
      }
    }
    if (!isAffordable(p)) continue;
    begin(ctx, rng, year, r, p, costOf(ctx, p.kind, r));
    // The site is taken for the realms after this one.
    const at = (m: Map<number, Set<LandmarkKind>>, k: number) =>
      (m.get(k) ?? m.set(k, new Set()).get(k)!).add(p.kind);
    at(y!.sites.inProvince, p.province);
    if (p.settlement >= 0) at(y!.sites.inSettlement, p.settlement);
  }
}

/**
 * The landmarks system (`history.landmarks`, every year, after the innovations): first the year's
 * ruin and damage (abandoned settlements, occupation in battle, neglect of a fallen realm's works,
 * a hundred years of disrepair), then works finished and damaged ones mended, then new projects.
 * In the last year it names the ranges and volcanoes no people settled beside (`nameRemainingHeights`).
 */
export function createLandmarkSystem(index: SettlementIndex): HistorySystem {
  return {
    name: "landmarks",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("landmarks");
      decay(ctx, rng, year);
      mend(ctx, rng, year);
      build(ctx, index, rng, year);
      workOf(ctx).ownerOf.set(ctx.state.provinceOwner);
      if (year === ctx.world.settings.historyYears) nameRemainingHeights(ctx, year);
    },
  };
}
