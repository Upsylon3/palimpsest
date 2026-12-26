/** What happened to treasures: who had them, where they went, and how long nobody knew. */
import { ownersOf } from "../../history/owners";
import type { EventType, Treasure, TreasureWay } from "../../history/types";
import { isYearPart, type EntityRef } from "../../text/entity";
import { inWords as words, roughly, type Piece } from "../../text/parts";
import { treasureGloss, treasureWord } from "../../text/treasures";
import { kmBetween, type Chronicle } from "../chronicle";
import { inWords, times, years, type Teller, type Told } from "../teller";
import { define, refs, type Detector } from "./define";

const treasureOf = (c: Chronicle, id: number): Treasure => c.history.treasures[id]!;

/** Who and what the words for a treasure name: "the crown of the Empire of X". */
const inGloss = (c: Chronicle, t: Treasure): EntityRef[] =>
  treasureGloss(c.world, t).flatMap((p) => (typeof p === "string" || isYearPart(p) ? [] : [p.ref]));

/** A treasure by its name and what it is, or by a word where the reader knows. */
const named = (t: Teller, id: number, s: Told): Piece =>
  typeof s.it === "string"
    ? s.it
    : [s.it, ", ", ...treasureGloss(t.c.world, treasureOf(t.c, id)), ","];

/** The courts and the houses of worship that had a treasure, in order. */
const holders = (c: Chronicle, t: Treasure) =>
  ownersOf(c.history, t).filter((o) => o.realm >= 0 || o.religion >= 0);

/** One of them: "the Kingdom of X", or "the priests of the Y faith". */
const holder = (t: Teller, { kind, id }: EntityRef, year: number): Piece =>
  kind === "religion" ? ["the priests of ", t.faith(id)] : t.realm(id, year);

/** The ways by which a treasure is taken from whoever has it. */
const FORCE: ReadonlySet<TreasureWay> = new Set(["plunder", "raid", "spoils", "seized"]);

/** How a treasure was lost, by what happened then: "it was laid in a grave at X in 512". */
const HOW: Partial<Record<EventType, string>> = {
  "settlement-sacked": "hidden from the enemy at",
  "settlement-abandoned": "left behind at",
  succession: "laid in a grave at",
};

/** The provinces a treasure lay in, one after another. */
const wayOf = (c: Chronicle, t: Treasure): number[] =>
  t.stays.map((s) => c.history.settlements[s.settlement]!.province);

export const TREASURES: readonly Detector[] = [
  define({
    id: "treasure.owners",
    family: "treasures",
    kind: "treasure",
    perHistory: true,
    least: 5,
    find: (c) =>
      c.history.treasures.map((x) => {
        const list = holders(c, x);
        return {
          id: x.id,
          value: list.length,
          from: x.made,
          to: list.at(-1)?.from ?? x.made,
          others: [
            ...list.map((o): EntityRef => {
              return o.religion >= 0
                ? { kind: "religion", id: o.religion }
                : { kind: "realm", id: o.realm };
            }),
            ...inGloss(c, x),
          ],
          facts: {},
        };
      }),
    title: (_, f) => `one treasure, ${inWords(f.value)} owners`,
    tell: (t, f, s) => [
      ...[named(t, f.subject.id, s), ` went through ${inWords(f.value)} hands, from `],
      ...[holder(t, f.others[0]!, f.from), " in ", t.year(f.from), " to "],
      ...[holder(t, f.others[f.value - 1]!, f.to), " in ", t.year(f.to)],
    ],
  }),
  define({
    id: "treasure.lost",
    family: "treasures",
    kind: "treasure",
    perHistory: true,
    least: 50,
    find: (c) => {
      const lost = new Map<number, number[]>();
      for (const e of c.history.events)
        if (e.type === "treasure-lost" || e.type === "treasure-stolen")
          lost.set(e.subjects[0]!.id, [...(lost.get(e.subjects[0]!.id) ?? []), e.id]);
      return c.history.treasures.flatMap((x) =>
        x.stays.flatMap((stay, i) => {
          const next = x.stays[i + 1];
          const gone = lost.get(x.id)?.find((e) => c.history.events[e]!.year === stay.until);
          if (next?.how !== "found" || gone === undefined) return [];
          return [
            {
              id: x.id,
              value: next.from - stay.until,
              from: stay.until,
              to: next.from,
              events: [gone, next.event],
              others: [...refs("settlement", [stay.settlement]), ...inGloss(c, x)],
              facts: {},
            },
          ];
        }),
      );
    },
    title: (_, f) => `a treasure nobody saw for ${years(f.value)}`,
    tell: (t, f, s) => {
      const [gone, found] = f.events.map((id) => t.c.history.events[id]!);
      const why = gone!.causes[0]!;
      const how = why.kind === "event" ? HOW[t.c.history.events[why.event]!.type] : undefined;
      const isStolen = gone!.type === "treasure-stolen";
      const isBack = found!.settlements[0] === f.others[0]!.id;
      return [
        ...[named(t, f.subject.id, s), ` was ${isStolen ? "stolen from" : (how ?? "lost at")} `],
        ...[t.place(f.others[0]!.id, f.from), " in ", t.year(f.from)],
        `. Nobody saw it for ${years(f.value)}, until it `,
        isBack && !isStolen
          ? "was dug up there in "
          : ["came to light at ", t.place(found!.settlements[0]!, f.to), " in "],
        t.year(f.to),
      ];
    },
  }),
  define({
    id: "treasure.spoils",
    family: "treasures",
    kind: "treasure",
    perHistory: true,
    least: 3,
    find: (c) =>
      c.history.treasures.flatMap((x) => {
        const taken = x.stays.filter((s) => FORCE.has(s.how));
        if (taken.length === 0) return [];
        return [
          {
            id: x.id,
            value: taken.length,
            from: taken[0]!.from,
            to: taken.at(-1)!.from,
            events: taken.map((s) => s.event),
            others: inGloss(c, x),
            facts: {},
          },
        ];
      }),
    title: (_, f) => `a treasure taken by force ${times(f.value)}`,
    tell: (t, f, s) => [
      ...[named(t, f.subject.id, s), ` was taken by force ${times(f.value)}: `],
      t.list(
        f.events.map((id) => {
          const e = t.c.history.events[id]!;
          return ["by ", t.realm(e.realms[0]!, e.year), " in ", t.year(e.year)];
        }),
        "time",
        "times",
      ),
    ],
  }),
  define({
    id: "treasure.far",
    family: "treasures",
    kind: "treasure",
    perHistory: true,
    least: 2000,
    find: (c) =>
      c.history.treasures.map((x) => {
        const way = wayOf(c, x);
        const km = way.reduce((sum, p, i) => {
          return i === 0 ? 0 : sum + kmBetween(c.world, way[i - 1]!, p);
        }, 0);
        const towns = new Set(x.stays.map((s) => s.settlement));
        return {
          id: x.id,
          value: Math.round(km),
          from: x.made,
          to: x.stays.at(-1)!.from,
          others: [
            ...refs("settlement", [x.stays[0]!.settlement, x.stays.at(-1)!.settlement]),
            ...inGloss(c, x),
          ],
          facts: { towns: towns.size },
        };
      }),
    title: (_, f) => `a treasure that went ${roughly(f.value)} km`,
    tell: (t, f, s) => {
      const [first, last] = f.others;
      const between = f.facts.towns - (first!.id === last!.id ? 1 : 2);
      return [
        ...[named(t, f.subject.id, s), ` went ${roughly(f.value)} km from hand to hand, from `],
        ...[t.place(first!.id, f.from), " in ", t.year(f.from)],
        between > 0 ? ` by way of ${words(between)} other ${between === 1 ? "town" : "towns"}` : "",
        first!.id === last!.id ? " and back again in " : [" to ", t.place(last!.id, f.to), " in "],
        t.year(f.to),
      ];
    },
  }),
  define({
    id: "place.hoard",
    family: "treasures",
    kind: "settlement",
    like: "a hoard",
    least: 4,
    find: (c) => {
      const at = new Map<number, { id: number; from: number; until: number }[]>();
      for (const x of c.history.treasures)
        for (const s of x.stays) {
          const list = at.get(s.settlement);
          const stay = { id: x.id, from: s.from, until: s.until };
          if (list === undefined) at.set(s.settlement, [stay]);
          else list.push(stay);
        }
      return [...at]
        .sort(([a], [b]) => a - b)
        .map(([id, stays]) => {
          let best: { year: number; here: number[] } = { year: 0, here: [] };
          for (const { from: year } of [...stays].sort((a, b) => a.from - b.from)) {
            const here = stays.filter((s) => s.from <= year && (s.until < 0 || s.until > year));
            if (here.length > best.here.length) best = { year, here: here.map((s) => s.id) };
          }
          return {
            id,
            value: best.here.length,
            from: best.year,
            to: best.year,
            others: refs("treasure", best.here),
            facts: {},
          };
        });
    },
    title: (_, f) => `${inWords(f.value)} treasures in one place`,
    tell: (t, f, s) => [
      ...["in ", t.year(f.to), ` ${inWords(f.value)} treasures lay `],
      ...[s.page ? "here" : ["in ", s.them], ": "],
      t.list(
        f.others.map((o) => {
          return [`the ${treasureWord(treasureOf(t.c, o.id))} `, t.name("treasure", o.id)];
        }),
        "treasure",
        "treasures",
        6,
      ),
    ],
  }),
];
