import {
  BOOK_WORDS,
  yearPart,
  type Book,
  type EntityRef,
  type SentencePart,
  type World,
} from "@palimpsest/core";
import { capitalise, plural } from "../../text.js";
import type { Fact } from "./common.js";
import { link, linkList } from "./names.js";

/** Books by what they are about ("war:12"), by author ("by:7") and by the places that ever had one ("at:3"). */
const shelves = new WeakMap<World, Map<string, Book[]>>();

function booksUnder(world: World, key: string): readonly Book[] {
  let all = shelves.get(world);
  if (all === undefined) {
    shelves.set(world, (all = new Map()));
    const put = (k: string, b: Book): void => {
      const list = all!.get(k);
      if (list === undefined) all!.set(k, [b]);
      else if (list.at(-1) !== b) list.push(b);
    };
    for (const b of world.society.history.books) {
      if (b.about !== null) put(`${b.about.kind}:${b.about.id}`, b);
      put(`by:${b.author}`, b);
      for (const c of b.copies) put(`at:${c.settlement}`, b);
    }
  }
  return all.get(key) ?? [];
}

/** The places with a copy in `year`, in the order that they got theirs. */
const holders = (b: Book, year: number): number[] =>
  b.copies
    .filter((c) => c.from <= year && (c.until < 0 || c.until > year))
    .map((c) => c.settlement);

/** The places that lost their copy last: so many are named. */
const SHOWN = 3;

/** The books that a settlement has in `year`, the newest first. */
export const libraryOf = (world: World, settlement: number, year: number): Book[] =>
  booksUnder(world, `at:${settlement}`)
    .filter((b) => holders(b, year).includes(settlement))
    .reverse();

const newestFirst = (books: readonly Book[]): number[] => books.map((b) => b.id).reverse();

export function bookFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const b = world.society.history.books[ref.id]!;
  const out: Fact[] = [
    { label: "Kind", value: [capitalise(BOOK_WORDS[b.kind])] },
    {
      label: "Written",
      value: [
        "By ",
        link(world, "character", b.author, year),
        " in ",
        link(world, "settlement", b.settlement, b.year),
        ", ",
        yearPart(b.year, `Year ${b.year}`),
      ],
    },
  ];
  if (b.about !== null)
    out.push({ label: "About", value: [link(world, b.about.kind, b.about.id, b.year)] });
  const have = holders(b, year);
  out.push({ label: "Copies in", value: linkList(world, "settlement", have, year) });
  const gone = b.copies
    .filter((c) => c.until >= 0 && c.until <= year)
    .sort((p, q) => q.until - p.until || p.settlement - q.settlement);
  if (gone.length > 0) {
    const value: SentencePart[] = [];
    for (const c of gone.slice(0, SHOWN)) {
      if (value.length > 0) value.push("; ");
      value.push(link(world, "settlement", c.settlement, c.until), ", ");
      value.push(yearPart(c.until, `Year ${c.until}`));
    }
    if (gone.length > SHOWN) value.push(`; and ${gone.length - SHOWN} more before`);
    out.push({ label: "Lost in", value });
  }
  return out;
}

/** What a page of any other kind says of books: the size of a town's library, a person's works, and those about it. */
export function bookLists(world: World, ref: EntityRef, year: number): Fact[] {
  const out: Fact[] = [];
  const add = (label: string, books: readonly Book[]): void => {
    if (books.length > 0)
      out.push({ label, value: linkList(world, "book", newestFirst(books), year) });
  };
  if (ref.kind === "settlement") {
    const { length } = libraryOf(world, ref.id, year);
    if (length > 0) out.push({ label: "Library", value: [plural(length, "book", "books")] });
  }
  if (ref.kind === "character")
    add(
      "Wrote",
      booksUnder(world, `by:${ref.id}`).filter((b) => b.year <= year),
    );
  add(
    "Books about it",
    booksUnder(world, `${ref.kind}:${ref.id}`).filter((b) => b.year <= year),
  );
  return out;
}
