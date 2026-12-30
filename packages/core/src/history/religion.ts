import { kmApart } from "../geometry/place";
import {
  asksAt,
  changed,
  customsOf,
  landOf,
  livesFromHerds,
  quarrelIn,
  refuses,
  takenBack,
  taughtBy,
  wish,
  type Change,
  type Land,
} from "./asks";
import { habitsOf } from "./habits";
import { HUNGER } from "./hunger";
import { eraYear } from "./innovations";
import { Biome } from "../biomes/biomes";
import { conceptsOf } from "../language/concepts";
import { coinName } from "../language/names";
import type { Prng } from "../rng/prng";
import { actorOf, makeProphet } from "./characters";
import { haveMet } from "./circles";
import { familyOf, isHeld, spouseOf } from "./family";
import { plagueCrises } from "./plague";
import type { HistorySystem, SimContext } from "./simulate";
import { isTemple } from "./temples";
import { traitFactor } from "./traits";
import { TRADE_INTERVAL } from "./trade";
import {
  ASKS,
  ASPECTS,
  type Ask,
  type Aspect,
  type Cause,
  type ConditionCode,
  type Culture,
  type Effect,
  type Religion,
} from "./types";
import { clamp01 } from "../math/clamp";

/** The numbers of the religion rules. */
export const RELIGION = {
  /** A folk faith holds this many aspects, at least and at most. */
  folkAspects: [2, 3] as const,
  /** Every people honours its ancestors this much before its cradle adds its own. */
  ancestors: 0.3,
  /** Each cradle score is multiplied by a draw in this range, so neighbours differ. */
  jitter: [0.75, 1.25] as const,
  /** A prophet's yearly chance in a city in crisis, doubled under a pious ruler. */
  prophetChance: 0.0005,
  /** People a settlement needs for a prophet to arise in it. */
  prophetCity: 5000,
  /** A famine, epidemic or conquest this recent puts the province in crisis. */
  crisisYears: 10,
  /** No prophet before this year of the era. */
  firstProphet: 200,
  /** No religion founded within this many km in the last `prophetSpacingYears`. */
  prophetSpacingKm: 1000,
  prophetSpacingYears: 150,
  /** The chance a prophet's religion seeks converts. */
  proselytizing: 0.7,
  /** A province's yearly chance to take its owner's faith, doubled for a proselytizing one. */
  convertToOwner: 0.01,
  /** A province's yearly chance to take a neighbouring proselytizing faith, per share of neighbours. */
  convertToNeighbour: 0.003,
  /** And per share of its trade with provinces of that faith. */
  convertByTrade: 0.002,
  /** A realm whose faith is held by fewer of its provinces than another's this long converts. */
  minorityYears: 50,
  /** A pious ruler's yearly chance to take up a missionary faith some province of the realm holds. */
  courtChance: 0.05,
  /** A realm's yearly chance to take the faith of its ruler's pious spouse. */
  spouseChance: 0.01,
  /** A religion's yearly chance to split, once its provinces lie in enough realms over enough km. */
  schismChance: 0.002,
  schismRealms: 3,
  schismSpanKm: 1200,
  /** The yearly chance that a faith holds a council in its holy city, once so many provinces hold it. */
  councilChance: 0.005,
  councilProvinces: 10,
  /** Not before a faith is this old, nor so soon after the last one. */
  councilAge: 50,
  councilGap: 80,
  /** So long people quarrel over what a council decided, and a schism is this many times as likely. */
  disputeYears: 30,
  disputed: 12,
} as const;

/** What a people's cradle is like, for its folk faith. */
export interface Cradle {
  /** Share of the region's provinces on a sea coast. */
  coastal: number;
  /** Share of the region's land (by area) on a river. */
  river: number;
  /** Share in forest biomes (taiga, temperate and tropical forest). */
  forest: number;
  /** Share in open country (grassland, shrubland, savanna). */
  open: number;
  /** Mean elevation of the land, m. */
  elevation: number;
  /** Mean temperature, °C. */
  temperature: number;
  /** Mean precipitation, mm/yr. */
  precipitation: number;
  subsistence: Culture["subsistence"];
}

/**
 * How much a cradle suggests each aspect, in `ASPECTS` order: sea from the coast, river from the
 * rivers, forest from the woods, mountain from the height, sky from herding and open country,
 * harvest and earth from farming, sun from a hot, dry land, storm from a wet one, and ancestors
 * for everyone. Moon, fire, light, law and mercy come from prophets, not cradles.
 */
export function folkScores(c: Cradle): number[] {
  const farming = c.subsistence === "farming";
  const score: Record<Aspect, number> = {
    sky: 0.5 * (c.subsistence === "herding" ? 1 : 0) + c.open,
    sun: clamp01((c.temperature - 15) / 10) * clamp01(1 - c.precipitation / 800),
    moon: 0,
    sea: c.coastal,
    river: clamp01(3 * c.river),
    earth: farming ? 0.6 : 0,
    harvest: farming ? 0.8 : 0,
    forest: c.forest,
    mountain: clamp01(c.elevation / 1500),
    storm: clamp01((c.precipitation - 1200) / 1200),
    ancestors: RELIGION.ancestors,
    fire: 0,
    light: 0,
    law: 0,
    mercy: 0,
  };
  return ASPECTS.map((a) => score[a]);
}

/**
 * A folk faith's aspects: each cradle score times a draw in `RELIGION.jitter`, then the 2 or 3
 * best (ties to the earlier aspect), leaving out any that scored 0.
 */
export function folkAspects(c: Cradle, rng: Prng): Aspect[] {
  const scores = folkScores(c).map((s) => s * rng.range(RELIGION.jitter[0], RELIGION.jitter[1]));
  const count = rng.int(RELIGION.folkAspects[0], RELIGION.folkAspects[1]);
  return ASPECTS.map((a, i) => ({ a, s: scores[i]!, i }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, count)
    .map((x) => x.a);
}

const FOREST: readonly number[] = [Biome.Taiga, Biome.TemperateForest, Biome.TropicalForest];
const OPEN: readonly number[] = [Biome.TemperateGrassland, Biome.Shrubland, Biome.Savanna];

const riverCells = new WeakMap<object, Uint8Array>();

/** 1 for each cell a river runs through. */
function riverCellsOf(ctx: SimContext): Uint8Array {
  const g = ctx.world.geography;
  let cells = riverCells.get(g);
  if (cells === undefined) {
    cells = new Uint8Array(g.mesh.cellCount);
    for (const r of g.hydrology.rivers) for (const c of r.cells) cells[c] = 1;
    riverCells.set(g, cells);
  }
  return cells;
}

/** The cradle of a people founded in `province`: that province and its land neighbours. */
export function cradleOf(
  ctx: SimContext,
  province: number,
  subsistence: Culture["subsistence"],
): Cradle {
  const pm = ctx.world.provinces;
  const g = ctx.world.geography;
  const rivers = riverCellsOf(ctx);
  const region = [province];
  for (let i = pm.adjacencyStart[province]!; i < pm.adjacencyStart[province + 1]!; i++) {
    region.push(pm.adjacency[i]!);
  }
  let area = 0;
  let river = 0;
  let forest = 0;
  let open = 0;
  let elevation = 0;
  let temperature = 0;
  let precipitation = 0;
  let coastal = 0;
  for (const p of region) {
    if (pm.provinces[p]!.coastal) coastal++;
    for (const c of pm.provinces[p]!.cells) {
      const a = g.mesh.area[c]!;
      area += a;
      if (rivers[c] === 1) river += a;
      if (FOREST.includes(g.biome[c]!)) forest += a;
      if (OPEN.includes(g.biome[c]!)) open += a;
      elevation += a * g.elevation[c]!;
      temperature += a * g.temperature[c]!;
      precipitation += a * g.precipitation[c]!;
    }
  }
  const per = area > 0 ? 1 / area : 0;
  return {
    coastal: coastal / region.length,
    river: river * per,
    forest: forest * per,
    open: open * per,
    elevation: elevation * per,
    temperature: temperature * per,
    precipitation: precipitation * per,
    subsistence,
  };
}

export const rngOfReligion = (ctx: SimContext): Prng => ctx.rng("religion");

/**
 * Founds the folk faith of founding people `people` in its cradle `province` at year 0 and
 * returns its id. The caller records the `province-religion` effect on the people's founding.
 */
export function foundFolkFaith(ctx: SimContext, people: number, province: number): number {
  const p = ctx.society.peoples[people]!;
  const religions = ctx.society.history.religions;
  const id = religions.length;
  const cradle = cradleOf(ctx, province, p.culture.subsistence);
  const customs = customsOf(ctx, cradle, landOf(ctx, [province], cradle, 0, 0));
  religions.push({
    id,
    nameId: -1,
    people,
    origin: "folk",
    parent: -1,
    founder: -1,
    founded: 0,
    ended: -1,
    aspects: folkAspects(cradle, rngOfReligion(ctx)),
    asks: customs.map((ask) => ({ ask, from: 0, until: -1 })),
    proselytizing: false,
    holySites: [],
  });
  ctx.state.provinceReligion[province] = id;
  return id;
}

/** The concept a religion's name draws on for each aspect. */
export const ASPECT_CONCEPT: Readonly<Record<Aspect, string>> = {
  sky: "sky",
  sun: "sun",
  moon: "moon",
  sea: "sea",
  river: "river",
  earth: "land",
  harvest: "field",
  forest: "wood",
  mountain: "mountain",
  storm: "storm",
  ancestors: "kin",
  fire: "fire",
  light: "light",
  law: "law",
  mercy: "mercy",
};

const DIVINE = conceptsOf("noun", ["divine"]);

/** Name tuples for a religion of these aspects: the two together, each with a divine word, then a divine word alone. */
function religionTuples(aspects: readonly Aspect[], rng: Prng): string[][] {
  const words = aspects.map((a) => ASPECT_CONCEPT[a]);
  const divine = (not: string): string => rng.pick(DIVINE.filter((c) => c.id !== not)).id;
  const out: string[][] = [];
  if (words.length > 1) out.push([words[0]!, words[1]!]);
  for (const w of words) out.push([w, divine(w)]);
  out.push([divine("")]);
  return out;
}

/** The aspect a crisis adds to a prophet's teaching. */
const CRISIS_ASPECT = { plague: "mercy", famine: "harvest", conquest: "law" } as const;
const CRISIS_CODE: Readonly<Record<Crisis, ConditionCode>> = {
  plague: "plague-years",
  famine: "famine-years",
  conquest: "conquest",
};
/** Aspects a prophet may add when the city's faith already holds the crisis's own. */
const REVEALED: readonly Aspect[] = ["light", "fire", "moon", "sun", "sky"];

type Crisis = keyof typeof CRISIS_ASPECT;

/** A council that a faith held, and whether somebody may still leave it over what was decided. */
interface Council {
  year: number;
  event: number;
  before: Ask[];
  change: Change;
  disputed: boolean;
}

interface Work {
  /** The last council of each faith. */
  councils: Map<number, Council>;
  /** Events read so far. */
  cursor: number;
  /** Per province, the year, kind and event of its last crisis (-1: none). */
  crisisYear: Int32Array;
  crisisKind: Crisis[];
  crisisEvent: Int32Array;
  /** Per religion a prophet or a schism began, the event that founded it. */
  founding: Map<number, number>;
  /** Per realm, the year its faith became a minority among its provinces, -1 while it is not. */
  minoritySince: Map<number, number>;
}

const works = new WeakMap<object, Work>();

function workOf(ctx: SimContext): Work {
  let w = works.get(ctx.state);
  if (w === undefined) {
    const n = ctx.world.provinces.provinces.length;
    w = {
      cursor: 0,
      crisisYear: new Int32Array(n).fill(-1),
      crisisKind: new Array<Crisis>(n).fill("famine"),
      crisisEvent: new Int32Array(n).fill(-1),
      founding: new Map(),
      councils: new Map(),
      minoritySince: new Map(),
    };
    works.set(ctx.state, w);
  }
  return w;
}

/**
 * Records the crises: the hungers and conquests logged since the last read (and the foundings of
 * religions among those events), then the provinces sick this year (the plague system runs earlier
 * in the year), caused by the event that brought the sickness there.
 */
function readCrises(ctx: SimContext, w: Work, year: number): void {
  const events = ctx.log.events;
  for (; w.cursor < events.length; w.cursor++) {
    const e = events.get(w.cursor)!;
    if (e.type === "religion-founded" || e.type === "religion-schism") {
      w.founding.set(e.subjects[0]!.id, e.id);
      continue;
    }
    const kind: Crisis | undefined = HUNGER.has(e.type)
      ? "famine"
      : e.type === "province-conquered"
        ? "conquest"
        : undefined;
    if (kind === undefined) continue;
    const hit = e.provinces.length > 0 ? e.provinces : e.province >= 0 ? [e.province] : [];
    for (const p of hit) {
      w.crisisYear[p] = e.year;
      w.crisisKind[p] = kind;
      w.crisisEvent[p] = e.id;
    }
  }
  const plague = plagueCrises(ctx);
  if (plague === undefined) return;
  for (let p = 0; p < plague.year.length; p++) {
    if (plague.year[p] !== year) continue;
    w.crisisYear[p] = year;
    w.crisisKind[p] = "plague";
    w.crisisEvent[p] = plague.event[p]!;
  }
}

/** The distance between two cells, km. */
export function km(ctx: SimContext, a: number, b: number): number {
  return kmApart(ctx.world.geography.mesh, a, b);
}

/** The cell a religion began at: its first holy site, else its people's cradle. */
function originCell(ctx: SimContext, r: Religion): number {
  const h = ctx.society.history;
  if (r.holySites.length > 0) return h.settlements[r.holySites[0]!]!.cell;
  const people = ctx.society.peoples[r.people];
  return people === undefined ? -1 : ctx.world.provinces.provinces[people.originProvince]!.seat;
}

/** Whether a faith is ruled out as a target: ended, or missing. */
const isEnded = (ctx: SimContext, religion: number): boolean =>
  (ctx.society.history.religions[religion]?.ended ?? 0) >= 0;

/** Each living city in crisis may give rise to a prophet and a new religion. */
function prophets(ctx: SimContext, w: Work, year: number, prophetChance: number): void {
  if (eraYear(year, ctx.world.settings.historyYears) < RELIGION.firstProphet) return;
  const { state, society } = ctx;
  const h = society.history;
  const rng = rngOfReligion(ctx);
  for (const s of h.settlements) {
    if (state.settlementAlive[s.id] !== 1) continue;
    if ((state.settlementPopulation[s.id] ?? 0) < RELIGION.prophetCity) continue;
    const p = s.province;
    if (w.crisisYear[p]! < 0 || year - w.crisisYear[p]! > RELIGION.crisisYears) continue;
    const faith = state.provinceReligion[p]!;
    if (faith < 0) continue;
    const realm = state.provinceOwner[p]!;
    const ruler = realm >= 0 ? h.characters.get(actorOf(state, realm)) : undefined;
    const pious = ruler?.traits.includes("pious") === true ? 1 : 0;
    if (!rng.chance(prophetChance * (1 + pious))) continue;
    const near = h.religions.some(
      (r) =>
        r.origin !== "folk" &&
        year - r.founded < RELIGION.prophetSpacingYears &&
        km(ctx, originCell(ctx, r), s.cell) < RELIGION.prophetSpacingKm,
    );
    if (near) continue;
    foundReligion(ctx, w, year, s.id, faith, realm, rng);
  }
}

function foundReligion(
  ctx: SimContext,
  w: Work,
  year: number,
  settlement: number,
  faith: number,
  realm: number,
  rng: Prng,
): void {
  const { state, society } = ctx;
  const h = society.history;
  const s = h.settlements[settlement]!;
  const p = s.province;
  const people = state.provincePeople[p]!;
  const crisis = w.crisisKind[p]!;
  const taught: Aspect = CRISIS_ASPECT[crisis];
  const kept = h.religions[faith]!.aspects.filter((a) => a !== taught);
  const other = kept.length > 0 ? rng.pick(kept) : rng.pick(REVEALED.filter((a) => a !== taught));
  const aspects: Aspect[] = [other, taught];
  const proselytizing = rng.chance(RELIGION.proselytizing);
  const lang = society.languages[society.peoples[people]!.languageId]!;
  const name = coinName(
    ctx.book,
    lang,
    "religion",
    religionTuples(aspects, rng),
    year,
    people,
    rng,
  );
  const prophet = makeProphet(ctx, people, p, year);
  const cradle = cradleOf(ctx, p, society.peoples[people]!.culture.subsistence);
  const asks = taughtBy(
    ctx,
    asksAt(h.religions[faith]!, year),
    crisis,
    landOf(ctx, [p], cradle, 0, year),
    eraYear(year, ctx.world.settings.historyYears),
  );
  const id = h.religions.length;
  h.religions.push({
    id,
    nameId: name.id,
    people: -1,
    origin: "prophet",
    parent: faith,
    founder: prophet,
    founded: year,
    ended: -1,
    aspects,
    asks: asks.map((ask) => ({ ask, from: year, until: -1 })),
    proselytizing,
    holySites: [settlement],
  });
  state.provinceReligion[p] = id;
  const causes: Cause[] = [];
  if (w.crisisEvent[p]! >= 0) causes.push({ kind: "event", event: w.crisisEvent[p]! });
  causes.push({
    kind: "condition",
    code: CRISIS_CODE[crisis],
    province: p,
    realm,
    people,
    value: year - w.crisisYear[p]!,
  });
  ctx.log.add({
    year,
    type: "religion-founded",
    province: p,
    cell: s.cell,
    realms: [],
    peoples: [people],
    settlements: [settlement],
    wars: [],
    provinces: [p],
    causes,
    effects: [{ kind: "province-religion", province: p, religion: id }],
    notable: true,
    subjects: [
      { kind: "religion", id },
      { kind: "character", id: prophet },
    ],
    actor: prophet,
  });
}

/**
 * Per province, its trade partners' provinces and volumes over the routes open now, in lands that it
 * has known for 60 years.
 */
function tradeOf(ctx: SimContext, year: number): Map<number, [number, number][]> {
  const h = ctx.society.history;
  const k = Math.floor(year / TRADE_INTERVAL);
  const out = new Map<number, [number, number][]>();
  const add = (a: number, b: number, v: number): void => {
    const list = out.get(a);
    if (list === undefined) out.set(a, [[b, v]]);
    else list.push([b, v]);
  };
  for (const r of h.routes) {
    if (ctx.state.routeActive[r.id] !== 1) continue;
    const v = r.volume[k] ?? 0;
    if (!(v > 0)) continue;
    const a = h.settlements[r.from]!.province;
    const b = h.settlements[r.to]!.province;
    if (!haveMet(ctx, a, b, "faith", year)) continue;
    add(a, b, v);
    add(b, a, v);
  }
  return out;
}

function logConversion(
  ctx: SimContext,
  year: number,
  p: number,
  religion: number,
  cause: Cause,
  actor: number,
): void {
  const { state, world } = ctx;
  ctx.state.provinceReligion[p] = religion;
  ctx.log.add({
    year,
    type: "province-converted",
    province: p,
    cell: world.provinces.provinces[p]!.seat,
    realms: [],
    peoples: [state.provincePeople[p]!],
    settlements: [],
    wars: [],
    provinces: [p],
    causes: [cause],
    effects: [{ kind: "province-religion", province: p, religion }],
    notable: false,
    subjects: [{ kind: "religion", id: religion }],
    actor,
  });
}

/**
 * Each settled province may take its owner's faith (`ruler-faith`), else a neighbouring
 * proselytizing faith (`mission`), by its share of the province's neighbours and trade. People who
 * live from their herds take up no faith that forbids meat.
 */
function convertProvinces(ctx: SimContext, year: number): void {
  const { state, world, society } = ctx;
  const h = society.history;
  const pm = world.provinces;
  const rng = rngOfReligion(ctx);
  const trade = tradeOf(ctx, year);
  for (let p = 0; p < pm.provinces.length; p++) {
    const own = state.provinceReligion[p]!;
    if (own < 0 || state.provincePeople[p]! < 0) continue;
    // A faith founded this year keeps its first province at least until the next.
    if (h.religions[own]!.founded === year) continue;
    const owner = state.provinceOwner[p]!;
    const people = state.provincePeople[p]!;
    if (owner >= 0) {
      const theirs = state.realmReligion[owner]!;
      if (theirs === own && isTemple(ctx, owner)) continue;
      if (
        theirs >= 0 &&
        theirs !== own &&
        !isEnded(ctx, theirs) &&
        !refuses(ctx, people, h.religions[theirs]!, year)
      ) {
        const actor = actorOf(state, owner);
        const traits = h.characters.get(actor)?.traits ?? [];
        const chance =
          RELIGION.convertToOwner *
          (h.religions[theirs]!.proselytizing ? 2 : 1) *
          traitFactor(traits, "convert");
        if (rng.chance(chance)) {
          logConversion(
            ctx,
            year,
            p,
            theirs,
            {
              kind: "condition",
              code: "ruler-faith",
              province: p,
              realm: owner,
              people: state.provincePeople[p]!,
              value: actor,
            },
            actor,
          );
          continue;
        }
      }
    }
    // Neighbours of another, proselytizing faith, and the trade with provinces of it.
    const counts = new Map<number, number>();
    let neighbours = 0;
    for (let i = pm.adjacencyStart[p]!; i < pm.adjacencyStart[p + 1]!; i++) {
      const r = state.provinceReligion[pm.adjacency[i]!]!;
      if (r < 0) continue;
      neighbours++;
      if (r !== own && h.religions[r]!.proselytizing) counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    const partners = trade.get(p) ?? [];
    let volume = 0;
    const traded = new Map<number, number>();
    for (const [q, v] of partners) {
      volume += v;
      const r = state.provinceReligion[q]!;
      if (r >= 0 && r !== own && h.religions[r]!.proselytizing) {
        traded.set(r, (traded.get(r) ?? 0) + v);
      }
    }
    const faiths = [...new Set([...counts.keys(), ...traded.keys()])].sort((a, b) => a - b);
    for (const r of faiths) {
      if (isEnded(ctx, r) || refuses(ctx, people, h.religions[r]!, year)) continue;
      const share = neighbours > 0 ? (counts.get(r) ?? 0) / neighbours : 0;
      const tradeShare = volume > 0 ? (traded.get(r) ?? 0) / volume : 0;
      const chance = RELIGION.convertToNeighbour * share + RELIGION.convertByTrade * tradeShare;
      if (!rng.chance(chance)) continue;
      logConversion(
        ctx,
        year,
        p,
        r,
        {
          kind: "condition",
          code: "mission",
          province: p,
          realm: owner,
          people: state.provincePeople[p]!,
          value: Math.round(100 * Math.max(share, tradeShare)),
        },
        -1,
      );
      break;
    }
  }
}

function logRealmConversion(
  ctx: SimContext,
  year: number,
  realm: number,
  religion: number,
  causes: Cause[],
): void {
  const { state, society } = ctx;
  const h = society.history;
  state.realmReligion[realm] = religion;
  const seat = h.settlements[state.realmCapital[realm]!]!;
  ctx.log.add({
    year,
    type: "realm-converted",
    province: seat.province,
    cell: seat.cell,
    realms: [realm],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes,
    effects: [{ kind: "realm-religion", realm, religion }],
    notable: true,
    subjects: [{ kind: "religion", id: religion }],
    actor: actorOf(state, realm),
  });
}

/**
 * A realm takes the faith most of its provinces hold once its own has been held by fewer for 50
 * years (`faith-majority`), a missionary faith its pious ruler takes up (`ruler-faith` and the
 * founding of that faith), or the faith of its ruler's pious spouse (`ruler-faith`). A people that
 * lives from its herds keeps its court from a faith that forbids meat.
 */
function convertRealms(ctx: SimContext, w: Work, year: number): void {
  const { state, world, society } = ctx;
  const h = society.history;
  const rng = rngOfReligion(ctx);
  const held = new Map<number, Map<number, number>>();
  for (let p = 0; p < world.provinces.provinces.length; p++) {
    const r = state.provinceOwner[p]!;
    const f = state.provinceReligion[p]!;
    if (r < 0 || f < 0) continue;
    let m = held.get(r);
    if (m === undefined) held.set(r, (m = new Map()));
    m.set(f, (m.get(f) ?? 0) + 1);
  }
  const fam = familyOf(ctx);
  for (let realm = 0; realm < state.realmAlive.length; realm++) {
    if (state.realmAlive[realm] !== 1 || isTemple(ctx, realm)) continue;
    const own = state.realmReligion[realm]!;
    const counts = held.get(realm);
    const no = (f: number): boolean =>
      isEnded(ctx, f) || refuses(ctx, h.realms[realm]!.people, h.religions[f]!, year);
    let top = -1;
    let most = 0;
    let total = 0;
    for (const [f, n] of [...(counts ?? new Map<number, number>())].sort((a, b) => a[0] - b[0])) {
      total += n;
      if (n > most) {
        top = f;
        most = n;
      }
    }
    const mine = counts?.get(own) ?? 0;
    if (top >= 0 && top !== own && most > mine && !no(top)) {
      const since = w.minoritySince.get(realm);
      if (since === undefined) w.minoritySince.set(realm, year);
      else if (year - since >= RELIGION.minorityYears) {
        w.minoritySince.delete(realm);
        const seat = h.settlements[state.realmCapital[realm]!]!;
        logRealmConversion(ctx, year, realm, top, [
          {
            kind: "condition",
            code: "faith-majority",
            province: seat.province,
            realm,
            people: h.realms[realm]!.people,
            value: Math.round((100 * most) / total),
          },
        ]);
        continue;
      }
    } else w.minoritySince.delete(realm);

    const preached = faithAtCourt(ctx, realm, counts, year);
    if (preached >= 0 && !no(preached) && rng.chance(RELIGION.courtChance)) {
      w.minoritySince.delete(realm);
      const seat = h.settlements[state.realmCapital[realm]!]!;
      const founding = w.founding.get(preached);
      logRealmConversion(ctx, year, realm, preached, [
        ...(founding === undefined ? [] : [{ kind: "event" as const, event: founding }]),
        {
          kind: "condition",
          code: "ruler-faith",
          province: seat.province,
          realm,
          people: h.realms[realm]!.people,
          value: actorOf(state, realm),
        },
      ]);
      continue;
    }

    const ruler = h.characters.get(state.realmRuler[realm]!);
    if (ruler === undefined || isHeld(fam, ruler.id)) continue;
    const spouse = spouseOf(ctx, fam, ruler.id);
    if (spouse < 0) continue;
    const consort = h.characters.get(spouse)!;
    if (!consort.traits.includes("pious")) continue;
    const faith = state.provinceReligion[consort.birthProvince]!;
    if (faith < 0 || faith === own || no(faith)) continue;
    if (!rng.chance(RELIGION.spouseChance)) continue;
    w.minoritySince.delete(realm);
    const seat = h.settlements[state.realmCapital[realm]!]!;
    logRealmConversion(ctx, year, realm, faith, [
      {
        kind: "condition",
        code: "ruler-faith",
        province: seat.province,
        realm,
        people: h.realms[realm]!.people,
        value: spouse,
      },
    ]);
  }
}

/**
 * The missionary faith a realm's pious ruler may take up, -1 for none: of those its provinces hold,
 * the one most of them do (ties: the older). A realm that already follows a missionary faith keeps
 * it, and a faith founded this year has not reached the court yet.
 */
function faithAtCourt(
  ctx: SimContext,
  realm: number,
  counts: ReadonlyMap<number, number> | undefined,
  year: number,
): number {
  const { state, society } = ctx;
  const { religions, characters } = society.history;
  if (counts === undefined) return -1;
  if (religions[state.realmReligion[realm]!]?.proselytizing === true) return -1;
  if (characters.get(actorOf(state, realm))?.traits.includes("pious") !== true) return -1;
  let best = -1;
  let most = 0;
  for (const [f, n] of [...counts].sort((a, b) => a[0] - b[0])) {
    const r = religions[f]!;
    if (!r.proselytizing || r.founded >= year || isEnded(ctx, f) || n <= most) continue;
    best = f;
    most = n;
  }
  return best;
}

/** The provinces that hold each faith. */
function provincesByFaith(ctx: SimContext): Map<number, number[]> {
  const out = new Map<number, number[]>();
  ctx.state.provinceReligion.forEach((f, p) => {
    if (f < 0) return;
    const list = out.get(f);
    if (list === undefined) out.set(f, [p]);
    else list.push(p);
  });
  return out;
}

/** What the lands of a faith in one realm live from, so far from its holy city. */
function landIn(
  ctx: SimContext,
  realm: number,
  held: readonly number[],
  away: number,
  year: number,
): Land {
  const { state, society } = ctx;
  const { realms, settlements } = society.history;
  const seat = settlements[state.realmCapital[realm]!]!.province;
  const way = society.peoples[realms[realm]!.people]!.culture.subsistence;
  const own = held.filter((p) => state.provinceOwner[p] === realm);
  return landOf(ctx, own, cradleOf(ctx, seat, way), away, year);
}

/** The condition that a faith was changed for: what people wanted, or would not put up with. */
const quarrelOver = (
  { ask, wanted }: Change,
  where: { province: number; realm: number; people: number },
): Cause => ({
  kind: "condition",
  code: wanted ? "rule-wanted" : "rule-refused",
  ...where,
  value: ASKS.indexOf(ask),
});

/**
 * Now and then the heads of a great faith meet in its holy city and change one thing that it asks
 * (`council-held`), as the people around that city would have it. It has to be a faith with a
 * founder or a schism, 50 years old, held in 10 provinces, the holy city's among them.
 */
function councils(ctx: SimContext, w: Work, year: number, councilChance: number): void {
  const { state, society } = ctx;
  const h = society.history;
  const rng = ctx.rng("asks");
  let holders: Map<number, number[]> | undefined;
  for (const r of h.religions) {
    if (r.origin === "folk" || r.ended >= 0 || year - r.founded < RELIGION.councilAge) continue;
    const city = h.settlements[r.holySites[0] ?? -1];
    if (city === undefined || state.settlementAlive[city.id] !== 1) continue;
    if (state.provinceReligion[city.province] !== r.id) continue;
    if (year - (w.councils.get(r.id)?.year ?? -Infinity) < RELIGION.councilGap) continue;
    holders ??= provincesByFaith(ctx);
    const held = holders.get(r.id) ?? [];
    if (held.length < RELIGION.councilProvinces || !rng.chance(councilChance)) continue;
    const owner = state.provinceOwner[city.province]!;
    const people = state.provincePeople[city.province]!;
    const land = {
      ...(owner >= 0
        ? landIn(ctx, owner, held, 0, year)
        : landOf(
            ctx,
            held,
            cradleOf(ctx, city.province, society.peoples[people]!.culture.subsistence),
            0,
            year,
          )),
      // Nobody there may live from herds if the council is to forbid meat.
      herds: held.some((p) => livesFromHerds(ctx, state.provincePeople[p]!)),
    };
    const before = asksAt(r, year);
    const change = quarrelIn(ctx, before, land, eraYear(year, ctx.world.settings.historyYears));
    const after = changed(before, change);
    for (const t of r.asks) if (t.until < 0 && !after.includes(t.ask)) t.until = year;
    for (const ask of after) if (!before.includes(ask)) r.asks.push({ ask, from: year, until: -1 });
    const event = ctx.log.add({
      year,
      type: "council-held",
      province: city.province,
      cell: city.cell,
      realms: owner >= 0 ? [owner] : [],
      peoples: [],
      settlements: [city.id],
      wars: [],
      provinces: [city.province],
      causes: [quarrelOver(change, { province: city.province, realm: owner, people })],
      effects: [],
      notable: true,
      subjects: [{ kind: "religion", id: r.id }],
      actor: -1,
    });
    w.councils.set(r.id, { year, event, before, change, disputed: true });
  }
}

/**
 * A religion held in at least 3 realms may split over one of the things it asks. When a council
 * has just changed that, the realm that minds it most leaves and keeps to the old way (cause: the
 * council). Else the religion must span at least 1,200 km, and the realm farthest from its first
 * holy site leaves (`distance-from-holy-site`) over what its land lives from (`rule-wanted`,
 * `rule-refused`). It takes its provinces of the religion, and its own faith if it held it, into a
 * new one with one aspect and one ask changed.
 */
function schisms(ctx: SimContext, w: Work, year: number, schismChance: number): void {
  const { state, world, society } = ctx;
  const h = society.history;
  const pm = world.provinces;
  const rng = rngOfReligion(ctx);
  const provincesOf = provincesByFaith(ctx);
  const era = eraYear(year, world.settings.historyYears);
  const count = h.religions.length;
  for (let id = 0; id < count; id++) {
    const r = h.religions[id]!;
    if (r.ended >= 0) continue;
    const held = provincesOf.get(id) ?? [];
    const realms = new Set<number>();
    for (const p of held) if (state.provinceOwner[p]! >= 0) realms.add(state.provinceOwner[p]!);
    if (realms.size < RELIGION.schismRealms) continue;
    const council = w.councils.get(id);
    const disputed =
      council?.disputed === true &&
      year > council.year &&
      year - council.year <= RELIGION.disputeYears;
    if (!rng.chance(schismChance * (disputed ? RELIGION.disputed : 1))) continue;
    const origin = originCell(ctx, r);
    const ordered = [...realms].sort((a, b) => a - b);
    const away = (realm: number): number =>
      km(ctx, h.settlements[state.realmCapital[realm]!]!.cell, origin);
    if (disputed) {
      const back = takenBack(council.before, council.change);
      const home = state.provinceOwner[h.settlements[r.holySites[0]!]!.province]!;
      let best = -1;
      let most = 0;
      for (const realm of ordered) {
        if (realm === home) continue;
        const far = away(realm);
        const land = landIn(ctx, realm, held, far, year);
        const score = wish(asksAt(r, year), back, land) * (1 + far / 2000);
        if (score > most) [best, most] = [realm, score];
      }
      if (best < 0) continue;
      council.disputed = false;
      split(ctx, year, id, best, held, rng, back, [{ kind: "event", event: council.event }]);
      continue;
    }
    let span = 0;
    for (let i = 0; i < held.length && span < RELIGION.schismSpanKm; i++) {
      for (let j = i + 1; j < held.length; j++) {
        span = Math.max(span, km(ctx, pm.provinces[held[i]!]!.seat, pm.provinces[held[j]!]!.seat));
      }
    }
    if (span < RELIGION.schismSpanKm) continue;
    let far = -1;
    let farKm = -1;
    for (const realm of ordered) {
      const d = away(realm);
      if (d > farKm) {
        far = realm;
        farKm = d;
      }
    }
    const seat = h.settlements[state.realmCapital[far]!]!;
    const change = quarrelIn(ctx, asksAt(r, year), landIn(ctx, far, held, farKm, year), era);
    split(ctx, year, id, far, held, rng, change, [
      {
        kind: "condition",
        code: "distance-from-holy-site",
        province: seat.province,
        realm: far,
        people: h.realms[far]!.people,
        value: Math.round(farKm),
      },
    ]);
  }
}

/** A realm leaves a faith over one thing that it asks, for what `why` tells. */
function split(
  ctx: SimContext,
  year: number,
  parent: number,
  realm: number,
  held: readonly number[],
  rng: Prng,
  change: Change,
  why: readonly Cause[],
): void {
  const { state, society } = ctx;
  const h = society.history;
  const from = h.religions[parent]!;
  const people = h.realms[realm]!.people;
  const aspects = from.aspects.slice();
  const fresh = ASPECTS.filter((a) => !aspects.includes(a));
  aspects[rng.int(0, aspects.length - 1)] = rng.pick(fresh);
  const lang = society.languages[society.peoples[people]!.languageId]!;
  const name = coinName(
    ctx.book,
    lang,
    "religion",
    religionTuples(aspects, rng),
    year,
    people,
    rng,
  );
  const seat = h.settlements[state.realmCapital[realm]!]!;
  const id = h.religions.length;
  h.religions.push({
    id,
    nameId: name.id,
    people: -1,
    origin: "schism",
    parent,
    founder: -1,
    founded: year,
    ended: -1,
    aspects,
    asks: changed(asksAt(from, year), change).map((ask) => ({ ask, from: year, until: -1 })),
    proselytizing: from.proselytizing,
    holySites: [seat.id],
  });
  const taken = held.filter((p) => state.provinceOwner[p] === realm);
  const effects: Effect[] = taken.map((province) => ({
    kind: "province-religion",
    province,
    religion: id,
  }));
  for (const p of taken) state.provinceReligion[p] = id;
  if (state.realmReligion[realm] === parent) {
    state.realmReligion[realm] = id;
    effects.push({ kind: "realm-religion", realm, religion: id });
  }
  ctx.log.add({
    year,
    type: "religion-schism",
    province: seat.province,
    cell: seat.cell,
    realms: [realm],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: taken,
    causes: [quarrelOver(change, { province: seat.province, realm, people }), ...why],
    effects,
    notable: true,
    subjects: [
      { kind: "religion", id },
      { kind: "religion", id: parent },
    ],
    actor: actorOf(state, realm),
  });
}

/** Ends every religion no province and no living realm holds any more. */
function endReligions(ctx: SimContext, year: number): void {
  const { state, society } = ctx;
  const h = society.history;
  const held = new Uint8Array(h.religions.length);
  for (const f of state.provinceReligion) if (f >= 0) held[f] = 1;
  for (let realm = 0; realm < state.realmAlive.length; realm++) {
    const f = state.realmReligion[realm]!;
    if (state.realmAlive[realm] === 1 && f >= 0) held[f] = 1;
  }
  for (const r of h.religions) if (r.ended < 0 && held[r.id] === 0) r.ended = year;
}

/**
 * Religion, every year after trade: prophets in cities in crisis found religions, provinces take
 * their owner's faith or a neighbour's proselytizing one, realms follow their provinces or a
 * pious spouse, great religions hold councils, wide ones split, and a religion nobody holds ends.
 * The options raise the chances of prophets, schisms and councils, for tests.
 */
export function createReligionSystem(
  opts: { prophetChance?: number; schismChance?: number; councilChance?: number } = {},
): HistorySystem {
  const prophetChance = opts.prophetChance ?? RELIGION.prophetChance;
  const schismChance = opts.schismChance ?? RELIGION.schismChance;
  const councilChance = opts.councilChance ?? RELIGION.councilChance;
  return {
    name: "religion",
    every: 1,
    step(ctx: SimContext, year: number): void {
      const w = workOf(ctx);
      readCrises(ctx, w, year);
      prophets(ctx, w, year, prophetChance);
      convertProvinces(ctx, year);
      convertRealms(ctx, w, year);
      councils(ctx, w, year, councilChance * habitsOf(ctx).councils);
      schisms(ctx, w, year, schismChance);
      endReligions(ctx, year);
    },
  };
}
