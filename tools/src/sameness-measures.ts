import {
  INNOVATIONS,
  describeEvent,
  findStories,
  isYearPart,
  type SentencePart,
  type World,
} from "@palimpsest/core";

/** What is counted in a world to see how far worlds differ. */
export const COUNTS = ["realms", "peoples", "wars", "faiths", "largest city"] as const;
export type Counted = (typeof COUNTS)[number];

/** What one world says and holds, as far as the check compares it with others. */
export interface Portrait {
  /** How many sentences its record has in each shape. */
  shapes: Record<string, number>;
  /** The rules that the stories of its tour tell of, the leading story first. */
  tour: string[];
  /** The names its settlements were founded with. */
  names: string[];
  counts: Record<Counted, number>;
}

/** How alike some worlds are. All but the spreads are better low. */
export interface Sameness {
  /** The share of their sentences that two worlds put in the same shapes, on average. */
  shapes: number;
  /** The share of a world's sentences that its ten commonest shapes make up, on average. */
  common: number;
  /** The share of the tours that the most frequent rule leads. */
  leads: number;
  /** How many rules the tours of two worlds share, on average. */
  stops: number;
  /** The share of a world's settlement names that another world also has, on average. */
  names: number;
  /** How far worlds differ in what they hold: the standard deviation over the mean. */
  spread: Record<Counted, number>;
}

const NUMBERS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d[\d,]*(st|nd|rd|th)?)\b/g;

/**
 * The shape of a sentence: what is left of it once every name, meaning, craft, good, year and
 * number is only a mark. Two sentences of one shape say the same thing of different names.
 */
export function shapeOf(parts: readonly SentencePart[], own: ReadonlySet<string>): string {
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
    .replace(/@(, @)* and @/g, "@ and @");
}

export function portraitOf(world: World): Portrait {
  const { history, names, peoples } = world.society;
  const own = new Set([...names.map((n) => n.text), ...history.routes.flatMap((r) => r.goods)]);
  const shapes: Record<string, number> = {};
  for (const e of history.events) {
    const shape = shapeOf(describeEvent(world, e), own);
    shapes[shape] = (shapes[shape] ?? 0) + 1;
  }
  const largest = Math.max(...history.snapshots.map((s) => Math.max(...s.settlementPopulation)));
  return {
    shapes,
    tour: findStories(world).tour.map((story) => story.findings[0]!.detector),
    names: history.settlements.map((s) => names[s.nameId]!.text),
    counts: {
      realms: history.realms.length,
      peoples: peoples.length,
      wars: history.wars.length,
      faiths: history.religions.length,
      "largest city": largest,
    },
  };
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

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

/** How large a share of a world's sentences each shape makes up. */
function sharesOf({ shapes }: Portrait): Map<string, number> {
  const all = Object.values(shapes).reduce((sum, n) => sum + n, 0);
  return new Map(Object.entries(shapes).map(([shape, n]) => [shape, n / all]));
}

export function samenessOf(portraits: readonly Portrait[]): Sameness {
  const shares = portraits.map(sharesOf);
  const tours = portraits.map((p) => p.tour).filter((t) => t.length > 0);
  const leads = new Map<string, number>();
  for (const [lead] of tours) leads.set(lead!, (leads.get(lead!) ?? 0) + 1);
  const spread = COUNTS.map((what) => [what, spreadOf(portraits.map((p) => p.counts[what]))]);
  return {
    shapes: overPairs(shares, (a, b) => {
      let shared = 0;
      for (const [shape, share] of a) shared += Math.min(share, b.get(shape) ?? 0);
      return shared;
    }),
    common: mean(
      shares.map((s) =>
        [...s.values()]
          .sort((a, b) => b - a)
          .slice(0, 10)
          .reduce((sum, share) => sum + share, 0),
      ),
    ),
    leads: Math.max(0, ...leads.values()) / Math.max(1, tours.length),
    stops: overPairs(tours, (a, b) => a.filter((rule) => b.includes(rule)).length),
    names: overPairs(
      portraits.map((p) => new Set(p.names)),
      (a, b) => [...a].filter((name) => b.has(name)).length / a.size,
    ),
    spread: Object.fromEntries(spread) as Record<Counted, number>,
  };
}

/** The shapes that worlds have most in common, with the share of its sentences each makes up in a world. */
export function commonest(portraits: readonly Portrait[], most = 10): [string, number][] {
  const total = new Map<string, number>();
  for (const p of portraits)
    for (const [shape, share] of sharesOf(p))
      total.set(shape, (total.get(shape) ?? 0) + share / portraits.length);
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, most);
}
