import {
  GOODS,
  INNOVATIONS,
  describeEvent,
  findStories,
  isYearPart,
  type FlatWorld,
  type SentencePart,
} from "@palimpsest/core";
import { KINDS, closestTwins, placesOf, type Kind, type Place } from "./sameness-plans";

/** What is counted in a world to see how far worlds differ. */
const COUNTS = ["realms", "peoples", "wars", "faiths", "the largest city"] as const;

/** What one world says and holds, as far as the check compares it with others. */
export interface Portrait {
  /** How many sentences its record has in each shape. */
  shapes: Record<string, number>;
  /** How many events of each kind its history has. */
  events: Record<string, number>;
  /** The rules that the stories of its tour tell of, the leading story first. */
  tour: string[];
  /** The names its settlements were founded with. */
  names: string[];
  /** One settlement of each kind it has, up close. */
  places: Partial<Record<Kind, Place>>;
  counts: Record<(typeof COUNTS)[number], number>;
}

/** What was measured of a group of worlds, or the limits of it, by the words that say what it is. */
export type Sameness = Record<string, number>;

/** The measures that are better high; all the others say how alike the worlds are. */
const isSpread = (what: string): boolean => what.startsWith("spread of ");

const NUMBERS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d[\d,]*(st|nd|rd|th)?)\b/g;

/**
 * The shapes of an event's sentences: what is left of each once every name, meaning, craft, good,
 * year and number is only a mark. Two sentences of one shape say the same of different names.
 */
export function shapesOf(parts: readonly SentencePart[], own: ReadonlySet<string>): string[] {
  return parts
    .map((p) => {
      if (typeof p !== "string") return isYearPart(p) ? "#" : "@";
      let text = p.replace(/'[^']+'/g, "'@'");
      for (const { phrase } of INNOVATIONS) text = text.replace(phrase, "@");
      return text
        .replace(/\p{L}[\p{L}'’-]*( [IVX]+\b)?/gu, (word) =>
          own.has(word.replace(/ [IVX]+$/, "")) ? "@" : word,
        )
        .replace(NUMBERS, "#");
    })
    .join("")
    .replace(/@(, @)* and @/g, "@ and @")
    .split(/(?<=\.) /);
}

export function portraitOf(world: FlatWorld): Portrait {
  const { history, names, peoples } = world.society;
  const own = new Set([...names.map((n) => n.text), ...GOODS]);
  const shapes: Record<string, number> = {};
  const events: Record<string, number> = {};
  for (const e of history.events) {
    events[e.type] = (events[e.type] ?? 0) + 1;
    for (const shape of shapesOf(describeEvent(world, e), own))
      shapes[shape] = (shapes[shape] ?? 0) + 1;
  }
  const largest = Math.max(...history.snapshots.map((s) => Math.max(...s.settlementPopulation)));
  return {
    shapes,
    events,
    tour: findStories(world).tour.map((story) => story.findings[0]!.detector),
    names: history.settlements.map((s) => names[s.nameId]!.text),
    places: placesOf(world),
    counts: {
      realms: history.realms.length,
      peoples: peoples.length,
      wars: history.wars.length,
      faiths: history.religions.length,
      "the largest city": largest,
    },
  };
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

/** The middle value, or the middle between the two that lie there. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return mean(sorted.slice((sorted.length - 1) >> 1, (sorted.length >> 1) + 1));
}

function spreadOf(values: readonly number[]): number {
  const middle = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - middle) ** 2))) / middle;
}

/** `measure` over every two of the worlds, on average. */
function overPairs<T>(items: readonly T[], measure: (a: T, b: T) => number): number {
  let sum = 0;
  let pairs = 0;
  items.forEach((a, i) => {
    for (const b of items.slice(i + 1)) {
      sum += measure(a, b);
      pairs++;
    }
  });
  return sum / Math.max(1, pairs);
}

/** How large a share of all that was counted each thing makes up. */
function sharesOf(counts: Record<string, number>): Map<string, number> {
  const all = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return new Map(Object.entries(counts).map(([what, n]) => [what, n / all]));
}

/** The part of two mixes that is the same: 1 for the same shares of the same things. */
function inCommon(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let shared = 0;
  for (const [what, share] of a) shared += Math.min(share, b.get(what) ?? 0);
  return shared;
}

/** `inCommon` for what was counted in two worlds. */
export const mixTheyShare = (a: Record<string, number>, b: Record<string, number>): number =>
  inCommon(sharesOf(a), sharesOf(b));

/** How alike the worlds are, each measure on average over them or over every two of them. */
export function samenessOf(portraits: readonly Portrait[]): Sameness {
  const shares = portraits.map((p) => sharesOf(p.shapes));
  const tours = portraits.map((p) => p.tour).filter((t) => t.length > 0);
  const leads = new Map<string, number>();
  for (const [lead] of tours) leads.set(lead!, (leads.get(lead!) ?? 0) + 1);
  const measured: Sameness = {
    "sentence shapes two worlds share": overPairs(shares, inCommon),
    "mix of events two worlds share": overPairs(
      portraits.map((p) => sharesOf(p.events)),
      inCommon,
    ),
    "ten commonest shapes of a world": mean(
      shares.map((s) => {
        const down = [...s.values()].sort((a, b) => b - a);
        return down.slice(0, 10).reduce((sum, share) => sum + share, 0);
      }),
    ),
    "tours led by the same rule": Math.max(0, ...leads.values()) / Math.max(1, tours.length),
    "stops two tours have in common": overPairs(
      tours,
      (a, b) => a.filter((rule) => b.includes(rule)).length,
    ),
    "settlement names two worlds share": overPairs(
      portraits.map((p) => new Set(p.names)),
      (a, b) => [...a].filter((name) => b.has(name)).length / a.size,
    ),
    "legend lines two places share": overPairs(
      portraits.flatMap((p) => Object.values(p.places)).filter((x) => x.lines.length > 0),
      (a, b) => a.lines.filter((line) => b.lines.includes(line)).length / a.lines.length,
    ),
  };
  // Each plan against all the others of its kind: how alike it and the most alike of them are.
  const twins = KINDS.map((kind) =>
    closestTwins(portraits.flatMap(({ places }) => places[kind]?.print ?? [])),
  );
  measured["two plans at the closest"] = Math.max(0, ...twins.flat());
  KINDS.forEach((kind, i) => {
    measured[`a ${kind} and its closest twin`] = median(twins[i]!);
  });
  for (const what of COUNTS)
    measured[`spread of ${what}`] = spreadOf(portraits.map((p) => p.counts[what]));
  return measured;
}

/** The shapes most common over the worlds, and the share of a world's sentences each makes up. */
export function commonest(portraits: readonly Portrait[], most = 10): [string, number][] {
  const total = new Map<string, number>();
  for (const p of portraits)
    for (const [shape, share] of sharesOf(p.shapes))
      total.set(shape, (total.get(shape) ?? 0) + share / portraits.length);
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, most);
}

/** The limits that `measured` is past, in words: worlds too alike, or a spread too narrow. */
export function pastLimits(measured: Sameness, limits: Sameness): string[] {
  return Object.entries(limits)
    .filter(([what, limit]) =>
      isSpread(what) ? !(measured[what]! >= limit) : !(measured[what]! <= limit),
    )
    .map(([what, limit]) => `${what}: ${measured[what]?.toFixed(3)}, limit ${limit}`);
}

/** What a tightened limit leaves for chance: other worlds, just as different, measure otherwise. */
const ROOM = 0.1;

/** The limits, each brought near what was measured where that makes it stricter. Never looser. */
export function tightened(limits: Sameness, measured: Sameness): Sameness {
  const near = (what: string, limit: number): number => {
    const next = measured[what]! + (isSpread(what) ? -ROOM : ROOM);
    return Number((isSpread(what) ? Math.max(limit, next) : Math.min(limit, next)).toFixed(3));
  };
  return Object.fromEntries(
    Object.entries(limits).map(([what, limit]) => [what, near(what, limit)]),
  );
}
