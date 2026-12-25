/** What herders, seafarers, hill peoples and those of the cold woods did that farmers do not. */
import { QUARRELS } from "../../history/feuds";
import { GOVERNMENT, type HistoryEvent } from "../../history/types";
import { governmentAt } from "../../text/entity";
import { countAt, endOf, idAt, reignIn, widest, type Chronicle } from "../chronicle";
import { counted, inWords, provinces, shareOf, times, years } from "../teller";
import { define, refs, type Detector } from "./define";

/** The event that a cause of `e` names, of one of these types. */
function causeOf(
  c: Chronicle,
  e: HistoryEvent,
  ...types: HistoryEvent["type"][]
): HistoryEvent | undefined {
  for (const x of e.causes) {
    const event = x.kind === "event" ? c.history.events[x.event]! : undefined;
    if (event !== undefined && types.includes(event.type)) return event;
  }
  return undefined;
}

/** The value of a condition among the causes of `e`, undefined without it. */
const conditionOf = (e: HistoryEvent, code: string): number | undefined => {
  const found = e.causes.find((x) => x.kind === "condition" && x.code === code);
  return found?.kind === "condition" ? found.value : undefined;
};

/** The events of a type, in lists by what `keysOf` names of each: a realm, a settlement. */
function listsOf(
  c: Chronicle,
  type: HistoryEvent["type"],
  keysOf: (e: HistoryEvent) => Iterable<number>,
): [number, HistoryEvent[]][] {
  const out = new Map<number, HistoryEvent[]>();
  for (const e of c.history.events) {
    if (e.type !== type) continue;
    for (const key of keysOf(e)) {
      const list = out.get(key);
      if (list === undefined) out.set(key, [e]);
      else list.push(e);
    }
  }
  return [...out].sort(([a], [b]) => a - b);
}

const ids = (events: readonly HistoryEvent[]): number[] => events.map((e) => e.id);

/** How often each id comes up, the commonest first. */
function tally(all: readonly number[]): [number, number][] {
  const seen = new Map<number, number>();
  for (const id of all) seen.set(id, (seen.get(id) ?? 0) + 1);
  return [...seen].sort(([a, m], [b, n]) => n - m || a - b);
}

const HUNGERS = {
  famine: "the famine",
  drought: "the drought",
  "great-winter": "the great winter",
};

/** The first years after a horde has broken up, in which most of what is left of it falls. */
const AFTER = 50;

export const WAYS_OF_LIFE: readonly Detector[] = [
  define({
    id: "horde.lands",
    family: "hordes",
    kind: "realm",
    least: 0.02,
    like: "a horde",
    find: (c) =>
      c.history.events.flatMap((e) => {
        const leader = e.type === "government-changed" ? conditionOf(e, "clan-leader") : undefined;
        if (leader === undefined) return [];
        const realm = e.realms[0]!;
        const next = c.forms[realm]!.find((f) => f.year > e.year);
        const to = next?.year ?? endOf(c, c.history.realms[realm]!.ended);
        const first = countAt(c.sizes[realm]!, e.year);
        const lands = c.sizes[realm]!.filter((x) => x.year > e.year && x.year <= to);
        const { value, share, year, count } = widest(c, lands);
        const hunger = causeOf(c, e, "famine", "drought", "great-winter");
        if (count <= first) return [];
        return [
          {
            id: realm,
            // What it took, not what the clans had before.
            value: value * (1 - first / count),
            from: e.year,
            to: year,
            events: [e.id],
            others: refs("character", [leader]),
            facts: { first, count, share, hunger: hunger?.id ?? -1 },
          },
        ];
      }),
    title: (t, f) => ["the horde of ", t.person(f.others[0]!.id)],
    tell: (t, f, s) => {
      const hunger = t.c.history.events[f.facts.hunger];
      const after = hunger === undefined ? "" : HUNGERS[hunger.type as keyof typeof HUNGERS];
      return [
        s.at(f.from - 1),
        " became a horde in ",
        t.year(f.from),
        ", when ",
        t.person(f.others[0]!.id),
        ` gathered the clans of ${provinces(f.facts.first)}`,
        hunger === undefined ? "" : [` after ${after} of `, t.year(hunger.year)],
        ". By ",
        t.year(f.to),
        ` it held ${inWords(f.facts.count)}, ${shareOf(f.facts.share)} the settled world`,
      ];
    },
  }),
  define({
    id: "horde.heirs",
    family: "fall",
    kind: "realm",
    least: 3,
    like: "a horde",
    find: (c) => {
      const parts = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events) {
        if (e.type !== "realm-partitioned" && e.type !== "vassal-freed") continue;
        const died = causeOf(c, e, "succession");
        if (died === undefined) continue;
        const list = parts.get(died.id);
        if (list === undefined) parts.set(died.id, [e]);
        else list.push(e);
      }
      return [...parts].flatMap(([id, list]) => {
        const died = c.history.events[id]!;
        const realm = died.realms[0]!;
        if (governmentAt(c.history, realm, died.year - 1) !== GOVERNMENT.horde) return [];
        const reign = reignIn(c, realm, died.year - 1);
        if (reign === undefined) return [];
        const heirs = [realm, ...new Set(list.map((e) => e.realms[0]!).filter((r) => r !== realm))];
        const after = died.year + AFTER;
        const known = after <= c.years;
        const left = heirs.filter((r) => endOf(c, c.history.realms[r]!.ended) > after).length;
        const to = known ? after : died.year;
        return [
          {
            id: realm,
            value: heirs.length,
            from: reign.start,
            to,
            events: [id, ...ids(list)],
            others: [...refs("character", [reign.ruler]), ...refs("realm", heirs.slice(1))],
            facts: {
              died: died.year,
              held: countAt(c.sizes[realm]!, died.year - 1),
              left: known ? left : -1,
            },
          },
        ];
      });
    },
    title: (t, f) => ["the heirs of ", t.person(f.others[0]!.id)],
    tell: (t, f, s) => {
      const { died, held, left } = f.facts;
      return [
        "when ",
        t.person(f.others[0]!.id),
        " died in ",
        t.year(died),
        ", ",
        s.at(died - 1),
        ` held ${provinces(held)}. It broke into ${inWords(f.value)} realms`,
        left < 0
          ? ""
          : `, and ${years(AFTER)} later ${
              left === 0
                ? "none of them was left"
                : left === f.value
                  ? "all of them still stood"
                  : `${inWords(left)} of them still stood`
            }`,
      ];
    },
  }),
  define({
    id: "place.raided",
    family: "raids",
    kind: "settlement",
    perHistory: true,
    least: 3,
    find: (c) =>
      listsOf(c, "raid", (e) =>
        e.effects.flatMap((x) => (x.kind === "damage" ? [x.settlement] : [])),
      ).map(([id, list]) => {
        const by = tally(list.map((e) => e.realms[0]!));
        const ships = list.filter((e) => conditionOf(e, "raid-by-sea") !== undefined).length;
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: ids(list),
          others: refs(
            "realm",
            by.map(([realm]) => realm),
          ),
          facts: { ships, most: by[0]![1], realms: by.length },
        };
      }),
    title: (t, f) => [t.place(f.subject.id, f.to), `, plundered ${times(f.value)}`],
    tell: (t, f, s) => {
      const { ships, most, realms } = f.facts;
      const by = t.realm(f.others[0]!.id, f.to);
      return [
        ships === f.value ? "raiders came over the sea to " : "raiders burned houses in ",
        s.them,
        ` ${times(f.value)} `,
        t.span(f.from, f.to),
        realms === 1
          ? [", every time from ", by]
          : most > 1
            ? [`, ${times(most)} from `, by]
            : `, each time from another realm`,
      ];
    },
  }),
  define({
    id: "realm.raider",
    family: "raids",
    kind: "realm",
    perHistory: true,
    least: 6,
    find: (c) =>
      listsOf(c, "raid", (e) => [e.realms[0]!]).map(([id, list]) => {
        const victims = tally(
          list.flatMap((e) => (e.realms[1] === undefined ? [] : [e.realms[1]])),
        );
        const ships = list.filter((e) => conditionOf(e, "raid-by-sea") !== undefined).length;
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: ids(list),
          others: refs(
            "realm",
            victims.map(([realm]) => realm),
          ),
          facts: { ships, most: victims[0]?.[1] ?? 0, realms: victims.length },
        };
      }),
    title: (_, f) => `${inWords(f.value)} raids`,
    tell: (t, f, s) => {
      const { ships, most, realms } = f.facts;
      return [
        t.span(f.from, f.to),
        ", ",
        s.it,
        ` sent out raiders ${times(f.value)}`,
        ships === f.value ? ", always by ship" : ships > f.value / 2 ? ", mostly by ship" : "",
        realms === 0
          ? ", and always to lands without a realm"
          : most > 2
            ? [`: ${times(most)} to `, t.realm(f.others[0]!.id, f.to)]
            : `. It plundered ${counted(realms, "realm", "realms")}`,
      ];
    },
  }),
  define({
    id: "city.daughter",
    family: "colonies",
    kind: "settlement",
    least: 1.5,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "colony-founded") return [];
        const [id, mother] = e.settlements as [number, number];
        let best = { value: 0, year: e.year, people: 0, home: 0 };
        for (const s of c.history.snapshots) {
          if (s.year <= e.year) continue;
          const [people, home] = [s.settlementPopulation[id]!, s.settlementPopulation[mother]!];
          if (people < 3000 || home < 500 || people / home <= best.value) continue;
          best = { value: people / home, year: s.year, people, home };
        }
        if (best.value === 0) return [];
        const { value, year, people } = best;
        return [
          {
            id,
            value,
            from: e.year,
            to: year,
            events: [e.id],
            others: refs("settlement", [mother]),
            facts: { people },
          },
        ];
      }),
    title: (t, f) => ["the daughter of ", t.place(f.others[0]!.id, f.from)],
    tell: (t, f, s) => {
      const n = Math.floor(f.value + 0.05);
      return [
        "ships from ",
        t.place(f.others[0]!.id, f.from),
        " founded ",
        s.them,
        " in ",
        t.year(f.from),
        ". By ",
        t.year(f.to),
        ` ${s.again.it} had ${timesAsMany(n)} people as `,
        t.place(f.others[0]!.id, f.to),
      ];
    },
  }),
  define({
    id: "city.mother",
    family: "colonies",
    kind: "settlement",
    perHistory: true,
    least: 2,
    find: (c) => {
      const freed = new Set<number>();
      for (const e of c.history.events) {
        const founding = e.type === "colony-freed" ? causeOf(c, e, "colony-founded") : undefined;
        if (founding !== undefined) freed.add(founding.id);
      }
      return listsOf(c, "colony-founded", (e) => [e.settlements[1]!]).map(([id, list]) => ({
        id,
        value: list.length,
        from: list[0]!.year,
        to: list.at(-1)!.year,
        known: Math.max(
          list.at(-1)!.year,
          ...c.history.events
            .filter(
              (e) => e.type === "colony-freed" && list.includes(causeOf(c, e, "colony-founded")!),
            )
            .map((e) => e.year),
        ),
        events: ids(list),
        others: refs(
          "settlement",
          list.map((e) => e.settlements[0]!),
        ),
        facts: { freed: list.filter((e) => freed.has(e.id)).length },
      }));
    },
    title: (_, f) => `the mother of ${counted(f.value, "town", "towns")}`,
    tell: (t, f, s) => [
      t.span(f.from, f.to),
      ", ships from ",
      s.them,
      ` founded ${counted(f.value, "town", "towns")} over the sea: `,
      t.list(
        f.others.map((o) => t.place(o.id, f.to)),
        "town",
        "towns",
      ),
      f.facts.freed === 0
        ? ""
        : `. ${inWords(f.facts.freed)} of them broke away from the realm that had sent them`,
    ],
  }),
  define({
    id: "realm.hired",
    family: "soldiers",
    kind: "realm",
    perHistory: true,
    least: 3,
    find: (c) => {
      const unpaid = new Map<number, number>();
      for (const e of c.history.events) {
        if (e.type !== "raid" || causeOf(c, e, "soldiers-hired") === undefined) continue;
        unpaid.set(e.realms[0]!, (unpaid.get(e.realms[0]!) ?? 0) + 1);
      }
      return listsOf(c, "soldiers-hired", (e) => [e.realms[1]!]).map(([id, list]) => {
        const by = tally(list.map((e) => e.realms[0]!));
        return {
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          known: Math.min(c.years, list.at(-1)!.year + 30),
          events: ids(list),
          others: refs(
            "realm",
            by.map(([realm]) => realm),
          ),
          facts: { unpaid: unpaid.get(id) ?? 0, most: by[0]![1], realms: by.length },
        };
      });
    },
    title: (_, f) => `soldiers in ${inWords(f.value)} wars of others`,
    tell: (t, f, s) => {
      const { unpaid, most, realms } = f.facts;
      const by = t.realm(f.others[0]!.id, f.to);
      return [
        t.span(f.from, f.to),
        ", the soldiers of ",
        s.them,
        ` fought for pay in ${counted(f.value, "war", "wars")} of other realms`,
        realms === 1
          ? [", always for ", by]
          : most > 2
            ? [`, ${inWords(most)} of them for `, by]
            : `, for ${inWords(realms)} employers`,
        unpaid === 0
          ? ""
          : `. They plundered ${unpaid === 1 ? "one employer" : `${inWords(unpaid)} employers`} who did not pay`,
      ];
    },
  }),
  define({
    id: "people.unbowed",
    family: "unbowed",
    kind: "people",
    least: 4,
    find: (c) => {
      const { realms, wars } = c.history;
      const peopleOf = (realm: number): number => realms[realm]!.people;
      /** Per people, the years in which strangers took a province of theirs. */
      const losses = new Map<number, number[]>();
      for (const id of c.captures.flat()) {
        const e = c.history.events[id]!;
        const people = idAt(c.peoples[e.province]!, e.year);
        if (people < 0 || people === peopleOf(e.realms[0]!)) continue;
        losses.set(people, [...(losses.get(people) ?? []), e.year]);
      }
      /** Per people, the wars that strangers began against a realm of theirs, by when they ended. */
      const attacks = new Map<number, typeof wars>();
      for (const w of wars) {
        const people = peopleOf(w.defender);
        if (w.ended < 0 || people === peopleOf(w.attacker)) continue;
        attacks.set(people, [...(attacks.get(people) ?? []), w]);
      }
      return [...attacks].flatMap(([id, list]) => {
        const lost = losses.get(id) ?? [];
        let best: typeof wars = [];
        let run: typeof wars = [];
        for (const w of [...list].sort((a, b) => a.ended - b.ended || a.id - b.id)) {
          const since = run[0]?.started ?? w.started;
          if (lost.some((y) => y >= since && y <= w.ended)) run = [];
          if (lost.some((y) => y >= w.started && y <= w.ended)) continue;
          run = [...run, w];
          if (run.length > best.length) best = run;
        }
        if (best.length === 0) return [];
        const from = Math.min(...best.map((w) => w.started));
        const by = tally(best.map((w) => w.attacker));
        return [
          {
            id,
            value: best.length,
            from,
            to: best.at(-1)!.ended,
            others: refs(
              "realm",
              by.map(([realm]) => realm),
            ),
            facts: { most: by[0]![1], realms: by.length },
          },
        ];
      });
    },
    title: () => "a people nobody could conquer",
    tell: (t, f, s) => [
      t.span(f.from, f.to),
      `, strangers made war on `,
      s.them,
      ` ${times(f.value)}`,
      f.facts.most > 2
        ? [`, ${times(f.facts.most)} `, t.realm(f.others[0]!.id, f.to), " alone"]
        : "",
      ", and never took a province of theirs",
    ],
  }),
  define({
    id: "place.feuds",
    family: "feuds",
    kind: "settlement",
    perHistory: true,
    least: 12,
    find: (c) =>
      listsOf(c, "feud", (e) => e.settlements).map(([id, list]) => {
        const long = (e: HistoryEvent): number =>
          e.effects.reduce((n, x) => n + (x.kind === "feud" ? x.years : 0), 0);
        const last = list.reduce((a, b) => (long(b) > long(a) ? b : a));
        return {
          id,
          value: list.length < 2 ? 0 : list.reduce((n, e) => n + long(e), 0),
          from: Math.max(0, list[0]!.year - long(list[0]!)),
          to: list.at(-1)!.year,
          events: ids(list),
          others: refs(
            "settlement",
            new Set(list.flatMap((e) => e.settlements.filter((s) => s !== id))),
          ),
          facts: {
            feuds: list.length,
            longest: long(last),
            over: conditionOf(last, "quarrel") ?? 0,
          },
        };
      }),
    title: (t, f) => [`${inWords(f.facts.feuds)} feuds in `, t.place(f.subject.id, f.to)],
    tell: (t, f, s) => [
      "the clans of ",
      s.them,
      ` had ${inWords(f.facts.feuds)} feuds with their neighbours `,
      t.span(f.from, f.to),
      `, ${years(f.value)} of killing in all. The longest, over ${QUARRELS[f.facts.over] ?? "an old insult"}, went on for ${years(f.facts.longest)}`,
    ],
  }),
  define({
    id: "people.divided",
    family: "divided",
    kind: "people",
    least: 5,
    find: (c) => {
      const byPeople = new Map<number, number[]>();
      for (const r of c.history.realms)
        byPeople.set(r.people, [...(byPeople.get(r.people) ?? []), r.id]);
      return [...byPeople].flatMap(([id, list]) => {
        const changes = list
          .flatMap((r) => {
            const { founded, ended } = c.history.realms[r]!;
            return ended < 0
              ? [[founded, 1]]
              : ([
                  [founded, 1],
                  [ended, -1],
                ] as number[][]);
          })
          .sort(([a, m], [b, n]) => a! - b! || m! - n!);
        let now = 0;
        let best = { n: 0, year: 0 };
        for (const [year, by] of changes) {
          now += by!;
          if (now > best.n) best = { n: now, year: year! };
        }
        const { n, year } = best;
        const standing = list.filter((r) => {
          const { founded, ended } = c.history.realms[r]!;
          return founded <= year && (ended < 0 || ended > year);
        });
        const largest = Math.max(...standing.map((r) => countAt(c.sizes[r]!, year)));
        const all = countAt(c.peopleSizes[id]!, year);
        return [{ id, value: n, from: year, to: year, facts: { largest, all } }];
      });
    },
    title: (_, f) => `one people, ${inWords(f.value)} realms`,
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      ", ",
      s.it,
      ` had ${inWords(f.value)} realms at once. The largest of them held ${provinces(f.facts.largest)}`,
    ],
  }),
  define({
    id: "realm.masters",
    family: "masters",
    kind: "realm",
    perHistory: true,
    least: 3,
    find: (c) =>
      c.overlords.flatMap((list, id) => {
        const sworn = list.filter((x) => x.id >= 0);
        const lords = [...new Set(sworn.map((x) => x.id))];
        if (lords.length === 0) return [];
        const end = endOf(c, c.history.realms[id]!.ended);
        const gone = lords
          .map((r) => c.history.realms[r]!.ended)
          .filter((ended) => ended >= 0 && ended <= end);
        const to = sworn.at(-1)!.year;
        return [
          {
            id,
            value: lords.length,
            from: sworn[0]!.year,
            to,
            known: Math.max(to, ...gone),
            events: sworn.map((x) => x.event),
            others: refs("realm", lords),
            facts: { outlived: gone.length },
          },
        ];
      }),
    title: (_, f) => `${inWords(f.value)} masters`,
    tell: (t, f, s) => [
      t.span(f.from, f.to),
      ", ",
      s.it,
      ` swore to ${inWords(f.value)} masters, one after the other: `,
      t.list(
        f.others.map((o) => t.realm(o.id, f.to)),
        "realm",
        "realms",
      ),
      f.facts.outlived === 0
        ? ""
        : f.facts.outlived === f.value
          ? ". It outlived them all"
          : `. It outlived ${inWords(f.facts.outlived)} of them`,
    ],
  }),
];

/** "twice as many", "half as many again": how a daughter town compares with her mother. */
function timesAsMany(n: number): string {
  if (n < 2) return "half as many again";
  return n === 2 ? "twice as many" : `${inWords(n)} times as many`;
}
