/** What droughts, great winters and eruptions did, and what came of them. */
import type { Effect, HistoryEvent } from "../../history/types";
import { joinList, parts, roughly, type Piece } from "../../text/parts";
import { idAt, type Chronicle } from "../chronicle";
import { crowd, inWords, provinces, times, years, type Teller } from "../teller";
import { define, refs, type Detector, type Found } from "./define";

type Damage = Extract<Effect, { kind: "damage" }>;

const damageOf = (e: HistoryEvent): Damage[] =>
  e.effects.filter((x): x is Damage => x.kind === "damage");

/** A place is destroyed when it lost so much of itself. */
const DESTROYED = 0.5;

/** The people of a settlement in the last snapshot before `year`. */
function peopleBefore(c: Chronicle, settlement: number, year: number): number {
  const { snapshots } = c.history;
  let people = 0;
  for (const s of snapshots) {
    if (s.year >= year) break;
    people = s.settlementPopulation[settlement] ?? 0;
  }
  return people;
}

/** What hunger moves people to, in the order it is told: one of them, and many. */
const MOVES = [
  ["raid", "a raid", "raids"],
  ["horde", "a horde", "hordes"],
  ["feud", "a feud", "feuds"],
  ["religion-founded", "a new faith", "new faiths"],
  ["province-settled", "one land newly settled", "lands newly settled"],
] as const;

/** Per event, how many of each of `MOVES` name it as a cause. */
function movedBy(c: Chronicle): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const e of c.history.events) {
    const type = e.type === "government-changed" ? "horde" : e.type;
    const i = MOVES.findIndex(([move]) => move === type);
    if (i < 0) continue;
    for (const x of e.causes) {
      if (x.kind !== "event") continue;
      const list = out.get(x.event) ?? MOVES.map(() => 0);
      list[i]!++;
      out.set(x.event, list);
    }
  }
  return out;
}

/** The toll of the events of one kind that leave whole countries hungry. */
const toll =
  (type: "drought" | "great-winter") =>
  (c: Chronicle): Found<Record<string, number>>[] => {
    const moved = movedBy(c);
    return c.history.events.flatMap((e) => {
      if (e.type !== type) return [];
      const hunger = e.effects.find((x) => x.kind === "hunger");
      if (hunger?.kind !== "hunger") return [];
      const id = idAt(c.peoples[e.province]!, e.year);
      if (id < 0) return [];
      const to = Math.min(c.years, e.year + hunger.years - 1);
      const came = moved.get(e.id) ?? MOVES.map(() => 0);
      const facts: Record<string, number> = { provinces: e.provinces.length, years: hunger.years };
      MOVES.forEach(([move], i) => (facts[move] = came[i]!));
      return [
        {
          id,
          value: hunger.lost,
          from: e.year,
          to,
          known: Math.min(c.years, to + 5),
          events: [e.id],
          others: refs(
            "people",
            e.peoples.filter((p) => p !== id),
          ),
          facts,
        },
      ];
    });
  };

/** ". After it came eleven raids, a feud and a horde", empty when nothing did. */
function cameOf(facts: Readonly<Record<string, number>>): Piece {
  const list = MOVES.flatMap(([move, one, many]) => {
    const n = facts[move] ?? 0;
    return n === 0 ? [] : [parts(n === 1 ? one : `${inWords(n)} ${many}`)];
  });
  return list.length === 0 ? "" : [". It brought ", joinList(list)];
}

/** Those who were struck: the subject, and the other peoples. */
const struck = (t: Teller, f: { others: readonly { id: number }[] }, them: Piece): Piece =>
  t.list([them, ...f.others.map((o) => t.people(o.id))], "people", "peoples", 4);

export const DISASTERS: readonly Detector[] = [
  define({
    id: "volcano.toll",
    family: "volcanoes",
    kind: "volcano",
    least: 1000,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "eruption") return [];
        const id = e.subjects.find((x) => x.kind === "volcano")!.id;
        const fell = damageOf(e)
          .filter((d) => d.share >= DESTROYED)
          .map((d) => ({ id: d.settlement, people: peopleBefore(c, d.settlement, e.year) }))
          .sort((a, b) => b.people - a.people || a.id - b.id);
        if (fell.length === 0) return [];
        const gone = c.history.events.filter(
          (x) =>
            x.type === "settlement-abandoned" &&
            x.causes.some((y) => y.kind === "event" && y.event === e.id),
        ).length;
        return [
          {
            id,
            value: fell.reduce((n, x) => n + x.people, 0),
            from: e.year,
            to: e.year,
            events: [e.id],
            others: refs(
              "settlement",
              fell.map((x) => x.id),
            ),
            facts: { places: fell.length, largest: fell[0]!.people, gone },
          },
        ];
      }),
    title: (t, f) => ["the fire of ", t.name("volcano", f.subject.id)],
    tell: (t, f, s) => {
      const { places, largest, gone } = f.facts;
      const first = t.place(f.others[0]!.id, f.from);
      return [
        "in ",
        t.year(f.from),
        ", ",
        s.it,
        places === 1
          ? [" destroyed ", first, `, a place of ${roughly(largest)} people`]
          : [
              ` destroyed ${inWords(places)} places, the largest `,
              first,
              ` with its ${roughly(largest)} people`,
            ],
        gone === 0
          ? ""
          : places === 1
            ? ", and nobody ever lived there again"
            : `. ${gone === places ? "None" : inWords(gone)} of them ${gone === places ? "was ever built again" : gone === 1 ? "was never built again" : "were never built again"}`,
      ];
    },
  }),
  define({
    id: "city.buried",
    family: "volcanoes",
    topic: "town-size",
    kind: "settlement",
    least: 300,
    ends: true,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "settlement-abandoned") return [];
        const cause = e.causes[0];
        const fire = cause?.kind === "event" ? c.history.events[cause.event]! : undefined;
        if (fire?.type !== "eruption") return [];
        const id = e.settlements[0]!;
        const { founded } = c.history.settlements[id]!;
        return [
          {
            id,
            value: peopleBefore(c, id, e.year),
            from: founded,
            to: e.year,
            events: [fire.id, e.id],
            others: refs("volcano", [fire.subjects.find((x) => x.kind === "volcano")!.id]),
            facts: {},
          },
        ];
      }),
    title: (t, f) => ["under the ash of ", t.name("volcano", f.others[0]!.id)],
    tell: (t, f, s) => [
      `about ${roughly(f.value)} people lived in `,
      s.them,
      " when ",
      t.name("volcano", f.others[0]!.id),
      " buried it in ",
      t.year(f.to),
      ", ",
      years(f.to - f.from),
      " after its founding. Nobody has lived there since",
    ],
  }),
  define({
    id: "place.ashes",
    family: "volcanoes",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) => {
      const hits = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events) {
        if (e.type !== "eruption") continue;
        for (const d of damageOf(e))
          if (d.share >= 0.25) hits.set(d.settlement, [...(hits.get(d.settlement) ?? []), e]);
      }
      return [...hits].map(([id, list]) => {
        const by = new Set(list.map((e) => e.subjects.find((x) => x.kind === "volcano")!.id));
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((e) => e.id),
          others: refs("volcano", by),
          facts: { alive: c.history.settlements[id]!.abandoned < 0 ? 1 : 0 },
        };
      });
    },
    title: (t, f) => [t.place(f.subject.id, f.to), " below the volcano"],
    tell: (t, f, s) => [
      t.list(
        f.others.map((o) => t.name("volcano", o.id)),
        "volcano",
        "volcanoes",
      ),
      ` laid `,
      s.them,
      ` in ashes ${times(f.value)} `,
      t.span(f.from, f.to),
      f.facts.alive === 1 ? `, and ${times(f.value)} it was built again` : "",
    ],
  }),
  define({
    id: "people.drought",
    family: "weather",
    kind: "people",
    least: 20_000,
    like: "a drought",
    find: toll("drought"),
    title: (t, f) => ["the dry years from ", t.year(f.from)],
    tell: (t, f, s) => [
      f.to > f.from ? t.span(f.from, f.to) : ["in ", t.year(f.from)],
      ", the rains failed ",
      struck(t, f, s.them),
      `: in ${provinces(f.facts["provinces"]!)} about ${crowd(f.value)} people died`,
      cameOf(f.facts),
    ],
  }),
  define({
    id: "people.winter",
    family: "weather",
    kind: "people",
    least: 5000,
    like: "a winter",
    find: toll("great-winter"),
    title: (t, f) => ["the winter of ", t.year(f.from)],
    tell: (t, f, s) => [
      "the winter of ",
      t.year(f.from),
      " fell on ",
      struck(t, f, s.them),
      `: in ${provinces(f.facts["provinces"]!)} about ${crowd(f.value)} people died`,
      cameOf(f.facts),
    ],
  }),
];
