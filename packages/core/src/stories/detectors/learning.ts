/** What was written and what was lost: books, the people who wrote them, libraries, schools. */
import type { Book, EventType, HistoryEvent } from "../../history/types";
import type { Chronicle } from "../chronicle";
import { counted, inWords } from "../teller";
import { define, refs, type Detector } from "./define";

/** The event in which each book was written, by book. */
const written = new WeakMap<Chronicle, HistoryEvent[]>();
function writingOf(c: Chronicle, book: number): HistoryEvent {
  let all = written.get(c);
  if (all === undefined) {
    all = c.history.events.filter((e) => e.type === "book-written");
    written.set(c, all);
  }
  return all[book]!;
}

/** The copies of a book that nobody has lost. */
const left = (b: Book) => b.copies.filter((x) => x.until < 0);

/** How the books of a town came to be lost, by the event that did it. */
const HOW: Partial<Record<EventType, string>> = {
  "settlement-sacked": "when enemies sacked it",
  fire: "in a great fire",
  flood: "in a flood",
  earthquake: "when the earth shook",
  eruption: "under the ash of a volcano",
  raid: "when raiders came",
  "settlement-abandoned": "when its last people left",
};

export const LEARNING: readonly Detector[] = [
  define({
    id: "book.copies",
    family: "books",
    kind: "book",
    perHistory: true,
    least: 6,
    find: (c) =>
      c.history.books.map((b) => ({
        id: b.id,
        value: b.copies.length,
        from: b.year,
        to: b.copies.at(-1)!.from,
        known: c.history.years,
        events: [writingOf(c, b.id).id],
        others: [...refs("character", [b.author]), ...refs("settlement", [b.settlement])],
        facts: { left: left(b).length },
      })),
    title: (_, f) => `a book in ${counted(f.value, "place", "places")}`,
    tell: (t, f, s) => {
      const have = f.facts.left;
      return [
        t.person(f.others[0]!.id),
        " wrote ",
        s.at(f.from),
        " in ",
        t.place(f.others[1]!.id, f.from),
        " in ",
        t.year(f.from),
        `. In time ${inWords(f.value - 1)} other places had a copy made`,
        have === 0
          ? ", and yet nobody has one any more"
          : have === f.value
            ? ", and all of them still have theirs"
            : `; ${inWords(have)} still ${have === 1 ? "has" : "have"} one`,
      ];
    },
  }),
  define({
    id: "book.survivor",
    family: "books",
    kind: "book",
    perHistory: true,
    ends: true,
    least: 3,
    find: (c) =>
      c.history.books.flatMap((b) => {
        const [last, second] = left(b);
        if (last === undefined || second !== undefined) return [];
        return [
          {
            id: b.id,
            value: b.copies.length - 1,
            from: b.year,
            to: Math.max(...b.copies.map((x) => Math.max(x.from, x.until))),
            known: c.history.years,
            events: [writingOf(c, b.id).id],
            others: refs("settlement", [last.settlement]),
            facts: {},
          },
        ];
      }),
    title: () => "the last copy",
    tell: (t, f, s) => [
      "there were once ",
      `${inWords(f.value + 1)} copies of `,
      s.at(f.to),
      `. ${f.value === 1 ? "One is" : `${inWords(f.value)[0]!.toUpperCase()}${inWords(f.value).slice(1)} are`} lost; the last lies in `,
      t.place(f.others[0]!.id, f.known),
    ],
  }),
  define({
    id: "book.taught",
    family: "books",
    kind: "book",
    least: 2,
    find: (c) => {
      const pupils = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events)
        for (const x of e.causes)
          if (x.kind === "condition" && x.code === "learned-from-book")
            pupils.set(x.value, [...(pupils.get(x.value) ?? []), e]);
      return [...pupils]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: c.history.books[id]!.year,
          to: list.at(-1)!.year,
          events: [writingOf(c, id).id, ...list.map((e) => e.id)],
          others: refs(
            "realm",
            list.map((e) => e.realms[0]!),
          ),
          facts: {},
        }));
    },
    title: (_, f) => `a book that taught ${counted(f.value, "realm", "realms")}`,
    tell: (t, f, s) => [
      "it was from ",
      s.at(f.to),
      ", which came to them along the roads and over the sea, that ",
      t.list(
        f.events.slice(1).map((id) => {
          const e = t.c.history.events[id]!;
          return [t.realm(e.realms[0]!, e.year), " in ", t.year(e.year)];
        }),
        "realm",
        "realms",
      ),
      " learned the craft",
    ],
  }),
  define({
    id: "scholar.books",
    family: "books",
    kind: "character",
    least: 3,
    like: "a scholar",
    find: (c) => {
      const by = new Map<number, Book[]>();
      for (const b of c.history.books) by.set(b.author, [...(by.get(b.author) ?? []), b]);
      return [...by]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: list[0]!.year,
          to: list.at(-1)!.year,
          events: list.map((b) => writingOf(c, b.id).id),
          others: refs(
            "book",
            list.map((b) => b.id),
          ),
          facts: {},
        }));
    },
    title: (_, f) => `the writer of ${counted(f.value, "book", "books")}`,
    tell: (t, f, s) => [
      s.at(f.to),
      " wrote ",
      t.list(
        f.others.map((o) => [t.name("book", o.id), " in ", t.year(t.c.history.books[o.id]!.year)]),
        "book",
        "books",
      ),
    ],
  }),
  define({
    id: "library.burned",
    family: "libraries",
    kind: "settlement",
    least: 2,
    find: (c) =>
      c.history.events.flatMap((e) => {
        const [f] = e.effects;
        const [why] = e.causes;
        if (e.type !== "library-burned" || f?.kind !== "books" || why?.kind !== "event") return [];
        const here = c.history.books.flatMap((b) =>
          b.copies.filter((x) => x.settlement === f.settlement && x.from <= e.year),
        );
        return [
          {
            id: f.settlement,
            value: f.lost.length,
            from: Math.min(...here.map((x) => x.from)),
            to: e.year,
            events: [e.id],
            others: refs("book", f.lost.slice(0, 3)),
            facts: { burned: f.burned, how: why.event },
          },
        ];
      }),
    title: (_, f) => `${counted(f.value, "book", "books")} that nobody can read any more`,
    tell: (t, f, s) => {
      const how = HOW[t.c.history.events[f.facts.how]!.type];
      const more = f.value - f.others.length;
      return [
        s.at(f.to),
        ` lost ${counted(f.facts.burned, "book", "books")} in `,
        t.year(f.to),
        how === undefined ? "" : `, ${how}`,
        ". Nobody else had a copy of ",
        t.list(
          [
            ...f.others.map((o) => t.name("book", o.id)),
            ...(more > 0 ? [`${inWords(more)} more`] : []),
          ],
          "book",
          "books",
          4,
        ),
      ];
    },
  }),
  define({
    id: "school.crafts",
    family: "schools",
    kind: "landmark",
    least: 2,
    like: "a school",
    find: (c) => {
      const crafts = new Map<number, HistoryEvent[]>();
      for (const e of c.history.events) {
        if (e.type !== "innovation-appeared") continue;
        for (const x of e.causes)
          if (x.kind === "condition" && x.code === "school")
            crafts.set(x.value, [...(crafts.get(x.value) ?? []), e]);
      }
      return [...crafts]
        .sort(([a], [b]) => a - b)
        .map(([id, list]) => ({
          id,
          value: list.length,
          from: c.history.landmarks[id]!.begun,
          to: list.at(-1)!.year,
          events: list.map((e) => e.id),
          others: [
            ...refs(
              "realm",
              list.map((e) => e.realms[0]!),
            ),
            ...refs(
              "innovation",
              list.flatMap((e) =>
                e.effects.flatMap((x) => (x.kind === "innovation" ? [x.innovation] : [])),
              ),
            ),
          ],
          facts: {},
        }));
    },
    title: (_, f) => `where ${counted(f.value, "craft was", "crafts were")} invented`,
    tell: (t, f, s) => [
      "they taught well at ",
      s.at(f.to),
      ". Where it stood, people were the first in the known world to make use of ",
      t.list(
        f.events.map((id) => {
          const e = t.c.history.events[id]!;
          const x = e.effects.find((y) => y.kind === "innovation");
          return [
            x?.kind === "innovation" ? t.name("innovation", x.innovation) : "a craft",
            " in ",
            t.year(e.year),
          ];
        }),
        "craft",
        "crafts",
      ),
    ],
  }),
];
