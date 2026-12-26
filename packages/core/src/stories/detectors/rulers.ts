import { ageAt, type Character, type HistoryEvent, type Reign } from "../../history/types";
import { capitalise } from "../../text/capitalise";
import type { EntityRef } from "../../text/entity";
import { conquestsOf, countAt, endOf, idAt, type Chronicle } from "../chronicle";
import { counted, inWords, provinces, times, years } from "../teller";
import { define, refs, type Detector } from "./define";

const person = (c: Chronicle, id: number): Character => c.history.characters[id]!;

/** To outlive fewer children than this is no story. */
const MANY = 4;

/** The living at the end of a reign say what older worlds do not: who died on the throne did not lose it. */
const diedOnThrone = (c: Chronicle, r: Reign): boolean => person(c, r.ruler).died === r.end;

/** Whether a throne was taken from its ruler. */
const deposed = (c: Chronicle, r: Reign): boolean =>
  r.out === "unknown" ? !diedOnThrone(c, r) : r.out === "deposed";

/** The children of each character, by either parent, in the order they were born. */
const families = new WeakMap<Chronicle, Map<number, number[]>>();
function childrenOf(c: Chronicle, id: number): readonly number[] {
  let all = families.get(c);
  if (all === undefined) {
    all = new Map();
    for (const x of c.history.characters) {
      for (const parent of new Set([x.father, x.mother])) {
        if (parent < 0) continue;
        const list = all.get(parent);
        if (list === undefined) all.set(parent, [x.id]);
        else list.push(x.id);
      }
    }
    families.set(c, all);
  }
  return all.get(id) ?? [];
}

/** The last index before `end` whose entry passes `test`, -1 for none. */
function lastIndex<T>(list: readonly T[], end: number, test: (x: T) => boolean): number {
  let i = Math.min(end, list.length) - 1;
  while (i >= 0 && !test(list[i]!)) i--;
  return Math.max(i, -1);
}

/** How many of these reigns ended in each of the ways worth a word. */
const endsOf = (c: Chronicle, reigns: readonly Reign[]) => ({
  died: reigns.filter((r) => diedOnThrone(c, r)).length === reigns.length ? 1 : 0,
  murdered: reigns.filter((r) => r.out === "murder").length,
  deposed: reigns.filter((r) => deposed(c, r)).length,
  gone: reigns.filter((r) => r.out === "abdication").length,
});

/** "Two of them were murdered and one was deposed", after the names of the rulers. */
function endsTold(ends: ReturnType<typeof endsOf>): string {
  const ways = [
    [ends.murdered, "murdered"],
    [ends.deposed, "deposed"],
  ] as const;
  const told = ways.flatMap(([n, how]) => (n === 0 ? [] : [`${n === 1 ? "was" : "were"} ${how}`]));
  const counts = ways.flatMap(([n]) => (n === 0 ? [] : [n]));
  if (ends.gone > 0) {
    told.push("laid down the crown");
    counts.push(ends.gone);
  }
  const all = told.map((x, i) => `${inWords(counts[i]!)}${i === 0 ? " of them" : ""} ${x}`);
  if (all.length > 0) {
    const last = all.pop()!;
    return `. ${capitalise(all.length === 0 ? last : `${all.join(", ")} and ${last}`)}`;
  }
  return ends.died === 1 ? ". All but the last died within these years" : "";
}

/** Runs of reigns on one throne that `same` keeps together. */
function runs(reigns: readonly Reign[], same: (a: Reign, b: Reign) => boolean): Reign[][] {
  const out: Reign[][] = [];
  for (const r of reigns) {
    const run = out.at(-1);
    if (run !== undefined && same(run.at(-1)!, r)) run.push(r);
    else out.push([r]);
  }
  return out;
}

/** The oldest house that `dynasty` descends from, -1 for none. */
function rootOf(c: Chronicle, dynasty: number): number {
  let id = dynasty;
  while (id >= 0 && c.history.dynasties[id]!.parent >= 0) id = c.history.dynasties[id]!.parent;
  return id;
}

/** What a conqueror left behind is counted this many years after the reign. */
const AFTER = 50;

/** The age of a ruler when a reign began: "at nine", "before their first birthday". */
const agePhrase = (age: number): string => (age < 1 ? "not yet a year old" : `${years(age)} old`);

export const RULERS: readonly Detector[] = [
  define({
    id: "throne.usurped",
    family: "thrones",
    kind: "realm",
    perHistory: true,
    least: 3,
    find: (c) =>
      c.usurpations.flatMap((events, id) => {
        if (events.length === 0) return [];
        const list = events.map((e) => c.history.events[e]!);
        const reigns = c.reigns[id]!;
        const taken = list.map((e) => {
          return reigns.findIndex((r) => r.ruler === e.actor && r.start === e.year);
        });
        const kept = taken.filter((i) => {
          return i >= 0 && reigns[i + 1]?.dynasty === reigns[i]!.dynasty;
        }).length;
        return [
          {
            id,
            value: events.length,
            from: list[0]!.year,
            to: list.at(-1)!.year,
            known: endOf(c, reigns[taken.at(-1)!]?.end ?? list.at(-1)!.year),
            events,
            others: refs(
              "character",
              list.map((e) => e.actor),
            ),
            facts: { kept },
          },
        ];
      }),
    title: (_, f) => `a throne seized ${times(f.value)}`,
    tell: (t, f, s) => [
      "usurpers took ",
      s.of("throne"),
      ` ${times(f.value)} `,
      t.span(f.from, f.to),
      `. ${f.facts.kept === 0 ? "None" : f.facts.kept === f.value ? "all" : inWords(f.facts.kept)} of them left it to their family`,
    ],
  }),
  define({
    id: "throne.turnover",
    family: "thrones",
    kind: "realm",
    least: 4,
    find: (c) =>
      c.reigns.flatMap((list, id) => {
        let best = { n: 0, i: 0 };
        for (let i = 0; i < list.length; i++) {
          let n = 1;
          while (i + n < list.length && list[i + n]!.start - list[i]!.start <= 6) n++;
          if (n > best.n) best = { n, i };
        }
        if (best.n < 2) return [];
        const run = list.slice(best.i, best.i + best.n);
        return [
          {
            id,
            value: best.n,
            from: run[0]!.start,
            to: run.at(-1)!.start,
            others: refs(
              "character",
              run.map((r) => r.ruler),
            ),
            facts: endsOf(c, run.slice(0, -1)),
          },
        ];
      }),
    title: (_, f) =>
      f.from === f.to
        ? `${inWords(f.value)} rulers in one year`
        : `${inWords(f.value)} rulers in ${inWords(f.to - f.from + 1)} years`,
    tell: (t, f, s) => [
      f.from === f.to ? ["in ", t.year(f.from)] : t.span(f.from, f.to),
      `, ${inWords(f.value)} rulers followed one another on `,
      s.of("throne"),
      ": ",
      t.list(
        f.others.map((o) => t.person(o.id)),
        "ruler",
        "rulers",
        7,
      ),
      endsTold(f.facts),
    ],
  }),
  define({
    id: "throne.return",
    family: "thrones",
    topic: "reign-length",
    kind: "character",
    least: 1,
    ends: true,
    find: (c) =>
      c.reigns.flatMap((list, realm) =>
        list.flatMap((r, i) => {
          const j = lastIndex(list, i - 1, (x) => x.ruler === r.ruler);
          if (j < 0) return [];
          const lost = list[j]!;
          return [
            {
              id: r.ruler,
              value: Math.max(1, r.start - lost.end),
              from: lost.end,
              to: r.start,
              known: endOf(c, r.end),
              others: [...refs("realm", [realm]), ...refs("character", [list[j + 1]!.ruler])],
              facts: { reigned: endOf(c, r.end) - r.start },
            },
          ];
        }),
      ),
    title: () => "the ruler who came back",
    tell: (t, f, s) => [
      s.it,
      " lost the throne of ",
      t.realm(f.others[0]!.id, f.from),
      " to ",
      t.person(f.others[1]!.id),
      " in ",
      t.year(f.from),
      `. ${years(f.value)} later ${s.again.it} was back on it, and reigned for ${counted(f.facts.reigned, "more year", "more years")}`,
    ],
  }),
  define({
    id: "throne.general",
    family: "thrones",
    kind: "character",
    least: 1,
    ends: true,
    find: (c) =>
      c.usurpations.flatMap((events, realm) =>
        events.flatMap((id) => {
          const e = c.history.events[id]!;
          const who = person(c, e.actor);
          if (!who.roles.includes("general")) return [];
          const reigns = c.reigns[realm]!;
          const first = reigns.findIndex((r) => r.ruler === e.actor && r.start === e.year);
          if (first < 0) return [];
          let last = first;
          while (reigns[last + 1]?.dynasty === reigns[first]!.dynasty) last++;
          const to = endOf(c, reigns[last]!.end);
          return [
            {
              id: e.actor,
              value: to - e.year,
              from: e.year,
              to,
              events: [id],
              others: [
                ...refs("realm", [realm]),
                ...refs("character", [e.subjects[1]!.id]),
                ...refs("dynasty", [reigns[first]!.dynasty]),
              ],
              facts: { rulers: last - first + 1 },
            },
          ];
        }),
      ),
    title: () => "the general who took the crown",
    tell: (t, f, s) => [
      s.it,
      " led the armies of ",
      t.realm(f.others[0]!.id, f.from),
      ". In ",
      t.year(f.from),
      `, ${s.again.it} took its throne from `,
      t.person(f.others[1]!.id),
      f.facts.rulers === 1
        ? `, and no one else of ${s.again.its} family ever sat on it`
        : `. The family kept it for ${years(f.value)}, through ${inWords(f.facts.rulers)} rulers`,
    ],
  }),
  define({
    id: "throne.queens",
    family: "rulers",
    kind: "realm",
    least: 3,
    find: (c) =>
      c.reigns.flatMap((list, id) =>
        // The chosen head of a league or a temple state, of no house, had no throne.
        runs(
          list.filter((r) => r.dynasty >= 0),
          (a, b) => person(c, a.ruler).sex === person(c, b.ruler).sex,
        )
          .filter((run) => person(c, run[0]!.ruler).sex === "female")
          .map((run) => ({
            id,
            value: run.length,
            from: run[0]!.start,
            to: endOf(c, run.at(-1)!.end),
            others: refs(
              "character",
              run.map((r) => r.ruler),
            ),
            facts: {},
          })),
      ),
    title: (_, f) => `${inWords(f.value)} women in a row`,
    tell: (t, f, s) => [
      `${inWords(f.value)} women in a row ruled `,
      s.them,
      ", ",
      t.span(f.from, f.to),
      ": ",
      t.list(
        f.others.map((o) => t.person(o.id)),
        "woman",
        "women",
        6,
      ),
    ],
  }),
  define({
    id: "throne.siblings",
    family: "thrones",
    kind: "realm",
    least: 3,
    find: (c) =>
      c.reigns.flatMap((list, id) =>
        runs(
          list,
          (a, b) =>
            a.ruler !== b.ruler &&
            person(c, a.ruler).father >= 0 &&
            person(c, a.ruler).father === person(c, b.ruler).father,
        ).map((run) => ({
          id,
          value: new Set(run.map((r) => r.ruler)).size,
          from: run[0]!.start,
          to: endOf(c, run.at(-1)!.end),
          others: refs("character", new Set(run.map((r) => r.ruler))),
          facts: { sisters: run.filter((r) => person(c, r.ruler).sex === "female").length },
        })),
      ),
    title: (_, f) =>
      `${inWords(f.value)} ${f.facts.sisters === 0 ? "brothers" : "brothers and sisters"}, one crown`,
    tell: (t, f, s) => [
      `${inWords(f.value)} ${f.facts.sisters === 0 ? "brothers" : "brothers and sisters"} ruled `,
      s.them,
      " one after the other, ",
      t.span(f.from, f.to),
      ": ",
      t.list(
        f.others.map((o) => t.person(o.id)),
        "ruler",
        "rulers",
        7,
      ),
    ],
  }),
  define({
    id: "reign.length",
    family: "rulers",
    topic: "reign-length",
    kind: "character",
    least: 45,
    role: "support",
    find: (c) =>
      c.history.reigns.map((r) => ({
        id: r.ruler,
        value: endOf(c, r.end) - r.start,
        from: r.start,
        to: endOf(c, r.end),
        others: refs("realm", [r.realm]),
        facts: { age: ageAt(person(c, r.ruler), r.start), over: r.end < 0 ? 0 : 1 },
      })),
    title: (_, f) => `${years(f.value)} on the throne`,
    tell: (t, f, s) => {
      const child = f.facts.age < 16;
      const over = f.facts.over === 1;
      return [
        s.it,
        child
          ? ` was ${agePhrase(f.facts.age)} when the throne of `
          : over
            ? " ruled "
            : " has ruled ",
        t.realm(f.others[0]!.id, f.to),
        child ? ` came to ${s.again.them}, and ${over ? "kept" : "has kept"} it for ` : " for ",
        `${years(f.value)}, `,
        over ? t.span(f.from, f.to) : ["since ", t.year(f.from)],
      ];
    },
  }),
  define({
    id: "reign.child",
    family: "rulers",
    kind: "character",
    least: 30,
    role: "support",
    find: (c) =>
      c.history.reigns.flatMap((r) => {
        const age = ageAt(person(c, r.ruler), r.start);
        if (age > 3 || r.regent < 0) return [];
        return [
          {
            id: r.ruler,
            value: endOf(c, r.end) - r.start,
            from: r.start,
            to: endOf(c, r.end),
            others: [...refs("realm", [r.realm]), ...refs("character", [r.regent])],
            facts: { age, regency: endOf(c, r.regencyEnd), over: r.end < 0 ? 0 : 1 },
          },
        ];
      }),
    title: (_, f) =>
      f.facts.age < 1 ? "crowned in the cradle" : `crowned at ${inWords(f.facts.age)}`,
    tell: (t, f, s) => [
      s.it,
      ` was ${agePhrase(f.facts.age)} when ${s.again.it} came to the throne of `,
      t.realm(f.others[0]!.id, f.from),
      " in ",
      t.year(f.from),
      ". ",
      t.person(f.others[1]!.id),
      " governed until ",
      t.year(f.facts.regency),
      `, and the reign ${f.facts.over === 1 ? "lasted" : "has lasted"} ${years(f.value)}`,
    ],
  }),
  define({
    id: "reign.late",
    family: "rulers",
    kind: "character",
    least: 72,
    role: "support",
    find: (c) =>
      c.history.reigns.map((r) => ({
        id: r.ruler,
        value: ageAt(person(c, r.ruler), r.start),
        from: r.start,
        to: endOf(c, r.end),
        others: refs("realm", [r.realm]),
        facts: { over: r.end < 0 ? 0 : 1 },
      })),
    title: (_, f) => `a crown at ${f.value}`,
    tell: (t, f, s) => [
      s.it,
      ` was ${years(f.value)} old when the throne of `,
      t.realm(f.others[0]!.id, f.from),
      ` came to ${s.again.them} in `,
      t.year(f.from),
      `, and ${f.facts.over === 1 ? "kept" : "has kept"} it for ${years(f.to - f.from)}`,
    ],
  }),
  define({
    id: "reign.conquests",
    family: "conquerors",
    topic: "reign-length",
    kind: "character",
    least: 6,
    ends: true,
    find: (c) =>
      [...conquestsOf(c)].map(([id, events]) => {
        const r = c.history.reigns[id]!;
        const from = new Map<number, number>();
        for (const e of events) {
          const loser = c.history.events[e]!.realms[1]!;
          from.set(loser, (from.get(loser) ?? 0) + 1);
        }
        const foes = [...from].sort((a, b) => b[1] - a[1]).map(([realm]) => realm);
        const lands = new Set(events.map((e) => c.history.events[e]!.province));
        const later = r.end < 0 ? c.years + 1 : r.end + AFTER;
        const fell = c.history.realms[r.realm]!.ended;
        return {
          id: r.ruler,
          value: events.length,
          from: r.start,
          to: endOf(c, r.end),
          known: later > c.years ? endOf(c, r.end) : later,
          events,
          others: refs("realm", [r.realm, ...foes]),
          facts: {
            lands: lands.size,
            // Of its conquests, what the realm still held; -1 when it was gone, -2 when nobody knows yet.
            kept:
              later > c.years
                ? -2
                : fell >= 0 && fell <= later
                  ? -1
                  : [...lands].filter((p) => idAt(c.owners[p]!, later) === r.realm).length,
          },
        };
      }),
    title: (t, f) => [t.person(f.subject.id), ` takes ${inWords(f.value)} provinces`],
    tell: (t, f, s) => [
      `in ${years(f.to - f.from)} on the throne of `,
      t.realm(f.others[0]!.id, f.to),
      ", ",
      s.it,
      ` took ${inWords(f.value)} provinces in war, from `,
      t.list(
        f.others.slice(1).map((o) => t.realm(o.id, f.from)),
        "realm",
        "realms",
        4,
      ),
      f.facts.kept === -2
        ? ""
        : f.facts.kept === -1
          ? ". Fifty years later the realm itself was gone"
          : f.facts.kept === f.facts.lands
            ? ". Fifty years later the realm still held them all"
            : `. Fifty years later the realm held ${f.facts.kept === 0 ? "none" : inWords(f.facts.kept)} of them`,
    ],
  }),
  define({
    id: "ruler.outlived",
    family: "rulers",
    kind: "character",
    least: MANY,
    ends: true,
    find: (c) =>
      c.history.reigns.flatMap((r, i) => {
        const who = person(c, r.ruler);
        if (who.died < 0 || !diedOnThrone(c, r)) return [];
        const children = childrenOf(c, r.ruler);
        if (children.length < MANY) return [];
        // A child who died in the same year may have died after.
        if (children.some((id) => person(c, id).died < 0 || person(c, id).died >= who.died))
          return [];
        const next = c.reigns[r.realm]!.find((x) => x.id !== i && x.start === r.end);
        const union = c.history.events.find(
          (e) => e.type === "realm-inherited" && e.realms[1] === r.realm && e.year === r.end,
        );
        const heir = next === undefined ? undefined : person(c, next.ruler);
        const grandchild = children.some((id) => id === heir?.father || id === heir?.mother);
        return [
          {
            id: r.ruler,
            value: children.length,
            from: r.start,
            to: who.died,
            others: [
              ...refs("realm", [r.realm]),
              ...refs("character", next === undefined ? [] : [next.ruler]),
              ...refs("realm", union === undefined ? [] : [union.realms[0]!]),
            ],
            facts: { age: ageAt(who, who.died), grandchild: grandchild ? 1 : 0 },
          },
        ];
      }),
    title: (t, f) => [t.person(f.subject.id), `, who outlived ${inWords(f.value)} children`],
    tell: (t, f, s) => {
      const [realm, next] = f.others as [EntityRef, EntityRef?];
      const throne = ["the throne of ", t.realm(realm.id, f.to)];
      return [
        ...[
          s.it,
          ` had ${inWords(f.value)} children, and outlived them all. When ${s.again.it} died in `,
        ],
        ...[t.year(f.to), `, aged ${f.facts.age}, `],
        next === undefined
          ? ["nobody was left to rule ", t.realm(realm.id, f.to)]
          : next.kind === "realm"
            ? [t.realm(realm.id, f.to), " passed to ", t.realm(next.id, f.to)]
            : [
                throne,
                " went to ",
                f.facts.grandchild === 1 ? "a grandchild, " : "",
                t.person(next.id),
              ],
      ];
    },
  }),
  define({
    id: "ruler.children",
    family: "houses",
    kind: "character",
    least: 3,
    ends: true,
    find: (c) => {
      const thrones = new Map<number, Reign>();
      for (const r of c.history.reigns) if (!thrones.has(r.ruler)) thrones.set(r.ruler, r);
      return [...thrones].flatMap(([id, own]) => {
        const crowned = childrenOf(c, id).flatMap((child) => thrones.get(child) ?? []);
        const realms = new Set(crowned.map((r) => r.realm));
        if (realms.size < 2) return [];
        const first = [...realms].map((realm) => crowned.find((r) => r.realm === realm)!);
        return [
          {
            id,
            value: realms.size,
            from: Math.min(...first.map((r) => r.start)),
            to: Math.max(...first.map((r) => r.start)),
            others: [
              ...refs("realm", [own.realm]),
              ...refs(
                "character",
                first.map((r) => r.ruler),
              ),
              ...refs(
                "realm",
                first.map((r) => r.realm),
              ),
            ],
            facts: {},
          },
        ];
      });
    },
    title: (_, f) => `${inWords(f.value)} children on ${inWords(f.value)} thrones`,
    tell: (t, f, s) => {
      const children = f.others.slice(1, 1 + f.value);
      const realms = f.others.slice(1 + f.value);
      return [
        s.page ? "" : [s.it, " ruled ", t.realm(f.others[0]!.id, f.from), ". "],
        `${inWords(f.value)} of ${s.again.its} children came to rule as well, on ${inWords(f.value)} different thrones: `,
        t.list(
          children.map((o, i) => [t.person(o.id), " over ", t.realm(realms[i]!.id, f.to)]),
          "child",
          "children",
        ),
      ];
    },
  }),
  define({
    id: "house.wedding",
    family: "houses",
    kind: "character",
    least: 3,
    ends: true,
    like: "a wedding",
    find: (c) => {
      const { events } = c.history;
      /** The latest royal wedding of each couple. */
      const weddings = new Map<string, HistoryEvent>();
      const couple = (x: number, y: number): string => `${Math.min(x, y)}:${Math.max(x, y)}`;
      for (const e of events) {
        if (e.type === "royal-marriage")
          weddings.set(couple(e.subjects[0]!.id, e.subjects[1]!.id), e);
      }
      return events.flatMap((e) => {
        if (e.type !== "realm-inherited") return [];
        const heir = person(c, e.subjects[0]!.id);
        const wedding = weddings.get(couple(heir.father, heir.mother));
        // The crowns that joined are those of the two realms the wedding was held between.
        const [kept, lost] = [e.realms[0]!, e.realms[1]!];
        if (
          wedding === undefined ||
          couple(kept, lost) !== couple(wedding.realms[0]!, wedding.realms[1]!)
        )
          return [];
        return [
          {
            id: heir.id,
            value: countAt(c.sizes[lost]!, e.year - 1),
            from: wedding.year,
            to: e.year,
            events: [wedding.id, e.id],
            others: [
              ...refs("character", [wedding.subjects[0]!.id, wedding.subjects[1]!.id]),
              ...refs("realm", [wedding.realms[0]!, wedding.realms[1]!]),
            ],
            facts: { kept, lost },
          },
        ];
      });
    },
    title: (t, f) => {
      const word = t.formWord(f.facts.lost, f.to - 1);
      return `the wedding that won ${word.startsWith("e") ? "an" : "a"} ${word}`;
    },
    tell: (t, f, s) => {
      const [one, other, here, there] = f.others.map((o) => o.id);
      return [
        ...["in ", t.year(f.from), ", ", t.person(one!), " of ", t.realm(here!, f.from)],
        ...[" married ", t.person(other!), " of ", t.realm(there!, f.from), ". "],
        ...[`${years(f.to - f.from)} later `, s.it, ", their "],
        `${s.again.it === "she" ? "daughter" : "son"}, wore both crowns, and `,
        ...[`${provinces(f.value)} passed to `, t.realm(f.facts.kept, f.to), " without a battle"],
      ];
    },
  }),
  define({
    id: "house.thrones",
    family: "houses",
    kind: "dynasty",
    least: 3,
    find: (c) => {
      const thrones = new Map<number, Reign[]>();
      for (const r of c.history.reigns) {
        if (r.dynasty < 0) continue;
        const list = thrones.get(r.dynasty) ?? [];
        if (!list.some((x) => x.realm === r.realm)) thrones.set(r.dynasty, [...list, r]);
      }
      return [...thrones].map(([id, list]) => {
        list.sort((a, b) => a.start - b.start);
        return {
          id,
          value: list.length,
          from: list[0]!.start,
          to: list.at(-1)!.start,
          others: refs(
            "realm",
            list.map((r) => r.realm),
          ),
          facts: {},
        };
      });
    },
    title: (_, f) => `one house, ${inWords(f.value)} thrones`,
    tell: (t, f, s) => [
      "members of ",
      s.them,
      ` have sat on ${inWords(f.value)} thrones: those of `,
      t.list(
        f.others.map((o) => t.realm(o.id, f.to)),
        "realm",
        "realms",
      ),
    ],
  }),
  define({
    id: "house.line",
    family: "houses",
    kind: "dynasty",
    perHistory: true,
    least: 200,
    find: (c) =>
      c.reigns.flatMap((list, realm) =>
        runs(list, (a, b) => a.dynasty === b.dynasty).flatMap((run) => {
          const { dynasty, start } = run[0]!;
          if (dynasty < 0) return [];
          const to = endOf(c, run.at(-1)!.end);
          const next = list[list.indexOf(run.at(-1)!) + 1];
          return [
            {
              id: dynasty,
              value: to - start,
              from: start,
              to,
              others: [
                ...refs("realm", [realm]),
                ...refs("character", next === undefined ? [] : [next.ruler]),
              ],
              facts: { rulers: run.length, seized: next?.how === "usurpation" ? 1 : 0 },
            },
          ];
        }),
      ),
    title: (_, f) => `${years(f.value)}, one family`,
    tell: (t, f, s) => [
      s.it,
      " held the throne of ",
      t.realm(f.others[0]!.id, f.to),
      ` for ${years(f.value)} without a break, `,
      t.span(f.from, f.to),
      `, through ${inWords(f.facts.rulers)} rulers`,
      f.others[1] === undefined
        ? f.to === t.c.years
          ? ". It still does"
          : ""
        : [
            `. Then ${f.facts.seized === 1 ? "a usurper, " : "the crown went to "}`,
            t.person(f.others[1].id),
            f.facts.seized === 1 ? ", took it" : "",
          ],
    ],
  }),
  define({
    id: "house.regained",
    family: "houses",
    kind: "dynasty",
    least: 40,
    find: (c) =>
      c.reigns.flatMap((list, realm) => {
        const held = runs(list, (a, b) => a.dynasty === b.dynasty);
        return held.flatMap((run, i) => {
          const { dynasty, start, ruler } = run[0]!;
          const before = lastIndex(held, i, (x) => x[0]!.dynasty === dynasty);
          if (dynasty < 0 || before < 0) return [];
          const lost = held[before]!.at(-1)!;
          const to = held[before + 1]![0]!;
          // A throne that passes to a branch of the house, and back, was never lost.
          if (to.dynasty < 0) return [];
          if (rootOf(c, to.dynasty) === rootOf(c, dynasty)) return [];
          return [
            {
              id: dynasty,
              value: start - lost.end,
              from: lost.end,
              to: start,
              others: [
                ...refs("realm", [realm]),
                ...refs("dynasty", to.dynasty < 0 ? [] : [to.dynasty]),
                ...refs("character", [ruler]),
              ],
              facts: {},
            },
          ];
        });
      }),
    title: (_, f) => `a throne regained after ${years(f.value)}`,
    tell: (t, f, s) => {
      const other = f.others.find((o) => o.kind === "dynasty");
      return [
        s.it,
        " lost the throne of ",
        t.realm(f.others[0]!.id, f.from),
        other === undefined ? "" : [" to ", t.house(other.id)],
        " in ",
        t.year(f.from),
        `. ${years(f.value)} later, in `,
        t.year(f.to),
        ", ",
        t.person(f.others.at(-1)!.id),
        " brought it back to the family",
      ];
    },
  }),
  define({
    id: "house.branches",
    family: "houses",
    kind: "dynasty",
    perHistory: true,
    least: 3,
    role: "page",
    find: (c) => {
      const byParent = new Map<number, number[]>();
      for (const d of c.history.dynasties) {
        if (d.parent >= 0) byParent.set(d.parent, [...(byParent.get(d.parent) ?? []), d.id]);
      }
      /** By house, the year it first had a throne. */
      const ruled = new Map<number, number>();
      for (const r of c.history.reigns) {
        ruled.set(r.dynasty, Math.min(r.start, ruled.get(r.dynasty) ?? r.start));
      }
      return [...byParent].map(([id, list]) => {
        const to = c.history.dynasties[list.at(-1)!]!.founded;
        const thrones = list.flatMap((d) => ruled.get(d) ?? []);
        return {
          id,
          value: list.length,
          from: c.history.dynasties[list[0]!]!.founded,
          to,
          known: thrones.length > 1 ? Math.max(to, ...thrones) : to,
          others: refs("dynasty", list),
          facts: { ruled: thrones.length },
        };
      });
    },
    title: (_, f) => `a house of ${inWords(f.value)} branches`,
    tell: (t, f, s) => [
      `${inWords(f.value)} branches grew from `,
      s.them,
      " ",
      t.span(f.from, f.to),
      f.facts.ruled > 1
        ? `, and ${f.facts.ruled === f.value ? "all" : inWords(f.facts.ruled)} of them came to rule`
        : "",
    ],
  }),
];
