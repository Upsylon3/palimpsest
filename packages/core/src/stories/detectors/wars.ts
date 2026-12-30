import { warSides, type War } from "../../history/types";
import { endOf } from "../chronicle";
import { counted, inWords, years } from "../teller";
import { define, refs, type Detector } from "./define";

/** The realm that won a war, -1 for a peace without a winner. */
const winner = (w: War): number =>
  w.outcome === "attacker" ? w.attacker : w.outcome === "defender" ? w.defender : -1;

export const WARS: readonly Detector[] = [
  define({
    id: "pair.rivalry",
    family: "rivals",
    kind: "realm",
    perHistory: true,
    least: 4,
    like: "a rivalry",
    find: (c) => {
      const pairs = new Map<string, War[]>();
      for (const w of c.history.wars) {
        const key = `${Math.min(w.attacker, w.defender)}:${Math.max(w.attacker, w.defender)}`;
        pairs.set(key, [...(pairs.get(key) ?? []), w]);
      }
      return [...pairs.values()].map((wars) => {
        const { attacker: a, defender: b } = wars[0]!;
        const won = (r: number): number => wars.filter((w) => winner(w) === r).length;
        const [id, other] = won(b) > won(a) ? [b, a] : [a, b];
        const last = wars.at(-1)!;
        const fell = c.history.realms[other]!.ended;
        return {
          id,
          value: wars.length,
          from: wars[0]!.started,
          to: endOf(c, last.ended),
          others: [
            ...refs("realm", [other]),
            ...refs(
              "war",
              wars.map((w) => w.id),
            ),
          ],
          facts: { won: won(id), lost: won(other), fell: fell >= 0 && fell === last.ended ? 1 : 0 },
        };
      });
    },
    title: (_, f) => `${inWords(f.value)} wars between the same two realms`,
    tell: (t, f, s) => [
      s.it,
      ` fought ${inWords(f.value)} wars with `,
      t.realm(f.others[0]!.id, f.to),
      " ",
      t.span(f.from, f.to),
      f.facts.won === f.value
        ? ", and won them all"
        : `. It won ${inWords(f.facts.won)} and lost ${f.facts.lost === 0 ? "none" : inWords(f.facts.lost)}`,
      f.facts.fell === 1
        ? [". The last of them was the end of ", t.realm(f.others[0]!.id, f.to)]
        : "",
    ],
  }),
  define({
    id: "pair.allies",
    family: "rivals",
    kind: "realm",
    perHistory: true,
    least: 80,
    like: "an alliance",
    find: (c) => {
      const pairs = new Map<string, number[]>();
      for (const x of c.history.treaties) {
        if (x.kind !== "alliance") continue;
        const key = [...x.parties].sort((a, b) => a - b).join(":");
        pairs.set(key, [...(pairs.get(key) ?? []), x.id]);
      }
      const warsOf: War[][] = c.history.realms.map(() => []);
      for (const w of c.history.wars)
        for (const r of new Set(warSides(w).flat())) warsOf[r]!.push(w);
      return [...pairs.values()].map((ids) => {
        const list = ids.map((i) => c.history.treaties[i]!);
        const [a, b] = list[0]!.parties;
        const years = list.reduce((n, x) => n + endOf(c, x.ended) - x.year, 0);
        const together = warsOf[a]!.filter((w) =>
          warSides(w).some((s) => s.includes(a) && s.includes(b)),
        );
        return {
          id: a,
          value: years,
          from: list[0]!.year,
          to: endOf(c, list.at(-1)!.ended),
          others: [
            ...refs("realm", [b]),
            ...refs(
              "war",
              together.map((w) => w.id),
            ),
          ],
          facts: { wars: together.length },
        };
      });
    },
    title: (_, f) => `allies for ${years(f.value)}`,
    tell: (t, f, s) => [
      s.it,
      " and ",
      t.realm(f.others[0]!.id, f.to),
      f.value >= f.to - f.from
        ? [` were allies for ${years(f.value)}, `, t.span(f.from, f.to)]
        : [
            ` were allies for ${years(f.value)} in all, between `,
            t.year(f.from),
            " and ",
            t.year(f.to),
          ],
      f.facts.wars > 0
        ? `. They stood side by side in ${counted(f.facts.wars, "war", "wars")}`
        : "",
    ],
  }),
  define({
    id: "war.realms",
    family: "wars",
    kind: "war",
    ends: true,
    least: 5,
    find: (c) =>
      c.history.wars.map((w) => {
        const sides = warSides(w);
        return {
          id: w.id,
          value: sides[0].length + sides[1].length,
          from: w.started,
          to: endOf(c, w.ended),
          others: refs("realm", sides.flat()),
          facts: { first: sides[0].length },
        };
      }),
    title: (_, f) => `${inWords(f.value)} realms at war`,
    tell: (t, f) => {
      const w = t.c.history.wars[f.subject.id]!;
      const won = winner(w);
      return [
        t.realm(w.attacker, w.started),
        " attacked ",
        t.realm(w.defender, w.started),
        " in ",
        t.year(w.started),
        `. Others joined them until ${inWords(f.value)} realms were at war, `,
        `${inWords(f.facts.first)} against ${inWords(f.value - f.facts.first)}`,
        w.ended < 0
          ? ". It is not over yet"
          : won < 0
            ? [". The peace of ", t.year(w.ended), " left no winner"]
            : [". ", t.realm(won, w.ended), " won in ", t.year(w.ended)],
      ];
    },
  }),
];
