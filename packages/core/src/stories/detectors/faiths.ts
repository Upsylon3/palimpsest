import { ASK_RULES } from "../../history/asks";
import { suitedLands } from "../../history/goods";
import { ASKS, type Ask, type HistoryEvent, type Religion } from "../../history/types";
import { ASK_WORDS } from "../../text/asks";
import { roughly, type Piece } from "../../text/parts";
import {
  countAt,
  endOf,
  idAt,
  kmBetween,
  peakOf,
  provincesWith,
  widest,
  type Chronicle,
} from "../chronicle";
import { counted, inWords, provinces, shareOf, times, type Teller } from "../teller";
import { define, refs, type Detector } from "./define";

/** The faith that most of the provinces which followed `faith` in `year` turned to, if one did. */
function successor(c: Chronicle, faith: number, year: number): number[] {
  const next = new Map<number, number>();
  const followed = provincesWith(c.faiths, faith, year);
  for (const p of followed) {
    const id = c.faiths[p]!.find((h) => h.year > year && h.id !== faith)?.id ?? -1;
    if (id >= 0) next.set(id, (next.get(id) ?? 0) + 1);
  }
  const [most] = [...next].sort((a, b) => b[1] - a[1]);
  return most === undefined || most[1] * 2 <= followed.length ? [] : [most[0]];
}

/** ": most of them had turned to the X faith", when most turned to the same. */
const turned = (t: Teller, others: readonly { kind: string; id: number }[]): Piece => {
  const to = others.find((o) => o.kind === "religion");
  return to === undefined ? "" : [". Most of the land had turned to ", t.faith(to.id)];
};

/** The faiths that split from each faith, by parent. */
function schisms(c: Chronicle): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const r of c.history.religions) {
    if (r.parent >= 0) out.set(r.parent, [...(out.get(r.parent) ?? []), r.id]);
  }
  return out;
}

/** A time in which the people of a province held a faith that asked `ask` of them. */
interface Asked {
  province: number;
  from: number;
  to: number;
}

/** Where and when people had to do as `ask` says because of the faith `r`. */
function askedBy(c: Chronicle, r: Religion, ask: Ask): Asked[] {
  const times = r.asks.filter((t) => t.ask === ask);
  if (times.length === 0) return [];
  return c.faiths.flatMap((list, province) =>
    list.flatMap((held, i) => {
      if (held.id !== r.id) return [];
      const until = list[i + 1]?.year ?? c.years;
      return times.flatMap((t) => {
        const from = Math.max(held.year, t.from);
        const to = Math.min(until, endOf(c, t.until));
        return from < to ? [{ province, from, to }] : [];
      });
    }),
  );
}

/** What a council settled: a thing asked from then on, or no more. */
function ruling(e: HistoryEvent): string {
  const why = e.causes.find((x) => x.kind === "condition");
  if (why?.kind !== "condition") return "it changed what it asks";
  const words = ASK_WORDS[ASKS[why.value]!];
  return why.code === "rule-wanted" ? words.rule : words.free;
}

export const FAITHS: readonly Detector[] = [
  define({
    id: "faith.share",
    family: "faiths",
    topic: "faith-size",
    kind: "religion",
    perHistory: true,
    least: 0.15,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        if (r.origin === "folk") return [];
        const { value, share, year, count } = widest(c, c.faithSizes[r.id]!);
        return [
          {
            id: r.id,
            value,
            from: r.founded,
            to: year,
            others: [
              ...refs("settlement", [r.holySites[0]!]),
              ...refs("character", r.founder < 0 ? [] : [r.founder]),
              ...refs("religion", r.parent < 0 ? [] : [r.parent]),
            ],
            facts: { count, share },
          },
        ];
      }),
    title: (t, f) => ["the rise of ", t.faith(f.subject.id)],
    tell: (t, f, s) => {
      const [town, from] = f.others;
      return [
        ...(from?.kind === "character"
          ? ["in ", t.year(f.from), ", ", t.person(from.id), " began to preach ", s.them, " in "]
          : [s.it, " split from ", t.faith(from!.id), " in "]),
        from?.kind === "character" ? t.place(town!.id, f.from) : t.year(f.from),
        ". By ",
        t.year(f.to),
        `, ${shareOf(f.facts.share)} the settled world followed it: ${provinces(f.facts.count)}`,
      ];
    },
  }),
  define({
    id: "faith.schisms",
    family: "faiths",
    kind: "religion",
    perHistory: true,
    least: 2,
    find: (c) =>
      [...schisms(c)].map(([id, list]) => ({
        id,
        value: list.length,
        from: c.history.religions[list[0]!]!.founded,
        to: c.history.religions[list.at(-1)!]!.founded,
        others: refs("religion", list),
        facts: {},
      })),
    title: (_, f) => `one faith became ${inWords(f.value + 1)}`,
    tell: (t, f, s) => [
      s.it,
      ` gave rise to ${counted(f.value, "other", "others")}: `,
      t.list(
        f.others.map((o) => [t.faith(o.id), " in ", t.year(t.c.history.religions[o.id]!.founded)]),
        "faith",
        "faiths",
        4,
      ),
    ],
  }),
  define({
    id: "faith.outgrew",
    family: "faiths",
    topic: "faith-size",
    kind: "religion",
    perHistory: true,
    least: 6,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        if (r.parent < 0) return [];
        const parent = c.faithSizes[r.parent]!;
        const { count, year } = peakOf(c.faithSizes[r.id]!);
        const left = countAt(parent, year);
        if (count <= left) return [];
        return [
          {
            id: r.id,
            value: count - left,
            from: r.founded,
            to: year,
            others: refs("religion", [r.parent]),
            facts: {
              count,
              left,
              first: countAt(c.faithSizes[r.id]!, r.founded),
              rest: countAt(parent, r.founded),
            },
          },
        ];
      }),
    title: () => "the branch that outgrew the tree",
    tell: (t, f, s) => [
      s.it,
      " broke away from ",
      t.faith(f.others[0]!.id),
      " in ",
      t.year(f.from),
      `, with ${provinces(f.facts.first)} to its parent's ${inWords(f.facts.rest)}. By `,
      t.year(f.to),
      ` it had ${inWords(f.facts.count)}, and its parent ${f.facts.left === 0 ? "none" : inWords(f.facts.left)}`,
    ],
  }),
  define({
    id: "faith.wars",
    family: "faiths",
    kind: "religion",
    perHistory: true,
    least: 2,
    find: (c) => {
      const wars = new Map<number, number[]>();
      for (const w of c.history.wars) {
        if (w.goalKind !== "holy-war") continue;
        const faith = idAt(c.beliefs[w.attacker]!, w.started);
        wars.set(faith, [...(wars.get(faith) ?? []), w.id]);
      }
      return [...wars].map(([id, list]) => {
        const all = list.map((w) => c.history.wars[w]!);
        return {
          id,
          value: list.length,
          from: all[0]!.started,
          to: endOf(c, all.at(-1)!.ended),
          others: [...refs("realm", new Set(all.map((w) => w.attacker))), ...refs("war", list)],
          facts: { won: all.filter((w) => w.outcome === "attacker").length },
        };
      });
    },
    title: (_, f) => `${inWords(f.value)} holy wars`,
    tell: (t, f, s) => [
      `${inWords(f.value)} holy wars were fought to spread `,
      s.them,
      ", ",
      t.span(f.from, f.to),
      f.facts.won === 0
        ? ". None of them was won"
        : `. ${counted(f.facts.won, "of them was won", "of them were won")}`,
    ],
  }),
  define({
    id: "faith.lost",
    family: "lost-faiths",
    topic: "faith-size",
    kind: "religion",
    perHistory: true,
    least: 4,
    ends: true,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        if (r.ended < 0 || r.origin === "folk") return [];
        const { count, year } = peakOf(c.faithSizes[r.id]!);
        return [
          {
            id: r.id,
            value: count,
            from: year,
            to: r.ended,
            others: refs("religion", successor(c, r.id, year)),
            facts: {},
          },
        ];
      }),
    title: (t, f) => [t.faith(f.subject.id), " is forgotten"],
    tell: (t, f, s) => [
      "in ",
      t.year(f.from),
      `, ${provinces(f.value)} followed `,
      s.them,
      ". By ",
      t.year(f.to),
      " nobody did",
      turned(t, f.others),
    ],
  }),
  define({
    id: "faith.old-lost",
    family: "lost-faiths",
    topic: "faith-size",
    kind: "religion",
    perHistory: true,
    least: 8,
    ends: true,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        if (r.ended < 0 || r.origin !== "folk") return [];
        const { count, year } = peakOf(c.faithSizes[r.id]!);
        const others = refs("religion", successor(c, r.id, year));
        return [{ id: r.id, value: count, from: year, to: r.ended, others, facts: {} }];
      }),
    title: (t, f) => ["the end of ", t.faith(f.subject.id)],
    tell: (t, f, s) => [
      "in ",
      t.year(f.from),
      `, ${provinces(f.value)} still kept `,
      s.them,
      ". By ",
      t.year(f.to),
      " nobody did",
      turned(t, f.others),
    ],
  }),
  define({
    id: "faith.refuge",
    family: "lost-faiths",
    topic: "faith-size",
    kind: "religion",
    least: 8,
    ends: true,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        const today = countAt(c.faithSizes[r.id]!, c.years);
        if (r.ended >= 0 || today === 0 || today > 2) return [];
        const { count, year } = peakOf(c.faithSizes[r.id]!);
        const where = c.faiths.flatMap((list, p) => (idAt(list, c.years) === r.id ? [p] : []));
        return [
          {
            id: r.id,
            value: count,
            from: year,
            to: c.years,
            others: [...refs("province", where), ...refs("religion", successor(c, r.id, year))],
            facts: {},
          },
        ];
      }),
    title: (t, f) => ["the last who keep ", t.faith(f.subject.id)],
    tell: (t, f, s) => {
      const left = f.others.filter((o) => o.kind === "province");
      const to = f.others.find((o) => o.kind === "religion");
      return [
        "in ",
        t.year(f.from),
        `, ${provinces(f.value)} followed `,
        s.them,
        to === undefined
          ? ". Today only "
          : [". Most of the land has since turned to ", t.faith(to.id), ", and only "],
        t.list(
          left.map((o) => t.name("province", o.id)),
          "province",
          "provinces",
        ),
        left.length === 1 ? " still follows it" : " still follow it",
      ];
    },
  }),
  define({
    id: "faith.comeback",
    family: "lost-faiths",
    topic: "faith-size",
    kind: "religion",
    least: 8,
    find: (c) =>
      c.faithSizes.flatMap((list, id) => {
        let before = list[0];
        let best:
          | {
              value: number;
              before: { count: number; year: number };
              low: { count: number; year: number };
              after: { count: number; year: number };
            }
          | undefined;
        list.forEach((low, i) => {
          if (before === undefined || low.count > before.count) before = low;
          if (low.count === 0 || low.count > 2 || i === 0) return;
          const after = peakOf(list.slice(i));
          const value = Math.min(before.count, after.count);
          if (value > (best?.value ?? 0)) best = { value, before, low, after };
        });
        if (best === undefined) return [];
        return [
          {
            id,
            value: best.value,
            from: best.before.year,
            to: best.after.year,
            facts: {
              before: best.before.count,
              low: best.low.count,
              lowYear: best.low.year,
              after: best.after.count,
            },
          },
        ];
      }),
    title: (t, f) => ["the return of ", t.faith(f.subject.id)],
    tell: (t, f, s) => [
      "in ",
      t.year(f.from),
      `, ${provinces(f.facts.before)} followed `,
      s.them,
      ", and in ",
      t.year(f.facts.lowYear),
      ` only ${inWords(f.facts.low)} did. By `,
      t.year(f.to),
      ` it had ${inWords(f.facts.after)}${f.facts.after > f.facts.before ? ", more than ever" : " again"}`,
    ],
  }),
  define({
    id: "faith.councils",
    family: "asks",
    kind: "religion",
    perHistory: true,
    least: 2,
    find: (c) => {
      const held = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events)
        if (e.type === "council-held")
          held.set(e.subjects[0]!.id, [...(held.get(e.subjects[0]!.id) ?? []), e]);
      return [...held]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((e) => e.id),
          facts: {},
        }));
    },
    title: (_, f) => `a faith that changed its mind ${times(f.value)}`,
    tell: (t, f, s) => {
      const said = f.events.map((id) => ruling(t.c.history.events[id]!));
      const told = f.events.flatMap((id, i) => {
        // The first two and the last of many.
        const isLast = i > 0 && i === f.value - 1;
        if (i > 1 && !isLast) return [];
        const again =
          said.indexOf(said[i]!) < i && !/ (?:again|any more)$/.test(said[i]!) ? " again" : "";
        const { year } = t.c.history.events[id]!;
        return [
          i === 0 ? ". " : isLast ? "; and " : "; ",
          i > 2 ? "at last, from " : "from ",
          ...[t.year(year), " on, ", said[i]!, again],
        ];
      });
      return [s.of("heads"), ` met ${times(f.value)} to change what it asked of its people`, told];
    },
  }),
  define({
    id: "faith.vines",
    family: "asks",
    kind: "religion",
    least: 3,
    find: (c) => {
      const vines = suitedLands(c.world).wine;
      return c.history.religions.flatMap((r) => {
        if (r.origin === "folk") return [];
        const dry = askedBy(c, r, "no-wine").filter(
          (x) => (vines?.[x.province] ?? 0) > ASK_RULES.vines,
        );
        let best = { year: 0, count: 0 };
        for (const { from: year } of [...dry].sort((a, b) => a.from - b.from)) {
          const count = dry.filter((x) => x.from <= year && x.to > year).length;
          if (count > best.count) best = { year, count };
        }
        if (best.count === 0) return [];
        const from = Math.min(...dry.map((x) => x.from));
        return [{ id: r.id, value: best.count, from, to: best.year, facts: {} }];
      });
    },
    title: (_, f) => `${provinces(f.value)} without wine`,
    tell: (t, f, s) => [
      ...["from ", t.year(f.from), " on ", s.them, " had vineyards pulled up, for nobody"],
      " was to drink wine. By ",
      t.year(f.to),
      ` there was no wine any more in ${provinces(f.value)} where vines grow well`,
    ],
  }),
  define({
    id: "faith.journey",
    family: "asks",
    kind: "religion",
    least: 1500,
    find: (c) =>
      c.history.religions.flatMap((r) => {
        const city = c.history.settlements[r.holySites[0] ?? -1];
        if (city === undefined) return [];
        const open = (year: number): boolean =>
          endOf(c, city.abandoned) > year && idAt(c.faiths[city.province]!, year) === r.id;
        return askedBy(c, r, "journey")
          .filter((x) => open(x.from))
          .map((x) => ({
            id: r.id,
            value: Math.round(kmBetween(c.world, x.province, city.province)),
            from: r.founded,
            to: x.from,
            others: [...refs("settlement", [city.id]), ...refs("province", [x.province])],
            facts: {},
          }));
      }),
    title: (_, f) => `a pilgrimage of ${roughly(f.value)} km`,
    tell: (t, f, s) => [
      ...[s.it, " asked everybody to go to ", t.place(f.others[0]!.id, f.to)],
      ...[" once in their life. For the people of ", t.name("province", f.others[1]!.id)],
      ...[", from ", t.year(f.to), ` on, that was a way of ${roughly(f.value)} km`],
    ],
  }),
];
