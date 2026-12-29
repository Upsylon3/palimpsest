/** What goods made of the world: great roads, crafts and their secrets, and lands that had all of something. */
import { GOOD_DEFS, GOODS, marketGoods, type Good } from "../../history/goods";
import { INNOVATIONS } from "../../history/innovations";
import { courseKm } from "../../history/roads";
import type { ConditionCode, Craft, HistoryEvent, War } from "../../history/types";
import type { EntityKind } from "../../text/entity";
import { craftWords } from "../../text/crafts";
import { PLURAL_GOODS } from "../../text/goods";
import { roughly, type Piece } from "../../text/parts";
import { endOf, idAt, type Chronicle } from "../chronicle";
import { counted, inWords, times, years, type Teller } from "../teller";
import { define, refs, type Detector } from "./define";

const goodOf = (index: number): Good => GOODS[index]!;
const indexOf = (good: Good): number => GOODS.indexOf(good);

/** Per great road, its events in order: it rose, took another course, fell silent. */
const roadEvents = new WeakMap<Chronicle, number[][]>();
function eventsOfRoad(c: Chronicle, road: number): HistoryEvent[] {
  let all = roadEvents.get(c);
  if (all === undefined) {
    all = c.history.roads.map(() => []);
    for (const e of c.of("road-rose", "road-moved", "road-fell"))
      for (const x of e.effects) if (x.kind === "road") all[x.road]!.push(e.id);
    roadEvents.set(c, all);
  }
  return all[road]!.map((id) => c.history.events.get(id)!);
}

/** Who held the land of a settlement in a year, -1 for nobody. */
const lordOf = (c: Chronicle, settlement: number, year: number): number =>
  idAt(c.owners[c.history.settlements[settlement]!.province]!, year);

/** How a secret first came to another realm, and what the cause of that event tells of it. */
const LEAKS: Partial<
  Record<ConditionCode, { kind: EntityKind; tell: (t: Teller, by: Piece, realm: Piece) => Piece }>
> = {
  "craftsmen-taken": {
    kind: "settlement",
    tell: (_, by, realm) => ["masters led away from ", by, " taught it in ", realm],
  },
  "craftsmen-fled": {
    kind: "settlement",
    tell: (_, by, realm) => ["masters who had fled from ", by, " taught it in ", realm],
  },
  "secret-married": {
    kind: "character",
    tell: (_, by, realm) => ["a bride, ", by, ", told it in ", realm],
  },
  "learned-from-book": {
    kind: "book",
    tell: (_, by, realm) => [realm, " learned it out of a book, ", by],
  },
};
const LEAK_CODES = Object.keys(LEAKS) as ConditionCode[];

/** The first time a secret came to another realm by one of `LEAKS`. */
function firstLeak(c: Chronicle, innovation: number, until: number) {
  for (const { year, id: realm, event } of c.learned[innovation]!) {
    if (year > until) return undefined;
    for (const x of c.history.events.get(event)!.causes) {
      if (x.kind !== "condition" || !LEAK_CODES.includes(x.code)) continue;
      const way = LEAK_CODES.indexOf(x.code);
      const { kind } = LEAKS[x.code]!;
      const id = kind === "settlement" ? c.history.crafts[x.value]!.settlement : x.value;
      return { year, realm, event, way, by: { kind, id } };
    }
  }
  return undefined;
}

/** The towns whose masters learned from those of `craft`, or from their pupils, by when they began. */
function pupilsOf(crafts: readonly Craft[], craft: Craft): Craft[] {
  const line = new Set([craft.id]);
  // A craft comes after the one that it came from.
  for (const c of crafts) if (line.has(c.from)) line.add(c.id);
  const towns = new Set([craft.settlement]);
  return crafts.filter((c) => {
    if (!line.has(c.id) || towns.has(c.settlement)) return false;
    towns.add(c.settlement);
    return true;
  });
}

/** The times in which every open source of a good lay in one realm, once merchants carried it. */
function soleHolders(c: Chronicle): { realm: number; good: Good; from: number; to: number }[] {
  const { sources, routes } = c.history;
  const out: { realm: number; good: Good; from: number; to: number }[] = [];
  for (const good of new Set(sources.map((s) => s.good))) {
    const all = sources.filter((s) => s.good === good);
    const lands = all.flatMap((s) => s.provinces.map((p) => c.owners[p]!));
    const carried = Math.min(
      ...routes.flatMap((r) => r.cargo.filter((x) => x.goods.includes(good)).map((x) => x.year)),
    );
    const turns = new Set([
      ...all.flatMap((s) => [s.found, endOf(c, s.spent)]),
      ...lands.flatMap((list) => list.map((h) => h.year)),
      c.years,
    ]);
    let realm = -1;
    let from = 0;
    for (const year of [...turns].filter((y) => y >= carried).sort((a, b) => a - b)) {
      const open = all.filter((s) => s.found <= year && endOf(c, s.spent) > year);
      const lords = new Set(open.flatMap((s) => s.provinces.map((p) => idAt(c.owners[p]!, year))));
      const now = lords.size === 1 ? [...lords][0]! : -1;
      if (now === realm && year < c.years) continue;
      if (realm >= 0) out.push({ realm, good, from, to: year });
      [realm, from] = [now, year];
    }
  }
  return out;
}

/** Goods by how far merchants would carry them, the dearest first. */
const byWorth = (goods: readonly Good[]): Good[] =>
  [...goods].sort((a, b) => GOOD_DEFS[b].reach - GOOD_DEFS[a].reach || indexOf(a) - indexOf(b));

export const TRADE: readonly Detector[] = [
  define({
    id: "road.long",
    family: "roads",
    kind: "road",
    least: 4000,
    find: (c) =>
      c.history.roads.map((r) => {
        const km = r.courses.map((x) => courseKm(c.world, x));
        const value = Math.max(...km);
        const i = km.indexOf(value);
        const { year, stops } = r.courses[i]!;
        const lords = new Set(stops.map((s) => lordOf(c, s, year)).filter((id) => id >= 0));
        return {
          id: r.id,
          value,
          from: year,
          to: r.courses[i + 1]?.year ?? endOf(c, r.ended),
          events: [eventsOfRoad(c, r.id)[i]!.id],
          others: refs("settlement", [stops[0]!, stops.at(-1)!]),
          facts: { good: indexOf(r.good), markets: stops.length - 2, realms: lords.size },
        };
      }),
    title: (_, f) => `${goodOf(f.facts.good)} from ${roughly(f.value)} km away`,
    tell: (t, f, s) => [
      `${goodOf(f.facts.good)} went ${roughly(f.value)} km along `,
      ...[s.at(f.from), ", from ", t.place(f.others[0]!.id, f.from), " to "],
      ...[t.place(f.others[1]!.id, f.from), ` by way of `],
      counted(f.facts.markets, "other market", "other markets"),
      f.facts.realms < 2
        ? []
        : [
            ". In ",
            t.year(f.from),
            ` it ran through the lands of ${inWords(f.facts.realms)} realms`,
          ],
    ],
  }),
  define({
    id: "road.age",
    family: "roads",
    kind: "road",
    perHistory: true,
    ends: true,
    least: 250,
    find: (c) =>
      c.history.roads.map((r) => {
        const to = endOf(c, r.ended);
        const fallen = new Set<number>();
        for (const town of new Set(r.courses.flatMap((x) => x.stops))) {
          const list = c.owners[c.history.settlements[town]!.province]!;
          list.forEach(({ year, id }, i) => {
            if (id < 0 || year > to || (list[i + 1]?.year ?? Infinity) <= r.begun) return;
            const { ended } = c.history.realms[id]!;
            if (ended > r.begun && ended <= to) fallen.add(id);
          });
        }
        return {
          id: r.id,
          value: to - r.begun,
          from: r.begun,
          to,
          events: eventsOfRoad(c, r.id).map((e) => e.id),
          facts: {
            good: indexOf(r.good),
            fallen: fallen.size,
            turns: r.courses.length - 1,
            gone: r.ended < 0 ? 0 : 1,
          },
        };
      }),
    title: (_, f) =>
      f.facts.fallen > 1
        ? `the road that outlived ${inWords(f.facts.fallen)} realms`
        : `a road for ${years(f.value)}`,
    tell: (t, f, s) => {
      const { good, fallen, turns, gone } = f.facts;
      return [
        `merchants ${gone ? "carried" : "have carried"} ${goodOf(good)} along `,
        ...[s.at(f.to), ` for ${years(f.value)}, `],
        gone ? t.span(f.from, f.to) : ["since ", t.year(f.from)],
        fallen === 0 && turns === 0 ? [] : ". In that time ",
        fallen === 0 ? [] : `${inWords(fallen)} of the realms it ran through came to an end`,
        fallen > 0 && turns > 0 ? ", and " : [],
        turns === 0 ? [] : `it took another course ${times(turns)}`,
      ];
    },
  }),
  define({
    id: "secret.kept",
    family: "secrets",
    kind: "innovation",
    like: "a secret",
    perHistory: true,
    least: 150,
    find: (c) =>
      c.history.innovations.flatMap((r) => {
        const first = c.learned[r.innovation]?.[0];
        if (INNOVATIONS[r.innovation]!.secret !== true || first === undefined) return [];
        const to = endOf(c, r.out);
        const leak = firstLeak(c, r.innovation, to);
        const knew = c.learned[r.innovation]!.filter(
          (h) => h.year <= to && endOf(c, c.history.realms[h.id]!.ended) >= to,
        );
        return [
          {
            id: r.innovation,
            value: to - r.year,
            from: r.year,
            to,
            events: [first.event, ...(leak === undefined ? [] : [leak.event])],
            others: [
              ...refs("realm", [r.realm]),
              ...(leak === undefined ? [] : [...refs("realm", [leak.realm]), leak.by]),
            ],
            facts: {
              out: r.out < 0 ? 0 : 1,
              knew: new Set(knew.map((h) => h.id)).size,
              way: leak?.way ?? -1,
              year: leak?.year ?? r.year,
            },
          },
        ];
      }),
    title: (_, f) => `a secret of ${years(f.value)}`,
    tell: (t, f, s) => {
      const { out, knew, way, year } = f.facts;
      const [first, pupil, by] = f.others;
      const leak = way < 0 ? undefined : LEAKS[LEAK_CODES[way]!]!;
      return [
        ...["from ", t.year(f.from), " on, ", t.realm(first!.id, f.from), " kept "],
        ...[s.page ? [] : "the secret of ", s.them, " to itself"],
        leak === undefined
          ? []
          : [
              ...[". In ", t.year(year), " "],
              leak.tell(t, t.name(by!.kind, by!.id, year), t.realm(pupil!.id, year)),
            ],
        out
          ? [`. After ${years(f.value)}, in `, t.year(f.to), ", it was a secret no more"]
          : `. After ${years(f.value)} ${knew === 1 ? "only one realm knows" : `no more than ${inWords(Math.max(knew, 2))} realms know`} it`,
      ];
    },
  }),
  define({
    id: "craft.age",
    family: "crafts",
    kind: "settlement",
    perHistory: true,
    least: 300,
    find: (c) => {
      const best = new Map<number, Craft>();
      const lasted = (x: Craft): number => endOf(c, x.until) - x.since;
      for (const x of c.history.crafts) {
        const other = best.get(x.settlement);
        if (other === undefined || lasted(x) > lasted(other)) best.set(x.settlement, x);
      }
      return [...best].map(([id, x]) => ({
        id,
        value: lasted(x),
        from: x.since,
        to: endOf(c, x.until),
        others: refs("good", [indexOf(x.good)]),
        facts: { gone: x.until < 0 ? 0 : 1 },
      }));
    },
    title: (_, f) => `${years(f.value)} of ${goodOf(f.others[0]!.id)}`,
    tell: (t, f, s) => {
      const words = craftWords(goodOf(f.others[0]!.id));
      const where = s.page ? "here" : ["in ", s.at(f.from)];
      return f.facts.gone
        ? [
            `for ${years(f.value)}, `,
            ...[t.span(f.from, f.to), `, ${words.who} worked `, where],
            `, and merchants came for their `,
            t.name("good", f.others[0]!.id),
          ]
        : [
            `${words.who} have worked `,
            ...[where, ` for ${years(f.value)}, since `, t.year(f.from)],
            ", and merchants still come for their ",
            t.name("good", f.others[0]!.id),
          ];
    },
  }),
  define({
    id: "craft.school",
    family: "crafts",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) => {
      const { crafts } = c.history;
      return crafts.flatMap((x) => {
        const pupils = pupilsOf(crafts, x);
        if (pupils.length === 0) return [];
        return [
          {
            id: x.settlement,
            value: pupils.length,
            from: x.since,
            to: pupils.at(-1)!.since,
            others: refs(
              "settlement",
              pupils.map((p) => p.settlement),
            ),
            facts: { good: indexOf(x.good) },
          },
        ];
      });
    },
    title: (_, f) => `where the ${craftWords(goodOf(f.facts.good)).who} came from`,
    tell: (t, f, s) => [
      `the ${craftWords(goodOf(f.facts.good)).who} of ${inWords(f.value)} other towns learned from the masters of `,
      ...[s.at(f.from), ", or from their pupils: "],
      t.list(
        f.others.map((o) => t.place(o.id, f.to)),
        "town",
        "towns",
      ),
    ],
  }),
  define({
    id: "good.only",
    family: "riches",
    kind: "realm",
    perHistory: true,
    least: 100,
    find: (c) =>
      soleHolders(c).map(({ realm, good, from, to }) => ({
        id: realm,
        value: to - from,
        from,
        to,
        others: refs("good", [indexOf(good)]),
        facts: { still: to === c.years ? 1 : 0 },
      })),
    title: (_, f) => `the only ${goodOf(f.others[0]!.id)} in the world`,
    tell: (t, f, s) => {
      const id = f.others[0]!.id;
      const came = !f.facts.still
        ? "came"
        : PLURAL_GOODS.has(goodOf(id))
          ? "have come"
          : "has come";
      return [
        f.facts.still ? ["since ", t.year(f.from)] : t.span(f.from, f.to),
        ...[" all the ", t.name("good", id), ` in the world ${came} from the lands of `],
        s.at(f.from),
      ];
    },
  }),
  define({
    id: "good.lost",
    family: "riches",
    kind: "good",
    like: "a loss",
    ends: true,
    least: 2,
    find: (c) =>
      GOODS.flatMap((good, id) => {
        const all = c.history.sources.filter((s) => s.good === good);
        if (all.length === 0 || all.some((s) => s.spent < 0)) return [];
        return [
          {
            id,
            value: all.length,
            from: Math.min(...all.map((s) => s.found)),
            to: Math.max(...all.map((s) => s.spent)),
            facts: {},
          },
        ];
      }),
    title: (_, f) => `the last ${goodOf(f.subject.id)}`,
    tell: (t, f, s) => [
      "people found ",
      ...[s.them, ` in ${inWords(f.value)} lands and used up one after another. In `],
      ...[t.year(f.to), " the last of them had nothing left to give"],
    ],
  }),
  define({
    id: "market.goods",
    family: "markets",
    kind: "settlement",
    least: 10,
    find: (c) =>
      [...marketGoods(c.history.routes)].map(([id, list]) => {
        const { year, goods } = list.reduce((a, b) => (b.goods.length > a.goods.length ? b : a));
        return {
          id,
          value: goods.length,
          from: year,
          to: year,
          others: refs("good", byWorth(goods).map(indexOf)),
          facts: {},
        };
      }),
    title: () => "a market for everything",
    tell: (t, f, s) => [
      ...["in ", t.year(f.from), ` ${inWords(f.value)} kinds of goods changed hands in `, s.them],
      ": ",
      t.list(
        f.others.map((o) => t.name("good", o.id)),
        "kind",
        "kinds",
      ),
    ],
  }),
  define({
    id: "good.wars",
    family: "prizes",
    kind: "good",
    like: "a prize",
    perHistory: true,
    least: 3,
    find: (c) => {
      const by = new Map<number, War[]>();
      for (const w of c.history.wars)
        if (w.good >= 0) by.set(w.good, [...(by.get(w.good) ?? []), w]);
      return [...by]
        .sort(([a], [b]) => a - b)
        .map(([id, wars]) => ({
          id,
          value: wars.length,
          from: wars[0]!.started,
          to: wars.at(-1)!.started,
          others: [
            ...refs(
              "war",
              wars.map((w) => w.id),
            ),
            ...refs("realm", new Set(wars.flatMap((w) => [w.attacker, w.defender]))),
          ],
          facts: {},
        }));
    },
    title: (_, f) => `${inWords(f.value)} wars over ${goodOf(f.subject.id)}`,
    tell: (t, f, s) => [
      `${inWords(f.value)} wars were fought over `,
      ...[s.page && PLURAL_GOODS.has(goodOf(f.subject.id)) ? "them" : s.them, ": "],
      t.list(
        f.others.slice(0, f.value).map((o) => {
          const w = t.c.history.wars[o.id]!;
          const [who, whom] = [t.realm(w.attacker, w.started), t.realm(w.defender, w.started)];
          return [who, " against ", whom, " in ", t.year(w.started)];
        }),
        "war",
        "wars",
        4,
      ),
    ],
  }),
];
