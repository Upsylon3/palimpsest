import { clamp01 } from "../math/clamp";
import { dpow } from "../math/dmath";
import { sourceOpen, suitedLands } from "./goods";
import type { Cradle } from "./religion";
import type { SimContext, SimState } from "./simulate";
import { ASKS, LANDMARK_STATE, type Ask, type History, type Religion } from "./types";

/** The numbers behind what faiths ask of their people. */
export const ASK_RULES = {
  /** A faith of a prophet or a schism asks this many things, at least and at most. */
  least: 2,
  most: 3,
  /** The chance that a folk faith has a second custom beside its way with the dead. */
  secondCustom: 0.5,
  /** The chance that a prophet keeps each thing the faith of their city asks. */
  kept: 0.6,
  /** The chance that a prophet asks for three things rather than two. */
  third: 0.5,
  /** How much more or less than usual a world leans towards each of them, at most. */
  leaning: 3,
  /** Nobody is asked to read before this year of the era. */
  readingEra: 300,
  /** The share of a land that vines need before its people live from them. */
  vines: 0.05,
} as const;

/** The three ways to lay the dead to rest. A faith asks for one of them at most. */
export const RITES: readonly Ask[] = ["burned", "birds", "mounds"];

/** Whether two asks are about one thing: the same ask, or two ways to lay the dead to rest. */
export const sameThing = (a: Ask, b: Ask): boolean =>
  a === b || (RITES.includes(a) && RITES.includes(b));

/** What a faith asks in a year, in the order in which it took them up. */
export const asksAt = (r: Pick<Religion, "asks">, year: number): Ask[] =>
  r.asks.filter((t) => t.from <= year && (t.until < 0 || t.until > year)).map((t) => t.ask);

/** A faith of a province, from the year and the event that brought it (-1: it was there before). */
interface Held {
  year: number;
  event: number;
  religion: number;
}

const faithsHeld = new WeakMap<History, Held[][]>();

/** Per province, the faiths it held one after another. */
function faithsOf(h: History): Held[][] {
  let out = faithsHeld.get(h);
  if (out === undefined) {
    const first = h.snapshots[0]!;
    out = Array.from(first.provinceReligion, (religion) => [
      { year: first.year, event: -1, religion },
    ]);
    for (const e of h.events)
      for (const f of e.effects)
        if (f.kind === "province-religion")
          out[f.province]!.push({ year: e.year, event: e.id, religion: f.religion });
    faithsHeld.set(h, out);
  }
  return out;
}

/** Some years in which the people of a land held a faith and it asked the same of them. */
export interface Asked {
  from: number;
  until: number;
  /** What made it so: a conversion, a schism. -1 for what was so before, and for a council. */
  event: number;
  religion: number;
  asks: readonly Ask[];
}

/**
 * What was asked of the people of a province from `from` until `end`, one stretch of years after
 * another. Nothing in worlds that did not record what faiths ask.
 */
export function askedOf(h: History, province: number, from: number, end: number): Asked[] {
  if (h.religions.every((r) => r.asks.length === 0)) return [];
  const out: Asked[] = [];
  const held = faithsOf(h)[province]!;
  held.forEach(({ year, event, religion }, i) => {
    const r = h.religions[religion];
    if (r === undefined) return;
    const last = Math.min(end, held[i + 1]?.year ?? end);
    const turns = r.asks.flatMap((t) => [t.from, t.until]).filter((y) => y > year && y < last);
    const years = [year, ...new Set(turns.sort((a, b) => a - b)), last];
    for (let k = 0; k + 1 < years.length; k++) {
      const [a, until] = [Math.max(from, years[k]!), years[k + 1]!];
      if (a >= until) continue;
      out.push({ from: a, until, event: k === 0 ? event : -1, religion, asks: asksAt(r, a) });
    }
  });
  return out;
}

/** A holy city that its faith asks its people to visit once, and the provinces that hold the faith. */
export interface Journey {
  city: number;
  provinces: number[];
}

/** The holy cities that people have to go to in `year`: they stand, and still hold the faith. */
export function journeysOf(
  ctx: {
    society: SimContext["society"];
    state: Record<"settlementAlive" | "provinceReligion", ArrayLike<number>>;
  },
  year: number,
): Journey[] {
  const { religions, settlements } = ctx.society.history;
  const { settlementAlive, provinceReligion } = ctx.state;
  const out: Journey[] = [];
  for (const r of religions) {
    if (r.asks.length === 0 || r.founded > year || (r.ended >= 0 && r.ended <= year)) continue;
    const city = r.holySites[0];
    if (city === undefined || !asksAt(r, year).includes("journey")) continue;
    if (settlementAlive[city] !== 1) continue;
    if (provinceReligion[settlements[city]!.province] !== r.id) continue;
    const provinces: number[] = [];
    for (let p = 0; p < provinceReligion.length; p++)
      if (provinceReligion[p] === r.id) provinces.push(p);
    out.push({ city, provinces });
  }
  return out;
}

/** What sets two faiths apart: one thing that the new one asks and the old did not, or gave up. */
export interface Change {
  ask: Ask;
  /** Whether the new faith asks for it. If not, only the old one did. */
  wanted: boolean;
}

/** What is asked once a change is made. A new way with the dead takes the place of the old one. */
export function changed(asks: readonly Ask[], { ask, wanted }: Change): Ask[] {
  const rest = asks.filter((a) => !sameThing(a, ask));
  return wanted ? [...rest, ask] : rest;
}

/** The change that takes another one back. */
export function takenBack(before: readonly Ask[], { ask, wanted }: Change): Change {
  const old = before.find((a) => sameThing(a, ask));
  return wanted && old === undefined ? { ask, wanted: false } : { ask: old ?? ask, wanted: true };
}

/** The one thing that two sets of asks differ in, null when it is none or more than one. */
export function differenceOf(before: readonly Ask[], after: readonly Ask[]): Change | null {
  const taken = after.filter((a) => !before.includes(a));
  const given = before.filter((a) => !after.includes(a));
  if (taken.length === 1 && given.every((a) => sameThing(a, taken[0]!)))
    return { ask: taken[0]!, wanted: true };
  return taken.length === 0 && given.length === 1 ? { ask: given[0]!, wanted: false } : null;
}

/** What a schism was about, null for any other faith and in worlds that did not record it. */
export function quarrelOf(religions: readonly Religion[], id: number): Change | null {
  const r = religions[id];
  const parent = religions[r?.parent ?? -1];
  if (r === undefined || parent === undefined || r.origin !== "schism") return null;
  return differenceOf(asksAt(parent, r.founded), asksAt(r, r.founded));
}

/** What a land lives from, as far as it bears on what a faith may ask of its people. */
export interface Land {
  cradle: Cradle;
  /** The share of it that suits vines. */
  vines: number;
  /** Whether incense grows there. */
  incense: boolean;
  /** Whether some of its people live from their herds. */
  herds: boolean;
  school: boolean;
  statues: boolean;
  /** Km from the holy city. */
  away: number;
}

/** Whether a people lives from its herds, and will not hear of a faith that forbids meat. */
export function livesFromHerds(ctx: SimContext, people: number): boolean {
  const way = ctx.society.peoples[people]?.culture.subsistence;
  return way === "herding" || way === "hills";
}

/** Whether a people refuses to take up a faith: herders and hill people do if it forbids meat. */
export const refuses = (ctx: SimContext, people: number, r: Religion, year: number): boolean =>
  r.asks.length > 0 && livesFromHerds(ctx, people) && asksAt(r, year).includes("no-meat");

export function landOf(
  ctx: SimContext,
  provinces: readonly number[],
  cradle: Cradle,
  away: number,
  year: number,
): Land {
  const { state, world, society } = ctx;
  const suited = suitedLands(world);
  const here = new Set(provinces);
  let people = 0;
  let among = 0;
  for (const p of provinces) {
    const n = state.provincePopulation[p]! + 1;
    people += n;
    among += n * (suited.wine?.[p] ?? 0);
  }
  const has = (kind: "school" | "statue"): boolean =>
    society.history.landmarks.some(
      (l) =>
        l.kind === kind &&
        here.has(l.province) &&
        state.landmarkState[l.id] === LANDMARK_STATE.standing,
    );
  return {
    cradle,
    vines: people > 0 ? among / people : 0,
    // Before anybody trades, a people knows what grows around it.
    incense:
      year > 0
        ? society.history.sources.some(
            (s) =>
              s.good === "incense" && sourceOpen(s, year) && s.provinces.some((p) => here.has(p)),
          )
        : provinces.some((p) => (suited.incense?.[p] ?? 0) > 0),
    herds: provinces.some((p) => livesFromHerds(ctx, state.provincePeople[p]!)),
    school: has("school"),
    statues: has("statue"),
    away,
  };
}

/** How readily a land takes up each of them. */
const WANTS: Readonly<Record<Ask, (l: Land) => number>> = {
  "no-wine": (l) => (l.vines > ASK_RULES.vines ? 0.3 : 1),
  "no-meat": (l) => (l.herds ? 0 : 0.7),
  incense: (l) => (l.incense ? 3 : 0.6),
  burned: ({ cradle }) => 0.1 + 1.5 * cradle.forest,
  birds: ({ cradle }) =>
    0.1 +
    clamp01(cradle.elevation / 1500) +
    (cradle.subsistence === "herding" ? 0.5 : 0) +
    0.4 * clamp01(1 - cradle.precipitation / 500),
  mounds: ({ cradle }) => 0.3 + 0.8 * cradle.open,
  "no-images": (l) => (l.statues ? 0.5 : 1),
  reading: (l) => (l.school ? 2 : 0.3),
  journey: () => 0.7,
};

/** And how much it minds each of them. */
const MINDS: Readonly<Record<Ask, (l: Land) => number>> = {
  "no-wine": (l) => (l.vines > ASK_RULES.vines ? 4 : 0.4),
  "no-meat": (l) => (l.herds ? 4 : 1),
  incense: (l) => (l.incense ? 0.2 : 1.5),
  burned: ({ cradle }) => 0.2 + 2 * clamp01(1 - 3 * cradle.forest),
  birds: ({ cradle }) => 0.3 + clamp01(1 - cradle.elevation / 800),
  mounds: ({ cradle }) => 0.3 + clamp01(1 - 2 * cradle.open),
  "no-images": (l) => (l.statues ? 3 : 0.7),
  reading: (l) => (l.school ? 0.3 : 1.2),
  journey: (l) => 0.5 + l.away / 1000,
};

/** How much a land would like a change to what its faith asks. */
export function wish(asks: readonly Ask[], { ask, wanted }: Change, land: Land): number {
  if (!wanted) return MINDS[ask](land);
  const old = asks.find((a) => sameThing(a, ask));
  return WANTS[ask](land) * (old === undefined ? 1 : MINDS[old](land));
}

const leanings = new WeakMap<SimState, number[]>();

/** How far this world leans towards each of `ASKS`, drawn once: faiths quarrel over other things in each. */
function leaningsOf(ctx: SimContext): readonly number[] {
  let mine = leanings.get(ctx.state);
  if (mine === undefined) {
    const rng = ctx.rng("asks");
    mine = ASKS.map(() => dpow(ASK_RULES.leaning, 2 * rng.next() - 1));
    leanings.set(ctx.state, mine);
  }
  return mine;
}

function draw(ctx: SimContext, weight: (ask: Ask) => number): Ask | undefined {
  const lean = leaningsOf(ctx);
  const weights = ASKS.map((ask, i) => lean[i]! * weight(ask));
  return weights.some((w) => w > 0) ? ASKS[ctx.rng("asks").weightedIndex(weights)] : undefined;
}

/**
 * The customs of a people: how it lays its dead to rest, as its cradle has it (fire where there is
 * wood, the birds in high and dry lands, mounds in open country), and in half of them one more.
 */
export function customsOf(ctx: SimContext, cradle: Cradle, land: Land): Ask[] {
  const rite = draw(ctx, (a) => (RITES.includes(a) ? WANTS[a](land) : 0))!;
  if (!ctx.rng("asks").chance(ASK_RULES.secondCustom)) return [rite];
  const herds = cradle.subsistence === "herding";
  const second = draw(ctx, (a) => {
    if (a === "no-wine") return land.vines > 0 ? 0 : 0.6;
    if (a === "incense") return land.incense ? 3 : 0.3;
    if (a === "no-images") return herds ? 1 : 0.4;
    return 0;
  })!;
  return [rite, second];
}

/** What each crisis makes a prophet ask for, where it is not what the land suggests. */
const TAUGHT = {
  plague: { burned: 3, incense: 2, "no-meat": 1.5, journey: 1.5 },
  famine: { "no-wine": 3, "no-meat": 2, incense: 0.5 },
  conquest: { "no-images": 3, reading: 2, journey: 2 },
} as const satisfies Record<string, Partial<Record<Ask, number>>>;

/**
 * What a prophet asks for: one thing the faith of the city did not, as the crisis taught it (fire
 * for the dead after a plague, no wine when the grain runs out, no images after a conquest), some
 * of what that faith asked, and more until there are two or three.
 */
export function taughtBy(
  ctx: SimContext,
  before: readonly Ask[],
  crisis: keyof typeof TAUGHT,
  land: Land,
  era: number,
): Ask[] {
  const rng = ctx.rng("asks");
  const taught: Partial<Record<Ask, number>> = TAUGHT[crisis];
  const count = rng.chance(ASK_RULES.third) ? ASK_RULES.most : ASK_RULES.least;
  const out: Ask[] = [];
  const more = (): void => {
    const next = draw(ctx, (a) => {
      if (out.some((b) => sameThing(a, b)) || before.includes(a)) return 0;
      if ((a === "no-meat" && land.herds) || (a === "reading" && era < ASK_RULES.readingEra))
        return 0;
      return taught[a] ?? WANTS[a](land);
    });
    if (next !== undefined) out.push(next);
  };
  more();
  for (const a of before) {
    const kept = rng.chance(ASK_RULES.kept);
    if (kept && out.length < count && !out.some((b) => sameThing(a, b))) out.push(a);
  }
  while (out.length < count) more();
  return out;
}

/**
 * The one thing that people of a faith fall out over, by what their land lives from: something new,
 * something they will not put up with any more, or another way with the dead. The faith that comes
 * of it asks for two or three things.
 */
export function quarrelIn(ctx: SimContext, asks: readonly Ask[], land: Land, era: number): Change {
  const options: Change[] = [];
  for (const ask of ASKS) {
    const wanted = !asks.includes(ask);
    if (ask === "reading" && wanted && era < ASK_RULES.readingEra) continue;
    const after = changed(asks, { ask, wanted }).length;
    if (after >= ASK_RULES.least && after <= ASK_RULES.most) options.push({ ask, wanted });
  }
  const lean = leaningsOf(ctx);
  const weights = options.map((c) => lean[ASKS.indexOf(c.ask)]! * wish(asks, c, land));
  return options[ctx.rng("asks").weightedIndex(weights)]!;
}
