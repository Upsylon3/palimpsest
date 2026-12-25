import { isUprising, type HistoryEvent, type War } from "../../history/types";
import type { EntityRef } from "../../text/entity";
import type { Piece } from "../../text/parts";
import {
  countAt,
  endOf,
  peakOf,
  provincesWith,
  widest,
  worldAt,
  type Chronicle,
  type Count,
  type Hold,
} from "../chronicle";
import { counted, inWords, provinces, shareOf, times, years, type Teller } from "../teller";
import { define, refs, type Detector } from "./define";

/** The rules that say how large a realm was in their last year. */
const TELLS_SIZE = ["realm.rebel", "realm.rise"];

/** A rise or a fall is what happens to a realm within this many years. */
const SPAN = 40;

/** The size a realm ends each year with, one entry for each year it changed in. */
function byYear(list: readonly Count[]): Count[] {
  return list.filter((x, i) => list[i + 1]?.year !== x.year);
}

/** The `SPAN` years in which a size changed the most, upwards (1) or downwards (-1). */
function steepest(
  sizes: readonly Count[],
  way: 1 | -1,
): { before: number; after: number; from: number; to: number } | undefined {
  const list = byYear(sizes);
  let best: { before: number; after: number; from: number; to: number } | undefined;
  let most = 0;
  for (let i = 1; i < list.length; i++) {
    for (let j = i - 1; j >= 0 && list[i]!.year - list[j + 1]!.year <= SPAN; j--) {
      const by = way * (list[i]!.count - list[j]!.count);
      if (by <= most) continue;
      most = by;
      best = {
        before: list[j]!.count,
        after: list[i]!.count,
        from: list[j + 1]!.year,
        to: list[i]!.year,
      };
    }
  }
  return best;
}

/** The ways a province passes from one realm to another, as the facts of a finding count them. */
interface Ways {
  [way: string]: number;
  war: number;
  heir: number;
  joined: number;
  revolt: number;
  split: number;
  /** New realms that rose against it, one for each revolt that cost it land. */
  born: number;
}

/** The revolt that a realm was founded in, or its founding itself when it began in peace. */
function revoltBehind(c: Chronicle, founding: HistoryEvent): number {
  for (const x of founding.causes) {
    if (x.kind === "event" && isUprising(c.history.events[x.event])) return x.event;
  }
  return founding.id;
}

/** What brought a realm the provinces it gained (1) or lost (-1) between two years. */
function waysOf(
  c: Chronicle,
  realm: number,
  { from, to }: { from: number; to: number },
  way: 1 | -1,
): { events: number[]; ways: Ways; foe: number } {
  const ways: Ways = { war: 0, heir: 0, joined: 0, revolt: 0, split: 0, born: 0 };
  const events = new Set<number>();
  const foes = new Map<number, number>();
  let last = 0;
  for (const x of c.sizes[realm]!) {
    const step = (x.count - last) * way;
    last = x.count;
    if (step <= 0 || x.year < from || x.year > to) continue;
    const e = c.history.events[x.event]!;
    // A realm born in a revolt does not say whom it rose against; the revolt does.
    const known = events.size;
    events.add(e.type === "realm-founded" ? revoltBehind(c, e) : e.id);
    if (e.type === "realm-founded") ways.born += events.size - known;
    if (e.type === "province-conquered") {
      ways.war++;
      const foe = e.realms[way > 0 ? 1 : 0] ?? -1;
      if (foe >= 0) foes.set(foe, (foes.get(foe) ?? 0) + 1);
    } else if (e.type === "realm-inherited" || e.type === "province-transferred") ways.heir++;
    else if (e.type === "realm-founded") ways.revolt++;
    else if (e.type === "realm-partitioned") ways.split++;
    else ways.joined++;
  }
  const main = [...foes].sort((a, b) => b[1] - a[1])[0];
  return {
    events: [...events].sort((a, b) => a - b),
    ways,
    foe: main !== undefined && main[1] * 2 > ways.war ? main[0] : -1,
  };
}

/** The ruler who reigned for most of the years from `from` to `to`, -1 when none did. */
function mainRuler(c: Chronicle, realm: number, from: number, to: number): number {
  for (const r of c.reigns[realm]!) {
    const years = Math.min(to, endOf(c, r.end)) - Math.max(from, r.start);
    if (years * 10 >= Math.max(1, to - from) * 7) return r.ruler;
  }
  return -1;
}

/** "It took 22 in war, most of them from the Kingdom of X, and inherited nine." */
function gains({ war, heir, joined }: Ways, from: Piece): Piece {
  const came = `${inWords(joined)} joined it of ${joined === 1 ? "its" : "their"} own accord`;
  if (war + heir === 0) return joined > 0 ? `. ${came}` : "";
  const taken = war > 0 ? [` took ${inWords(war)} in war`, from] : "";
  const kept = heir > 0 ? `${war > 0 ? " and" : ""} inherited ${inWords(heir)}` : "";
  return [". It", taken, kept, joined > 0 ? `, and ${came}` : ""];
}

/** ", most of them to revolts". */
function losses({ war, heir, revolt, split }: Ways): string {
  const ways = [
    { n: war, how: "in war" },
    { n: revolt, how: "to revolts" },
    { n: heir, how: "as dowries" },
    { n: split, how: "to an heir" },
  ].sort((x, y) => y.n - x.n);
  const all = war + heir + revolt + split;
  const [first, second] = ways as [(typeof ways)[0], (typeof ways)[0]];
  if (all === 0) return "";
  if (first.n === all) return `, all of them ${first.how}`;
  return first.n * 2 > all ? `, most of them ${first.how}` : `, ${first.how} and ${second.how}`;
}

/** The realm to name beside `realm` in a war: its enemy, or the ally it was called up by. */
function otherIn(w: War, realm: number): number {
  if (w.attacker === realm) return w.defender;
  return w.defender === realm || w.attackerAllies.includes(realm) ? w.attacker : w.defender;
}

/** How a war began for one of its realms: "the Kingdom of X attacked it". */
function warBegins(t: Teller, w: War, realm: number): Piece {
  const other = t.realm(otherIn(w, realm), w.started);
  if (w.attacker === realm) return ["it attacked ", other];
  if (w.defender === realm) return [other, " attacked it"];
  return ["it went to war on the side of ", other];
}

/** Under whom something happened, when one ruler reigned over most of it. */
const under = (t: Teller, ruler: number | undefined): Piece =>
  ruler === undefined || ruler < 0 ? "" : [", under ", t.person(ruler)];

export const REALMS: readonly Detector[] = [
  define({
    id: "realm.share",
    family: "greatness",
    kind: "realm",
    least: 0.12,
    find: (c) =>
      c.sizes.flatMap((list, id) => {
        const { value, share, year, count } = widest(c, list);
        const ruler = mainRuler(c, id, year, year);
        return [
          {
            id,
            value,
            from: year,
            to: year,
            others: ruler < 0 ? [] : refs("character", [ruler]),
            facts: { count, share },
          },
        ];
      }),
    title: (t, f) => [t.realm(f.subject.id, f.to), " at its height"],
    tell: (t, f, s) => {
      const share = `${shareOf(f.facts.share)} the settled world`;
      const known = s.last?.to === f.to && TELLS_SIZE.includes(s.last.detector);
      return [
        known
          ? `that was ${share}`
          : [
              ...["in ", t.year(f.to), under(t, f.others[0]?.id), ", ", s.it],
              ` ruled ${share}: ${provinces(f.facts.count)}`,
            ],
        f.most ? ". No other realm has ever ruled so much of it" : "",
      ];
    },
  }),
  define({
    id: "realm.vassals",
    family: "greatness",
    kind: "realm",
    least: 3,
    find: (c) => {
      const steps = new Map<
        number,
        { year: number; vassal: number; event: number; by: 1 | -1 }[]
      >();
      const add = (
        lord: number,
        step: { year: number; vassal: number; event: number; by: 1 | -1 },
      ) => steps.set(lord, [...(steps.get(lord) ?? []), step]);
      c.overlords.forEach((list, vassal) =>
        list.forEach((h, i) => {
          if (h.id < 0) return;
          const until = list[i + 1]?.year ?? endOf(c, c.history.realms[vassal]!.ended) + 1;
          add(h.id, { year: h.year, vassal, event: h.event, by: 1 });
          add(h.id, { year: until, vassal, event: -1, by: -1 });
        }),
      );
      return [...steps].map(([id, list]) => {
        list.sort((a, b) => a.year - b.year || a.by - b.by);
        const now = new Map<number, number>();
        let best = { year: 0, vassals: new Map<number, number>() };
        for (const { year, vassal, event, by } of list) {
          if (by > 0) now.set(vassal, event);
          else now.delete(vassal);
          if (now.size > best.vassals.size) best = { year, vassals: new Map(now) };
        }
        const events = [...best.vassals.values()].sort((a, b) => a - b);
        return {
          id,
          value: best.vassals.size,
          from: events.length > 0 ? c.history.events[events[0]!]!.year : best.year,
          to: best.year,
          events,
          others: refs("realm", best.vassals.keys()),
          facts: {},
        };
      });
    },
    title: (t, f) => [`${inWords(f.value)} vassals of `, t.realm(f.subject.id, f.to)],
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      `, ${counted(f.value, "realm", "realms")} owed fealty to `,
      s.them,
      ": ",
      t.list(
        f.others.map((o) => t.realm(o.id, f.to)),
        "realm",
        "realms",
        4,
      ),
    ],
  }),
  define({
    id: "realm.rise",
    family: "rise",
    kind: "realm",
    least: 0.06,
    find: (c) =>
      c.sizes.flatMap((list, id) => {
        const best = steepest(list, 1);
        if (best === undefined || best.after - best.before < 8) return [];
        const { events, ways, foe } = waysOf(c, id, best, 1);
        const { from, to, before, after } = best;
        const ruler = mainRuler(c, id, from, to);
        return [
          {
            id,
            value: (after - before) / worldAt(c, to),
            from,
            to,
            events,
            others: [
              ...refs("character", ruler < 0 ? [] : [ruler]),
              ...refs("realm", foe < 0 ? [] : [foe]),
            ],
            facts: { ...ways, before, after, ruler, foe },
          },
        ];
      }),
    title: (t, f) => ["the rise of ", t.realm(f.subject.id, f.to)],
    tell: (t, f, s) => [
      f.from === f.to ? "in " : "between ",
      t.year(f.from),
      f.from === f.to ? " alone" : [" and ", t.year(f.to)],
      under(t, f.facts.ruler),
      ", ",
      s.it,
      ` grew from ${provinces(f.facts.before)} to ${inWords(f.facts.after)}`,
      gains(
        f.facts,
        f.facts.foe < 0 || f.facts.war < 4
          ? ""
          : [", most of them from ", t.realm(f.facts.foe, f.from), f.facts.heir > 0 ? "," : ""],
      ),
    ],
  }),
  define({
    id: "realm.rebel",
    family: "rise",
    kind: "realm",
    least: 8,
    find: (c) =>
      c.history.realms.flatMap((r) => {
        const cause = c.history.events[r.foundingEvent]!.causes.find(
          (x) => x.kind === "event" && isUprising(c.history.events[x.event]),
        );
        if (cause?.kind !== "event") return [];
        const old = c.history.events[cause.event]!.realms[0]!;
        const peak = peakOf(c.sizes[r.id]!);
        const taken = c.captures
          .flat()
          .filter((id) => {
            const { realms } = c.history.events[id]!;
            return realms[0] === r.id && realms[1] === old;
          })
          .sort((a, b) => a - b);
        const after = peakOf(c.sizes[old]!.filter((x) => x.year > r.founded)).count;
        if (taken.length === 0 || peak.count <= after) return [];
        return [
          {
            id: r.id,
            value: peak.count,
            from: r.founded,
            to: peak.year,
            events: [
              cause.event,
              r.foundingEvent,
              ...taken.filter((e) => c.history.events[e]!.year <= peak.year),
            ],
            others: refs("realm", [old]),
            facts: {
              first: countAt(c.sizes[r.id]!, r.founded),
              taken: taken.length,
              left: countAt(c.sizes[old]!, peak.year),
              fell: c.history.realms[old]!.ended,
            },
          },
        ];
      }),
    title: () => "the rebels who outgrew their masters",
    tell: (t, f, s) => {
      const old = f.others[0]!.id;
      const { first, taken, left, fell } = f.facts;
      return [
        s.it,
        " began in ",
        t.year(f.from),
        `, when ${provinces(first)} rose against `,
        t.realm(old, f.from),
        `. By `,
        t.year(f.to),
        ` it ruled ${inWords(f.value)}, ${inWords(taken)} of them taken from its old master, which `,
        left > 0 ? `had ${inWords(left)} left` : ["had fallen in ", t.year(fell)],
      ];
    },
  }),
  define({
    id: "realm.reversal",
    family: "rise",
    kind: "realm",
    least: 2,
    find: (c) =>
      c.overlords.flatMap((list, id) => {
        for (const sworn of list) {
          if (sworn.id < 0) continue;
          const turned = c.overlords[sworn.id]!.find((h) => h.id === id && h.year > sworn.year);
          if (turned === undefined) continue;
          return [
            {
              id,
              value: countAt(c.sizes[id]!, turned.year),
              from: sworn.year,
              to: turned.year,
              events: [sworn.event, turned.event],
              others: refs("realm", [sworn.id]),
              facts: {},
            },
          ];
        }
        return [];
      }),
    title: () => "the vassal that became the lord",
    tell: (t, f, s) => [
      "in ",
      t.year(f.from),
      " ",
      s.it,
      " swore fealty to ",
      t.realm(f.others[0]!.id, f.from),
      `. ${years(f.to - f.from)} later, in `,
      t.year(f.to),
      ", the old lord swore fealty to ",
      s.again.them,
    ],
  }),
  define({
    id: "realm.fall",
    family: "fall",
    kind: "realm",
    least: 0.06,
    find: (c) =>
      c.sizes.flatMap((list, id) => {
        // A crown that passes to an heir takes its lands along: that is no fall.
        const union = list.findIndex(
          (x, i) =>
            i > 0 &&
            x.count < list[i - 1]!.count &&
            c.history.events[x.event]!.type === "realm-inherited",
        );
        const best = steepest(union < 0 ? list : list.slice(0, union), -1);
        if (best === undefined || best.before - best.after < 8) return [];
        const { events, ways, foe } = waysOf(c, id, best, -1);
        const { from, to, before, after } = best;
        return [
          {
            id,
            value: (before - after) / worldAt(c, to),
            from,
            to,
            events,
            others: refs("realm", foe < 0 ? [] : [foe]),
            facts: { ...ways, before, after, foe },
          },
        ];
      }),
    title: (t, f) => ["the fall of ", t.realm(f.subject.id, f.from)],
    tell: (t, f, s) => [
      f.from === f.to ? "in " : "between ",
      t.year(f.from),
      f.from === f.to ? " alone" : [" and ", t.year(f.to)],
      ", ",
      s.it,
      f.facts.after === 0
        ? ` lost all of its ${provinces(f.facts.before)}`
        : ` lost ${inWords(f.facts.before - f.facts.after)} of its ${provinces(f.facts.before)}`,
      losses(f.facts),
      f.facts.born > 1 ? `. ${inWords(f.facts.born)} new realms came of it` : "",
      f.facts.foe < 0 || f.facts.war < 4
        ? ""
        : [". Most of what it lost in war went to ", t.realm(f.facts.foe, f.to)],
    ],
  }),
  define({
    id: "realm.brief-empire",
    family: "fall",
    kind: "realm",
    least: 20,
    find: (c) =>
      c.forms.flatMap((forms, id) => {
        const i = forms.findIndex((x) => x.form === 2);
        if (i < 0) return [];
        const { year: from } = forms[i]!;
        const { ended } = c.history.realms[id]!;
        const to = forms[i + 1]?.year ?? endOf(c, ended);
        if (forms[i + 1] === undefined && ended < 0) return [];
        const sizes = c.sizes[id]!.filter((x) => x.year <= to);
        return [
          {
            id,
            value: 60 - (to - from),
            from,
            to,
            facts: {
              years: to - from,
              peak: peakOf(sizes).count,
              left: countAt(c.sizes[id]!, to),
              fell: ended,
            },
          },
        ];
      }),
    title: (_, f) =>
      f.facts.years === 0
        ? "an empire for a season"
        : `an empire for ${counted(f.facts.years, "year", "years")}`,
    tell: (t, f, s) => [
      "in ",
      t.year(f.from),
      ", ",
      s.at(f.from - 1),
      ` became an empire, with ${provinces(f.facts.peak)} at its height`,
      f.facts.fell === f.to
        ? ""
        : [
            ". In ",
            t.year(f.to),
            `, with ${f.facts.left === 0 ? "none" : inWords(f.facts.left)} left, it was an empire no more`,
          ],
    ],
  }),
  define({
    id: "realm.slain",
    family: "fall",
    kind: "realm",
    least: 4,
    ends: true,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "realm-fell") return [];
        const id = e.realms[0]!;
        const last = e.causes.find(
          (x) => x.kind === "event" && c.history.events[x.event]!.type === "province-conquered",
        );
        if (last?.kind !== "event") return [];
        const by = c.history.events[last.event]!.realms[0]!;
        const oath = c.overlords[by]!.findIndex((h) => h.id === id);
        if (oath < 0) return [];
        const sworn = c.overlords[by]![oath]!;
        const freed = c.overlords[by]![oath + 1];
        return [
          {
            id,
            value: peakOf(c.sizes[id]!).count,
            from: sworn.year,
            to: e.year,
            events: [sworn.event, ...(freed === undefined ? [] : [freed.event]), last.event, e.id],
            others: refs("realm", [by]),
            facts: { freed: freed?.year ?? e.year },
          },
        ];
      }),
    title: () => "ended by its own vassal",
    tell: (t, f, s) => [
      t.realm(f.others[0]!.id, f.from),
      " swore fealty to ",
      s.them,
      " in ",
      t.year(f.from),
      f.facts.freed < f.to ? [" and was free of it by ", t.year(f.facts.freed)] : "",
      ". In ",
      t.year(f.to),
      " it took the last lands of its old lord, which had once ruled ",
      provinces(f.value),
    ],
  }),
  define({
    id: "realm.phoenix",
    family: "endurance",
    kind: "realm",
    least: 8,
    find: (c) =>
      c.sizes.flatMap((sizes, id) => {
        const list = byYear(sizes);
        let best = { value: 0, before: list[0], low: list[0], after: list[0] };
        for (let i = 1; i < list.length - 1; i++) {
          const low = list[i]!;
          if (low.count > 2 || low.count === 0) continue;
          const before = list.slice(0, i).reduce((a, b) => (b.count > a.count ? b : a));
          const after = list.slice(i + 1).reduce((a, b) => (b.count > a.count ? b : a));
          const value = Math.min(before.count, after.count);
          if (value > best.value) best = { value, before, low, after };
        }
        const { value, before, low, after } = best;
        if (before === undefined || low === undefined || after === undefined) return [];
        return [
          {
            id,
            value,
            from: before.year,
            to: after.year,
            facts: { before: before.count, low: low.count, lowYear: low.year, after: after.count },
          },
        ];
      }),
    title: (t, f) => [t.realm(f.subject.id, f.to), `, back from ${provinces(f.facts.low)}`],
    tell: (t, f, s) => [
      s.it,
      ` ruled ${provinces(f.facts.before)} in `,
      t.year(f.from),
      `. By `,
      t.year(f.facts.lowYear),
      ` it was down to ${inWords(f.facts.low)}. By `,
      t.year(f.to),
      ` it had ${inWords(f.facts.after)}`,
      f.facts.after > f.facts.before ? ", more than ever" : " again",
    ],
  }),
  define({
    id: "realm.capitals",
    family: "endurance",
    kind: "realm",
    perHistory: true,
    least: 3,
    find: (c) =>
      c.capitals.flatMap((list, id) => {
        const seats = list.filter((h) => h.id >= 0);
        if (seats.length < 2) return [];
        return [
          {
            id,
            value: seats.length - 1,
            from: seats[0]!.year,
            to: seats.at(-1)!.year,
            events: seats.map((h) => h.event),
            others: refs(
              "settlement",
              seats.map((h) => h.id),
            ),
            facts: {},
          },
        ];
      }),
    title: (_, f) => `${times(f.value)} without a capital`,
    tell: (t, f, s) => [
      s.it,
      ` lost its capital ${times(f.value)}. It was ruled from `,
      t.place(f.others[0]!.id, f.from),
      " first, and then from ",
      t.list(
        f.others.slice(1).map((o, i) => t.place(o.id, t.c.history.events[f.events[i + 1]!]!.year)),
        "town",
        "towns",
        6,
      ),
    ],
  }),
  define({
    id: "realm.small",
    family: "endurance",
    kind: "realm",
    perHistory: true,
    least: 250,
    ends: true,
    find: (c) =>
      c.history.realms.flatMap((r) => {
        const peak = peakOf(c.sizes[r.id]!).count;
        const to = endOf(c, r.ended);
        if (peak > 3) return [];
        return [
          { id: r.id, value: to - r.founded, from: r.founded, to, facts: { peak, ended: r.ended } },
        ];
      }),
    title: (_, f) => (f.facts.ended < 0 ? "small, and still here" : "small and lasting"),
    tell: (t, f, s) => [
      s.it,
      ` never ruled more than ${provinces(f.facts.peak)}. `,
      f.facts.ended < 0
        ? ["Yet it was founded in ", t.year(f.from), `, ${years(f.value)} ago, and still stands`]
        : [`Yet it stood for ${years(f.value)}, `, t.span(f.from, f.to)],
    ],
  }),
  define({
    id: "realm.age",
    family: "endurance",
    kind: "realm",
    perHistory: true,
    least: 400,
    role: "page",
    find: (c) =>
      c.history.realms.map((r) => {
        const to = endOf(c, r.ended);
        return { id: r.id, value: to - r.founded, from: r.founded, to, facts: { ended: r.ended } };
      }),
    title: (t, f) => [`${years(f.value)} of `, t.realm(f.subject.id)],
    tell: (t, f, s) => [
      s.it,
      f.facts.ended < 0
        ? ` has stood for ${years(f.value)}, since `
        : ` stood for ${years(f.value)}, `,
      f.facts.ended < 0 ? t.year(f.from) : t.span(f.from, f.to),
    ],
  }),
  define({
    id: "realm.peace",
    family: "peace",
    kind: "realm",
    perHistory: true,
    least: 120,
    find: (c) =>
      c.history.realms.flatMap((r) => {
        const end = endOf(c, r.ended);
        const wars = [...c.wars[r.id]!].sort((x, y) => x.started - y.started);
        let free = r.founded;
        let best: { years: number; from: number; war: War | undefined } | undefined;
        for (const war of [...wars, undefined]) {
          const quiet = (war?.started ?? end) - free;
          if (quiet > (best?.years ?? 0)) best = { years: quiet, from: free, war };
          free = Math.max(free, war === undefined ? end : endOf(c, war.ended));
        }
        if (best === undefined) return [];
        const to = best.from + best.years;
        const size = countAt(c.sizes[r.id]!, to - 1);
        if (size < 4) return [];
        return [
          {
            id: r.id,
            value: best.years,
            from: best.from,
            to,
            others:
              best.war === undefined
                ? []
                : [...refs("war", [best.war.id]), ...refs("realm", [otherIn(best.war, r.id)])],
            facts: { size, never: wars.length === 0 ? 1 : 0, ended: r.ended },
          },
        ];
      }),
    title: (_, f) => `${years(f.value)} without a war`,
    tell: (t, f, s) => {
      const { size, never, ended } = f.facts;
      const [war] = f.others;
      const span = t.span(f.from, f.to);
      return [
        never === 1
          ? [s.it, ended < 0 ? " has never fought a war" : [" never fought a war, ", span]]
          : [span, ", ", s.it, " was at war with nobody"],
        war !== undefined
          ? [
              `. It had ${provinces(size)} when `,
              warBegins(t, t.c.history.wars[war.id]!, f.subject.id),
            ]
          : ended >= 0
            ? `. It had ${provinces(size)} at the end`
            : never === 1
              ? [" since it was founded in ", t.year(f.from), `. It has ${provinces(size)} today`]
              : `. It has ${provinces(size)} today, and the peace still holds`,
      ];
    },
  }),
  define({
    id: "realm.wars",
    family: "wars",
    kind: "realm",
    // About a war every six years: less than that is the lot of most realms.
    least: 16,
    find: (c) =>
      c.history.realms.flatMap((r) => {
        const years = endOf(c, r.ended) - r.founded;
        const wars = c.wars[r.id]!;
        if (years < 150) return [];
        const led = wars.filter((w) => w.attacker === r.id).length;
        return [
          {
            id: r.id,
            value: (100 * wars.length) / years,
            from: r.founded,
            to: endOf(c, r.ended),
            others: refs(
              "war",
              wars.map((w) => w.id),
            ),
            facts: { wars: wars.length, years, led },
          },
        ];
      }),
    title: (t, f) => [t.realm(f.subject.id, f.to), ", always at war"],
    tell: (_, f, s) => [
      s.it,
      ` fought ${inWords(f.facts.wars)} wars in ${years(f.facts.years)}, one every ${years(Math.round(f.facts.years / f.facts.wars))}`,
      f.facts.led * 2 > f.facts.wars ? `. It started ${inWords(f.facts.led)} of them itself` : "",
    ],
  }),
  define({
    id: "realm.inherited",
    family: "houses",
    kind: "realm",
    perHistory: true,
    least: 2,
    find: (c) => {
      const byRealm = new Map<number, Hold[]>();
      for (const e of c.history.events) {
        if (e.type !== "realm-inherited") continue;
        const [kept, lost] = [e.realms[0]!, e.realms[1]!];
        byRealm.set(kept, [...(byRealm.get(kept) ?? []), { year: e.year, id: lost, event: e.id }]);
      }
      return [...byRealm].map(([id, list]) => ({
        id,
        value: list.length,
        from: list[0]!.year,
        to: list.at(-1)!.year,
        events: list.map((h) => h.event),
        others: refs(
          "realm",
          list.map((h) => h.id),
        ),
        facts: {},
      }));
    },
    title: (_, f) => `${inWords(f.value)} realms won without a battle`,
    tell: (t, f, s) => [
      s.it,
      ` inherited ${inWords(f.value)} other realms: `,
      t.list(
        f.others.map((o, i) => {
          const { year } = t.c.history.events[f.events[i]!]!;
          return [t.realm(o.id, year), " in ", t.year(year)];
        }),
        "realm",
        "realms",
        4,
      ),
    ],
  }),
  define({
    id: "realm.islands",
    family: "greatness",
    kind: "realm",
    least: 3,
    find: (c) =>
      c.sizes.flatMap((list, id) => {
        const { count, year } = peakOf(list);
        if (count < 3) return [];
        const lands = provincesWith(c.owners, id, year).map(
          (p) => c.world.provinces.provinces[p]!.landmass,
        );
        return [
          {
            id,
            value: new Set(lands).size,
            from: year,
            to: year,
            others: refs("landmass", new Set(lands)),
            facts: { count },
          },
        ];
      }),
    title: () => "a realm across the sea",
    tell: (t, f, s) => [
      "in ",
      t.year(f.to),
      ", ",
      s.it,
      ` ruled ${provinces(f.facts.count)} spread over ${inWords(f.value)} separate lands: `,
      t.list(
        f.others.map((o) => t.name("landmass", o.id)),
        "land",
        "lands",
      ),
    ],
  }),
  define({
    id: "realm.faiths",
    family: "faiths",
    kind: "realm",
    perHistory: true,
    least: 2,
    find: (c) =>
      c.beliefs.flatMap((list, id) => {
        const holds = list.filter((h) => h.id >= 0);
        if (holds.length < 2) return [];
        const { ended } = c.history.realms[id]!;
        const back = holds.slice(0, 2).some((h) => h.id === holds.at(-1)!.id);
        return [
          {
            id,
            value: holds.length - 1,
            from: holds[1]!.year,
            to: holds.at(-1)!.year,
            known: back || ended < 0 ? holds.at(-1)!.year : ended,
            events: holds.slice(1).map((h) => h.event),
            others: refs(
              "religion",
              holds.map((h) => h.id),
            ),
            facts: { ended },
          },
        ];
      }),
    title: (t, f) => [`${inWords(f.value)} changes of faith in `, t.realm(f.subject.id, f.to)],
    tell: (t, f, s) => {
      const [first, second] = f.others as [EntityRef, EntityRef];
      const last = f.others.at(-1)!;
      return [
        ...[s.it, ` changed its faith ${times(f.value)}, `, t.span(f.from, f.to), ". It left "],
        ...[t.faith(first.id), " for ", t.faith(second.id), " first, and "],
        last.id === first.id
          ? "came back to it in the end"
          : last.id === second.id
            ? "came back to that one in the end"
            : f.facts.ended < 0
              ? ["follows ", t.faith(last.id), " today"]
              : ["followed ", t.faith(last.id), " at the end"],
      ];
    },
  }),
  define({
    id: "realm.brothers",
    family: "rivals",
    kind: "realm",
    least: 1,
    find: (c) =>
      c.history.events.flatMap((e) => {
        if (e.type !== "realm-partitioned") return [];
        const [made, old] = [e.realms[0]!, e.realms[1]!];
        const elder = c.reigns[old]!.filter((r) => r.start === e.year).at(-1)?.ruler ?? -1;
        const younger = e.subjects[0]?.id ?? -1;
        const people = c.history.characters;
        const father = people[younger]?.father ?? -1;
        if (father < 0 || people[elder]?.father !== father) return [];
        const wars = c.history.wars.filter(
          (w) =>
            (w.attacker === made && w.defender === old) ||
            (w.attacker === old && w.defender === made),
        );
        const ends = [made, old].map((r) => endOf(c, c.history.realms[r]!.ended));
        return [
          {
            id: old,
            value: 1 + wars.length,
            from: e.year,
            to: wars.at(-1)?.started ?? Math.min(...ends),
            events: [e.id],
            others: [
              ...refs("realm", [made]),
              ...refs("character", [father, elder, younger]),
              ...refs(
                "war",
                wars.map((w) => w.id),
              ),
            ],
            facts: { wars: wars.length, first: (wars[0]?.started ?? e.year) - e.year },
          },
        ];
      }),
    title: () => "two brothers, two realms",
    tell: (t, f, s) => {
      const [made, father, elder, younger] = f.others.map((o) => o.id) as [
        number,
        number,
        number,
        number,
      ];
      return [
        t.person(father),
        " died in ",
        t.year(f.from),
        ", and his sons shared the inheritance. ",
        t.person(elder),
        " kept ",
        s.them,
        ", and ",
        t.person(younger),
        " got a realm of his own, ",
        t.realm(made, f.from),
        f.facts.wars === 0
          ? `. The two stood side by side for ${years(f.to - f.from)}, and never fought`
          : `. ${years(f.facts.first)} later the two realms were at war`,
        f.facts.wars > 1 ? `, for the first of ${inWords(f.facts.wars)} times` : "",
      ];
    },
  }),
];
